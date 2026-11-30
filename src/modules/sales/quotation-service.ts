import 'server-only';
import { addCalendarDays, colomboToday } from '@/lib/format';
import { isCurrencyCode, normalizeCurrency } from '@/lib/money';
import { catalogueOptions, loadQuotableProducts } from '@/modules/catalog/service';
import { InputError } from '@/modules/identity/policy';
import { audit, authorize, type Tx } from '@/modules/identity/store';
import { orderInvoiceSummary } from '@/modules/finance/receivables';
import { orderInventorySummary } from '@/modules/inventory/service';
import { db } from '@/prisma/db';
import { priceQuotation, type PricedQuotation } from './pricing';
import {
  addLeadEvent,
  calendarDate,
  expectedVersion,
  lockLead,
  optionalParagraph,
  positiveId,
  requiredNote,
  requirePermission,
  touchLead,
} from './shared';
import {
  QUOTATION_ACTIONS,
  QUOTATION_TRANSITIONS,
  leadNumber,
  orderNumber,
  quotationNumber,
  type LeadStage,
  type LineKind,
  type OrderDetailView,
  type OrderStatus,
  type QuotationAction,
  type QuotationDetailView,
  type QuotationEditorView,
  type QuotationEventRecord,
  type QuotationStatus,
  type QuoteLineRecord,
} from './types';

const MAX_VALIDITY_DAYS = 365;
const DEFAULT_VALIDITY_DAYS = 30;

function priceOrThrow(lines: unknown): PricedQuotation {
  const result = priceQuotation(lines);
  if (!result.ok) throw new InputError(result.error);
  return result.value;
}

function validityDate(value: unknown, today: string) {
  const date = calendarDate(value, 'valid-until date');
  if (date < today) throw new InputError('The valid-until date cannot be in the past.');
  if (date > addCalendarDays(today, MAX_VALIDITY_DAYS)) {
    throw new InputError(`A quotation can be valid for at most ${MAX_VALIDITY_DAYS} days.`);
  }
  return date;
}

const lineColumns = {
  position: 'pg/int4@1',
  kind: 'pg/text@1',
  description: 'pg/text@1',
  quantity: 'pg/int4@1',
  unitPrice: 'pg/text@1',
  discount: 'pg/text@1',
  lineTotal: 'pg/text@1',
  productId: 'pg/int4@1',
  sku: 'pg/text@1',
} as const;

async function quotationLines(tx: Pick<Tx, 'query' | 'raw'>, quotationId: number): Promise<QuoteLineRecord[]> {
  const rows = await tx.query(
    tx.raw.sql`
      SELECT position, kind, description, quantity, "unitPrice"::text AS "unitPrice",
        discount::text AS discount, "lineTotal"::text AS "lineTotal", "productId", sku::text AS sku
      FROM "SalesQuotationLine" WHERE "quotationId" = ${quotationId}::int4
      ORDER BY position ASC
    `
      .returnsRow(lineColumns)
      .build(),
  );
  return rows.map((r) => ({ ...r, kind: r.kind as LineKind }));
}

async function replaceLines(tx: Tx, quotationId: number, priced: PricedQuotation, costs: (string | null)[]) {
  await tx.execute(
    tx.raw.sql`DELETE FROM "SalesQuotationLine" WHERE "quotationId" = ${quotationId}::int4`
      .affectedCount()
      .build(),
  );
  await tx.execute(
    tx.raw.sql`
      INSERT INTO "SalesQuotationLine" ("quotationId", position, kind, description, quantity, "unitPrice", discount,
        "lineTotal", "productId", sku, "unitCost")
      SELECT ${quotationId}::int4, r.position, r.kind, r.description, r.quantity, r."unitPrice", r.discount,
        r."lineTotal", r."productId", r.sku, r."unitCost"
      FROM jsonb_to_recordset(${JSON.stringify(priced.lines.map((line, i) => ({ ...line, unitCost: costs[i] ?? null })))}::jsonb) AS r(
        position int4, kind text, description text, quantity int4,
        "unitPrice" numeric(18,2), discount numeric(18,2), "lineTotal" numeric(18,2),
        "productId" int4, sku varchar(40), "unitCost" numeric(18,2))
    `
      .affectedCount()
      .build(),
  );
}

/** Stored totals must equal the stored lines before a quotation is issued or ordered. */
async function assertQuoteConsistent(tx: Tx, quotationId: number) {
  const [check] = await tx.query(
    tx.raw.sql`
      SELECT (COUNT(l.id) > 0
        AND COALESCE(SUM(l.quantity * l."unitPrice"), 0) = q.subtotal
        AND COALESCE(SUM(l.discount), 0) = q."discountTotal"
        AND COALESCE(SUM(l."lineTotal"), 0) = q.total) AS ok
      FROM "SalesQuotation" q LEFT JOIN "SalesQuotationLine" l ON l."quotationId" = q.id
      WHERE q.id = ${quotationId}::int4
      GROUP BY q.id
    `
      .returnsRow({ ok: 'pg/bool@1' })
      .build(),
  );
  if (!check?.ok) throw new InputError('This quotation\'s lines and totals do not agree. Edit and save the draft again.');
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function getQuotationDetail(
  token: string | undefined,
  idInput: unknown,
): Promise<QuotationDetailView> {
  const id = positiveId(idInput, 'quotation');
  const today = colomboToday();
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'sales.read');
    const [row] = await tx.query(
      tx.raw.sql`
        SELECT q.id, q."leadId", l."businessName", l."contactName", l.stage AS "leadStage", q.status,
          q.currency::text AS currency, q."validUntil"::text AS "validUntil", q.terms,
          q.subtotal::text AS subtotal, q."discountTotal"::text AS "discountTotal", q.total::text AS total,
          q."discountBps", q."requiresApproval", q."createdById", COALESCE(c.name, c.email) AS "createdByName",
          COALESCE(a.name, a.email) AS "approvedByName", q."approvedAt", q."sentAt", q."decidedAt", q.version,
          q."createdAt", q."updatedAt", o.id AS "orderId"
        FROM "SalesQuotation" q
        JOIN "SalesLead" l ON l.id = q."leadId"
        LEFT JOIN "User" c ON c.id = q."createdById"
        LEFT JOIN "User" a ON a.id = q."approvedById"
        LEFT JOIN "SalesOrder" o ON o."quotationId" = q.id
        WHERE q.id = ${id}::int4
      `
        .returnsRow({
          id: 'pg/int4@1',
          leadId: 'pg/int4@1',
          businessName: 'pg/text@1',
          contactName: 'pg/text@1',
          leadStage: 'pg/text@1',
          status: 'pg/text@1',
          currency: 'pg/text@1',
          validUntil: 'pg/text@1',
          terms: 'pg/text@1',
          subtotal: 'pg/text@1',
          discountTotal: 'pg/text@1',
          total: 'pg/text@1',
          discountBps: 'pg/int4@1',
          requiresApproval: 'pg/bool@1',
          createdById: 'pg/int4@1',
          createdByName: 'pg/text@1',
          approvedByName: 'pg/text@1',
          approvedAt: 'pg/timestamptz-date@1',
          sentAt: 'pg/timestamptz-date@1',
          decidedAt: 'pg/timestamptz-date@1',
          version: 'pg/int4@1',
          createdAt: 'pg/timestamptz-date@1',
          updatedAt: 'pg/timestamptz-date@1',
          orderId: 'pg/int4@1',
        })
        .build(),
    );
    if (!row) throw new InputError('Quotation not found.');

    const eventRows = await tx.query(
      tx.raw.sql`
        SELECT e.id, e."fromStatus", e."toStatus", e.note, COALESCE(u.name, u.email) AS "actorName", e."createdAt"
        FROM "SalesQuotationEvent" e LEFT JOIN "User" u ON u.id = e."actorId"
        WHERE e."quotationId" = ${id}::int4
        ORDER BY e."createdAt" DESC, e.id DESC LIMIT 100
      `
        .returnsRow({
          id: 'pg/int4@1',
          fromStatus: 'pg/text@1',
          toStatus: 'pg/text@1',
          note: 'pg/text@1',
          actorName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );
    const events: QuotationEventRecord[] = eventRows.map((e) => ({
      ...e,
      fromStatus: e.fromStatus as QuotationStatus | null,
      toStatus: e.toStatus as QuotationStatus,
      createdAt: e.createdAt.toISOString(),
    }));

    return {
      actorId: actor.id,
      actorPermissions: actor.permissions,
      today,
      quotation: {
        ...row,
        leadStage: row.leadStage as LeadStage,
        status: row.status as QuotationStatus,
        approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
        sentAt: row.sentAt ? row.sentAt.toISOString() : null,
        decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      },
      lines: await quotationLines(tx, id),
      events,
    };
  });
}

/** Loads the editor for a new quotation (from a lead) or an existing draft. */
export async function getQuotationEditor(
  token: string | undefined,
  input: { quotationId?: unknown; leadId?: unknown },
): Promise<QuotationEditorView> {
  const today = colomboToday();
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'sales.manage');
    let quotation: QuotationEditorView['quotation'] = null;
    let leadId: number;

    if (input.quotationId !== undefined && input.quotationId !== null && input.quotationId !== '') {
      const id = positiveId(input.quotationId, 'quotation');
      const [row] = await tx.query(
        tx.raw.sql`
          SELECT id, "leadId", status, version, currency::text AS currency, "validUntil"::text AS "validUntil",
            terms, "createdById"
          FROM "SalesQuotation" WHERE id = ${id}::int4
        `
          .returnsRow({
            id: 'pg/int4@1',
            leadId: 'pg/int4@1',
            status: 'pg/text@1',
            version: 'pg/int4@1',
            currency: 'pg/text@1',
            validUntil: 'pg/text@1',
            terms: 'pg/text@1',
            createdById: 'pg/int4@1',
          })
          .build(),
      );
      if (!row) throw new InputError('Quotation not found.');
      if (row.status !== 'draft') throw new InputError('Only draft quotations can be edited.');
      if (row.createdById !== actor.id) throw new InputError('Only the person who created a draft can edit it. Copy it to start your own.');
      leadId = row.leadId;
      quotation = {
        id: row.id,
        version: row.version,
        currency: row.currency,
        validUntil: row.validUntil,
        terms: row.terms,
        lines: await quotationLines(tx, id),
      };
    } else {
      leadId = positiveId(input.leadId, 'lead');
    }

    const [lead] = await tx.query(
      tx.raw.sql`
        SELECT id, "businessName", "contactName", currency::text AS currency, stage
        FROM "SalesLead" WHERE id = ${leadId}::int4
      `
        .returnsRow({
          id: 'pg/int4@1',
          businessName: 'pg/text@1',
          contactName: 'pg/text@1',
          currency: 'pg/text@1',
          stage: 'pg/text@1',
        })
        .build(),
    );
    if (!lead) throw new InputError('Lead not found.');
    if (lead.stage === 'lost') throw new InputError('Reopen this lead before quoting it.');
    return {
      actorPermissions: actor.permissions,
      today,
      lead: { ...lead, stage: lead.stage as LeadStage },
      quotation,
      catalogue: await catalogueOptions(tx, quotation?.currency ?? lead.currency),
    };
  });
}

export async function getOrderDetail(token: string | undefined, idInput: unknown): Promise<OrderDetailView> {
  const id = positiveId(idInput, 'order');
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'sales.read');
    const [row] = await tx.query(
      tx.raw.sql`
        SELECT o.id, o."quotationId", o."leadId", o.status, o.currency::text AS currency,
          o.subtotal::text AS subtotal, o."discountTotal"::text AS "discountTotal", o.total::text AS total,
          o."businessName", o."contactName", o.phone, o.email, o.terms,
          COALESCE(c.name, c.email) AS "createdByName", o."createdAt",
          COALESCE(x.name, x.email) AS "cancelledByName", o."cancelledAt", o."cancelReason", o.version
        FROM "SalesOrder" o
        LEFT JOIN "User" c ON c.id = o."createdById"
        LEFT JOIN "User" x ON x.id = o."cancelledById"
        WHERE o.id = ${id}::int4
      `
        .returnsRow({
          id: 'pg/int4@1',
          quotationId: 'pg/int4@1',
          leadId: 'pg/int4@1',
          status: 'pg/text@1',
          currency: 'pg/text@1',
          subtotal: 'pg/text@1',
          discountTotal: 'pg/text@1',
          total: 'pg/text@1',
          businessName: 'pg/text@1',
          contactName: 'pg/text@1',
          phone: 'pg/text@1',
          email: 'pg/text@1',
          terms: 'pg/text@1',
          createdByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
          cancelledByName: 'pg/text@1',
          cancelledAt: 'pg/timestamptz-date@1',
          cancelReason: 'pg/text@1',
          version: 'pg/int4@1',
        })
        .build(),
    );
    if (!row) throw new InputError('Order not found.');
    const lines = await tx.query(
      tx.raw.sql`
        SELECT position, kind, description, quantity, "unitPrice"::text AS "unitPrice",
          discount::text AS discount, "lineTotal"::text AS "lineTotal", "productId", sku::text AS sku
        FROM "SalesOrderLine" WHERE "orderId" = ${id}::int4 ORDER BY position ASC
      `
        .returnsRow(lineColumns)
        .build(),
    );
    return {
      actorPermissions: actor.permissions,
      order: {
        ...row,
        status: row.status as OrderStatus,
        createdAt: row.createdAt.toISOString(),
        cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
      },
      lines: lines.map((l) => ({ ...l, kind: l.kind as LineKind })),
      invoice: await orderInvoiceSummary(tx, id),
      inventory: actor.permissions.includes('inventory.read') ? await orderInventorySummary(tx, id) : null,
      today: colomboToday(),
    };
  });
}

// ---------------------------------------------------------------------------
// Quotation commands
// ---------------------------------------------------------------------------

export interface QuotationInput {
  currency?: unknown;
  validUntil: unknown;
  terms?: unknown;
  lines: unknown;
}

interface QuotationParts {
  priced: PricedQuotation;
  /** Catalogue unit cost per line (server-side only; null for free-text lines). */
  costs: (string | null)[];
  currency: string;
  validUntil: string;
  terms: string | null;
}

interface QuotationDraftInput {
  rawLines: Record<string, unknown>[];
  currency: string;
  validUntil: string;
  terms: string | null;
}

function parseQuotationMeta(input: QuotationInput, fallbackCurrency: string | null): QuotationDraftInput {
  const today = colomboToday();
  if (!Array.isArray(input.lines) || input.lines.length === 0) {
    throw new InputError('Add at least one line item.');
  }
  const rawLines = input.lines.map((line, index) => {
    if (!line || typeof line !== 'object') throw new InputError(`Line ${index + 1} is invalid.`);
    return line as Record<string, unknown>;
  });
  const validUntil = validityDate(input.validUntil, today);
  const terms = optionalParagraph(input.terms, 'terms', 2000);
  const currency = normalizeCurrency(
    typeof input.currency === 'string' && input.currency.trim() ? input.currency : (fallbackCurrency ?? undefined),
  );
  if (!isCurrencyCode(currency)) throw new InputError('Use a 3-letter ISO currency code.');
  return { rawLines, currency, validUntil, terms };
}

/**
 * Catalogue lines take their type and unit price from the catalogue's current list price, so
 * a salesperson cannot quote below list by editing the price: reductions go through the
 * discount field and its approval rule. Free-text lines (custom work) are left as entered.
 * `unlink` (used when copying an old quotation) turns lines whose product has since been
 * discontinued into free text instead of failing.
 */
async function resolveQuotationLines(
  tx: Tx,
  draft: QuotationDraftInput,
  mode: 'reject' | 'unlink',
): Promise<QuotationParts> {
  const rawIds: number[] = [];
  draft.rawLines.forEach((line, index) => {
    const rawId = line.productId;
    if (rawId !== undefined && rawId !== null && rawId !== '') {
      const id = Number(rawId);
      if (!Number.isSafeInteger(id) || id < 1 || id > 2_147_483_647) {
        throw new InputError(`Line ${index + 1}: the catalogue product is invalid.`);
      }
      rawIds.push(id);
    }
  });

  const ids = [...new Set(rawIds)];
  const products = ids.length ? await loadQuotableProducts(tx, ids) : new Map();
  const resolved: Record<string, unknown>[] = [];
  const costs: (string | null)[] = [];

  draft.rawLines.forEach((source, index) => {
    const row = index + 1;
    const rawId = source.productId;
    if (rawId === undefined || rawId === null || rawId === '') {
      resolved.push({ ...source, productId: null, sku: null });
      costs.push(null);
      return;
    }
    const productId = Number(rawId);
    const product = products.get(productId);
    if (!product) throw new InputError(`Line ${row}: the catalogue product no longer exists.`);
    if (product.status !== 'active') {
      if (mode === 'unlink') {
        resolved.push({ ...source, productId: null, sku: null });
        costs.push(null);
        return;
      }
      throw new InputError(`Line ${row}: ${product.sku} is discontinued. Remove the line or choose another product.`);
    }
    if (product.currency !== draft.currency) {
      throw new InputError(
        `Line ${row}: ${product.sku} is priced in ${product.currency}, but this quotation is in ${draft.currency}.`,
      );
    }
    if (product.isBundle && product.componentCount === 0) {
      throw new InputError(`Line ${row}: the bundle ${product.sku} has no components yet.`);
    }
    const existingDescription = typeof source.description === 'string' ? source.description.trim() : '';
    resolved.push({
      ...source,
      productId: product.id,
      sku: product.sku,
      kind: product.kind,
      unitPrice: product.listPrice,
      description: existingDescription || product.name,
    });
    costs.push(product.cost);
  });

  return {
    priced: priceOrThrow(resolved),
    costs,
    currency: draft.currency,
    validUntil: draft.validUntil,
    terms: draft.terms,
  };
}

async function insertQuotation(
  tx: Tx,
  lead: Awaited<ReturnType<typeof lockLead>>,
  actor: { id: number },
  parts: QuotationParts,
  origin: string,
) {
  const { priced } = parts;
  const [created] = await tx.query(
    tx.raw.sql`
      INSERT INTO "SalesQuotation" ("leadId", currency, "validUntil", terms, subtotal, "discountTotal", total,
        "discountBps", "requiresApproval", "createdById")
      VALUES (${lead.id}::int4, ${parts.currency}::char(3), ${parts.validUntil}::date,
        NULLIF(${parts.terms ?? ''}, ''), ${priced.subtotal}::numeric(18,2), ${priced.discountTotal}::numeric(18,2),
        ${priced.total}::numeric(18,2), ${priced.discountBps}::int4, ${priced.requiresApproval}::boolean,
        ${actor.id}::int4)
      RETURNING id
    `
      .returnsRow({ id: 'pg/int4@1' })
      .build(),
  );
  await replaceLines(tx, created.id, priced, parts.costs);
  await tx.execute(
    tx.raw.sql`
      INSERT INTO "SalesQuotationEvent" ("quotationId", "fromStatus", "toStatus", note, "actorId")
      VALUES (${created.id}::int4, NULL, 'draft', ${origin}, ${actor.id}::int4)
    `
      .affectedCount()
      .build(),
  );
  // Quoting moves an early-stage lead to "quotation"; later and won leads keep their stage.
  const advances = lead.stage === 'new' || lead.stage === 'contacted' || lead.stage === 'qualified';
  if (advances) {
    await tx.execute(
      tx.raw.sql`
        UPDATE "SalesLead" SET stage = 'quotation', "updatedAt" = now(), version = version + 1
        WHERE id = ${lead.id}::int4
      `
        .affectedCount()
        .build(),
    );
    await addLeadEvent(tx, {
      leadId: lead.id,
      kind: 'stage_changed',
      note: 'Quotation started',
      actorId: actor.id,
      fromStage: lead.stage,
      toStage: 'quotation',
    });
  } else {
    await touchLead(tx, lead.id, false);
  }
  await addLeadEvent(tx, {
    leadId: lead.id,
    kind: 'quotation_created',
    note: `${quotationNumber(created.id)} drafted (${priced.lines.length} line${priced.lines.length === 1 ? '' : 's'})`,
    actorId: actor.id,
  });
  await audit(
    tx,
    actor.id,
    'sales.quotation_created',
    `sales_quotation:${created.id}/lead:${lead.id}`,
    `${origin}; ${priced.lines.length} lines, total ${parts.currency} ${priced.total}`,
  );
  return created.id;
}

export async function createQuotation(
  token: string | undefined,
  input: QuotationInput & { leadId: unknown },
): Promise<{ id: number }> {
  const leadId = positiveId(input.leadId, 'lead');
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'sales.manage');
    const lead = await lockLead(tx, leadId);
    if (lead.stage === 'lost') throw new InputError('Reopen this lead before quoting it.');
    const parts = await resolveQuotationLines(tx, parseQuotationMeta(input, lead.currency), 'reject');
    return { id: await insertQuotation(tx, lead, actor, parts, 'Draft created') };
  });
}

export async function updateQuotationDraft(
  token: string | undefined,
  input: QuotationInput & { quotationId: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const id = positiveId(input.quotationId, 'quotation');
  const version = expectedVersion(input.expectedVersion);
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'sales.manage');
    const [current] = await tx.query(
      tx.raw.sql`
        SELECT status, version, "createdById", "leadId", currency::text AS currency
        FROM "SalesQuotation" WHERE id = ${id}::int4 FOR UPDATE
      `
        .returnsRow({
          status: 'pg/text@1',
          version: 'pg/int4@1',
          createdById: 'pg/int4@1',
          leadId: 'pg/int4@1',
          currency: 'pg/text@1',
        })
        .build(),
    );
    if (!current) throw new InputError('Quotation not found.');
    if (current.status !== 'draft') throw new InputError('Only draft quotations can be edited.');
    if (current.createdById !== actor.id) {
      throw new InputError('Only the person who created a draft can edit it. Copy it to start your own.');
    }
    if (current.version !== version) throw new InputError('This draft was changed elsewhere. Reload and try again.');
    const parts = await resolveQuotationLines(tx, parseQuotationMeta(input, current.currency), 'reject');
    const { priced } = parts;
    await tx.execute(
      tx.raw.sql`
        UPDATE "SalesQuotation" SET currency = ${parts.currency}::char(3), "validUntil" = ${parts.validUntil}::date,
          terms = NULLIF(${parts.terms ?? ''}, ''), subtotal = ${priced.subtotal}::numeric(18,2),
          "discountTotal" = ${priced.discountTotal}::numeric(18,2), total = ${priced.total}::numeric(18,2),
          "discountBps" = ${priced.discountBps}::int4, "requiresApproval" = ${priced.requiresApproval}::boolean,
          "updatedAt" = now(), version = version + 1
        WHERE id = ${id}::int4
      `
        .affectedCount()
        .build(),
    );
    await replaceLines(tx, id, priced, parts.costs);
    await audit(
      tx,
      actor.id,
      'sales.quotation_updated',
      `sales_quotation:${id}/lead:${current.leadId}`,
      `Draft saved; ${priced.lines.length} lines, total ${parts.currency} ${priced.total}`,
    );
    return { id };
  });
}

export async function copyQuotation(
  token: string | undefined,
  input: { quotationId: unknown },
): Promise<{ id: number }> {
  const sourceId = positiveId(input.quotationId, 'quotation');
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'sales.manage');
    const [source] = await tx.query(
      tx.raw.sql`
        SELECT "leadId", currency::text AS currency, terms FROM "SalesQuotation" WHERE id = ${sourceId}::int4
      `
        .returnsRow({ leadId: 'pg/int4@1', currency: 'pg/text@1', terms: 'pg/text@1' })
        .build(),
    );
    if (!source) throw new InputError('Quotation not found.');
    const lead = await lockLead(tx, source.leadId);
    if (lead.stage === 'lost') throw new InputError('Reopen this lead before quoting it.');
    const lines = await quotationLines(tx, sourceId);
    // Re-priced from the copied lines, so the copy can never carry stale totals.
    const parts = await resolveQuotationLines(
      tx,
      parseQuotationMeta(
        {
          currency: source.currency,
          validUntil: addCalendarDays(colomboToday(), DEFAULT_VALIDITY_DAYS),
          terms: source.terms,
          lines,
        },
        source.currency,
      ),
      'unlink',
    );
    return { id: await insertQuotation(tx, lead, actor, parts, `Copied from ${quotationNumber(sourceId)}`) };
  });
}

const NOTE_REQUIRED: readonly QuotationAction[] = ['return', 'reject', 'cancel'];
const DEFAULT_NOTES: Record<QuotationAction, string> = {
  submit: 'Submitted',
  approve: 'Discount approved',
  return: 'Returned to draft',
  accept: 'Customer accepted',
  reject: 'Customer rejected',
  expire: 'Validity period passed',
  cancel: 'Cancelled',
};
const ACTION_AUDIT: Record<QuotationAction, string> = {
  submit: 'submitted',
  approve: 'approved',
  return: 'returned',
  accept: 'accepted',
  reject: 'rejected',
  expire: 'expired',
  cancel: 'cancelled',
};

export function parseQuotationAction(value: unknown): QuotationAction {
  if (typeof value === 'string' && (QUOTATION_ACTIONS as readonly string[]).includes(value)) {
    return value as QuotationAction;
  }
  throw new InputError('Unknown quotation action.');
}

/**
 * Applies one named transition to a quotation. The row is locked, the optimistic version
 * is checked and the new status comes only from QUOTATION_TRANSITIONS, so a button can
 * never skip the state machine. Discount approval needs sales.approve and must come from
 * someone other than the quotation's creator (also enforced by a CHECK constraint).
 */
export async function transitionQuotation(
  token: string | undefined,
  input: { quotationId: unknown; action: unknown; note?: unknown; expectedVersion: unknown },
): Promise<{ id: number; status: QuotationStatus }> {
  const id = positiveId(input.quotationId, 'quotation');
  const action = parseQuotationAction(input.action);
  const version = expectedVersion(input.expectedVersion);
  const today = colomboToday();

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'sales.read');
    const [current] = await tx.query(
      tx.raw.sql`
        SELECT status, version, "createdById", "leadId", "requiresApproval", "validUntil"::text AS "validUntil"
        FROM "SalesQuotation" WHERE id = ${id}::int4 FOR UPDATE
      `
        .returnsRow({
          status: 'pg/text@1',
          version: 'pg/int4@1',
          createdById: 'pg/int4@1',
          leadId: 'pg/int4@1',
          requiresApproval: 'pg/bool@1',
          validUntil: 'pg/text@1',
        })
        .build(),
    );
    if (!current) throw new InputError('Quotation not found.');
    if (current.version !== version) {
      throw new InputError('This quotation was changed by someone else. Reload and try again.');
    }
    const from = current.status as QuotationStatus;
    let to = QUOTATION_TRANSITIONS[action][from];
    if (!to) throw new InputError(`A ${from.replaceAll('_', ' ')} quotation cannot be ${ACTION_AUDIT[action]}.`);

    if (action === 'approve') {
      requirePermission(actor, 'sales.approve');
      if (current.createdById === actor.id) {
        throw new InputError('A different person must approve this discount; you created the quotation.');
      }
    } else if (action === 'return') {
      if (!(actor.permissions.includes('sales.approve') || (actor.id === current.createdById && actor.permissions.includes('sales.manage')))) {
        throw new InputError('Only an approver or the quotation\'s creator can return it to draft.');
      }
    } else {
      requirePermission(actor, 'sales.manage');
    }

    if (action === 'submit') {
      if (current.validUntil < today) throw new InputError('The valid-until date has passed. Edit the draft first.');
      await assertQuoteConsistent(tx, id);
      to = current.requiresApproval ? 'pending_approval' : 'sent';
    }
    if (action === 'accept' && current.validUntil < today) {
      throw new InputError('This quotation has passed its valid-until date. Mark it expired and copy it to quote again.');
    }
    if (action === 'expire' && current.validUntil >= today) {
      throw new InputError('This quotation is still within its valid-until date.');
    }

    const note = NOTE_REQUIRED.includes(action)
      ? requiredNote(input.note, 'reason')
      : typeof input.note === 'string' && input.note.trim()
        ? requiredNote(input.note, 'note', 1)
        : action === 'submit'
          ? to === 'pending_approval'
            ? 'Submitted for discount approval'
            : 'Issued to customer'
          : DEFAULT_NOTES[action];

    const toSent = to === 'sent';
    const isDecision = action === 'accept' || action === 'reject' || action === 'expire' || action === 'cancel';
    await tx.execute(
      tx.raw.sql`
        UPDATE "SalesQuotation"
        SET status = ${to}, version = version + 1, "updatedAt" = now(),
          "sentAt" = CASE WHEN ${toSent}::boolean THEN now() ELSE "sentAt" END,
          "decidedAt" = CASE WHEN ${isDecision}::boolean THEN now() ELSE "decidedAt" END,
          "approvedById" = CASE WHEN ${action === 'approve'}::boolean THEN ${actor.id}::int4 ELSE "approvedById" END,
          "approvedAt" = CASE WHEN ${action === 'approve'}::boolean THEN now() ELSE "approvedAt" END
        WHERE id = ${id}::int4
      `
        .affectedCount()
        .build(),
    );
    await tx.execute(
      tx.raw.sql`
        INSERT INTO "SalesQuotationEvent" ("quotationId", "fromStatus", "toStatus", note, "actorId")
        VALUES (${id}::int4, ${from}, ${to}, ${note}, ${actor.id}::int4)
      `
        .affectedCount()
        .build(),
    );
    await addLeadEvent(tx, {
      leadId: current.leadId,
      kind: 'note',
      note: `${quotationNumber(id)} ${to === 'sent' ? 'issued' : to.replaceAll('_', ' ')}`,
      actorId: actor.id,
    });
    await touchLead(tx, current.leadId, false);
    await audit(
      tx,
      actor.id,
      `sales.quotation_${ACTION_AUDIT[action]}`,
      `sales_quotation:${id}/lead:${current.leadId}`,
      `${from} -> ${to}: ${note}`.slice(0, 400),
    );
    return { id, status: to };
  });
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

/**
 * Confirms an order from an accepted quotation. Prices, discounts, terms and the
 * customer's details are copied onto the order, so later edits to the lead can never
 * change what was agreed. SalesOrder.quotationId is UNIQUE and the quotation row is
 * locked, so repeating the request returns the existing order instead of creating
 * a second one.
 */
export async function createOrderFromQuotation(
  token: string | undefined,
  input: { quotationId: unknown },
): Promise<{ id: number; created: boolean }> {
  const quotationId = positiveId(input.quotationId, 'quotation');
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'sales.manage');
    const [quotation] = await tx.query(
      tx.raw.sql`
        SELECT status, "leadId" FROM "SalesQuotation" WHERE id = ${quotationId}::int4 FOR UPDATE
      `
        .returnsRow({ status: 'pg/text@1', leadId: 'pg/int4@1' })
        .build(),
    );
    if (!quotation) throw new InputError('Quotation not found.');
    const [existing] = await tx.query(
      tx.raw.sql`SELECT id FROM "SalesOrder" WHERE "quotationId" = ${quotationId}::int4`
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    if (existing) return { id: existing.id, created: false };
    if (quotation.status !== 'accepted') {
      throw new InputError('Only an accepted quotation can become an order.');
    }
    const lead = await lockLead(tx, quotation.leadId);
    if (lead.stage === 'lost') throw new InputError('Reopen this lead before confirming an order.');
    await assertQuoteConsistent(tx, quotationId);

    const [order] = await tx.query(
      tx.raw.sql`
        INSERT INTO "SalesOrder" ("quotationId", "leadId", currency, subtotal, "discountTotal", total,
          "businessName", "contactName", phone, email, terms, "createdById")
        SELECT q.id, q."leadId", q.currency, q.subtotal, q."discountTotal", q.total,
          l."businessName", l."contactName", l.phone, l.email, q.terms, ${actor.id}::int4
        FROM "SalesQuotation" q JOIN "SalesLead" l ON l.id = q."leadId"
        WHERE q.id = ${quotationId}::int4
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    await tx.execute(
      tx.raw.sql`
        INSERT INTO "SalesOrderLine" ("orderId", position, kind, description, quantity, "unitPrice", discount, "lineTotal",
          "productId", sku, "unitCost")
        SELECT ${order.id}::int4, position, kind, description, quantity, "unitPrice", discount, "lineTotal",
          "productId", sku, "unitCost"
        FROM "SalesQuotationLine" WHERE "quotationId" = ${quotationId}::int4
      `
        .affectedCount()
        .build(),
    );

    if (lead.stage !== 'won') {
      await tx.execute(
        tx.raw.sql`
          UPDATE "SalesLead" SET stage = 'won', "nextFollowUpOn" = NULL, "updatedAt" = now(), version = version + 1
          WHERE id = ${lead.id}::int4
        `
          .affectedCount()
          .build(),
      );
      await addLeadEvent(tx, {
        leadId: lead.id,
        kind: 'stage_changed',
        note: 'Order confirmed',
        actorId: actor.id,
        fromStage: lead.stage,
        toStage: 'won',
      });
    } else {
      await touchLead(tx, lead.id, false);
    }
    await addLeadEvent(tx, {
      leadId: lead.id,
      kind: 'order_created',
      note: `${orderNumber(order.id)} confirmed from ${quotationNumber(quotationId)}`,
      actorId: actor.id,
    });
    await audit(
      tx,
      actor.id,
      'sales.order_created',
      `sales_order:${order.id}/quotation:${quotationId}`,
      `Confirmed ${orderNumber(order.id)} for ${leadNumber(lead.id)}`,
    );
    return { id: order.id, created: true };
  });
}

export async function cancelOrder(
  token: string | undefined,
  input: { orderId: unknown; reason: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const id = positiveId(input.orderId, 'order');
  const version = expectedVersion(input.expectedVersion);
  const reason = requiredNote(input.reason, 'cancellation reason');
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'sales.manage');
    const [order] = await tx.query(
      tx.raw.sql`SELECT status, version, "leadId" FROM "SalesOrder" WHERE id = ${id}::int4 FOR UPDATE`
        .returnsRow({ status: 'pg/text@1', version: 'pg/int4@1', leadId: 'pg/int4@1' })
        .build(),
    );
    if (!order) throw new InputError('Order not found.');
    if (order.version !== version) throw new InputError('This order was changed by someone else. Reload and try again.');
    if (order.status !== 'confirmed') throw new InputError('Only a confirmed order can be cancelled.');
    // Issuing an invoice locks this same order row, so the check cannot race with it.
    const [invoice] = await tx.query(
      tx.raw.sql`SELECT id FROM "FinanceInvoice" WHERE "orderId" = ${id}::int4 AND status = 'issued'`
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    if (invoice) throw new InputError('Void this order’s invoice before cancelling the order.');
    const [activeRes] = await tx.query(
      tx.raw.sql`
        SELECT id FROM "InventoryReservation"
        WHERE "orderId" = ${id}::int4 AND status IN ('reserved', 'fulfilled')
        LIMIT 1
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    if (activeRes) {
      throw new InputError('Release this order’s stock reservations before cancelling the order.');
    }
    await tx.execute(
      tx.raw.sql`
        UPDATE "SalesOrder" SET status = 'cancelled', "cancelledById" = ${actor.id}::int4, "cancelledAt" = now(),
          "cancelReason" = ${reason}, version = version + 1
        WHERE id = ${id}::int4
      `
        .affectedCount()
        .build(),
    );
    await addLeadEvent(tx, { leadId: order.leadId, kind: 'note', note: `${orderNumber(id)} cancelled: ${reason}`, actorId: actor.id });
    await touchLead(tx, order.leadId, false);
    await audit(tx, actor.id, 'sales.order_cancelled', `sales_order:${id}`, reason);
    return { id };
  });
}
