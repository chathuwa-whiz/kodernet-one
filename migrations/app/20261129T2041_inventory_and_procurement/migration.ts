#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/95bb5d9eadd47447e3d7f2a18dba99e7d2c8eeeb6093c062e7bbfd9cb4f28695/contract';
import startContract from '../../snapshots/95bb5d9eadd47447e3d7f2a18dba99e7d2c8eeeb6093c062e7bbfd9cb4f28695/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/c6fcf31a6eef8ca0c8b44388f35094af1db822e38cdf02b71b14912f6516de6f/contract';
import endContract from '../../snapshots/c6fcf31a6eef8ca0c8b44388f35094af1db822e38cdf02b71b14912f6516de6f/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'InventoryMovement',
        columns: [
          col('actorId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('note', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('onHandAfter', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('onHandDelta', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('productId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('purchaseOrderId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('reservationId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('reservedAfter', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('reservedDelta', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('serialNumber', 'character varying(80)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 80 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'InventoryMovement_kind_check_57ac9101',
            sql`"kind" IN ('po_receipt', 'adjustment_in', 'adjustment_out', 'reserved', 'released', 'dispatched', 'returned')`,
          ),
          checkExpression(
            'inv_movement_balances_bc26db00',
            sql`"onHandAfter" >= 0 AND "reservedAfter" >= 0 AND "reservedAfter" <= "onHandAfter"`,
          ),
          checkExpression(
            'inv_movement_nonzero_86e4b7ec',
            sql`"onHandDelta" <> 0 OR "reservedDelta" <> 0`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'InventoryPurchaseOrder',
        columns: [
          col('cancelReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('cancelledAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('cancelledById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('currency', 'character(3)', {
            notNull: true,
            default: lit('LKR'),
            codecRef: { codecId: 'sql/char@1', typeParams: { length: 3 } },
          }),
          col('expectedOn', 'date', { codecRef: { codecId: 'pg/date-string@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('orderedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('orderedById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('reference', 'character varying(80)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 80 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('draft'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('subtotal', 'numeric(18,2)', {
            notNull: true,
            default: lit('0.00'),
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('supplierId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('version', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'InventoryPurchaseOrder_status_check_2c5652ce',
            sql`"status" IN ('draft', 'ordered', 'partially_received', 'received', 'cancelled')`,
          ),
          checkExpression(
            'inv_po_cancelled_389ab2f7',
            sql`status <> 'cancelled' OR ("cancelledById" IS NOT NULL AND "cancelledAt" IS NOT NULL AND "cancelReason" IS NOT NULL)`,
          ),
          checkExpression('inv_po_currency_c6d8a335', sql`currency ~ '^[A-Z]{3}$'`),
          checkExpression(
            'inv_po_ordered_94691ce5',
            sql`status NOT IN ('ordered', 'partially_received', 'received') OR ("orderedById" IS NOT NULL AND "orderedAt" IS NOT NULL)`,
          ),
          checkExpression('inv_po_subtotal_3ccfff9f', sql`subtotal >= 0`),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'InventoryPurchaseOrderLine',
        columns: [
          col('description', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('lineTotal', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('position', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('productId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('purchaseOrderId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('quantityOrdered', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('quantityReceived', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('sku', 'character varying(40)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
          }),
          col('unitCost', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'inv_po_line_amounts_cd1cdb0a',
            sql`"unitCost" >= 0 AND "lineTotal" = "quantityOrdered" * "unitCost"`,
          ),
          checkExpression(
            'inv_po_line_qty_89fd0d13',
            sql`"quantityOrdered" > 0 AND "quantityOrdered" <= 100000 AND "quantityReceived" >= 0 AND "quantityReceived" <= "quantityOrdered"`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'InventoryReservation',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('fulfilledAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('fulfilledById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('orderId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('orderLineId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('productId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('quantity', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('releaseReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('releasedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('releasedById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('reservedById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('reserved'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('version', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'InventoryReservation_status_check_141f9118',
            sql`"status" IN ('reserved', 'fulfilled', 'released')`,
          ),
          checkExpression(
            'inv_reservation_fulfilled_87e81b95',
            sql`status <> 'fulfilled' OR ("fulfilledById" IS NOT NULL AND "fulfilledAt" IS NOT NULL)`,
          ),
          checkExpression('inv_reservation_qty_885a5d9c', sql`quantity > 0 AND quantity <= 100000`),
          checkExpression(
            'inv_reservation_released_7f4258da',
            sql`status <> 'released' OR ("releasedById" IS NOT NULL AND "releasedAt" IS NOT NULL AND "releaseReason" IS NOT NULL)`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'InventorySerialUnit',
        columns: [
          col('dispatchedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('machineId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('productId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('purchaseOrderLineId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('receivedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('receivedById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('reservationId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('serialNumber', 'character varying(80)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 80 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('in_stock'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('version', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'InventorySerialUnit_status_check_743a838d',
            sql`"status" IN ('in_stock', 'reserved', 'dispatched', 'returned', 'retired')`,
          ),
          checkExpression(
            'inv_serial_dispatched_8c1d8679',
            sql`status <> 'dispatched' OR "dispatchedAt" IS NOT NULL`,
          ),
          checkExpression(
            'inv_serial_reserved_3ea92d27',
            sql`status <> 'reserved' OR "reservationId" IS NOT NULL`,
          ),
          checkExpression(
            'inv_serial_unreserved_1312417e',
            sql`status NOT IN ('in_stock', 'returned', 'retired') OR "reservationId" IS NULL`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'InventoryStock',
        columns: [
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('onHandQty', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('productId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('reorderLevel', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('requiresSerial', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('reservedQty', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('version', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'inv_stock_non_negative_572654af',
            sql`"onHandQty" >= 0 AND "reservedQty" >= 0 AND "reorderLevel" >= 0`,
          ),
          checkExpression(
            'inv_stock_reserved_within_hand_dff68ab8',
            sql`"reservedQty" <= "onHandQty"`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'InventorySupplier',
        columns: [
          col('address', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('code', 'character varying(40)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
          }),
          col('contactName', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('currency', 'character(3)', {
            notNull: true,
            default: lit('LKR'),
            codecRef: { codecId: 'sql/char@1', typeParams: { length: 3 } },
          }),
          col('email', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('leadTimeDays', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('phone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('active'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('version', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'InventorySupplier_status_check_11063666',
            sql`"status" IN ('active', 'inactive')`,
          ),
          checkExpression('inv_supplier_code_f08882b7', sql`code ~ '^[A-Z0-9][A-Z0-9._-]{1,39}$'`),
          checkExpression('inv_supplier_currency_c6d8a335', sql`currency ~ '^[A-Z]{3}$'`),
          checkExpression(
            'inv_supplier_lead_days_581da65d',
            sql`"leadTimeDays" IS NULL OR ("leadTimeDays" >= 0 AND "leadTimeDays" <= 365)`,
          ),
        ],
      }),
      this.addUnique({
        schema: 'public',
        table: 'InventoryPurchaseOrderLine',
        constraint: 'InventoryPurchaseOrderLine_purchaseOrderId_position_key',
        columns: ['purchaseOrderId', 'position'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'InventoryPurchaseOrderLine',
        constraint: 'InventoryPurchaseOrderLine_purchaseOrderId_productId_key',
        columns: ['purchaseOrderId', 'productId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'InventorySerialUnit',
        constraint: 'InventorySerialUnit_serialNumber_key',
        columns: ['serialNumber'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'InventoryStock',
        constraint: 'InventoryStock_productId_key',
        columns: ['productId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'InventorySupplier',
        constraint: 'InventorySupplier_code_key',
        columns: ['code'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryMovement',
        index: 'InventoryMovement_actorId_idx_a58f6b4b',
        columns: ['actorId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryMovement',
        index: 'InventoryMovement_kind_createdAt_idx_a3b548ae',
        columns: ['kind', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryMovement',
        index: 'InventoryMovement_productId_createdAt_idx_58d1a09b',
        columns: ['productId', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryMovement',
        index: 'InventoryMovement_productId_idx_5858600a',
        columns: ['productId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryMovement',
        index: 'InventoryMovement_purchaseOrderId_idx_3e3a8c45',
        columns: ['purchaseOrderId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryMovement',
        index: 'InventoryMovement_reservationId_idx_868923bb',
        columns: ['reservationId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryPurchaseOrder',
        index: 'InventoryPurchaseOrder_cancelledById_idx_03ce7bea',
        columns: ['cancelledById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryPurchaseOrder',
        index: 'InventoryPurchaseOrder_createdById_idx_8bf640ed',
        columns: ['createdById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryPurchaseOrder',
        index: 'InventoryPurchaseOrder_orderedById_idx_733df3e3',
        columns: ['orderedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryPurchaseOrder',
        index: 'InventoryPurchaseOrder_status_expectedOn_idx_60f58d0d',
        columns: ['status', 'expectedOn'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryPurchaseOrder',
        index: 'InventoryPurchaseOrder_supplierId_createdAt_idx_3915188f',
        columns: ['supplierId', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryPurchaseOrder',
        index: 'InventoryPurchaseOrder_supplierId_idx_c4d9a8b9',
        columns: ['supplierId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryPurchaseOrderLine',
        index: 'InventoryPurchaseOrderLine_productId_idx_5858600a',
        columns: ['productId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryPurchaseOrderLine',
        index: 'InventoryPurchaseOrderLine_purchaseOrderId_idx_3e3a8c45',
        columns: ['purchaseOrderId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryReservation',
        index: 'InventoryReservation_fulfilledById_idx_48cca25b',
        columns: ['fulfilledById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryReservation',
        index: 'InventoryReservation_orderId_idx_d284871b',
        columns: ['orderId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryReservation',
        index: 'InventoryReservation_orderId_status_idx_ec049a01',
        columns: ['orderId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryReservation',
        index: 'InventoryReservation_orderLineId_idx_8a2d9c7f',
        columns: ['orderLineId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryReservation',
        index: 'InventoryReservation_productId_idx_5858600a',
        columns: ['productId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryReservation',
        index: 'InventoryReservation_productId_status_idx_285a0d76',
        columns: ['productId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryReservation',
        index: 'InventoryReservation_releasedById_idx_f27c26c4',
        columns: ['releasedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventoryReservation',
        index: 'InventoryReservation_reservedById_idx_18189388',
        columns: ['reservedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventorySerialUnit',
        index: 'InventorySerialUnit_machineId_idx_285fc70b',
        columns: ['machineId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventorySerialUnit',
        index: 'InventorySerialUnit_productId_idx_5858600a',
        columns: ['productId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventorySerialUnit',
        index: 'InventorySerialUnit_productId_status_idx_285a0d76',
        columns: ['productId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventorySerialUnit',
        index: 'InventorySerialUnit_purchaseOrderLineId_idx_0b6b66fb',
        columns: ['purchaseOrderLineId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventorySerialUnit',
        index: 'InventorySerialUnit_receivedById_idx_78db0ce0',
        columns: ['receivedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventorySerialUnit',
        index: 'InventorySerialUnit_reservationId_idx_868923bb',
        columns: ['reservationId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventorySupplier',
        index: 'InventorySupplier_createdById_idx_8bf640ed',
        columns: ['createdById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InventorySupplier',
        index: 'InventorySupplier_status_name_idx_c8d75216',
        columns: ['status', 'name'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventoryMovement',
        foreignKey: {
          name: 'InventoryMovement_productId_fkey',
          columns: ['productId'],
          references: { schema: 'public', table: 'Product', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventoryMovement',
        foreignKey: {
          name: 'InventoryMovement_purchaseOrderId_fkey',
          columns: ['purchaseOrderId'],
          references: { schema: 'public', table: 'InventoryPurchaseOrder', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventoryMovement',
        foreignKey: {
          name: 'InventoryMovement_reservationId_fkey',
          columns: ['reservationId'],
          references: { schema: 'public', table: 'InventoryReservation', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventoryMovement',
        foreignKey: {
          name: 'InventoryMovement_actorId_fkey',
          columns: ['actorId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventoryPurchaseOrder',
        foreignKey: {
          name: 'InventoryPurchaseOrder_supplierId_fkey',
          columns: ['supplierId'],
          references: { schema: 'public', table: 'InventorySupplier', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventoryPurchaseOrder',
        foreignKey: {
          name: 'InventoryPurchaseOrder_createdById_fkey',
          columns: ['createdById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventoryPurchaseOrder',
        foreignKey: {
          name: 'InventoryPurchaseOrder_orderedById_fkey',
          columns: ['orderedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventoryPurchaseOrder',
        foreignKey: {
          name: 'InventoryPurchaseOrder_cancelledById_fkey',
          columns: ['cancelledById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventoryPurchaseOrderLine',
        foreignKey: {
          name: 'InventoryPurchaseOrderLine_purchaseOrderId_fkey',
          columns: ['purchaseOrderId'],
          references: { schema: 'public', table: 'InventoryPurchaseOrder', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventoryPurchaseOrderLine',
        foreignKey: {
          name: 'InventoryPurchaseOrderLine_productId_fkey',
          columns: ['productId'],
          references: { schema: 'public', table: 'Product', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventoryReservation',
        foreignKey: {
          name: 'InventoryReservation_orderId_fkey',
          columns: ['orderId'],
          references: { schema: 'public', table: 'SalesOrder', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventoryReservation',
        foreignKey: {
          name: 'InventoryReservation_orderLineId_fkey',
          columns: ['orderLineId'],
          references: { schema: 'public', table: 'SalesOrderLine', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventoryReservation',
        foreignKey: {
          name: 'InventoryReservation_productId_fkey',
          columns: ['productId'],
          references: { schema: 'public', table: 'Product', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventoryReservation',
        foreignKey: {
          name: 'InventoryReservation_reservedById_fkey',
          columns: ['reservedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventoryReservation',
        foreignKey: {
          name: 'InventoryReservation_fulfilledById_fkey',
          columns: ['fulfilledById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventoryReservation',
        foreignKey: {
          name: 'InventoryReservation_releasedById_fkey',
          columns: ['releasedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventorySerialUnit',
        foreignKey: {
          name: 'InventorySerialUnit_productId_fkey',
          columns: ['productId'],
          references: { schema: 'public', table: 'Product', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventorySerialUnit',
        foreignKey: {
          name: 'InventorySerialUnit_purchaseOrderLineId_fkey',
          columns: ['purchaseOrderLineId'],
          references: { schema: 'public', table: 'InventoryPurchaseOrderLine', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventorySerialUnit',
        foreignKey: {
          name: 'InventorySerialUnit_reservationId_fkey',
          columns: ['reservationId'],
          references: { schema: 'public', table: 'InventoryReservation', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventorySerialUnit',
        foreignKey: {
          name: 'InventorySerialUnit_machineId_fkey',
          columns: ['machineId'],
          references: { schema: 'public', table: 'PosInstallation', columns: ['machineId'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventorySerialUnit',
        foreignKey: {
          name: 'InventorySerialUnit_receivedById_fkey',
          columns: ['receivedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventoryStock',
        foreignKey: {
          name: 'InventoryStock_productId_fkey',
          columns: ['productId'],
          references: { schema: 'public', table: 'Product', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InventorySupplier',
        foreignKey: {
          name: 'InventorySupplier_createdById_fkey',
          columns: ['createdById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
