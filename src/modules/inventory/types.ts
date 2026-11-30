// Client-safe Inventory & Procurement DTOs, constants and pure stock helpers.

import { centsToDecimal, parseMoney } from '@/lib/money';

export const SUPPLIER_STATUSES = ['active', 'inactive'] as const;
export type SupplierStatus = (typeof SUPPLIER_STATUSES)[number];
export const SUPPLIER_STATUS_LABELS: Record<SupplierStatus, string> = {
  active: 'Active',
  inactive: 'Inactive',
};

export const PO_STATUSES = [
  'draft',
  'ordered',
  'partially_received',
  'received',
  'cancelled',
] as const;
export type PurchaseOrderStatus = (typeof PO_STATUSES)[number];
export const PO_STATUS_LABELS: Record<PurchaseOrderStatus, string> = {
  draft: 'Draft',
  ordered: 'Ordered',
  partially_received: 'Partially received',
  received: 'Received',
  cancelled: 'Cancelled',
};

export const SERIAL_STATUSES = [
  'in_stock',
  'reserved',
  'dispatched',
  'returned',
  'retired',
] as const;
export type SerialStatus = (typeof SERIAL_STATUSES)[number];
export const SERIAL_STATUS_LABELS: Record<SerialStatus, string> = {
  in_stock: 'In stock',
  reserved: 'Reserved',
  dispatched: 'Dispatched',
  returned: 'Returned',
  retired: 'Retired',
};

export const RESERVATION_STATUSES = ['reserved', 'fulfilled', 'released'] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];
export const RESERVATION_STATUS_LABELS: Record<ReservationStatus, string> = {
  reserved: 'Reserved',
  fulfilled: 'Fulfilled',
  released: 'Released',
};

export const MOVEMENT_KINDS = [
  'po_receipt',
  'adjustment_in',
  'adjustment_out',
  'reserved',
  'released',
  'dispatched',
  'returned',
] as const;
export type MovementKind = (typeof MOVEMENT_KINDS)[number];
export const MOVEMENT_KIND_LABELS: Record<MovementKind, string> = {
  po_receipt: 'PO receipt',
  adjustment_in: 'Stock in',
  adjustment_out: 'Stock out',
  reserved: 'Reserved',
  released: 'Released',
  dispatched: 'Dispatched',
  returned: 'Returned',
};

export const INVENTORY_TABS = [
  'stock',
  'purchase_orders',
  'reservations',
  'serials',
  'suppliers',
  'movements',
] as const;
export type InventoryTab = (typeof INVENTORY_TABS)[number];

export const INVENTORY_PAGE_SIZE = 25;
export const MAX_INVENTORY_PAGE = 200;
export const MAX_PO_LINES = 50;
export const SUPPLIER_CODE_PATTERN = /^[A-Z0-9][A-Z0-9._-]{1,39}$/;
export const SERIAL_NUMBER_PATTERN = /^[A-Z0-9][A-Z0-9._/-]{1,79}$/;

export const supplierNumber = (id: number) => `SUP-${String(id).padStart(5, '0')}`;
export const poNumber = (id: number) => `PO-${String(id).padStart(5, '0')}`;
export const reservationNumber = (id: number) => `RES-${String(id).padStart(5, '0')}`;

export function availableQty(stock: { onHandQty: number; reservedQty: number }): number {
  return Math.max(0, stock.onHandQty - stock.reservedQty);
}

export function isLowStock(stock: {
  onHandQty: number;
  reservedQty: number;
  reorderLevel: number;
}): boolean {
  return stock.reorderLevel > 0 && availableQty(stock) <= stock.reorderLevel;
}

/** Parses comma/newline/whitespace-separated serial strings, normalizes uppercase and blocks in-batch duplicates. */
export function parseSerialList(raw: unknown): { ok: true; serials: string[] } | { ok: false; reason: string } {
  const tokens = Array.isArray(raw)
    ? raw.map((item) => (typeof item === 'string' ? item.trim() : ''))
    : typeof raw === 'string'
      ? raw
          .split(/[\r\n,;]+/)
          .map((item) => item.trim())
      : [];

  const cleaned = tokens.filter(Boolean).map((s) => s.toUpperCase());
  const seen = new Set<string>();
  for (const serial of cleaned) {
    if (!SERIAL_NUMBER_PATTERN.test(serial)) {
      return {
        ok: false,
        reason: `Invalid serial number "${serial}". Use 2–80 characters (letters, digits, dot, dash, underscore or slash).`,
      };
    }
    if (seen.has(serial)) {
      return { ok: false, reason: `Duplicate serial number "${serial}" in batch.` };
    }
    seen.add(serial);
  }
  return { ok: true, serials: cleaned };
}

/** Exact PO line total computation shared by client form preview and server validation. */
export function computePoLineTotal(quantity: number, unitCostInput: string):
  | { ok: true; unitCost: string; lineTotal: string; unitCostCents: bigint; lineTotalCents: bigint }
  | { ok: false; reason: string } {
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100000) {
    return { ok: false, reason: 'Quantity must be a whole number from 1 to 100,000.' };
  }
  const parsed = parseMoney(unitCostInput);
  if (!parsed.ok) return { ok: false, reason: `Unit cost ${parsed.reason}.` };
  if (parsed.cents < BigInt(0)) return { ok: false, reason: 'Unit cost cannot be negative.' };
  const lineTotalCents = parsed.cents * BigInt(quantity);
  return {
    ok: true,
    unitCost: centsToDecimal(parsed.cents),
    lineTotal: centsToDecimal(lineTotalCents),
    unitCostCents: parsed.cents,
    lineTotalCents,
  };
}

export interface InventorySupplierRow {
  id: number;
  code: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  currency: string;
  leadTimeDays: number | null;
  status: SupplierStatus;
  poCount: number;
  version: number;
  updatedAt: string;
}

export interface InventoryStockRow {
  productId: number;
  sku: string;
  productName: string;
  kind: string;
  productStatus: string;
  requiresSerial: boolean;
  onHandQty: number;
  reservedQty: number;
  availableQty: number;
  reorderLevel: number;
  lowStock: boolean;
  inStockSerialCount: number;
  version: number;
  updatedAt: string;
}

export interface PurchaseOrderRow {
  id: number;
  supplierId: number;
  supplierCode: string;
  supplierName: string;
  status: PurchaseOrderStatus;
  currency: string;
  expectedOn: string | null;
  reference: string | null;
  subtotal: string;
  lineCount: number;
  unitsOrdered: number;
  unitsReceived: number;
  createdByName: string | null;
  createdAt: string;
  version: number;
}

export interface PurchaseOrderLineRecord {
  id: number;
  position: number;
  productId: number;
  sku: string;
  description: string;
  requiresSerial: boolean;
  quantityOrdered: number;
  quantityReceived: number;
  remainingQty: number;
  unitCost: string;
  lineTotal: string;
}

export interface InventoryReservationRow {
  id: number;
  orderId: number;
  orderBusinessName: string;
  orderLineId: number | null;
  productId: number;
  sku: string;
  productName: string;
  requiresSerial: boolean;
  quantity: number;
  status: ReservationStatus;
  assignedSerials: string[];
  notes: string | null;
  reservedByName: string | null;
  createdAt: string;
  fulfilledAt: string | null;
  releasedAt: string | null;
  releaseReason: string | null;
  version: number;
}

export interface InventorySerialRow {
  id: number;
  productId: number;
  sku: string;
  productName: string;
  serialNumber: string;
  status: SerialStatus;
  purchaseOrderId: number | null;
  reservationId: number | null;
  orderId: number | null;
  machineId: string | null;
  deviceLabel: string | null;
  notes: string | null;
  receivedByName: string | null;
  receivedAt: string;
  dispatchedAt: string | null;
  version: number;
}

export interface InventoryMovementRow {
  id: number;
  productId: number;
  sku: string;
  productName: string;
  kind: MovementKind;
  onHandDelta: number;
  reservedDelta: number;
  onHandAfter: number;
  reservedAfter: number;
  purchaseOrderId: number | null;
  reservationId: number | null;
  serialNumber: string | null;
  note: string;
  actorName: string | null;
  createdAt: string;
}

export interface InventoryProductOption {
  id: number;
  sku: string;
  name: string;
  kind: string;
  currency: string;
  cost: string | null;
  requiresSerial: boolean | null;
  onHandQty: number;
  availableQty: number;
}

export interface InventorySupplierOption {
  id: number;
  code: string;
  name: string;
  currency: string;
}

export interface InventoryOrderOption {
  id: number;
  businessName: string;
  currency: string;
  lines: {
    lineId: number;
    productId: number | null;
    sku: string | null;
    description: string;
    quantity: number;
    isBundle: boolean;
    bundleComponents: {
      productId: number;
      sku: string;
      name: string;
      requiredQty: number;
    }[];
  }[];
}

export interface InventoryDeviceOption {
  machineId: string;
  label: string;
}

export interface InventoryWorkspaceView {
  actorPermissions: string[];
  today: string;
  tab: InventoryTab;
  counts: {
    skuCount: number;
    onHandTotal: number;
    reservedTotal: number;
    lowStockCount: number;
    openPoCount: number;
    activeReservationCount: number;
    serialInStockCount: number;
  };
  stock: InventoryStockRow[];
  purchaseOrders: PurchaseOrderRow[];
  reservations: InventoryReservationRow[];
  serials: InventorySerialRow[];
  suppliers: InventorySupplierRow[];
  movements: InventoryMovementRow[];
  products: InventoryProductOption[];
  supplierOptions: InventorySupplierOption[];
  confirmedOrders: InventoryOrderOption[];
  devices: InventoryDeviceOption[];
  filter: {
    status: string;
    q: string;
    page: number;
    pageCount: number;
    matching: number;
  };
}

export interface PurchaseOrderDetailView {
  actorPermissions: string[];
  today: string;
  po: {
    id: number;
    supplierId: number;
    supplierCode: string;
    supplierName: string;
    status: PurchaseOrderStatus;
    currency: string;
    expectedOn: string | null;
    reference: string | null;
    notes: string | null;
    subtotal: string;
    createdByName: string | null;
    createdAt: string;
    orderedByName: string | null;
    orderedAt: string | null;
    cancelledByName: string | null;
    cancelledAt: string | null;
    cancelReason: string | null;
    version: number;
  };
  lines: PurchaseOrderLineRecord[];
  movements: InventoryMovementRow[];
  serials: InventorySerialRow[];
  addableProducts: InventoryProductOption[];
}

export interface OrderInventorySummary {
  reservations: InventoryReservationRow[];
}
