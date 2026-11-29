import 'server-only';
import { centsToDecimal, decimalToCents, isCurrencyCode, normalizeCurrency, parseMoney } from '@/lib/money';
import { field, InputError } from '@/modules/identity/policy';
import { audit, authorize, type Tx } from '@/modules/identity/store';
import {
  expectedVersion,
  isUniqueViolation,
  optionalParagraph,
  positiveId,
  requiredNote,
} from '@/modules/sales/shared';
import { db } from '@/prisma/db';
import {
  MAX_BUNDLE_COMPONENTS,
  MAX_PRODUCT_PAGE,
  PRODUCT_KINDS,
  PRODUCT_PAGE_SIZE,
  PRODUCT_STATUSES,
  SKU_PATTERN,
  type BundleComponentRecord,
  type CatalogueOption,
  type PriceRecord,
  type ProductDetailView,
  type ProductKind,
  type ProductListView,
  type ProductStatus,
} from './types';

type Reader = Pick<Tx, 'query' | 'raw'>;

function parseKind(value: unknown): ProductKind {
  if (typeof value === 'string' && (PRODUCT_KINDS as readonly string[]).includes(value)) return value as ProductKind;
  throw new InputError('Choose a product type.');
}

function parseStatus(value: unknown): ProductStatus {
  if (typeof value === 'string' && (PRODUCT_STATUSES as readonly string[]).includes(value)) return value as ProductStatus;
  throw new InputError('Unknown product status.');
}

function parseWarranty(value: unknown): number | null {
  if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) return null;
  const text = String(value).trim();
  if (!/^\d{1,3}$/.test(text) || Number(text) > 120) {
    throw new InputError('Warranty is a whole number of months, from 0 to 120.');
  }
  return Number(text);
}

function parsePrice(value: unknown, label: string, allowZero: boolean): string {
  const parsed = parseMoney(typeof value === 'string' ? value : '');
  if (!parsed.ok) throw new InputError(`The ${label} ${parsed.reason}.`);
  if (parsed.cents < BigInt(0) || (!allowZero && parsed.cents === BigInt(0))) {
    throw new InputError(allowZero ? `The ${label} cannot be negative.` : `The ${label} must be greater than zero.`);
  }
  return centsToDecimal(parsed.cents);
}

function parseOptionalCost(value: unknown): string | null {
  if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) return null;
  return parsePrice(value, 'cost', true);
}

function parseSku(value: unknown): string {
  const sku = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!SKU_PATTERN.test(sku)) {
    throw new InputError('SKUs use 2-40 letters, digits, dots, hyphens or underscores, e.g. POS-LIFETIME.');
  }
  return sku;
}

/** Escapes LIKE wildcards so a search for "50%" matches the text, not everything. */
function likePattern(q: string) {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function getProductList(
  token: string | undefined,
  filters: { status?: unknown; kind?: unknown; q?: unknown; page?: unknown } = {},
): Promise<ProductListView> {
  const status: ProductStatus | 'all' =
    typeof filters.status === 'string' && (PRODUCT_STATUSES as readonly string[]).includes(filters.status)
      ? (filters.status as ProductStatus)
      : filters.status === 'all'
        ? 'all'
        : 'active';
  const kind: ProductKind | 'all' =
    typeof filters.kind === 'string' && (PRODUCT_KINDS as readonly string[]).includes(filters.kind)
      ? (filters.kind as ProductKind)
      : 'all';
  const q = typeof filters.q === 'string' ? filters.q.trim().slice(0, 60) : '';
  const pageNumber = Number(filters.page);
  const requestedPage =
    Number.isSafeInteger(pageNumber) && pageNumber >= 1 ? Math.min(pageNumber, MAX_PRODUCT_PAGE) : 1;
  const hasStatus = status !== 'all';
  const hasKind = kind !== 'all';
  const hasQ = q.length > 0;
  const pattern = likePattern(q);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'products.read');
    const canSeeCost = actor.permissions.includes('products.manage');

    const [counts] = await tx.query(
      tx.raw.sql`
        SELECT COUNT(*) FILTER (WHERE status = 'active')::int AS active,
          COUNT(*) FILTER (WHERE status = 'discontinued')::int AS discontinued,
          COUNT(*) FILTER (WHERE "isBundle")::int AS bundles
        FROM "Product"
      `
        .returnsRow({ active: 'pg/int4@1', discontinued: 'pg/int4@1', bundles: 'pg/int4@1' })
        .build(),
    );
    const [{ matching }] = await tx.query(
      tx.raw.sql`
        SELECT COUNT(*)::int AS matching FROM "Product" p
        WHERE (NOT ${hasStatus}::boolean OR p.status = ${hasStatus ? status : ''})
          AND (NOT ${hasKind}::boolean OR p.kind = ${hasKind ? kind : ''})
          AND (NOT ${hasQ}::boolean OR p.sku ILIKE ${pattern} OR p.name ILIKE ${pattern})
      `
        .returnsRow({ matching: 'pg/int4@1' })
        .build(),
    );
    const pageCount = Math.max(1, Math.min(MAX_PRODUCT_PAGE, Math.ceil(matching / PRODUCT_PAGE_SIZE)));
    const page = Math.min(requestedPage, pageCount);
    const offset = (page - 1) * PRODUCT_PAGE_SIZE;

    const rows = await tx.query(
      tx.raw.sql`
        SELECT p.id, p.sku::text AS sku, p.name, p.kind, p."isBundle", p.status, p.currency::text AS currency,
          p."warrantyMonths", p."updatedAt", pr."listPrice"::text AS "listPrice", pr.cost::text AS cost,
          (SELECT COUNT(*)::int FROM "ProductBundleItem" b WHERE b."bundleId" = p.id) AS "componentCount"
        FROM "Product" p
        JOIN LATERAL (
          SELECT "listPrice", cost FROM "ProductPrice" WHERE "productId" = p.id ORDER BY id DESC LIMIT 1
        ) pr ON true
        WHERE (NOT ${hasStatus}::boolean OR p.status = ${hasStatus ? status : ''})
          AND (NOT ${hasKind}::boolean OR p.kind = ${hasKind ? kind : ''})
          AND (NOT ${hasQ}::boolean OR p.sku ILIKE ${pattern} OR p.name ILIKE ${pattern})
        ORDER BY p.name ASC, p.id ASC
        LIMIT ${PRODUCT_PAGE_SIZE}::int4 OFFSET ${offset}::int4
      `
        .returnsRow({
          id: 'pg/int4@1',
          sku: 'pg/text@1',
          name: 'pg/text@1',
          kind: 'pg/text@1',
          isBundle: 'pg/bool@1',
          status: 'pg/text@1',
          currency: 'pg/text@1',
          warrantyMonths: 'pg/int4@1',
          updatedAt: 'pg/timestamptz-date@1',
          listPrice: 'pg/text@1',
          cost: 'pg/text@1',
          componentCount: 'pg/int4@1',
        })
        .build(),
    );

    return {
      actorPermissions: actor.permissions,
      counts,
      products: rows.map((row) => ({
        ...row,
        kind: row.kind as ProductKind,
        status: row.status as ProductStatus,
        cost: canSeeCost ? row.cost : null,
        updatedAt: row.updatedAt.toISOString(),
      })),
      filter: { status, kind, q, page, pageCount, matching },
    };
  });
}

export async function getProductDetail(token: string | undefined, idInput: unknown): Promise<ProductDetailView> {
  const id = positiveId(idInput, 'product');
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'products.read');
    const canManage = actor.permissions.includes('products.manage');
    const [row] = await tx.query(
      tx.raw.sql`
        SELECT p.id, p.sku::text AS sku, p.name, p.kind, p.description, p."isBundle", p.status,
          p.currency::text AS currency, p."warrantyMonths", p.version, COALESCE(u.name, u.email) AS "createdByName",
          p."createdAt", p."updatedAt", pr."listPrice"::text AS "listPrice", pr.cost::text AS cost
        FROM "Product" p
        LEFT JOIN "User" u ON u.id = p."createdById"
        JOIN LATERAL (
          SELECT "listPrice", cost FROM "ProductPrice" WHERE "productId" = p.id ORDER BY id DESC LIMIT 1
        ) pr ON true
        WHERE p.id = ${id}::int4
      `
        .returnsRow({
          id: 'pg/int4@1',
          sku: 'pg/text@1',
          name: 'pg/text@1',
          kind: 'pg/text@1',
          description: 'pg/text@1',
          isBundle: 'pg/bool@1',
          status: 'pg/text@1',
          currency: 'pg/text@1',
          warrantyMonths: 'pg/int4@1',
          version: 'pg/int4@1',
          createdByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
          updatedAt: 'pg/timestamptz-date@1',
          listPrice: 'pg/text@1',
          cost: 'pg/text@1',
        })
        .build(),
    );
    if (!row) throw new InputError('Product not found.');

    const priceRows = await tx.query(
      tx.raw.sql`
        SELECT pp.id, pp."listPrice"::text AS "listPrice", pp.cost::text AS cost, pp.reason,
          COALESCE(u.name, u.email) AS "setByName", pp."createdAt"
        FROM "ProductPrice" pp LEFT JOIN "User" u ON u.id = pp."setById"
        WHERE pp."productId" = ${id}::int4 ORDER BY pp.id DESC LIMIT 100
      `
        .returnsRow({
          id: 'pg/int4@1',
          listPrice: 'pg/text@1',
          cost: 'pg/text@1',
          reason: 'pg/text@1',
          setByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );
    const prices: PriceRecord[] = priceRows.map((p) => ({
      ...p,
      cost: canManage ? p.cost : null,
      createdAt: p.createdAt.toISOString(),
    }));

    const componentRows = await tx.query(
      tx.raw.sql`
        SELECT c.id AS "componentId", c.sku::text AS sku, c.name, c.kind, c.status, c.currency::text AS currency,
          b.quantity, pr."listPrice"::text AS "listPrice"
        FROM "ProductBundleItem" b
        JOIN "Product" c ON c.id = b."componentId"
        JOIN LATERAL (
          SELECT "listPrice" FROM "ProductPrice" WHERE "productId" = c.id ORDER BY id DESC LIMIT 1
        ) pr ON true
        WHERE b."bundleId" = ${id}::int4 ORDER BY c.name ASC, c.id ASC
      `
        .returnsRow({
          componentId: 'pg/int4@1',
          sku: 'pg/text@1',
          name: 'pg/text@1',
          kind: 'pg/text@1',
          status: 'pg/text@1',
          currency: 'pg/text@1',
          quantity: 'pg/int4@1',
          listPrice: 'pg/text@1',
        })
        .build(),
    );
    const components: BundleComponentRecord[] = componentRows.map((c) => ({
      ...c,
      kind: c.kind as ProductKind,
      status: c.status as ProductStatus,
    }));

    const includedIn = await tx.query(
      tx.raw.sql`
        SELECT p.id, p.sku::text AS sku, p.name FROM "ProductBundleItem" b
        JOIN "Product" p ON p.id = b."bundleId" WHERE b."componentId" = ${id}::int4 ORDER BY p.name ASC LIMIT 50
      `
        .returnsRow({ id: 'pg/int4@1', sku: 'pg/text@1', name: 'pg/text@1' })
        .build(),
    );

    let addableComponents: ProductDetailView['addableComponents'] = [];
    if (canManage && row.isBundle) {
      addableComponents = await tx.query(
        tx.raw.sql`
          SELECT p.id, p.sku::text AS sku, p.name, p.currency::text AS currency FROM "Product" p
          WHERE p.status = 'active' AND NOT p."isBundle" AND p.id <> ${id}::int4
            AND p.currency = ${row.currency}::char(3)
            AND NOT EXISTS (SELECT 1 FROM "ProductBundleItem" b WHERE b."bundleId" = ${id}::int4 AND b."componentId" = p.id)
          ORDER BY p.name ASC, p.id ASC LIMIT 300
        `
          .returnsRow({ id: 'pg/int4@1', sku: 'pg/text@1', name: 'pg/text@1', currency: 'pg/text@1' })
          .build(),
      );
    }

    const [usage] = await tx.query(
      tx.raw.sql`
        SELECT (SELECT COUNT(*)::int FROM "SalesQuotationLine" WHERE "productId" = ${id}::int4) AS "quotationLines",
          (SELECT COUNT(*)::int FROM "SalesOrderLine" WHERE "productId" = ${id}::int4) AS "orderLines"
      `
        .returnsRow({ quotationLines: 'pg/int4@1', orderLines: 'pg/int4@1' })
        .build(),
    );

    return {
      actorPermissions: actor.permissions,
      product: {
        ...row,
        kind: row.kind as ProductKind,
        status: row.status as ProductStatus,
        cost: canManage ? row.cost : null,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      },
      prices,
      components,
      includedIn,
      addableComponents,
      usage,
    };
  });
}

// ---------------------------------------------------------------------------
// Lookups used by Sales (inside the caller's transaction; never expose cost to the browser)
// ---------------------------------------------------------------------------

/** Active products with a current price in `currency`. A bundle is offered only once it has components. */
export async function catalogueOptions(tx: Reader, currency: string): Promise<CatalogueOption[]> {
  const rows = await tx.query(
    tx.raw.sql`
      SELECT p.id, p.sku::text AS sku, p.name, p.kind, p.currency::text AS currency, p."isBundle",
        pr."listPrice"::text AS "listPrice"
      FROM "Product" p
      JOIN LATERAL (
        SELECT "listPrice" FROM "ProductPrice" WHERE "productId" = p.id ORDER BY id DESC LIMIT 1
      ) pr ON true
      WHERE p.status = 'active' AND p.currency = ${currency}::char(3)
        AND (NOT p."isBundle" OR EXISTS (SELECT 1 FROM "ProductBundleItem" b WHERE b."bundleId" = p.id))
      ORDER BY p.name ASC, p.id ASC
      LIMIT 500
    `
      .returnsRow({
        id: 'pg/int4@1',
        sku: 'pg/text@1',
        name: 'pg/text@1',
        kind: 'pg/text@1',
        currency: 'pg/text@1',
        isBundle: 'pg/bool@1',
        listPrice: 'pg/text@1',
      })
      .build(),
  );
  return rows.map((r) => ({ ...r, kind: r.kind as ProductKind }));
}

export interface QuotableProduct {
  id: number;
  sku: string;
  name: string;
  kind: ProductKind;
  currency: string;
  status: ProductStatus;
  isBundle: boolean;
  componentCount: number;
  listPrice: string;
  cost: string | null;
}

export async function loadQuotableProducts(tx: Reader, ids: number[]): Promise<Map<number, QuotableProduct>> {
  if (!ids.length) return new Map();
  const rows = await tx.query(
    tx.raw.sql`
      SELECT p.id, p.sku::text AS sku, p.name, p.kind, p.currency::text AS currency, p.status, p."isBundle",
        (SELECT COUNT(*)::int FROM "ProductBundleItem" b WHERE b."bundleId" = p.id) AS "componentCount",
        pr."listPrice"::text AS "listPrice", pr.cost::text AS cost
      FROM "Product" p
      JOIN LATERAL (
        SELECT "listPrice", cost FROM "ProductPrice" WHERE "productId" = p.id ORDER BY id DESC LIMIT 1
      ) pr ON true
      WHERE p.id IN (SELECT value::int4 FROM jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb) AS value)
    `
      .returnsRow({
        id: 'pg/int4@1',
        sku: 'pg/text@1',
        name: 'pg/text@1',
        kind: 'pg/text@1',
        currency: 'pg/text@1',
        status: 'pg/text@1',
        isBundle: 'pg/bool@1',
        componentCount: 'pg/int4@1',
        listPrice: 'pg/text@1',
        cost: 'pg/text@1',
      })
      .build(),
  );
  return new Map(
    rows.map((r) => [r.id, { ...r, kind: r.kind as ProductKind, status: r.status as ProductStatus }]),
  );
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

export interface ProductInput {
  sku: unknown;
  name: unknown;
  kind: unknown;
  description?: unknown;
  isBundle?: unknown;
  currency?: unknown;
  warrantyMonths?: unknown;
  listPrice: unknown;
  cost?: unknown;
}

export async function createProduct(token: string | undefined, input: ProductInput): Promise<{ id: number }> {
  const sku = parseSku(input.sku);
  const name = field(input.name, 'product name', 120);
  const kind = parseKind(input.kind);
  const description = optionalParagraph(input.description, 'description', 1000);
  const isBundle = input.isBundle === true || input.isBundle === 'true' || input.isBundle === 'on';
  const currency = normalizeCurrency(input.currency);
  if (!isCurrencyCode(currency)) throw new InputError('Use a 3-letter ISO currency code.');
  const warrantyMonths = parseWarranty(input.warrantyMonths);
  const listPrice = parsePrice(input.listPrice, 'list price', false);
  const cost = parseOptionalCost(input.cost);

  try {
    return await db.transaction(async (tx) => {
      const actor = await authorize(tx, token, 'products.manage');
      const [created] = await tx.query(
        tx.raw.sql`
          INSERT INTO "Product" (sku, name, kind, description, "isBundle", currency, "warrantyMonths", "createdById")
          VALUES (${sku}, ${name}, ${kind}, NULLIF(${description ?? ''}, ''), ${isBundle}::boolean,
            ${currency}::char(3), NULLIF(${warrantyMonths ?? -1}::int4, -1), ${actor.id}::int4)
          RETURNING id
        `
          .returnsRow({ id: 'pg/int4@1' })
          .build(),
      );
      await tx.execute(
        tx.raw.sql`
          INSERT INTO "ProductPrice" ("productId", "listPrice", cost, reason, "setById")
          VALUES (${created.id}::int4, ${listPrice}::numeric(18,2), NULLIF(${cost ?? ''}, '')::numeric(18,2), 'Initial price', ${actor.id}::int4)
        `
          .affectedCount()
          .build(),
      );
      await audit(
        tx,
        actor.id,
        'catalog.product_created',
        `product:${created.id}/sku:${sku}`,
        `Created ${isBundle ? 'bundle' : 'product'} ${sku} (${kind})`,
      );
      return { id: created.id };
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new InputError(`The SKU ${sku} already exists.`);
    throw error;
  }
}

export async function updateProduct(
  token: string | undefined,
  input: {
    productId: unknown;
    name: unknown;
    kind: unknown;
    description?: unknown;
    warrantyMonths?: unknown;
    expectedVersion: unknown;
  },
): Promise<{ id: number }> {
  const id = positiveId(input.productId, 'product');
  const version = expectedVersion(input.expectedVersion);
  const name = field(input.name, 'product name', 120);
  const kind = parseKind(input.kind);
  const description = optionalParagraph(input.description, 'description', 1000);
  const warrantyMonths = parseWarranty(input.warrantyMonths);
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'products.manage');
    const [current] = await tx.query(
      tx.raw.sql`SELECT version, sku::text AS sku FROM "Product" WHERE id = ${id}::int4 FOR UPDATE`
        .returnsRow({ version: 'pg/int4@1', sku: 'pg/text@1' })
        .build(),
    );
    if (!current) throw new InputError('Product not found.');
    if (current.version !== version) throw new InputError('This product was changed by someone else. Reload and try again.');
    await tx.execute(
      tx.raw.sql`
        UPDATE "Product" SET name = ${name}, kind = ${kind}, description = NULLIF(${description ?? ''}, ''),
          "warrantyMonths" = NULLIF(${warrantyMonths ?? -1}::int4, -1), "updatedAt" = now(), version = version + 1
        WHERE id = ${id}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(tx, actor.id, 'catalog.product_updated', `product:${id}/sku:${current.sku}`, `Updated details of ${current.sku}`);
    return { id };
  });
}

/**
 * Prices are append-only. The product row is locked so two people changing the price at
 * once are applied one after the other, each leaving its own history row and reason.
 * Quotations already issued keep the price they copied.
 */
export async function setProductPrice(
  token: string | undefined,
  input: { productId: unknown; listPrice: unknown; cost?: unknown; reason: unknown },
): Promise<{ id: number }> {
  const id = positiveId(input.productId, 'product');
  const listPrice = parsePrice(input.listPrice, 'list price', false);
  const cost = parseOptionalCost(input.cost);
  const reason = requiredNote(input.reason, 'reason for the price change');
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'products.manage');
    const [current] = await tx.query(
      tx.raw.sql`SELECT sku::text AS sku FROM "Product" WHERE id = ${id}::int4 FOR UPDATE`
        .returnsRow({ sku: 'pg/text@1' })
        .build(),
    );
    if (!current) throw new InputError('Product not found.');
    const [latest] = await tx.query(
      tx.raw.sql`
        SELECT "listPrice"::text AS "listPrice", cost::text AS cost FROM "ProductPrice"
        WHERE "productId" = ${id}::int4 ORDER BY id DESC LIMIT 1
      `
        .returnsRow({ listPrice: 'pg/text@1', cost: 'pg/text@1' })
        .build(),
    );
    const sameCost =
      (latest.cost === null && cost === null) ||
      (latest.cost !== null && cost !== null && decimalToCents(latest.cost) === decimalToCents(cost));
    if (decimalToCents(latest.listPrice) === decimalToCents(listPrice) && sameCost) {
      throw new InputError('The price and cost are unchanged.');
    }
    await tx.execute(
      tx.raw.sql`
        INSERT INTO "ProductPrice" ("productId", "listPrice", cost, reason, "setById")
        VALUES (${id}::int4, ${listPrice}::numeric(18,2), NULLIF(${cost ?? ''}, '')::numeric(18,2), ${reason}, ${actor.id}::int4)
      `
        .affectedCount()
        .build(),
    );
    await tx.execute(
      tx.raw.sql`UPDATE "Product" SET "updatedAt" = now() WHERE id = ${id}::int4`.affectedCount().build(),
    );
    // Amounts stay out of the audit text; the ProductPrice history holds them with their reason.
    await audit(tx, actor.id, 'catalog.price_set', `product:${id}/sku:${current.sku}`, reason);
    return { id };
  });
}

export async function setProductStatus(
  token: string | undefined,
  input: { productId: unknown; status: unknown; reason: unknown; expectedVersion: unknown },
): Promise<{ id: number; status: ProductStatus }> {
  const id = positiveId(input.productId, 'product');
  const status = parseStatus(input.status);
  const version = expectedVersion(input.expectedVersion);
  const reason = requiredNote(input.reason, 'reason');
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'products.manage');
    const [current] = await tx.query(
      tx.raw.sql`SELECT version, status, sku::text AS sku FROM "Product" WHERE id = ${id}::int4 FOR UPDATE`
        .returnsRow({ version: 'pg/int4@1', status: 'pg/text@1', sku: 'pg/text@1' })
        .build(),
    );
    if (!current) throw new InputError('Product not found.');
    if (current.version !== version) throw new InputError('This product was changed by someone else. Reload and try again.');
    if (current.status === status) throw new InputError(`This product is already ${status}.`);
    await tx.execute(
      tx.raw.sql`
        UPDATE "Product" SET status = ${status}, "updatedAt" = now(), version = version + 1 WHERE id = ${id}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(tx, actor.id, `catalog.product_${status}`, `product:${id}/sku:${current.sku}`, reason);
    return { id, status };
  });
}

export async function addBundleComponent(
  token: string | undefined,
  input: { bundleId: unknown; componentId: unknown; quantity: unknown },
): Promise<{ id: number }> {
  const bundleId = positiveId(input.bundleId, 'bundle');
  const componentId = positiveId(input.componentId, 'component');
  const quantityText = typeof input.quantity === 'number' ? String(input.quantity) : input.quantity;
  if (typeof quantityText !== 'string' || !/^\d{1,4}$/.test(quantityText.trim()) || Number(quantityText) < 1 || Number(quantityText) > 1000) {
    throw new InputError('Quantity must be a whole number from 1 to 1000.');
  }
  const quantity = Number(quantityText.trim());
  if (bundleId === componentId) throw new InputError('A bundle cannot contain itself.');
  try {
    return await db.transaction(async (tx) => {
      const actor = await authorize(tx, token, 'products.manage');
      const [bundle] = await tx.query(
        tx.raw.sql`SELECT "isBundle", sku::text AS sku, currency::text AS currency FROM "Product" WHERE id = ${bundleId}::int4 FOR UPDATE`
          .returnsRow({ isBundle: 'pg/bool@1', sku: 'pg/text@1', currency: 'pg/text@1' })
          .build(),
      );
      if (!bundle) throw new InputError('Bundle not found.');
      if (!bundle.isBundle) throw new InputError('Only a bundle can have components.');
      const [component] = await tx.query(
        tx.raw.sql`SELECT "isBundle", status, sku::text AS sku, currency::text AS currency FROM "Product" WHERE id = ${componentId}::int4`
          .returnsRow({ isBundle: 'pg/bool@1', status: 'pg/text@1', sku: 'pg/text@1', currency: 'pg/text@1' })
          .build(),
      );
      if (!component) throw new InputError('Component not found.');
      if (component.isBundle) throw new InputError('Bundles cannot be nested; add the underlying products instead.');
      if (component.status !== 'active') throw new InputError('Only an active product can be added to a bundle.');
      if (component.currency !== bundle.currency) {
        throw new InputError(
          `${component.sku} is priced in ${component.currency}, which does not match this bundle's currency (${bundle.currency}).`,
        );
      }
      const [count] = await tx.query(
        tx.raw.sql`SELECT COUNT(*)::int AS cnt FROM "ProductBundleItem" WHERE "bundleId" = ${bundleId}::int4`
          .returnsRow({ cnt: 'pg/int4@1' })
          .build(),
      );
      if (count.cnt >= MAX_BUNDLE_COMPONENTS) {
        throw new InputError(`A bundle can have at most ${MAX_BUNDLE_COMPONENTS} components.`);
      }
      const [item] = await tx.query(
        tx.raw.sql`
          INSERT INTO "ProductBundleItem" ("bundleId", "componentId", quantity)
          VALUES (${bundleId}::int4, ${componentId}::int4, ${quantity}::int4) RETURNING id
        `
          .returnsRow({ id: 'pg/int4@1' })
          .build(),
      );
      await tx.execute(
        tx.raw.sql`UPDATE "Product" SET "updatedAt" = now() WHERE id = ${bundleId}::int4`.affectedCount().build(),
      );
      await audit(
        tx,
        actor.id,
        'catalog.bundle_component_added',
        `product:${bundleId}/sku:${bundle.sku}`,
        `Added ${quantity} x ${component.sku} to ${bundle.sku}`,
      );
      return { id: item.id };
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new InputError('That product is already in this bundle.');
    throw error;
  }
}

export async function removeBundleComponent(
  token: string | undefined,
  input: { bundleId: unknown; componentId: unknown },
): Promise<{ id: number }> {
  const bundleId = positiveId(input.bundleId, 'bundle');
  const componentId = positiveId(input.componentId, 'component');
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'products.manage');
    const [bundle] = await tx.query(
      tx.raw.sql`SELECT sku::text AS sku FROM "Product" WHERE id = ${bundleId}::int4 FOR UPDATE`
        .returnsRow({ sku: 'pg/text@1' })
        .build(),
    );
    if (!bundle) throw new InputError('Bundle not found.');
    const removed = await tx.execute(
      tx.raw.sql`
        DELETE FROM "ProductBundleItem" WHERE "bundleId" = ${bundleId}::int4 AND "componentId" = ${componentId}::int4
      `
        .affectedCount()
        .build(),
    );
    if (removed.affectedRows < 1) throw new InputError('That product is not in this bundle.');
    await tx.execute(
      tx.raw.sql`UPDATE "Product" SET "updatedAt" = now() WHERE id = ${bundleId}::int4`.affectedCount().build(),
    );
    await audit(tx, actor.id, 'catalog.bundle_component_removed', `product:${bundleId}/sku:${bundle.sku}`, `Removed component #${componentId} from ${bundle.sku}`);
    return { id: bundleId };
  });
}
