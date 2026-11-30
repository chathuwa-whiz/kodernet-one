import 'server-only';
import { colomboToday } from '@/lib/format';
import { centsToDecimal, isCurrencyCode, normalizeCurrency } from '@/lib/money';
import { field, InputError } from '@/modules/identity/policy';
import { audit, authorize, type Tx } from '@/modules/identity/store';
import {
  calendarDate,
  expectedVersion,
  isUniqueViolation,
  optionalParagraph,
  optionalText,
  positiveId,
  requiredNote,
} from '@/modules/sales/shared';
import { db } from '@/prisma/db';
import {
  INVENTORY_PAGE_SIZE,
  INVENTORY_TABS,
  MAX_INVENTORY_PAGE,
  MAX_PO_LINES,
  MOVEMENT_KINDS,
  PO_STATUSES,
  RESERVATION_STATUSES,
  SERIAL_STATUSES,
  SUPPLIER_CODE_PATTERN,
  SUPPLIER_STATUSES,
  availableQty,
  computePoLineTotal,
  isLowStock,
  parseSerialList,
  poNumber,
  reservationNumber,
  supplierNumber,
  type InventoryDeviceOption,
  type InventoryMovementRow,
  type InventoryOrderOption,
  type InventoryProductOption,
  type InventoryReservationRow,
  type InventorySerialRow,
  type InventoryStockRow,
  type InventorySupplierOption,
  type InventorySupplierRow,
  type InventoryTab,
  type InventoryWorkspaceView,
  type MovementKind,
  type OrderInventorySummary,
  type PurchaseOrderDetailView,
  type PurchaseOrderLineRecord,
  type PurchaseOrderRow,
  type PurchaseOrderStatus,
  type ReservationStatus,
  type SerialStatus,
  type SupplierStatus,
} from './types';

export type { OrderInventorySummary } from './types';

const PHONE_PATTERN = /^[0-9+()\-\s]{6,20}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function likePattern(query: string) {
  return `%${query.replace(/[\\%_]/g, '\\$&')}%`;
}

function parseTab(value: unknown): InventoryTab {
  if (typeof value === 'string' && (INVENTORY_TABS as readonly string[]).includes(value)) {
    return value as InventoryTab;
  }
  return 'stock';
}

function parsePositiveQty(value: unknown, label = 'quantity'): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1 || n > 100000) {
    throw new InputError(`Enter a valid ${label} (1 to 100,000).`);
  }
  return n;
}

function computePoLineLineTotalSafe(quantity: number, unitCostInput: unknown) {
  const text = typeof unitCostInput === 'number' ? String(unitCostInput) : typeof unitCostInput === 'string' ? unitCostInput : '';
  const math = computePoLineTotal(quantity, text);
  if (!math.ok) throw new InputError(math.reason);
  return math;
}

function parseNonNegInt(value: unknown, max: number, label: string): number {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^\d{1,6}$/.test(text)) {
    throw new InputError(`Enter a whole number (0 to ${max}) for ${label}.`);
  }
  const n = Number(text);
  if (n < 0 || n > max) {
    throw new InputError(`Enter a whole number (0 to ${max}) for ${label}.`);
  }
  return n;
}

function parseOptionalLeadDays(value: unknown): number | null {
  if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) {
    return null;
  }
  return parseNonNegInt(value, 365, 'lead time days');
}

function parseBooleanFlag(value: unknown): boolean {
  return value === true || value === 'true' || value === 'on' || value === '1';
}

function parseSupplierCode(value: unknown): string {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!SUPPLIER_CODE_PATTERN.test(code)) {
    throw new InputError(
      'Supplier codes use 2–40 letters, digits, dots, hyphens or underscores, e.g. CEYLON-POS.',
    );
  }
  return code;
}

function parseSupplierStatus(value: unknown): SupplierStatus {
  if (typeof value === 'string' && (SUPPLIER_STATUSES as readonly string[]).includes(value)) {
    return value as SupplierStatus;
  }
  throw new InputError('Unknown supplier status.');
}

function parseOptionalMachineId(value: unknown): string | null {
  return optionalText(value, 'POS device machine ID', 200);
}

function parseOptionalOrderLineId(value: unknown): number | null {
  if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) {
    return null;
  }
  return positiveId(value, 'order line');
}

function requireSerialBatch(raw: unknown, expectedCount: number): string[] {
  const parsed = parseSerialList(raw);
  if (!parsed.ok) throw new InputError(parsed.reason);
  if (parsed.serials.length !== expectedCount) {
    throw new InputError(
      `Enter exact serial numbers for all ${expectedCount} serialized unit(s) (received ${parsed.serials.length}).`,
    );
  }
  return parsed.serials;
}

async function lockStockOrCreate(
  tx: Pick<Tx, 'query' | 'raw'>,
  productId: number,
  options: { requiresSerialOnCreate?: boolean } = {},
) {
  const [prod] = await tx.query(
    tx.raw.sql`
      SELECT id, sku::text AS sku, name, "isBundle", status
      FROM "Product" WHERE id = ${productId}::int4
    `
      .returnsRow({
        id: 'pg/int4@1',
        sku: 'pg/text@1',
        name: 'pg/text@1',
        isBundle: 'pg/bool@1',
        status: 'pg/text@1',
      })
      .build(),
  );
  if (!prod) throw new InputError('Product not found.');
  if (prod.isBundle) throw new InputError('Bundle products cannot be stocked directly; track their component SKUs.');

  await tx.query(
    tx.raw.sql`
      INSERT INTO "InventoryStock" ("productId", "requiresSerial", "onHandQty", "reservedQty", "reorderLevel")
      VALUES (${productId}::int4, ${Boolean(options.requiresSerialOnCreate)}::boolean, 0, 0, 0)
      ON CONFLICT ("productId") DO NOTHING
      RETURNING id
    `
      .returnsRow({ id: 'pg/int4@1' })
      .build(),
  );

  const [stock] = await tx.query(
    tx.raw.sql`
      SELECT id, "productId", "requiresSerial", "onHandQty", "reservedQty", "reorderLevel", version
      FROM "InventoryStock"
      WHERE "productId" = ${productId}::int4
      FOR UPDATE
    `
      .returnsRow({
        id: 'pg/int4@1',
        productId: 'pg/int4@1',
        requiresSerial: 'pg/bool@1',
        onHandQty: 'pg/int4@1',
        reservedQty: 'pg/int4@1',
        reorderLevel: 'pg/int4@1',
        version: 'pg/int4@1',
      })
      .build(),
  );
  if (!stock) throw new InputError('Stock row not found.');
  return { product: prod, stock };
}

async function appendMovement(
  tx: Pick<Tx, 'execute' | 'raw'>,
  entry: {
    productId: number;
    kind: MovementKind;
    onHandDelta: number;
    reservedDelta: number;
    onHandAfter: number;
    reservedAfter: number;
    purchaseOrderId?: number | null;
    reservationId?: number | null;
    serialNumber?: string | null;
    note: string;
    actorId: number;
  },
) {
  await tx.execute(
    tx.raw.sql`
      INSERT INTO "InventoryMovement" (
        "productId", kind, "onHandDelta", "reservedDelta", "onHandAfter", "reservedAfter",
        "purchaseOrderId", "reservationId", "serialNumber", note, "actorId"
      )
      VALUES (
        ${entry.productId}::int4, ${entry.kind}, ${entry.onHandDelta}::int4, ${entry.reservedDelta}::int4,
        ${entry.onHandAfter}::int4, ${entry.reservedAfter}::int4,
        NULLIF(${entry.purchaseOrderId ?? 0}::int4, 0),
        NULLIF(${entry.reservationId ?? 0}::int4, 0),
        NULLIF(${entry.serialNumber ?? ''}, ''),
        ${entry.note}, ${entry.actorId}::int4
      )
    `
      .affectedCount()
      .build(),
  );
}

async function lockPurchaseOrder(tx: Pick<Tx, 'query' | 'raw'>, id: number) {
  const [po] = await tx.query(
    tx.raw.sql`
      SELECT id, "supplierId", status, currency::text AS currency, version
      FROM "InventoryPurchaseOrder"
      WHERE id = ${id}::int4
      FOR UPDATE
    `
      .returnsRow({
        id: 'pg/int4@1',
        supplierId: 'pg/int4@1',
        status: 'pg/text@1',
        currency: 'pg/text@1',
        version: 'pg/int4@1',
      })
      .build(),
  );
  if (!po) throw new InputError('Purchase order not found.');
  return { ...po, status: po.status as PurchaseOrderStatus };
}

async function lockReservation(tx: Pick<Tx, 'query' | 'raw'>, id: number) {
  const [res] = await tx.query(
    tx.raw.sql`
      SELECT id, "orderId", "orderLineId", "productId", quantity, status, version
      FROM "InventoryReservation"
      WHERE id = ${id}::int4
      FOR UPDATE
    `
      .returnsRow({
        id: 'pg/int4@1',
        orderId: 'pg/int4@1',
        orderLineId: 'pg/int4@1',
        productId: 'pg/int4@1',
        quantity: 'pg/int4@1',
        status: 'pg/text@1',
        version: 'pg/int4@1',
      })
      .build(),
  );
  if (!res) throw new InputError('Reservation not found.');
  return { ...res, status: res.status as ReservationStatus };
}

async function lockSerialsByNumber(
  tx: Pick<Tx, 'query' | 'raw'>,
  serials: string[],
  expectedProductId: number,
  allowedStatuses: readonly SerialStatus[],
  expectedReservationId?: number,
) {
  const sorted = [...serials].sort();
  const locked: { id: number; serialNumber: string; status: SerialStatus; reservationId: number | null; machineId: string | null }[] = [];

  for (const serialNumber of sorted) {
    const [unit] = await tx.query(
      tx.raw.sql`
        SELECT id, "productId", "serialNumber"::text AS "serialNumber", status, "reservationId", "machineId"
        FROM "InventorySerialUnit"
        WHERE "serialNumber" = ${serialNumber}
        FOR UPDATE
      `
        .returnsRow({
          id: 'pg/int4@1',
          productId: 'pg/int4@1',
          serialNumber: 'pg/text@1',
          status: 'pg/text@1',
          reservationId: 'pg/int4@1',
          machineId: 'pg/text@1',
        })
        .build(),
    );
    if (!unit) throw new InputError(`Serial unit "${serialNumber}" not found in warehouse.`);
    if (unit.productId !== expectedProductId) {
      throw new InputError(`Serial unit "${serialNumber}" belongs to a different product.`);
    }
    const status = unit.status as SerialStatus;
    if (!allowedStatuses.includes(status)) {
      throw new InputError(
        `Serial unit "${serialNumber}" is currently ${status.replace('_', ' ')} and cannot be assigned.`,
      );
    }
    if (expectedReservationId !== undefined && unit.reservationId !== null && unit.reservationId !== expectedReservationId) {
      throw new InputError(
        `Serial unit "${serialNumber}" is already allocated to ${reservationNumber(unit.reservationId)}.`,
      );
    }
    locked.push({
      id: unit.id,
      serialNumber: unit.serialNumber,
      status,
      reservationId: unit.reservationId,
      machineId: unit.machineId,
    });
  }
  return locked;
}

async function recalculatePoSubtotal(tx: Pick<Tx, 'execute' | 'raw'>, purchaseOrderId: number) {
  await tx.execute(
    tx.raw.sql`
      UPDATE "InventoryPurchaseOrder"
      SET subtotal = COALESCE((
        SELECT SUM("lineTotal") FROM "InventoryPurchaseOrderLine" WHERE "purchaseOrderId" = ${purchaseOrderId}::int4
      ), 0),
      "updatedAt" = now(),
      version = version + 1
      WHERE id = ${purchaseOrderId}::int4
    `
      .affectedCount()
      .build(),
  );
}

async function queryReservationsForOrder(
  tx: Pick<Tx, 'query' | 'raw'>,
  opts: { orderId?: number; status?: string; q?: string; hasStatus?: boolean; hasQ?: boolean; pattern?: string; limit: number; offset?: number },
): Promise<InventoryReservationRow[]> {
  const rows = await tx.query(
    tx.raw.sql`
      SELECT r.id, r."orderId", o."businessName" AS "orderBusinessName", r."orderLineId",
        r."productId", p.sku::text AS sku, p.name AS "productName",
        COALESCE(s."requiresSerial", false) AS "requiresSerial",
        r.quantity, r.status, r.notes,
        COALESCE(u.name, u.email) AS "reservedByName",
        r."createdAt", r."fulfilledAt", r."releasedAt", r."releaseReason", r.version
      FROM "InventoryReservation" r
      JOIN "SalesOrder" o ON o.id = r."orderId"
      JOIN "Product" p ON p.id = r."productId"
      LEFT JOIN "InventoryStock" s ON s."productId" = r."productId"
      LEFT JOIN "User" u ON u.id = r."reservedById"
      WHERE (${opts.orderId ?? 0}::int4 = 0 OR r."orderId" = ${opts.orderId ?? 0}::int4)
        AND (NOT ${Boolean(opts.hasStatus)}::boolean OR r.status = ${opts.hasStatus ? (opts.status ?? '') : ''})
        AND (
          NOT ${Boolean(opts.hasQ)}::boolean
          OR o."businessName" ILIKE ${opts.pattern ?? '%'}
          OR p.sku ILIKE ${opts.pattern ?? '%'}
          OR p.name ILIKE ${opts.pattern ?? '%'}
        )
      ORDER BY
        CASE WHEN r.status = 'reserved' THEN 0 ELSE 1 END,
        r.id DESC
      LIMIT ${opts.limit}::int4 OFFSET ${opts.offset ?? 0}::int4
    `
      .returnsRow({
        id: 'pg/int4@1',
        orderId: 'pg/int4@1',
        orderBusinessName: 'pg/text@1',
        orderLineId: 'pg/int4@1',
        productId: 'pg/int4@1',
        sku: 'pg/text@1',
        productName: 'pg/text@1',
        requiresSerial: 'pg/bool@1',
        quantity: 'pg/int4@1',
        status: 'pg/text@1',
        notes: 'pg/text@1',
        reservedByName: 'pg/text@1',
        createdAt: 'pg/timestamptz-date@1',
        fulfilledAt: 'pg/timestamptz-date@1',
        releasedAt: 'pg/timestamptz-date@1',
        releaseReason: 'pg/text@1',
        version: 'pg/int4@1',
      })
      .build(),
  );

  const serialMap = new Map<number, string[]>();
  if (rows.length > 0) {
    const minId = Math.min(...rows.map((r) => r.id));
    const maxId = Math.max(...rows.map((r) => r.id));
    const serialRows = await tx.query(
      tx.raw.sql`
        SELECT "reservationId", "serialNumber"::text AS "serialNumber"
        FROM "InventorySerialUnit"
        WHERE "reservationId" BETWEEN ${minId}::int4 AND ${maxId}::int4
        ORDER BY "serialNumber" ASC
      `
        .returnsRow({ reservationId: 'pg/int4@1', serialNumber: 'pg/text@1' })
        .build(),
    );
    const wanted = new Set(rows.map((r) => r.id));
    for (const s of serialRows) {
      if (s.reservationId !== null && wanted.has(s.reservationId)) {
        const list = serialMap.get(s.reservationId) ?? [];
        list.push(s.serialNumber);
        serialMap.set(s.reservationId, list);
      }
    }
  }

  return rows.map((r) => ({
    id: r.id,
    orderId: r.orderId,
    orderBusinessName: r.orderBusinessName,
    orderLineId: r.orderLineId,
    productId: r.productId,
    sku: r.sku,
    productName: r.productName,
    requiresSerial: r.requiresSerial,
    quantity: r.quantity,
    status: r.status as ReservationStatus,
    assignedSerials: serialMap.get(r.id) ?? [],
    notes: r.notes,
    reservedByName: r.reservedByName,
    createdAt: r.createdAt.toISOString(),
    fulfilledAt: r.fulfilledAt ? r.fulfilledAt.toISOString() : null,
    releasedAt: r.releasedAt ? r.releasedAt.toISOString() : null,
    releaseReason: r.releaseReason,
    version: r.version,
  }));
}

export async function orderInventorySummary(
  tx: Pick<Tx, 'query' | 'raw'>,
  orderId: number,
): Promise<OrderInventorySummary> {
  const reservations = await queryReservationsForOrder(tx, { orderId, limit: 50 });
  return { reservations };
}

// ---------------------------------------------------------------------------
// Workspace & Detail Queries
// ---------------------------------------------------------------------------

export async function getInventoryWorkspace(
  token: string | undefined,
  filters: { tab?: unknown; status?: unknown; q?: unknown; page?: unknown } = {},
): Promise<InventoryWorkspaceView> {
  const tab = parseTab(filters.tab);
  const statusRaw = typeof filters.status === 'string' ? filters.status : 'all';
  const q = typeof filters.q === 'string' ? filters.q.trim().slice(0, 60) : '';
  const hasQ = q.length > 0;
  const pattern = likePattern(q);
  const pageNumber = Number(filters.page);
  const requestedPage =
    Number.isSafeInteger(pageNumber) && pageNumber >= 1 ? Math.min(pageNumber, MAX_INVENTORY_PAGE) : 1;
  const today = colomboToday();

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'inventory.read');
    const canManage = actor.permissions.includes('inventory.manage');

    const [summary] = await tx.query(
      tx.raw.sql`
        SELECT
          (SELECT COUNT(*)::int FROM "InventoryStock") AS "skuCount",
          (SELECT COALESCE(SUM("onHandQty"), 0)::int FROM "InventoryStock") AS "onHandTotal",
          (SELECT COALESCE(SUM("reservedQty"), 0)::int FROM "InventoryStock") AS "reservedTotal",
          (SELECT COUNT(*)::int FROM "InventoryStock"
           WHERE "reorderLevel" > 0 AND ("onHandQty" - "reservedQty") <= "reorderLevel") AS "lowStockCount",
          (SELECT COUNT(*)::int FROM "InventoryPurchaseOrder"
           WHERE status IN ('draft', 'ordered', 'partially_received')) AS "openPoCount",
          (SELECT COUNT(*)::int FROM "InventoryReservation" WHERE status = 'reserved') AS "activeReservationCount",
          (SELECT COUNT(*)::int FROM "InventorySerialUnit" WHERE status = 'in_stock') AS "serialInStockCount"
      `
        .returnsRow({
          skuCount: 'pg/int4@1',
          onHandTotal: 'pg/int4@1',
          reservedTotal: 'pg/int4@1',
          lowStockCount: 'pg/int4@1',
          openPoCount: 'pg/int4@1',
          activeReservationCount: 'pg/int4@1',
          serialInStockCount: 'pg/int4@1',
        })
        .build(),
    );

    let status = 'all';
    let matching = 0;
    let page = 1;
    let pageCount = 1;
    let stock: InventoryStockRow[] = [];
    let purchaseOrders: PurchaseOrderRow[] = [];
    let reservations: InventoryReservationRow[] = [];
    let serials: InventorySerialRow[] = [];
    let suppliers: InventorySupplierRow[] = [];
    let movements: InventoryMovementRow[] = [];

    if (tab === 'stock') {
      status = ['low', 'serialized', 'available'].includes(statusRaw) ? statusRaw : 'all';
      [{ matching }] = await tx.query(
        tx.raw.sql`
          SELECT COUNT(*)::int AS matching
          FROM "InventoryStock" s
          JOIN "Product" p ON p.id = s."productId"
          WHERE (${status !== 'low'}::boolean OR (s."reorderLevel" > 0 AND (s."onHandQty" - s."reservedQty") <= s."reorderLevel"))
            AND (${status !== 'serialized'}::boolean OR s."requiresSerial")
            AND (${status !== 'available'}::boolean OR (s."onHandQty" - s."reservedQty") > 0)
            AND (NOT ${hasQ}::boolean OR p.sku ILIKE ${pattern} OR p.name ILIKE ${pattern})
        `
          .returnsRow({ matching: 'pg/int4@1' })
          .build(),
      );
      pageCount = Math.max(1, Math.ceil(matching / INVENTORY_PAGE_SIZE));
      page = Math.min(requestedPage, pageCount);
      const offset = (page - 1) * INVENTORY_PAGE_SIZE;

      const rows = await tx.query(
        tx.raw.sql`
          SELECT s."productId", p.sku::text AS sku, p.name AS "productName", p.kind, p.status AS "productStatus",
            s."requiresSerial", s."onHandQty", s."reservedQty", s."reorderLevel", s.version, s."updatedAt",
            (SELECT COUNT(*)::int FROM "InventorySerialUnit" u
             WHERE u."productId" = s."productId" AND u.status = 'in_stock') AS "inStockSerialCount"
          FROM "InventoryStock" s
          JOIN "Product" p ON p.id = s."productId"
          WHERE (${status !== 'low'}::boolean OR (s."reorderLevel" > 0 AND (s."onHandQty" - s."reservedQty") <= s."reorderLevel"))
            AND (${status !== 'serialized'}::boolean OR s."requiresSerial")
            AND (${status !== 'available'}::boolean OR (s."onHandQty" - s."reservedQty") > 0)
            AND (NOT ${hasQ}::boolean OR p.sku ILIKE ${pattern} OR p.name ILIKE ${pattern})
          ORDER BY (s."reorderLevel" > 0 AND (s."onHandQty" - s."reservedQty") <= s."reorderLevel") DESC,
            p.sku ASC
          LIMIT ${INVENTORY_PAGE_SIZE}::int4 OFFSET ${offset}::int4
        `
          .returnsRow({
            productId: 'pg/int4@1',
            sku: 'pg/text@1',
            productName: 'pg/text@1',
            kind: 'pg/text@1',
            productStatus: 'pg/text@1',
            requiresSerial: 'pg/bool@1',
            onHandQty: 'pg/int4@1',
            reservedQty: 'pg/int4@1',
            reorderLevel: 'pg/int4@1',
            version: 'pg/int4@1',
            updatedAt: 'pg/timestamptz-date@1',
            inStockSerialCount: 'pg/int4@1',
          })
          .build(),
      );
      stock = rows.map((r) => ({
        ...r,
        availableQty: availableQty(r),
        lowStock: isLowStock(r),
        updatedAt: r.updatedAt.toISOString(),
      }));
    } else if (tab === 'purchase_orders') {
      status = (PO_STATUSES as readonly string[]).includes(statusRaw) ? statusRaw : 'all';
      const hasStatus = status !== 'all';
      [{ matching }] = await tx.query(
        tx.raw.sql`
          SELECT COUNT(*)::int AS matching
          FROM "InventoryPurchaseOrder" po
          JOIN "InventorySupplier" sup ON sup.id = po."supplierId"
          WHERE (NOT ${hasStatus}::boolean OR po.status = ${hasStatus ? status : ''})
            AND (NOT ${hasQ}::boolean OR sup.code ILIKE ${pattern} OR sup.name ILIKE ${pattern} OR COALESCE(po.reference, '') ILIKE ${pattern})
        `
          .returnsRow({ matching: 'pg/int4@1' })
          .build(),
      );
      pageCount = Math.max(1, Math.ceil(matching / INVENTORY_PAGE_SIZE));
      page = Math.min(requestedPage, pageCount);
      const offset = (page - 1) * INVENTORY_PAGE_SIZE;

      const rows = await tx.query(
        tx.raw.sql`
          SELECT po.id, po."supplierId", sup.code::text AS "supplierCode", sup.name AS "supplierName",
            po.status, po.currency::text AS currency, po."expectedOn"::text AS "expectedOn",
            po.reference::text AS reference, po.subtotal::text AS subtotal, po."createdAt", po.version,
            COALESCE(u.name, u.email) AS "createdByName",
            (SELECT COUNT(*)::int FROM "InventoryPurchaseOrderLine" l WHERE l."purchaseOrderId" = po.id) AS "lineCount",
            (SELECT COALESCE(SUM(l."quantityOrdered"), 0)::int FROM "InventoryPurchaseOrderLine" l WHERE l."purchaseOrderId" = po.id) AS "unitsOrdered",
            (SELECT COALESCE(SUM(l."quantityReceived"), 0)::int FROM "InventoryPurchaseOrderLine" l WHERE l."purchaseOrderId" = po.id) AS "unitsReceived"
          FROM "InventoryPurchaseOrder" po
          JOIN "InventorySupplier" sup ON sup.id = po."supplierId"
          LEFT JOIN "User" u ON u.id = po."createdById"
          WHERE (NOT ${hasStatus}::boolean OR po.status = ${hasStatus ? status : ''})
            AND (NOT ${hasQ}::boolean OR sup.code ILIKE ${pattern} OR sup.name ILIKE ${pattern} OR COALESCE(po.reference, '') ILIKE ${pattern})
          ORDER BY
            CASE WHEN po.status IN ('draft', 'ordered', 'partially_received') THEN 0 ELSE 1 END,
            po.id DESC
          LIMIT ${INVENTORY_PAGE_SIZE}::int4 OFFSET ${offset}::int4
        `
          .returnsRow({
            id: 'pg/int4@1',
            supplierId: 'pg/int4@1',
            supplierCode: 'pg/text@1',
            supplierName: 'pg/text@1',
            status: 'pg/text@1',
            currency: 'pg/text@1',
            expectedOn: 'pg/text@1',
            reference: 'pg/text@1',
            subtotal: 'pg/text@1',
            createdAt: 'pg/timestamptz-date@1',
            version: 'pg/int4@1',
            createdByName: 'pg/text@1',
            lineCount: 'pg/int4@1',
            unitsOrdered: 'pg/int4@1',
            unitsReceived: 'pg/int4@1',
          })
          .build(),
      );
      purchaseOrders = rows.map((r) => ({
        ...r,
        status: r.status as PurchaseOrderStatus,
        createdAt: r.createdAt.toISOString(),
      }));
    } else if (tab === 'reservations') {
      status = (RESERVATION_STATUSES as readonly string[]).includes(statusRaw) ? statusRaw : 'all';
      const hasStatus = status !== 'all';
      [{ matching }] = await tx.query(
        tx.raw.sql`
          SELECT COUNT(*)::int AS matching
          FROM "InventoryReservation" r
          JOIN "SalesOrder" o ON o.id = r."orderId"
          JOIN "Product" p ON p.id = r."productId"
          WHERE (NOT ${hasStatus}::boolean OR r.status = ${hasStatus ? status : ''})
            AND (NOT ${hasQ}::boolean OR o."businessName" ILIKE ${pattern} OR p.sku ILIKE ${pattern} OR p.name ILIKE ${pattern})
        `
          .returnsRow({ matching: 'pg/int4@1' })
          .build(),
      );
      pageCount = Math.max(1, Math.ceil(matching / INVENTORY_PAGE_SIZE));
      page = Math.min(requestedPage, pageCount);
      const offset = (page - 1) * INVENTORY_PAGE_SIZE;
      reservations = await queryReservationsForOrder(tx, {
        status,
        hasStatus,
        hasQ,
        pattern,
        limit: INVENTORY_PAGE_SIZE,
        offset,
      });
    } else if (tab === 'serials') {
      status = (SERIAL_STATUSES as readonly string[]).includes(statusRaw) ? statusRaw : 'all';
      const hasStatus = status !== 'all';
      [{ matching }] = await tx.query(
        tx.raw.sql`
          SELECT COUNT(*)::int AS matching
          FROM "InventorySerialUnit" u
          JOIN "Product" p ON p.id = u."productId"
          WHERE (NOT ${hasStatus}::boolean OR u.status = ${hasStatus ? status : ''})
            AND (NOT ${hasQ}::boolean OR u."serialNumber" ILIKE ${pattern} OR p.sku ILIKE ${pattern} OR p.name ILIKE ${pattern} OR COALESCE(u."machineId", '') ILIKE ${pattern})
        `
          .returnsRow({ matching: 'pg/int4@1' })
          .build(),
      );
      pageCount = Math.max(1, Math.ceil(matching / INVENTORY_PAGE_SIZE));
      page = Math.min(requestedPage, pageCount);
      const offset = (page - 1) * INVENTORY_PAGE_SIZE;

      const rows = await tx.query(
        tx.raw.sql`
          SELECT u.id, u."productId", p.sku::text AS sku, p.name AS "productName",
            u."serialNumber"::text AS "serialNumber", u.status,
            pol."purchaseOrderId", u."reservationId", res."orderId",
            u."machineId", d.nickname AS "deviceNickname", d.hostname AS "deviceHostname",
            u.notes, COALESCE(rec.name, rec.email) AS "receivedByName",
            u."receivedAt", u."dispatchedAt", u.version
          FROM "InventorySerialUnit" u
          JOIN "Product" p ON p.id = u."productId"
          LEFT JOIN "InventoryPurchaseOrderLine" pol ON pol.id = u."purchaseOrderLineId"
          LEFT JOIN "InventoryReservation" res ON res.id = u."reservationId"
          LEFT JOIN "PosInstallation" d ON d."machineId" = u."machineId"
          LEFT JOIN "User" rec ON rec.id = u."receivedById"
          WHERE (NOT ${hasStatus}::boolean OR u.status = ${hasStatus ? status : ''})
            AND (NOT ${hasQ}::boolean OR u."serialNumber" ILIKE ${pattern} OR p.sku ILIKE ${pattern} OR p.name ILIKE ${pattern} OR COALESCE(u."machineId", '') ILIKE ${pattern})
          ORDER BY u.id DESC
          LIMIT ${INVENTORY_PAGE_SIZE}::int4 OFFSET ${offset}::int4
        `
          .returnsRow({
            id: 'pg/int4@1',
            productId: 'pg/int4@1',
            sku: 'pg/text@1',
            productName: 'pg/text@1',
            serialNumber: 'pg/text@1',
            status: 'pg/text@1',
            purchaseOrderId: 'pg/int4@1',
            reservationId: 'pg/int4@1',
            orderId: 'pg/int4@1',
            machineId: 'pg/text@1',
            deviceNickname: 'pg/text@1',
            deviceHostname: 'pg/text@1',
            notes: 'pg/text@1',
            receivedByName: 'pg/text@1',
            receivedAt: 'pg/timestamptz-date@1',
            dispatchedAt: 'pg/timestamptz-date@1',
            version: 'pg/int4@1',
          })
          .build(),
      );
      serials = rows.map((u) => ({
        id: u.id,
        productId: u.productId,
        sku: u.sku,
        productName: u.productName,
        serialNumber: u.serialNumber,
        status: u.status as SerialStatus,
        purchaseOrderId: u.purchaseOrderId,
        reservationId: u.reservationId,
        orderId: u.orderId,
        machineId: u.machineId,
        deviceLabel: u.machineId ? (u.deviceNickname ?? u.deviceHostname ?? u.machineId) : null,
        notes: u.notes,
        receivedByName: u.receivedByName,
        receivedAt: u.receivedAt.toISOString(),
        dispatchedAt: u.dispatchedAt ? u.dispatchedAt.toISOString() : null,
        version: u.version,
      }));
    } else if (tab === 'suppliers') {
      status = (SUPPLIER_STATUSES as readonly string[]).includes(statusRaw) ? statusRaw : 'all';
      const hasStatus = status !== 'all';
      [{ matching }] = await tx.query(
        tx.raw.sql`
          SELECT COUNT(*)::int AS matching
          FROM "InventorySupplier" s
          WHERE (NOT ${hasStatus}::boolean OR s.status = ${hasStatus ? status : ''})
            AND (NOT ${hasQ}::boolean OR s.code ILIKE ${pattern} OR s.name ILIKE ${pattern} OR COALESCE(s."contactName", '') ILIKE ${pattern})
        `
          .returnsRow({ matching: 'pg/int4@1' })
          .build(),
      );
      pageCount = Math.max(1, Math.ceil(matching / INVENTORY_PAGE_SIZE));
      page = Math.min(requestedPage, pageCount);
      const offset = (page - 1) * INVENTORY_PAGE_SIZE;

      const rows = await tx.query(
        tx.raw.sql`
          SELECT s.id, s.code::text AS code, s.name, s."contactName", s.phone, s.email, s.address, s.notes,
            s.currency::text AS currency, s."leadTimeDays", s.status, s.version, s."updatedAt",
            (SELECT COUNT(*)::int FROM "InventoryPurchaseOrder" po WHERE po."supplierId" = s.id) AS "poCount"
          FROM "InventorySupplier" s
          WHERE (NOT ${hasStatus}::boolean OR s.status = ${hasStatus ? status : ''})
            AND (NOT ${hasQ}::boolean OR s.code ILIKE ${pattern} OR s.name ILIKE ${pattern} OR COALESCE(s."contactName", '') ILIKE ${pattern})
          ORDER BY (s.status = 'active') DESC, s.name ASC, s.id DESC
          LIMIT ${INVENTORY_PAGE_SIZE}::int4 OFFSET ${offset}::int4
        `
          .returnsRow({
            id: 'pg/int4@1',
            code: 'pg/text@1',
            name: 'pg/text@1',
            contactName: 'pg/text@1',
            phone: 'pg/text@1',
            email: 'pg/text@1',
            address: 'pg/text@1',
            notes: 'pg/text@1',
            currency: 'pg/text@1',
            leadTimeDays: 'pg/int4@1',
            status: 'pg/text@1',
            version: 'pg/int4@1',
            updatedAt: 'pg/timestamptz-date@1',
            poCount: 'pg/int4@1',
          })
          .build(),
      );
      suppliers = rows.map((s) => ({
        ...s,
        status: s.status as SupplierStatus,
        updatedAt: s.updatedAt.toISOString(),
      }));
    } else {
      status = (MOVEMENT_KINDS as readonly string[]).includes(statusRaw) ? statusRaw : 'all';
      const hasStatus = status !== 'all';
      [{ matching }] = await tx.query(
        tx.raw.sql`
          SELECT COUNT(*)::int AS matching
          FROM "InventoryMovement" m
          JOIN "Product" p ON p.id = m."productId"
          WHERE (NOT ${hasStatus}::boolean OR m.kind = ${hasStatus ? status : ''})
            AND (NOT ${hasQ}::boolean OR p.sku ILIKE ${pattern} OR p.name ILIKE ${pattern} OR COALESCE(m."serialNumber", '') ILIKE ${pattern} OR m.note ILIKE ${pattern})
        `
          .returnsRow({ matching: 'pg/int4@1' })
          .build(),
      );
      pageCount = Math.max(1, Math.ceil(matching / INVENTORY_PAGE_SIZE));
      page = Math.min(requestedPage, pageCount);
      const offset = (page - 1) * INVENTORY_PAGE_SIZE;

      const rows = await tx.query(
        tx.raw.sql`
          SELECT m.id, m."productId", p.sku::text AS sku, p.name AS "productName", m.kind,
            m."onHandDelta", m."reservedDelta", m."onHandAfter", m."reservedAfter",
            m."purchaseOrderId", m."reservationId", m."serialNumber"::text AS "serialNumber",
            m.note, COALESCE(a.name, a.email) AS "actorName", m."createdAt"
          FROM "InventoryMovement" m
          JOIN "Product" p ON p.id = m."productId"
          LEFT JOIN "User" a ON a.id = m."actorId"
          WHERE (NOT ${hasStatus}::boolean OR m.kind = ${hasStatus ? status : ''})
            AND (NOT ${hasQ}::boolean OR p.sku ILIKE ${pattern} OR p.name ILIKE ${pattern} OR COALESCE(m."serialNumber", '') ILIKE ${pattern} OR m.note ILIKE ${pattern})
          ORDER BY m.id DESC
          LIMIT ${INVENTORY_PAGE_SIZE}::int4 OFFSET ${offset}::int4
        `
          .returnsRow({
            id: 'pg/int4@1',
            productId: 'pg/int4@1',
            sku: 'pg/text@1',
            productName: 'pg/text@1',
            kind: 'pg/text@1',
            onHandDelta: 'pg/int4@1',
            reservedDelta: 'pg/int4@1',
            onHandAfter: 'pg/int4@1',
            reservedAfter: 'pg/int4@1',
            purchaseOrderId: 'pg/int4@1',
            reservationId: 'pg/int4@1',
            serialNumber: 'pg/text@1',
            note: 'pg/text@1',
            actorName: 'pg/text@1',
            createdAt: 'pg/timestamptz-date@1',
          })
          .build(),
      );
      movements = rows.map((m) => ({
        ...m,
        kind: m.kind as MovementKind,
        createdAt: m.createdAt.toISOString(),
      }));
    }

    let products: InventoryProductOption[] = [];
    let supplierOptions: InventorySupplierOption[] = [];
    let confirmedOrders: InventoryOrderOption[] = [];
    let devices: InventoryDeviceOption[] = [];
    if (canManage) {
      const pRows = await tx.query(
        tx.raw.sql`
          SELECT p.id, p.sku::text AS sku, p.name, p.kind, p.currency::text AS currency,
            (SELECT pp.cost::text FROM "ProductPrice" pp WHERE pp."productId" = p.id ORDER BY pp.id DESC LIMIT 1) AS cost,
            s."requiresSerial",
            COALESCE(s."onHandQty", 0)::int AS "onHandQty",
            GREATEST(0, COALESCE(s."onHandQty", 0) - COALESCE(s."reservedQty", 0))::int AS "availableQty"
          FROM "Product" p
          LEFT JOIN "InventoryStock" s ON s."productId" = p.id
          WHERE NOT p."isBundle" AND p.status = 'active'
          ORDER BY (p.kind = 'hardware') DESC, p.sku ASC
          LIMIT 250
        `
          .returnsRow({
            id: 'pg/int4@1',
            sku: 'pg/text@1',
            name: 'pg/text@1',
            kind: 'pg/text@1',
            currency: 'pg/text@1',
            cost: 'pg/text@1',
            requiresSerial: 'pg/bool@1',
            onHandQty: 'pg/int4@1',
            availableQty: 'pg/int4@1',
          })
          .build(),
      );
      products = pRows;

      supplierOptions = await tx.query(
        tx.raw.sql`
          SELECT id, code::text AS code, name, currency::text AS currency
          FROM "InventorySupplier"
          WHERE status = 'active'
          ORDER BY name ASC
          LIMIT 200
        `
          .returnsRow({ id: 'pg/int4@1', code: 'pg/text@1', name: 'pg/text@1', currency: 'pg/text@1' })
          .build(),
      );

      const orderRows = await tx.query(
        tx.raw.sql`
          SELECT id, "businessName", currency::text AS currency
          FROM "SalesOrder"
          WHERE status = 'confirmed'
          ORDER BY id DESC
          LIMIT 100
        `
          .returnsRow({ id: 'pg/int4@1', businessName: 'pg/text@1', currency: 'pg/text@1' })
          .build(),
      );
      if (orderRows.length > 0) {
        const minO = Math.min(...orderRows.map((o) => o.id));
        const maxO = Math.max(...orderRows.map((o) => o.id));
        const oLines = await tx.query(
          tx.raw.sql`
            SELECT l.id AS "lineId", l."orderId", l."productId", l.sku::text AS sku,
              l.description, l.quantity, COALESCE(p."isBundle", false) AS "isBundle"
            FROM "SalesOrderLine" l
            LEFT JOIN "Product" p ON p.id = l."productId"
            WHERE l."orderId" BETWEEN ${minO}::int4 AND ${maxO}::int4
            ORDER BY l."orderId" DESC, l.position ASC
          `
            .returnsRow({
              lineId: 'pg/int4@1',
              orderId: 'pg/int4@1',
              productId: 'pg/int4@1',
              sku: 'pg/text@1',
              description: 'pg/text@1',
              quantity: 'pg/int4@1',
              isBundle: 'pg/bool@1',
            })
            .build(),
        );
        const bundleProductIds = Array.from(
          new Set(oLines.filter((l) => l.isBundle && l.productId).map((l) => l.productId!)),
        );
        const componentMap = new Map<
          number,
          { productId: number; sku: string; name: string; quantity: number }[]
        >();
        if (bundleProductIds.length > 0) {
          const minB = Math.min(...bundleProductIds);
          const maxB = Math.max(...bundleProductIds);
          const bRows = await tx.query(
            tx.raw.sql`
              SELECT b."bundleId", b."componentId" AS "productId", p.sku::text AS sku, p.name, b.quantity
              FROM "ProductBundleItem" b
              JOIN "Product" p ON p.id = b."componentId"
              WHERE b."bundleId" BETWEEN ${minB}::int4 AND ${maxB}::int4
              ORDER BY b."bundleId" ASC, p.sku ASC
            `
              .returnsRow({
                bundleId: 'pg/int4@1',
                productId: 'pg/int4@1',
                sku: 'pg/text@1',
                name: 'pg/text@1',
                quantity: 'pg/int4@1',
              })
              .build(),
          );
          for (const br of bRows) {
            const list = componentMap.get(br.bundleId) ?? [];
            list.push({ productId: br.productId, sku: br.sku, name: br.name, quantity: br.quantity });
            componentMap.set(br.bundleId, list);
          }
        }
        const byOrder = new Map<number, InventoryOrderOption['lines']>();
        for (const l of oLines) {
          const list = byOrder.get(l.orderId) ?? [];
          const comps = l.isBundle && l.productId ? componentMap.get(l.productId) ?? [] : [];
          list.push({
            lineId: l.lineId,
            productId: l.productId,
            sku: l.sku,
            description: l.description,
            quantity: l.quantity,
            isBundle: l.isBundle,
            bundleComponents: comps.map((c) => ({
              productId: c.productId,
              sku: c.sku,
              name: c.name,
              requiredQty: c.quantity * l.quantity,
            })),
          });
          byOrder.set(l.orderId, list);
        }
        confirmedOrders = orderRows.map((o) => ({
          id: o.id,
          businessName: o.businessName,
          currency: o.currency,
          lines: byOrder.get(o.id) ?? [],
        }));
      }

      const dRows = await tx.query(
        tx.raw.sql`
          SELECT "machineId", nickname, hostname
          FROM "PosInstallation"
          ORDER BY "lastSeenAt" DESC
          LIMIT 200
        `
          .returnsRow({ machineId: 'pg/text@1', nickname: 'pg/text@1', hostname: 'pg/text@1' })
          .build(),
      );
      devices = dRows.map((d) => ({
        machineId: d.machineId,
        label: d.nickname ?? d.hostname ? `${d.nickname ?? d.hostname} (${d.machineId})` : d.machineId,
      }));
    }

    return {
      actorPermissions: actor.permissions,
      today,
      tab,
      counts: summary,
      stock,
      purchaseOrders,
      reservations,
      serials,
      suppliers,
      movements,
      products,
      supplierOptions,
      confirmedOrders,
      devices,
      filter: { status, q, page, pageCount, matching },
    };
  });
}

export async function getPurchaseOrderDetail(
  token: string | undefined,
  idInput: unknown,
): Promise<PurchaseOrderDetailView> {
  const id = positiveId(idInput, 'purchase order');
  const today = colomboToday();
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'inventory.read');
    const canManage = actor.permissions.includes('inventory.manage');

    const [po] = await tx.query(
      tx.raw.sql`
        SELECT po.id, po."supplierId", sup.code::text AS "supplierCode", sup.name AS "supplierName",
          po.status, po.currency::text AS currency, po."expectedOn"::text AS "expectedOn",
          po.reference::text AS reference, po.notes, po.subtotal::text AS subtotal,
          COALESCE(c.name, c.email) AS "createdByName", po."createdAt",
          COALESCE(o.name, o.email) AS "orderedByName", po."orderedAt",
          COALESCE(x.name, x.email) AS "cancelledByName", po."cancelledAt", po."cancelReason",
          po.version
        FROM "InventoryPurchaseOrder" po
        JOIN "InventorySupplier" sup ON sup.id = po."supplierId"
        LEFT JOIN "User" c ON c.id = po."createdById"
        LEFT JOIN "User" o ON o.id = po."orderedById"
        LEFT JOIN "User" x ON x.id = po."cancelledById"
        WHERE po.id = ${id}::int4
      `
        .returnsRow({
          id: 'pg/int4@1',
          supplierId: 'pg/int4@1',
          supplierCode: 'pg/text@1',
          supplierName: 'pg/text@1',
          status: 'pg/text@1',
          currency: 'pg/text@1',
          expectedOn: 'pg/text@1',
          reference: 'pg/text@1',
          notes: 'pg/text@1',
          subtotal: 'pg/text@1',
          createdByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
          orderedByName: 'pg/text@1',
          orderedAt: 'pg/timestamptz-date@1',
          cancelledByName: 'pg/text@1',
          cancelledAt: 'pg/timestamptz-date@1',
          cancelReason: 'pg/text@1',
          version: 'pg/int4@1',
        })
        .build(),
    );
    if (!po) throw new InputError('Purchase order not found.');

    const lineRows = await tx.query(
      tx.raw.sql`
        SELECT l.id, l.position, l."productId", l.sku::text AS sku, l.description,
          COALESCE(s."requiresSerial", false) AS "requiresSerial",
          l."quantityOrdered", l."quantityReceived", l."unitCost"::text AS "unitCost", l."lineTotal"::text AS "lineTotal"
        FROM "InventoryPurchaseOrderLine" l
        LEFT JOIN "InventoryStock" s ON s."productId" = l."productId"
        WHERE l."purchaseOrderId" = ${id}::int4
        ORDER BY l.position ASC
      `
        .returnsRow({
          id: 'pg/int4@1',
          position: 'pg/int4@1',
          productId: 'pg/int4@1',
          sku: 'pg/text@1',
          description: 'pg/text@1',
          requiresSerial: 'pg/bool@1',
          quantityOrdered: 'pg/int4@1',
          quantityReceived: 'pg/int4@1',
          unitCost: 'pg/text@1',
          lineTotal: 'pg/text@1',
        })
        .build(),
    );
    const lines: PurchaseOrderLineRecord[] = lineRows.map((l) => ({
      ...l,
      remainingQty: l.quantityOrdered - l.quantityReceived,
    }));

    const moveRows = await tx.query(
      tx.raw.sql`
        SELECT m.id, m."productId", p.sku::text AS sku, p.name AS "productName", m.kind,
          m."onHandDelta", m."reservedDelta", m."onHandAfter", m."reservedAfter",
          m."purchaseOrderId", m."reservationId", m."serialNumber"::text AS "serialNumber",
          m.note, COALESCE(a.name, a.email) AS "actorName", m."createdAt"
        FROM "InventoryMovement" m
        JOIN "Product" p ON p.id = m."productId"
        LEFT JOIN "User" a ON a.id = m."actorId"
        WHERE m."purchaseOrderId" = ${id}::int4
        ORDER BY m.id DESC
        LIMIT 100
      `
        .returnsRow({
          id: 'pg/int4@1',
          productId: 'pg/int4@1',
          sku: 'pg/text@1',
          productName: 'pg/text@1',
          kind: 'pg/text@1',
          onHandDelta: 'pg/int4@1',
          reservedDelta: 'pg/int4@1',
          onHandAfter: 'pg/int4@1',
          reservedAfter: 'pg/int4@1',
          purchaseOrderId: 'pg/int4@1',
          reservationId: 'pg/int4@1',
          serialNumber: 'pg/text@1',
          note: 'pg/text@1',
          actorName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );

    const serialRows = await tx.query(
      tx.raw.sql`
        SELECT u.id, u."productId", p.sku::text AS sku, p.name AS "productName",
          u."serialNumber"::text AS "serialNumber", u.status,
          pol."purchaseOrderId", u."reservationId", res."orderId",
          u."machineId", d.nickname AS "deviceNickname", d.hostname AS "deviceHostname",
          u.notes, COALESCE(rec.name, rec.email) AS "receivedByName",
          u."receivedAt", u."dispatchedAt", u.version
        FROM "InventorySerialUnit" u
        JOIN "InventoryPurchaseOrderLine" pol ON pol.id = u."purchaseOrderLineId"
        JOIN "Product" p ON p.id = u."productId"
        LEFT JOIN "InventoryReservation" res ON res.id = u."reservationId"
        LEFT JOIN "PosInstallation" d ON d."machineId" = u."machineId"
        LEFT JOIN "User" rec ON rec.id = u."receivedById"
        WHERE pol."purchaseOrderId" = ${id}::int4
        ORDER BY u.id DESC
        LIMIT 200
      `
        .returnsRow({
          id: 'pg/int4@1',
          productId: 'pg/int4@1',
          sku: 'pg/text@1',
          productName: 'pg/text@1',
          serialNumber: 'pg/text@1',
          status: 'pg/text@1',
          purchaseOrderId: 'pg/int4@1',
          reservationId: 'pg/int4@1',
          orderId: 'pg/int4@1',
          machineId: 'pg/text@1',
          deviceNickname: 'pg/text@1',
          deviceHostname: 'pg/text@1',
          notes: 'pg/text@1',
          receivedByName: 'pg/text@1',
          receivedAt: 'pg/timestamptz-date@1',
          dispatchedAt: 'pg/timestamptz-date@1',
          version: 'pg/int4@1',
        })
        .build(),
    );

    let addableProducts: InventoryProductOption[] = [];
    if (canManage && po.status === 'draft') {
      const existingProductIds = new Set(lines.map((l) => l.productId));
      const pRows = await tx.query(
        tx.raw.sql`
          SELECT p.id, p.sku::text AS sku, p.name, p.kind, p.currency::text AS currency,
            (SELECT pp.cost::text FROM "ProductPrice" pp WHERE pp."productId" = p.id ORDER BY pp.id DESC LIMIT 1) AS cost,
            s."requiresSerial",
            COALESCE(s."onHandQty", 0)::int AS "onHandQty",
            GREATEST(0, COALESCE(s."onHandQty", 0) - COALESCE(s."reservedQty", 0))::int AS "availableQty"
          FROM "Product" p
          LEFT JOIN "InventoryStock" s ON s."productId" = p.id
          WHERE NOT p."isBundle" AND p.status = 'active' AND p.currency = ${po.currency}
          ORDER BY (p.kind = 'hardware') DESC, p.sku ASC
          LIMIT 250
        `
          .returnsRow({
            id: 'pg/int4@1',
            sku: 'pg/text@1',
            name: 'pg/text@1',
            kind: 'pg/text@1',
            currency: 'pg/text@1',
            cost: 'pg/text@1',
            requiresSerial: 'pg/bool@1',
            onHandQty: 'pg/int4@1',
            availableQty: 'pg/int4@1',
          })
          .build(),
      );
      addableProducts = pRows.filter((p) => !existingProductIds.has(p.id));
    }

    return {
      actorPermissions: actor.permissions,
      today,
      po: {
        ...po,
        status: po.status as PurchaseOrderStatus,
        createdAt: po.createdAt.toISOString(),
        orderedAt: po.orderedAt ? po.orderedAt.toISOString() : null,
        cancelledAt: po.cancelledAt ? po.cancelledAt.toISOString() : null,
      },
      lines,
      movements: moveRows.map((m) => ({
        ...m,
        kind: m.kind as MovementKind,
        createdAt: m.createdAt.toISOString(),
      })),
      serials: serialRows.map((u) => ({
        ...u,
        status: u.status as SerialStatus,
        deviceLabel: u.machineId ? (u.deviceNickname ?? u.deviceHostname ?? u.machineId) : null,
        receivedAt: u.receivedAt.toISOString(),
        dispatchedAt: u.dispatchedAt ? u.dispatchedAt.toISOString() : null,
      })),
      addableProducts,
    };
  });
}

// ---------------------------------------------------------------------------
// Supplier Commands
// ---------------------------------------------------------------------------

export async function createSupplier(
  token: string | undefined,
  input: {
    code: unknown;
    name: unknown;
    contactName?: unknown;
    phone?: unknown;
    email?: unknown;
    address?: unknown;
    currency?: unknown;
    leadTimeDays?: unknown;
    notes?: unknown;
  },
): Promise<{ id: number }> {
  const code = parseSupplierCode(input.code);
  const name = field(input.name, 'supplier name', 120);
  const contactName = optionalText(input.contactName, 'contact name', 120);
  const phone = optionalText(input.phone, 'phone number', 20);
  if (phone !== null && !PHONE_PATTERN.test(phone)) throw new InputError('Enter a valid phone number.');
  const email = optionalText(input.email, 'email address', 254);
  if (email !== null && !EMAIL_PATTERN.test(email)) throw new InputError('Enter a valid email address.');
  const address = optionalText(input.address, 'address', 300);
  const currency = normalizeCurrency(input.currency ?? 'LKR');
  if (!isCurrencyCode(currency)) throw new InputError('Use a 3-letter ISO currency code.');
  const leadTimeDays = parseOptionalLeadDays(input.leadTimeDays);
  const notes = optionalParagraph(input.notes, 'notes', 1000);

  try {
    return await db.transaction(async (tx) => {
      const actor = await authorize(tx, token, 'inventory.manage');
      const [created] = await tx.query(
        tx.raw.sql`
          INSERT INTO "InventorySupplier" (
            code, name, "contactName", phone, email, address, currency, "leadTimeDays", notes, "createdById"
          )
          VALUES (
            ${code}, ${name}, NULLIF(${contactName ?? ''}, ''), NULLIF(${phone ?? ''}, ''),
            NULLIF(${email ?? ''}, ''), NULLIF(${address ?? ''}, ''), ${currency},
            NULLIF(${leadTimeDays ?? -1}::int4, -1), NULLIF(${notes ?? ''}, ''), ${actor.id}::int4
          )
          RETURNING id
        `
          .returnsRow({ id: 'pg/int4@1' })
          .build(),
      );
      await audit(
        tx,
        actor.id,
        'inventory.supplier_created',
        `inventory_supplier:${created.id}`,
        `Created supplier ${supplierNumber(created.id)} (${code})`,
      );
      return { id: created.id };
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new InputError(`Supplier code ${code} already exists.`);
    throw error;
  }
}

export async function updateSupplier(
  token: string | undefined,
  input: {
    supplierId: unknown;
    expectedVersion: unknown;
    name: unknown;
    contactName?: unknown;
    phone?: unknown;
    email?: unknown;
    address?: unknown;
    leadTimeDays?: unknown;
    notes?: unknown;
  },
): Promise<{ id: number }> {
  const id = positiveId(input.supplierId, 'supplier');
  const version = expectedVersion(input.expectedVersion);
  const name = field(input.name, 'supplier name', 120);
  const contactName = optionalText(input.contactName, 'contact name', 120);
  const phone = optionalText(input.phone, 'phone number', 20);
  if (phone !== null && !PHONE_PATTERN.test(phone)) throw new InputError('Enter a valid phone number.');
  const email = optionalText(input.email, 'email address', 254);
  if (email !== null && !EMAIL_PATTERN.test(email)) throw new InputError('Enter a valid email address.');
  const address = optionalText(input.address, 'address', 300);
  const leadTimeDays = parseOptionalLeadDays(input.leadTimeDays);
  const notes = optionalParagraph(input.notes, 'notes', 1000);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'inventory.manage');
    const [current] = await tx.query(
      tx.raw.sql`SELECT code::text AS code, version FROM "InventorySupplier" WHERE id = ${id}::int4 FOR UPDATE`
        .returnsRow({ code: 'pg/text@1', version: 'pg/int4@1' })
        .build(),
    );
    if (!current) throw new InputError('Supplier not found.');
    if (current.version !== version) {
      throw new InputError('This supplier was updated by someone else. Reload and try again.');
    }

    await tx.execute(
      tx.raw.sql`
        UPDATE "InventorySupplier"
        SET name = ${name},
          "contactName" = NULLIF(${contactName ?? ''}, ''),
          phone = NULLIF(${phone ?? ''}, ''),
          email = NULLIF(${email ?? ''}, ''),
          address = NULLIF(${address ?? ''}, ''),
          "leadTimeDays" = NULLIF(${leadTimeDays ?? -1}::int4, -1),
          notes = NULLIF(${notes ?? ''}, ''),
          "updatedAt" = now(),
          version = version + 1
        WHERE id = ${id}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'inventory.supplier_updated',
      `inventory_supplier:${id}`,
      `Updated supplier ${supplierNumber(id)} (${current.code})`,
    );
    return { id };
  });
}

export async function setSupplierStatus(
  token: string | undefined,
  input: { supplierId: unknown; status: unknown; expectedVersion: unknown },
): Promise<{ id: number; status: SupplierStatus }> {
  const id = positiveId(input.supplierId, 'supplier');
  const nextStatus = parseSupplierStatus(input.status);
  const version = expectedVersion(input.expectedVersion);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'inventory.manage');
    const [current] = await tx.query(
      tx.raw.sql`SELECT status, version, code::text AS code FROM "InventorySupplier" WHERE id = ${id}::int4 FOR UPDATE`
        .returnsRow({ status: 'pg/text@1', version: 'pg/int4@1', code: 'pg/text@1' })
        .build(),
    );
    if (!current) throw new InputError('Supplier not found.');
    if (current.version !== version) {
      throw new InputError('This supplier was updated by someone else. Reload and try again.');
    }
    if (current.status === nextStatus) throw new InputError(`Supplier is already ${nextStatus}.`);

    await tx.execute(
      tx.raw.sql`
        UPDATE "InventorySupplier"
        SET status = ${nextStatus}, "updatedAt" = now(), version = version + 1
        WHERE id = ${id}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'inventory.supplier_status',
      `inventory_supplier:${id}`,
      `${supplierNumber(id)} (${current.code}) -> ${nextStatus}`,
    );
    return { id, status: nextStatus };
  });
}

// ---------------------------------------------------------------------------
// Stock & Serialized Unit Commands
// ---------------------------------------------------------------------------

export async function configureStockSku(
  token: string | undefined,
  input: { productId: unknown; requiresSerial?: unknown; reorderLevel?: unknown },
): Promise<{ productId: number }> {
  const productId = positiveId(input.productId, 'product');
  const requiresSerial = parseBooleanFlag(input.requiresSerial);
  const reorderLevel = parseNonNegInt(input.reorderLevel ?? 0, 100000, 'reorder level');

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'inventory.manage');
    const { product, stock } = await lockStockOrCreate(tx, productId, { requiresSerialOnCreate: requiresSerial });

    if (stock.requiresSerial !== requiresSerial && (stock.onHandQty > 0 || stock.reservedQty > 0)) {
      throw new InputError(
        'Serial tracking mode can only be changed when on-hand and reserved quantities are zero.',
      );
    }

    await tx.execute(
      tx.raw.sql`
        UPDATE "InventoryStock"
        SET "requiresSerial" = ${requiresSerial}::boolean,
          "reorderLevel" = ${reorderLevel}::int4,
          "updatedAt" = now(),
          version = version + 1
        WHERE id = ${stock.id}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'inventory.stock_configured',
      `inventory_stock:${productId}`,
      `Configured ${product.sku} (serialized=${requiresSerial}, reorder=${reorderLevel})`,
    );
    return { productId };
  });
}

export async function adjustStock(
  token: string | undefined,
  input: {
    productId: unknown;
    direction: unknown;
    quantity: unknown;
    serialNumbers?: unknown;
    requiresSerial?: unknown;
    reason: unknown;
  },
): Promise<{ productId: number; onHandQty: number; reservedQty: number }> {
  const productId = positiveId(input.productId, 'product');
  const direction = input.direction === 'out' ? 'out' : input.direction === 'in' ? 'in' : null;
  if (!direction) throw new InputError('Choose stock adjustment direction (in or out).');
  const quantity = parsePositiveQty(input.quantity);
  const reason = requiredNote(input.reason, 'adjustment reason');
  const wantSerial = input.requiresSerial !== undefined ? parseBooleanFlag(input.requiresSerial) : undefined;

  try {
    return await db.transaction(async (tx) => {
      const actor = await authorize(tx, token, 'inventory.manage');
      const { product, stock } = await lockStockOrCreate(tx, productId, {
        requiresSerialOnCreate: wantSerial ?? false,
      });

      let requiresSerial = stock.requiresSerial;
      if (wantSerial !== undefined && wantSerial !== stock.requiresSerial) {
        if (stock.onHandQty > 0 || stock.reservedQty > 0) {
          throw new InputError(
            'Cannot change serial tracking mode while stock or reservations are non-zero.',
          );
        }
        requiresSerial = wantSerial;
        await tx.execute(
          tx.raw.sql`UPDATE "InventoryStock" SET "requiresSerial" = ${requiresSerial}::boolean WHERE id = ${stock.id}::int4`
            .affectedCount()
            .build(),
        );
      }

      const parsedBatch = parseSerialList(input.serialNumbers);
      if (!parsedBatch.ok) throw new InputError(parsedBatch.reason);
      if (!requiresSerial && parsedBatch.serials.length > 0) {
        throw new InputError(
          `SKU ${product.sku} is not serialized. Enable serial tracking before recording serial numbers.`,
        );
      }

      if (direction === 'in') {
        const nextOnHand = stock.onHandQty + quantity;
        if (requiresSerial) {
          const serials = requireSerialBatch(input.serialNumbers, quantity);
          for (const serialNumber of serials) {
            await tx.execute(
              tx.raw.sql`
                INSERT INTO "InventorySerialUnit" ("productId", "serialNumber", status, notes, "receivedById")
                VALUES (${productId}::int4, ${serialNumber}, 'in_stock', ${reason}, ${actor.id}::int4)
              `
                .affectedCount()
                .build(),
            );
          }
          await appendMovement(tx, {
            productId,
            kind: 'adjustment_in',
            onHandDelta: quantity,
            reservedDelta: 0,
            onHandAfter: nextOnHand,
            reservedAfter: stock.reservedQty,
            serialNumber: serials.length === 1 ? serials[0] : `${serials.length} serials`,
            note: reason,
            actorId: actor.id,
          });
        } else {
          await appendMovement(tx, {
            productId,
            kind: 'adjustment_in',
            onHandDelta: quantity,
            reservedDelta: 0,
            onHandAfter: nextOnHand,
            reservedAfter: stock.reservedQty,
            note: reason,
            actorId: actor.id,
          });
        }

        await tx.execute(
          tx.raw.sql`
            UPDATE "InventoryStock" SET "onHandQty" = ${nextOnHand}::int4, "updatedAt" = now(), version = version + 1
            WHERE id = ${stock.id}::int4
          `
            .affectedCount()
            .build(),
        );
        await audit(
          tx,
          actor.id,
          'inventory.stock_adjusted',
          `inventory_stock:${productId}`,
          `${product.sku} +${quantity} (${reason})`,
        );
        return { productId, onHandQty: nextOnHand, reservedQty: stock.reservedQty };
      }

      // Direction = out
      const avail = availableQty(stock);
      if (quantity > avail) {
        throw new InputError(
          `Only ${avail} unreserved unit(s) of ${product.sku} available to deduct (${stock.onHandQty} on hand, ${stock.reservedQty} reserved).`,
        );
      }
      const nextOnHand = stock.onHandQty - quantity;
      if (requiresSerial) {
        const serials = requireSerialBatch(input.serialNumbers, quantity);
        const units = await lockSerialsByNumber(tx, serials, productId, ['in_stock']);
        for (const u of units) {
          await tx.execute(
            tx.raw.sql`
              UPDATE "InventorySerialUnit"
              SET status = 'retired', notes = ${reason}, "updatedAt" = now(), version = version + 1
              WHERE id = ${u.id}::int4
            `
              .affectedCount()
              .build(),
          );
        }
        await appendMovement(tx, {
          productId,
          kind: 'adjustment_out',
          onHandDelta: -quantity,
          reservedDelta: 0,
          onHandAfter: nextOnHand,
          reservedAfter: stock.reservedQty,
          serialNumber: serials.length === 1 ? serials[0] : `${serials.length} serials`,
          note: reason,
          actorId: actor.id,
        });
      } else {
        await appendMovement(tx, {
          productId,
          kind: 'adjustment_out',
          onHandDelta: -quantity,
          reservedDelta: 0,
          onHandAfter: nextOnHand,
          reservedAfter: stock.reservedQty,
          note: reason,
          actorId: actor.id,
        });
      }

      await tx.execute(
        tx.raw.sql`
          UPDATE "InventoryStock" SET "onHandQty" = ${nextOnHand}::int4, "updatedAt" = now(), version = version + 1
          WHERE id = ${stock.id}::int4
        `
          .affectedCount()
          .build(),
      );
      await audit(
        tx,
        actor.id,
        'inventory.stock_adjusted',
        `inventory_stock:${productId}`,
        `${product.sku} -${quantity} (${reason})`,
      );
      return { productId, onHandQty: nextOnHand, reservedQty: stock.reservedQty };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new InputError('One of these serial numbers is already registered in inventory.');
    }
    throw error;
  }
}

export async function returnSerialUnit(
  token: string | undefined,
  input: { serialId: unknown; restock: unknown; reason: unknown; expectedVersion: unknown },
): Promise<{ id: number; status: SerialStatus }> {
  const serialId = positiveId(input.serialId, 'serial unit');
  const restock = parseBooleanFlag(input.restock);
  const reason = requiredNote(input.reason, 'return reason');
  const version = expectedVersion(input.expectedVersion);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'inventory.manage');
    const [unitMeta] = await tx.query(
      tx.raw.sql`SELECT id, "productId" FROM "InventorySerialUnit" WHERE id = ${serialId}::int4`
        .returnsRow({ id: 'pg/int4@1', productId: 'pg/int4@1' })
        .build(),
    );
    if (!unitMeta) throw new InputError('Serial unit not found.');

    // Maintain lock ordering: InventoryStock -> InventorySerialUnit.
    const { stock } = await lockStockOrCreate(tx, unitMeta.productId);
    const [unit] = await tx.query(
      tx.raw.sql`
        SELECT id, "serialNumber"::text AS "serialNumber", status, "reservationId", version
        FROM "InventorySerialUnit"
        WHERE id = ${serialId}::int4
        FOR UPDATE
      `
        .returnsRow({
          id: 'pg/int4@1',
          serialNumber: 'pg/text@1',
          status: 'pg/text@1',
          reservationId: 'pg/int4@1',
          version: 'pg/int4@1',
        })
        .build(),
    );
    if (!unit) throw new InputError('Serial unit not found.');
    if (unit.version !== version) {
      throw new InputError('This serial unit was updated by someone else. Reload and try again.');
    }
    if (unit.status !== 'dispatched') {
      throw new InputError('Only dispatched serial units can be processed as a customer return.');
    }

    const nextStatus: SerialStatus = restock ? 'in_stock' : 'retired';
    await tx.execute(
      tx.raw.sql`
        UPDATE "InventorySerialUnit"
        SET status = ${nextStatus},
          "reservationId" = NULL,
          "machineId" = NULL,
          "dispatchedAt" = NULL,
          notes = ${reason},
          "updatedAt" = now(),
          version = version + 1
        WHERE id = ${serialId}::int4
      `
        .affectedCount()
        .build(),
    );

    if (restock) {
      const nextOnHand = stock.onHandQty + 1;
      await tx.execute(
        tx.raw.sql`
          UPDATE "InventoryStock"
          SET "onHandQty" = ${nextOnHand}::int4, "updatedAt" = now(), version = version + 1
          WHERE id = ${stock.id}::int4
        `
          .affectedCount()
          .build(),
      );
      await appendMovement(tx, {
        productId: stock.productId,
        kind: 'returned',
        onHandDelta: 1,
        reservedDelta: 0,
        onHandAfter: nextOnHand,
        reservedAfter: stock.reservedQty,
        reservationId: unit.reservationId,
        serialNumber: unit.serialNumber,
        note: `Returned & restocked: ${reason}`,
        actorId: actor.id,
      });
    }

    await audit(
      tx,
      actor.id,
      'inventory.serial_returned',
      `inventory_serial:${serialId}`,
      `${unit.serialNumber} -> ${nextStatus}`,
    );
    return { id: serialId, status: nextStatus };
  });
}

// ---------------------------------------------------------------------------
// Purchase Order Commands
// ---------------------------------------------------------------------------

export async function createPurchaseOrder(
  token: string | undefined,
  input: {
    supplierId: unknown;
    expectedOn?: unknown;
    reference?: unknown;
    notes?: unknown;
    lines: { productId: unknown; quantityOrdered: unknown; unitCost: unknown }[];
  },
): Promise<{ id: number }> {
  const supplierId = positiveId(input.supplierId, 'supplier');
  const expectedText = typeof input.expectedOn === 'string' ? input.expectedOn.trim() : '';
  const expectedOn = expectedText ? calendarDate(expectedText, 'expected date') : null;
  const reference = optionalText(input.reference, 'supplier reference', 80);
  const notes = optionalParagraph(input.notes, 'notes', 1000);
  if (!Array.isArray(input.lines) || input.lines.length === 0) {
    throw new InputError('Add at least one SKU line to create a purchase order.');
  }
  if (input.lines.length > MAX_PO_LINES) {
    throw new InputError(`At most ${MAX_PO_LINES} lines per purchase order.`);
  }

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'inventory.manage');
    const [supplier] = await tx.query(
      tx.raw.sql`
        SELECT id, status, currency::text AS currency FROM "InventorySupplier" WHERE id = ${supplierId}::int4
      `
        .returnsRow({ id: 'pg/int4@1', status: 'pg/text@1', currency: 'pg/text@1' })
        .build(),
    );
    if (!supplier) throw new InputError('Supplier not found.');
    if (supplier.status !== 'active') {
      throw new InputError('Reactivate this supplier before creating a purchase order.');
    }

    const parsedLines: {
      position: number;
      productId: number;
      sku: string;
      description: string;
      quantityOrdered: number;
      unitCost: string;
      lineTotal: string;
    }[] = [];
    const seenProducts = new Set<number>();
    let subtotalCents = BigInt(0);

    for (let i = 0; i < input.lines.length; i += 1) {
      const item = input.lines[i];
      const productId = positiveId(item.productId, `line ${i + 1} product`);
      if (seenProducts.has(productId)) {
        throw new InputError('Each SKU may appear only once on a purchase order; increase its quantity instead.');
      }
      seenProducts.add(productId);
      const qty = parsePositiveQty(item.quantityOrdered, `line ${i + 1} quantity`);
      const math = computePoLineLineTotalSafe(qty, item.unitCost);

      const [prod] = await tx.query(
        tx.raw.sql`
          SELECT id, sku::text AS sku, name, "isBundle", status, currency::text AS currency
          FROM "Product" WHERE id = ${productId}::int4
        `
          .returnsRow({
            id: 'pg/int4@1',
            sku: 'pg/text@1',
            name: 'pg/text@1',
            isBundle: 'pg/bool@1',
            status: 'pg/text@1',
            currency: 'pg/text@1',
          })
          .build(),
      );
      if (!prod) throw new InputError(`Product on line ${i + 1} not found.`);
      if (prod.isBundle) throw new InputError(`Bundle ${prod.sku} cannot be ordered on a PO; order its component SKUs.`);
      if (prod.status !== 'active') throw new InputError(`Product ${prod.sku} is discontinued.`);
      if (prod.currency !== supplier.currency) {
        throw new InputError(
          `Product ${prod.sku} is priced in ${prod.currency}, while supplier currency is ${supplier.currency}.`,
        );
      }
      subtotalCents += math.lineTotalCents;
      parsedLines.push({
        position: i + 1,
        productId,
        sku: prod.sku,
        description: prod.name,
        quantityOrdered: qty,
        unitCost: math.unitCost,
        lineTotal: math.lineTotal,
      });
    }

    const subtotal = centsToDecimal(subtotalCents);
    const [created] = await tx.query(
      tx.raw.sql`
        INSERT INTO "InventoryPurchaseOrder" (
          "supplierId", status, currency, "expectedOn", reference, notes, subtotal, "createdById"
        )
        VALUES (
          ${supplierId}::int4, 'draft', ${supplier.currency},
          NULLIF(${expectedOn ?? ''}, '')::date, NULLIF(${reference ?? ''}, ''),
          NULLIF(${notes ?? ''}, ''), ${subtotal}::numeric(18,2), ${actor.id}::int4
        )
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );

    for (const l of parsedLines) {
      await tx.execute(
        tx.raw.sql`
          INSERT INTO "InventoryPurchaseOrderLine" (
            "purchaseOrderId", position, "productId", sku, description, "quantityOrdered", "unitCost", "lineTotal"
          )
          VALUES (
            ${created.id}::int4, ${l.position}::int4, ${l.productId}::int4, ${l.sku}, ${l.description},
            ${l.quantityOrdered}::int4, ${l.unitCost}::numeric(18,2), ${l.lineTotal}::numeric(18,2)
          )
        `
          .affectedCount()
          .build(),
      );
    }

    await audit(
      tx,
      actor.id,
      'inventory.po_created',
      `inventory_po:${created.id}`,
      `Drafted ${poNumber(created.id)} for supplier #${supplierId} (${parsedLines.length} lines)`,
    );
    return { id: created.id };
  });
}

export async function addPurchaseOrderLine(
  token: string | undefined,
  input: {
    purchaseOrderId: unknown;
    productId: unknown;
    quantityOrdered: unknown;
    unitCost: unknown;
    expectedVersion: unknown;
  },
): Promise<{ id: number }> {
  const poId = positiveId(input.purchaseOrderId, 'purchase order');
  const productId = positiveId(input.productId, 'product');
  const qty = parsePositiveQty(input.quantityOrdered);
  const math = computePoLineLineTotalSafe(qty, input.unitCost);
  const version = expectedVersion(input.expectedVersion);

  try {
    return await db.transaction(async (tx) => {
      const actor = await authorize(tx, token, 'inventory.manage');
      const po = await lockPurchaseOrder(tx, poId);
      if (po.version !== version) {
        throw new InputError('This purchase order was updated by someone else. Reload and try again.');
      }
      if (po.status !== 'draft') {
        throw new InputError('Lines can only be added while the purchase order is a draft.');
      }

      const [prod] = await tx.query(
        tx.raw.sql`
          SELECT id, sku::text AS sku, name, "isBundle", status, currency::text AS currency
          FROM "Product" WHERE id = ${productId}::int4
        `
          .returnsRow({
            id: 'pg/int4@1',
            sku: 'pg/text@1',
            name: 'pg/text@1',
            isBundle: 'pg/bool@1',
            status: 'pg/text@1',
            currency: 'pg/text@1',
          })
          .build(),
      );
      if (!prod) throw new InputError('Product not found.');
      if (prod.isBundle) throw new InputError('Bundle products cannot be ordered on a purchase order.');
      if (prod.status !== 'active') throw new InputError(`Product ${prod.sku} is discontinued.`);
      if (prod.currency !== po.currency) {
        throw new InputError(`Product currency (${prod.currency}) does not match PO currency (${po.currency}).`);
      }

      const [{ nextPos, lineCount }] = await tx.query(
        tx.raw.sql`
          SELECT (COALESCE(MAX(position), 0) + 1)::int AS "nextPos", COUNT(*)::int AS "lineCount"
          FROM "InventoryPurchaseOrderLine" WHERE "purchaseOrderId" = ${poId}::int4
        `
          .returnsRow({ nextPos: 'pg/int4@1', lineCount: 'pg/int4@1' })
          .build(),
      );
      if (lineCount >= MAX_PO_LINES) {
        throw new InputError(`At most ${MAX_PO_LINES} lines per purchase order.`);
      }

      await tx.execute(
        tx.raw.sql`
          INSERT INTO "InventoryPurchaseOrderLine" (
            "purchaseOrderId", position, "productId", sku, description, "quantityOrdered", "unitCost", "lineTotal"
          )
          VALUES (
            ${poId}::int4, ${nextPos}::int4, ${productId}::int4, ${prod.sku}, ${prod.name},
            ${qty}::int4, ${math.unitCost}::numeric(18,2), ${math.lineTotal}::numeric(18,2)
          )
        `
          .affectedCount()
          .build(),
      );
      await recalculatePoSubtotal(tx, poId);
      await audit(
        tx,
        actor.id,
        'inventory.po_line_added',
        `inventory_po:${poId}`,
        `Added ${prod.sku} x${qty} to ${poNumber(poId)}`,
      );
      return { id: poId };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new InputError('This SKU is already on the purchase order.');
    }
    throw error;
  }
}

export async function removePurchaseOrderLine(
  token: string | undefined,
  input: { purchaseOrderId: unknown; lineId: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const poId = positiveId(input.purchaseOrderId, 'purchase order');
  const lineId = positiveId(input.lineId, 'purchase order line');
  const version = expectedVersion(input.expectedVersion);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'inventory.manage');
    const po = await lockPurchaseOrder(tx, poId);
    if (po.version !== version) {
      throw new InputError('This purchase order was updated by someone else. Reload and try again.');
    }
    if (po.status !== 'draft') {
      throw new InputError('Lines can only be removed while the purchase order is a draft.');
    }
    const deleted = await tx.execute(
      tx.raw.sql`
        DELETE FROM "InventoryPurchaseOrderLine"
        WHERE id = ${lineId}::int4 AND "purchaseOrderId" = ${poId}::int4
      `
        .affectedCount()
        .build(),
    );
    if (!deleted.affectedRows) throw new InputError('Purchase order line not found.');
    await recalculatePoSubtotal(tx, poId);
    await audit(
      tx,
      actor.id,
      'inventory.po_line_removed',
      `inventory_po:${poId}`,
      `Removed line #${lineId} from ${poNumber(poId)}`,
    );
    return { id: poId };
  });
}

export async function submitPurchaseOrder(
  token: string | undefined,
  input: { purchaseOrderId: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const poId = positiveId(input.purchaseOrderId, 'purchase order');
  const version = expectedVersion(input.expectedVersion);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'inventory.manage');
    const po = await lockPurchaseOrder(tx, poId);
    if (po.version !== version) {
      throw new InputError('This purchase order was updated by someone else. Reload and try again.');
    }
    if (po.status !== 'draft') {
      throw new InputError('Only a draft purchase order can be placed as ordered.');
    }

    const [{ lineCount }] = await tx.query(
      tx.raw.sql`SELECT COUNT(*)::int AS "lineCount" FROM "InventoryPurchaseOrderLine" WHERE "purchaseOrderId" = ${poId}::int4`
        .returnsRow({ lineCount: 'pg/int4@1' })
        .build(),
    );
    if (lineCount < 1) throw new InputError('Add at least one SKU line before placing the purchase order.');

    await tx.execute(
      tx.raw.sql`
        UPDATE "InventoryPurchaseOrder"
        SET status = 'ordered', "orderedById" = ${actor.id}::int4, "orderedAt" = now(),
          "updatedAt" = now(), version = version + 1
        WHERE id = ${poId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'inventory.po_ordered',
      `inventory_po:${poId}`,
      `Submitted ${poNumber(poId)} to supplier`,
    );
    return { id: poId };
  });
}

export async function receivePurchaseOrderLine(
  token: string | undefined,
  input: {
    purchaseOrderId: unknown;
    lineId: unknown;
    quantityReceived: unknown;
    serialNumbers?: unknown;
    requiresSerial?: unknown;
    note?: unknown;
  },
): Promise<{ id: number; status: PurchaseOrderStatus }> {
  const poId = positiveId(input.purchaseOrderId, 'purchase order');
  const lineId = positiveId(input.lineId, 'purchase order line');
  const qty = parsePositiveQty(input.quantityReceived, 'received quantity');
  const note = optionalText(input.note, 'receipt note', 300);
  const wantSerial = input.requiresSerial !== undefined ? parseBooleanFlag(input.requiresSerial) : undefined;

  try {
    return await db.transaction(async (tx) => {
      const actor = await authorize(tx, token, 'inventory.manage');
      const po = await lockPurchaseOrder(tx, poId);
      if (po.status !== 'ordered' && po.status !== 'partially_received') {
        throw new InputError('Stock can only be received against an ordered purchase order.');
      }

      const [line] = await tx.query(
        tx.raw.sql`
          SELECT id, "productId", sku::text AS sku, "quantityOrdered", "quantityReceived"
          FROM "InventoryPurchaseOrderLine"
          WHERE id = ${lineId}::int4 AND "purchaseOrderId" = ${poId}::int4
          FOR UPDATE
        `
          .returnsRow({
            id: 'pg/int4@1',
            productId: 'pg/int4@1',
            sku: 'pg/text@1',
            quantityOrdered: 'pg/int4@1',
            quantityReceived: 'pg/int4@1',
          })
          .build(),
      );
      if (!line) throw new InputError('Purchase order line not found.');
      const remaining = line.quantityOrdered - line.quantityReceived;
      if (qty > remaining) {
        throw new InputError(
          `Cannot receive ${qty} unit(s) of ${line.sku}; only ${remaining} unit(s) remain open on ${poNumber(poId)}.`,
        );
      }

      const { stock } = await lockStockOrCreate(tx, line.productId, {
        requiresSerialOnCreate: wantSerial ?? false,
      });
      let requiresSerial = stock.requiresSerial;
      if (wantSerial !== undefined && wantSerial !== stock.requiresSerial) {
        if (stock.onHandQty > 0 || stock.reservedQty > 0) {
          throw new InputError('Cannot change serial tracking mode while stock is already held.');
        }
        requiresSerial = wantSerial;
        await tx.execute(
          tx.raw.sql`UPDATE "InventoryStock" SET "requiresSerial" = ${requiresSerial}::boolean WHERE id = ${stock.id}::int4`
            .affectedCount()
            .build(),
        );
      }

      const parsedBatch = parseSerialList(input.serialNumbers);
      if (!parsedBatch.ok) throw new InputError(parsedBatch.reason);
      if (!requiresSerial && parsedBatch.serials.length > 0) {
        throw new InputError(`SKU ${line.sku} is tracked by quantity without serials; enable serial tracking first.`);
      }

      const nextOnHand = stock.onHandQty + qty;
      const moveNote = note ?? `Received ${poNumber(poId)} (${line.sku})`;

      if (requiresSerial) {
        const serials = requireSerialBatch(input.serialNumbers, qty);
        for (const serialNumber of serials) {
          await tx.execute(
            tx.raw.sql`
              INSERT INTO "InventorySerialUnit" (
                "productId", "serialNumber", status, "purchaseOrderLineId", notes, "receivedById"
              )
              VALUES (
                ${line.productId}::int4, ${serialNumber}, 'in_stock', ${line.id}::int4,
                NULLIF(${note ?? ''}, ''), ${actor.id}::int4
              )
            `
              .affectedCount()
              .build(),
          );
        }
        await appendMovement(tx, {
          productId: line.productId,
          kind: 'po_receipt',
          onHandDelta: qty,
          reservedDelta: 0,
          onHandAfter: nextOnHand,
          reservedAfter: stock.reservedQty,
          purchaseOrderId: poId,
          serialNumber: serials.length === 1 ? serials[0] : `${serials.length} serials`,
          note: moveNote,
          actorId: actor.id,
        });
      } else {
        await appendMovement(tx, {
          productId: line.productId,
          kind: 'po_receipt',
          onHandDelta: qty,
          reservedDelta: 0,
          onHandAfter: nextOnHand,
          reservedAfter: stock.reservedQty,
          purchaseOrderId: poId,
          note: moveNote,
          actorId: actor.id,
        });
      }

      await tx.execute(
        tx.raw.sql`
          UPDATE "InventoryPurchaseOrderLine"
          SET "quantityReceived" = "quantityReceived" + ${qty}::int4
          WHERE id = ${line.id}::int4
        `
          .affectedCount()
          .build(),
      );
      await tx.execute(
        tx.raw.sql`
          UPDATE "InventoryStock"
          SET "onHandQty" = ${nextOnHand}::int4, "updatedAt" = now(), version = version + 1
          WHERE id = ${stock.id}::int4
        `
          .affectedCount()
          .build(),
      );

      const [{ openLines }] = await tx.query(
        tx.raw.sql`
          SELECT COUNT(*)::int AS "openLines"
          FROM "InventoryPurchaseOrderLine"
          WHERE "purchaseOrderId" = ${poId}::int4 AND "quantityReceived" < "quantityOrdered"
        `
          .returnsRow({ openLines: 'pg/int4@1' })
          .build(),
      );
      const nextStatus: PurchaseOrderStatus = openLines === 0 ? 'received' : 'partially_received';
      await tx.execute(
        tx.raw.sql`
          UPDATE "InventoryPurchaseOrder"
          SET status = ${nextStatus}, "updatedAt" = now(), version = version + 1
          WHERE id = ${poId}::int4
        `
          .affectedCount()
          .build(),
      );
      await audit(
        tx,
        actor.id,
        'inventory.po_received',
        `inventory_po:${poId}`,
        `Received ${line.sku} x${qty} on ${poNumber(poId)} -> ${nextStatus}`,
      );
      return { id: poId, status: nextStatus };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new InputError('A serial number in this receipt batch is already registered in inventory.');
    }
    throw error;
  }
}

export async function cancelPurchaseOrder(
  token: string | undefined,
  input: { purchaseOrderId: unknown; reason: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const poId = positiveId(input.purchaseOrderId, 'purchase order');
  const reason = requiredNote(input.reason, 'cancellation reason');
  const version = expectedVersion(input.expectedVersion);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'inventory.manage');
    const po = await lockPurchaseOrder(tx, poId);
    if (po.version !== version) {
      throw new InputError('This purchase order was updated by someone else. Reload and try again.');
    }
    if (po.status !== 'draft' && po.status !== 'ordered') {
      throw new InputError('Purchase orders with received goods or already cancelled cannot be cancelled.');
    }

    const [{ receivedAny }] = await tx.query(
      tx.raw.sql`
        SELECT COALESCE(SUM("quantityReceived"), 0)::int AS "receivedAny"
        FROM "InventoryPurchaseOrderLine" WHERE "purchaseOrderId" = ${poId}::int4
      `
        .returnsRow({ receivedAny: 'pg/int4@1' })
        .build(),
    );
    if (receivedAny > 0) {
      throw new InputError('Purchase orders with received stock cannot be cancelled.');
    }

    await tx.execute(
      tx.raw.sql`
        UPDATE "InventoryPurchaseOrder"
        SET status = 'cancelled', "cancelledById" = ${actor.id}::int4, "cancelledAt" = now(),
          "cancelReason" = ${reason}, "updatedAt" = now(), version = version + 1
        WHERE id = ${poId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'inventory.po_cancelled',
      `inventory_po:${poId}`,
      `Cancelled ${poNumber(poId)}: ${reason}`,
    );
    return { id: poId };
  });
}

// ---------------------------------------------------------------------------
// Order Reservations & Serial Dispatch Commands
// ---------------------------------------------------------------------------

export async function reserveOrderStock(
  token: string | undefined,
  input: {
    orderId: unknown;
    orderLineId?: unknown;
    productId: unknown;
    quantity: unknown;
    serialNumbers?: unknown;
    notes?: unknown;
  },
): Promise<{ id: number }> {
  const orderId = positiveId(input.orderId, 'sales order');
  const orderLineId = parseOptionalOrderLineId(input.orderLineId);
  const productId = positiveId(input.productId, 'product');
  const quantity = parsePositiveQty(input.quantity);
  const notes = optionalParagraph(input.notes, 'notes', 500);
  const parsedBatch = parseSerialList(input.serialNumbers);
  if (!parsedBatch.ok) throw new InputError(parsedBatch.reason);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'inventory.manage');

    // Lock order FIRST so cancelOrder and reserveOrderStock share strict SalesOrder -> InventoryStock ordering.
    const [order] = await tx.query(
      tx.raw.sql`SELECT id, status FROM "SalesOrder" WHERE id = ${orderId}::int4 FOR UPDATE`
        .returnsRow({ id: 'pg/int4@1', status: 'pg/text@1' })
        .build(),
    );
    if (!order) throw new InputError('Sales order not found.');
    if (order.status !== 'confirmed') {
      throw new InputError('Only confirmed sales orders can reserve warehouse stock.');
    }

    if (orderLineId !== null) {
      const [oLine] = await tx.query(
        tx.raw.sql`
          SELECT l.id, l."orderId", l."productId", l.quantity, COALESCE(p."isBundle", false) AS "isBundle"
          FROM "SalesOrderLine" l
          LEFT JOIN "Product" p ON p.id = l."productId"
          WHERE l.id = ${orderLineId}::int4
        `
          .returnsRow({
            id: 'pg/int4@1',
            orderId: 'pg/int4@1',
            productId: 'pg/int4@1',
            quantity: 'pg/int4@1',
            isBundle: 'pg/bool@1',
          })
          .build(),
      );
      if (!oLine || oLine.orderId !== orderId) {
        throw new InputError('Sales order line does not belong to this sales order.');
      }
      let requiredPerLine = oLine.quantity;
      if (oLine.productId !== null && oLine.productId !== productId) {
        if (!oLine.isBundle) {
          throw new InputError('Chosen SKU does not match this sales order line.');
        }
        const [comp] = await tx.query(
          tx.raw.sql`
            SELECT quantity FROM "ProductBundleItem"
            WHERE "bundleId" = ${oLine.productId}::int4 AND "componentId" = ${productId}::int4
          `
            .returnsRow({ quantity: 'pg/int4@1' })
            .build(),
        );
        if (!comp) {
          throw new InputError('Chosen SKU is not a component of this sales order bundle line.');
        }
        requiredPerLine = oLine.quantity * comp.quantity;
      }

      const [{ alreadyReserved }] = await tx.query(
        tx.raw.sql`
          SELECT COALESCE(SUM(quantity), 0)::int AS "alreadyReserved"
          FROM "InventoryReservation"
          WHERE "orderLineId" = ${orderLineId}::int4 AND "productId" = ${productId}::int4 AND status IN ('reserved', 'fulfilled')
        `
          .returnsRow({ alreadyReserved: 'pg/int4@1' })
          .build(),
      );
      if (alreadyReserved + quantity > requiredPerLine) {
        throw new InputError(
          `Order line requires ${requiredPerLine} unit(s) and ${alreadyReserved} are already reserved or fulfilled.`,
        );
      }
    }

    const { product, stock } = await lockStockOrCreate(tx, productId);
    const avail = availableQty(stock);
    if (quantity > avail) {
      throw new InputError(
        `Insufficient unreserved stock for ${product.sku}: requested ${quantity}, only ${avail} available.`,
      );
    }

    if (parsedBatch.serials.length > 0 && !stock.requiresSerial) {
      throw new InputError(`SKU ${product.sku} does not track serial numbers.`);
    }
    if (parsedBatch.serials.length > 0 && parsedBatch.serials.length !== quantity) {
      throw new InputError(
        `Either leave serials blank to allocate later, or pick exact ${quantity} serial number(s) (entered ${parsedBatch.serials.length}).`,
      );
    }

    const serialUnits =
      parsedBatch.serials.length > 0
        ? await lockSerialsByNumber(tx, parsedBatch.serials, productId, ['in_stock'])
        : [];

    const nextReserved = stock.reservedQty + quantity;
    const [created] = await tx.query(
      tx.raw.sql`
        INSERT INTO "InventoryReservation" (
          "orderId", "orderLineId", "productId", quantity, status, notes, "reservedById"
        )
        VALUES (
          ${orderId}::int4, NULLIF(${orderLineId ?? 0}::int4, 0), ${productId}::int4,
          ${quantity}::int4, 'reserved', NULLIF(${notes ?? ''}, ''), ${actor.id}::int4
        )
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );

    for (const u of serialUnits) {
      await tx.execute(
        tx.raw.sql`
          UPDATE "InventorySerialUnit"
          SET status = 'reserved', "reservationId" = ${created.id}::int4, "updatedAt" = now(), version = version + 1
          WHERE id = ${u.id}::int4
        `
          .affectedCount()
          .build(),
      );
    }

    await tx.execute(
      tx.raw.sql`
        UPDATE "InventoryStock"
        SET "reservedQty" = ${nextReserved}::int4, "updatedAt" = now(), version = version + 1
        WHERE id = ${stock.id}::int4
      `
        .affectedCount()
        .build(),
    );

    await appendMovement(tx, {
      productId,
      kind: 'reserved',
      onHandDelta: 0,
      reservedDelta: quantity,
      onHandAfter: stock.onHandQty,
      reservedAfter: nextReserved,
      reservationId: created.id,
      serialNumber: serialUnits.length === 1 ? serialUnits[0].serialNumber : serialUnits.length > 1 ? `${serialUnits.length} serials` : null,
      note: `Reserved for SO-${String(orderId).padStart(5, '0')}`,
      actorId: actor.id,
    });

    await audit(
      tx,
      actor.id,
      'inventory.stock_reserved',
      `inventory_res:${created.id}/sales_order:${orderId}`,
      `Reserved ${product.sku} x${quantity} (${reservationNumber(created.id)}) for SO-${String(orderId).padStart(5, '0')}`,
    );
    return { id: created.id };
  });
}

export async function assignReservationSerials(
  token: string | undefined,
  input: { reservationId: unknown; serialNumbers: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const resId = positiveId(input.reservationId, 'reservation');
  const version = expectedVersion(input.expectedVersion);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'inventory.manage');
    const [resMeta] = await tx.query(
      tx.raw.sql`SELECT "productId" FROM "InventoryReservation" WHERE id = ${resId}::int4`
        .returnsRow({ productId: 'pg/int4@1' })
        .build(),
    );
    if (!resMeta) throw new InputError('Reservation not found.');

    const { product, stock } = await lockStockOrCreate(tx, resMeta.productId);
    const res = await lockReservation(tx, resId);
    if (res.version !== version) {
      throw new InputError('This reservation was updated by someone else. Reload and try again.');
    }
    if (res.status !== 'reserved') {
      throw new InputError('Only active reservations can change serial allocations.');
    }
    if (!stock.requiresSerial) {
      throw new InputError(`SKU ${product.sku} is not serialized.`);
    }

    const serials = requireSerialBatch(input.serialNumbers, res.quantity);
    const currentUnits = await tx.query(
      tx.raw.sql`SELECT id, "serialNumber"::text AS "serialNumber" FROM "InventorySerialUnit" WHERE "reservationId" = ${resId}::int4 ORDER BY id ASC FOR UPDATE`
        .returnsRow({ id: 'pg/int4@1', serialNumber: 'pg/text@1' })
        .build(),
    );
    const targetSet = new Set(serials);
    for (const oldUnit of currentUnits) {
      if (!targetSet.has(oldUnit.serialNumber)) {
        await tx.execute(
          tx.raw.sql`
            UPDATE "InventorySerialUnit"
            SET status = 'in_stock', "reservationId" = NULL, "updatedAt" = now(), version = version + 1
            WHERE id = ${oldUnit.id}::int4
          `
            .affectedCount()
            .build(),
        );
      }
    }

    const units = await lockSerialsByNumber(tx, serials, res.productId, ['in_stock', 'reserved'], resId);
    for (const u of units) {
      if (u.status === 'in_stock') {
        await tx.execute(
          tx.raw.sql`
            UPDATE "InventorySerialUnit"
            SET status = 'reserved', "reservationId" = ${resId}::int4, "updatedAt" = now(), version = version + 1
            WHERE id = ${u.id}::int4
          `
            .affectedCount()
            .build(),
        );
      }
    }

    await tx.execute(
      tx.raw.sql`UPDATE "InventoryReservation" SET version = version + 1 WHERE id = ${resId}::int4`
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'inventory.reservation_serials',
      `inventory_res:${resId}`,
      `Assigned ${units.length} serial(s) to ${reservationNumber(resId)}`,
    );
    return { id: resId };
  });
}

export async function fulfillReservation(
  token: string | undefined,
  input: {
    reservationId: unknown;
    serialNumbers?: unknown;
    machineId?: unknown;
    expectedVersion: unknown;
  },
): Promise<{ id: number }> {
  const resId = positiveId(input.reservationId, 'reservation');
  const machineId = parseOptionalMachineId(input.machineId);
  const version = expectedVersion(input.expectedVersion);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'inventory.manage');
    const [resMeta] = await tx.query(
      tx.raw.sql`SELECT "productId" FROM "InventoryReservation" WHERE id = ${resId}::int4`
        .returnsRow({ productId: 'pg/int4@1' })
        .build(),
    );
    if (!resMeta) throw new InputError('Reservation not found.');

    if (machineId) {
      const dev = await tx.orm.public.PosInstallation.select('machineId').where({ machineId }).first();
      if (!dev) throw new InputError('Linked POS device machine ID was not found in PosInstallation.');
    }

    const { product, stock } = await lockStockOrCreate(tx, resMeta.productId);
    const res = await lockReservation(tx, resId);
    if (res.version !== version) {
      throw new InputError('This reservation was updated by someone else. Reload and try again.');
    }
    if (res.status !== 'reserved') {
      throw new InputError('Only active reservations can be fulfilled/dispatched.');
    }

    const parsedBatch = parseSerialList(input.serialNumbers);
    if (!parsedBatch.ok) throw new InputError(parsedBatch.reason);
    if (!stock.requiresSerial && parsedBatch.serials.length > 0) {
      throw new InputError(`SKU ${product.sku} is not serialized.`);
    }

    let dispatchedUnits: { id: number; serialNumber: string }[] = [];
    if (stock.requiresSerial) {
      const preAssigned = await tx.query(
        tx.raw.sql`
          SELECT id, "serialNumber"::text AS "serialNumber"
          FROM "InventorySerialUnit"
          WHERE "reservationId" = ${resId}::int4 AND status = 'reserved'
          ORDER BY "serialNumber" ASC
          FOR UPDATE
        `
          .returnsRow({ id: 'pg/int4@1', serialNumber: 'pg/text@1' })
          .build(),
      );

      if (parsedBatch.serials.length > 0) {
        if (parsedBatch.serials.length !== res.quantity) {
          throw new InputError(`Enter all ${res.quantity} serial number(s) to dispatch this reservation.`);
        }
        // Release any different pre-assigned serials and bind requested ones.
        const targetSet = new Set(parsedBatch.serials);
        for (const old of preAssigned) {
          if (!targetSet.has(old.serialNumber)) {
            await tx.execute(
              tx.raw.sql`
                UPDATE "InventorySerialUnit"
                SET status = 'in_stock', "reservationId" = NULL, "updatedAt" = now(), version = version + 1
                WHERE id = ${old.id}::int4
              `
                .affectedCount()
                .build(),
            );
          }
        }
        const units = await lockSerialsByNumber(
          tx,
          parsedBatch.serials,
          res.productId,
          ['in_stock', 'reserved'],
          resId,
        );
        dispatchedUnits = units.map((u) => ({ id: u.id, serialNumber: u.serialNumber }));
      } else if (preAssigned.length === res.quantity) {
        dispatchedUnits = preAssigned;
      } else {
        throw new InputError(
          `Serialized SKU ${product.sku} requires selecting all ${res.quantity} serial number(s) before dispatching.`,
        );
      }

      for (const u of dispatchedUnits) {
        await tx.execute(
          tx.raw.sql`
            UPDATE "InventorySerialUnit"
            SET status = 'dispatched',
              "reservationId" = ${resId}::int4,
              "machineId" = COALESCE(NULLIF(${machineId ?? ''}, ''), "machineId"),
              "dispatchedAt" = now(),
              "updatedAt" = now(),
              version = version + 1
            WHERE id = ${u.id}::int4
          `
            .affectedCount()
            .build(),
        );
      }
    }

    const nextOnHand = stock.onHandQty - res.quantity;
    const nextReserved = stock.reservedQty - res.quantity;
    if (nextOnHand < 0 || nextReserved < 0 || nextReserved > nextOnHand) {
      throw new InputError('Stock balance mismatch prevents fulfillment.');
    }

    await tx.execute(
      tx.raw.sql`
        UPDATE "InventoryStock"
        SET "onHandQty" = ${nextOnHand}::int4, "reservedQty" = ${nextReserved}::int4,
          "updatedAt" = now(), version = version + 1
        WHERE id = ${stock.id}::int4
      `
        .affectedCount()
        .build(),
    );

    await tx.execute(
      tx.raw.sql`
        UPDATE "InventoryReservation"
        SET status = 'fulfilled', "fulfilledById" = ${actor.id}::int4, "fulfilledAt" = now(), version = version + 1
        WHERE id = ${resId}::int4
      `
        .affectedCount()
        .build(),
    );

    await appendMovement(tx, {
      productId: res.productId,
      kind: 'dispatched',
      onHandDelta: -res.quantity,
      reservedDelta: -res.quantity,
      onHandAfter: nextOnHand,
      reservedAfter: nextReserved,
      reservationId: resId,
      serialNumber:
        dispatchedUnits.length === 1
          ? dispatchedUnits[0].serialNumber
          : dispatchedUnits.length > 1
            ? `${dispatchedUnits.length} serials`
            : null,
      note: `Dispatched ${reservationNumber(resId)} for SO-${String(res.orderId).padStart(5, '0')}`,
      actorId: actor.id,
    });

    await audit(
      tx,
      actor.id,
      'inventory.reservation_fulfilled',
      `inventory_res:${resId}/sales_order:${res.orderId}`,
      `Fulfilled ${reservationNumber(resId)} (${product.sku} x${res.quantity})`,
    );
    return { id: resId };
  });
}

export async function releaseReservation(
  token: string | undefined,
  input: { reservationId: unknown; reason: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const resId = positiveId(input.reservationId, 'reservation');
  const reason = requiredNote(input.reason, 'release reason');
  const version = expectedVersion(input.expectedVersion);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'inventory.manage');
    const [resMeta] = await tx.query(
      tx.raw.sql`SELECT "productId" FROM "InventoryReservation" WHERE id = ${resId}::int4`
        .returnsRow({ productId: 'pg/int4@1' })
        .build(),
    );
    if (!resMeta) throw new InputError('Reservation not found.');

    const { product, stock } = await lockStockOrCreate(tx, resMeta.productId);
    const res = await lockReservation(tx, resId);
    if (res.version !== version) {
      throw new InputError('This reservation was updated by someone else. Reload and try again.');
    }
    if (res.status !== 'reserved') {
      throw new InputError('Only active reservations can be released.');
    }

    const assignedUnits = await tx.query(
      tx.raw.sql`
        SELECT id, "serialNumber"::text AS "serialNumber"
        FROM "InventorySerialUnit"
        WHERE "reservationId" = ${resId}::int4 AND status = 'reserved'
        ORDER BY id ASC
        FOR UPDATE
      `
        .returnsRow({ id: 'pg/int4@1', serialNumber: 'pg/text@1' })
        .build(),
    );
    for (const u of assignedUnits) {
      await tx.execute(
        tx.raw.sql`
          UPDATE "InventorySerialUnit"
          SET status = 'in_stock', "reservationId" = NULL, "updatedAt" = now(), version = version + 1
          WHERE id = ${u.id}::int4
        `
          .affectedCount()
          .build(),
      );
    }

    const nextReserved = Math.max(0, stock.reservedQty - res.quantity);
    await tx.execute(
      tx.raw.sql`
        UPDATE "InventoryStock"
        SET "reservedQty" = ${nextReserved}::int4, "updatedAt" = now(), version = version + 1
        WHERE id = ${stock.id}::int4
      `
        .affectedCount()
        .build(),
    );

    await tx.execute(
      tx.raw.sql`
        UPDATE "InventoryReservation"
        SET status = 'released', "releasedById" = ${actor.id}::int4, "releasedAt" = now(),
          "releaseReason" = ${reason}, version = version + 1
        WHERE id = ${resId}::int4
      `
        .affectedCount()
        .build(),
    );

    await appendMovement(tx, {
      productId: res.productId,
      kind: 'released',
      onHandDelta: 0,
      reservedDelta: -res.quantity,
      onHandAfter: stock.onHandQty,
      reservedAfter: nextReserved,
      reservationId: resId,
      serialNumber:
        assignedUnits.length === 1
          ? assignedUnits[0].serialNumber
          : assignedUnits.length > 1
            ? `${assignedUnits.length} serials`
            : null,
      note: `Released ${reservationNumber(resId)}: ${reason}`,
      actorId: actor.id,
    });

    await audit(
      tx,
      actor.id,
      'inventory.reservation_released',
      `inventory_res:${resId}/sales_order:${res.orderId}`,
      `Released ${reservationNumber(resId)} (${product.sku} x${res.quantity})`,
    );
    return { id: resId };
  });
}
