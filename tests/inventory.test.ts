import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { addCalendarDays, colomboToday } from '@/lib/format';
import { addBundleComponent, createProduct } from '@/modules/catalog/service';
import { administer, bootstrap } from '@/modules/identity/admin';
import { AccessError } from '@/modules/identity/policy';
import { signIn } from '@/modules/identity/store';
import {
  addPurchaseOrderLine,
  adjustStock,
  assignReservationSerials,
  cancelPurchaseOrder,
  configureStockSku,
  createPurchaseOrder,
  createSupplier,
  fulfillReservation,
  getInventoryWorkspace,
  getPurchaseOrderDetail,
  receivePurchaseOrderLine,
  releaseReservation,
  removePurchaseOrderLine,
  reserveOrderStock,
  returnSerialUnit,
  setSupplierStatus,
  submitPurchaseOrder,
  updateSupplier,
} from '@/modules/inventory/service';
import {
  availableQty,
  computePoLineTotal,
  isLowStock,
  parseSerialList,
  poNumber,
  reservationNumber,
  supplierNumber,
} from '@/modules/inventory/types';
import { registerPosDevice } from '@/modules/licensing/pos-protocol';
import {
  cancelOrder,
  createOrderFromQuotation,
  createQuotation,
  getOrderDetail,
  getQuotationDetail,
  transitionQuotation,
} from '@/modules/sales/quotation-service';
import { createLead } from '@/modules/sales/service';
import { db } from '@/prisma/db';

// All supplier, SKU, serial, order and customer data below is synthetic.
after(() => db.close());

const rejects = (promise: Promise<unknown>, pattern: RegExp) =>
  assert.rejects(promise, (e: unknown) => {
    assert.ok(e instanceof Error, `Expected Error, got ${String(e)}`);
    assert.match(e.message, pattern);
    return true;
  });

test('Inventory pure helpers: references, stock availability, serial batch parsing and exact PO math', () => {
  assert.equal(supplierNumber(1), 'SUP-00001');
  assert.equal(poNumber(14), 'PO-00014');
  assert.equal(reservationNumber(9), 'RES-00009');

  assert.equal(availableQty({ onHandQty: 10, reservedQty: 4 }), 6);
  assert.equal(availableQty({ onHandQty: 3, reservedQty: 5 }), 0);
  assert.equal(isLowStock({ onHandQty: 5, reservedQty: 3, reorderLevel: 2 }), true);
  assert.equal(isLowStock({ onHandQty: 5, reservedQty: 2, reorderLevel: 2 }), false);
  assert.equal(isLowStock({ onHandQty: 0, reservedQty: 0, reorderLevel: 0 }), false);

  const parsed = parseSerialList('sn-a01, sn-a02\nsn-a03;');
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.deepEqual(parsed.serials, ['SN-A01', 'SN-A02', 'SN-A03']);

  const dup = parseSerialList('sn-1\nSN-1');
  assert.equal(dup.ok, false);

  const bad = parseSerialList('ok-1\n@bad');
  assert.equal(bad.ok, false);

  const lineOk = computePoLineTotal(3, '24500.50');
  assert.equal(lineOk.ok, true);
  if (lineOk.ok) {
    assert.equal(lineOk.unitCost, '24500.50');
    assert.equal(lineOk.lineTotal, '73501.50');
  }
  assert.equal(computePoLineTotal(1, '12.345').ok, false);
  assert.equal(computePoLineTotal(0, '10.00').ok, false);
});

test('Inventory & Procurement: suppliers, POs, serialized stock, atomic reservations, RBAC and constraints on PostgreSQL', async (t) => {
  await bootstrap(
    { name: 'Inventory Admin', email: 'inv-admin@kodernet.com', subject: 'sub-inv-admin', department: 'Management' },
    'inv-fixture',
  );
  const admin = (await signIn('sub-inv-admin'))!;
  assert.ok(admin);

  async function staff(subject: string, email: string, roles: { key: string; grants: string[] }[]) {
    for (const role of roles) {
      if (!(await db.orm.public.Role.where({ key: role.key }).first())) {
        await administer(admin, { kind: 'role', role: role.key, name: role.key }, 'Fixture role');
      }
      for (const permission of role.grants) {
        await administer(admin, { kind: 'permission', role: role.key, permission, grant: true }, 'Fixture grant');
      }
    }
    await administer(
      admin,
      { kind: 'approve', input: { name: subject, email, subject, department: 'Operations' } },
      'Fixture employee',
    );
    const user = await db.orm.public.User.where({ email }).first();
    assert.ok(user);
    for (const role of roles) {
      await administer(admin, { kind: 'membership', id: user.id, role: role.key, grant: true }, 'Fixture membership');
    }
    const token = await signIn(subject);
    assert.ok(token);
    return { token, id: user.id };
  }

  const reader = await staff('sub-inv-reader', 'inv-reader@kodernet.com', [
    { key: 'inv-reader', grants: ['inventory.read'] },
  ]);
  const manager = await staff('sub-inv-mgr', 'inv-mgr@kodernet.com', [
    { key: 'inv-mgr', grants: ['inventory.read', 'inventory.manage'] },
  ]);
  const salesOnly = await staff('sub-inv-sales', 'inv-sales@kodernet.com', [
    { key: 'inv-sales', grants: ['sales.read', 'sales.manage'] },
  ]);
  const salesAndInv = await staff('sub-inv-both', 'inv-both@kodernet.com', [
    { key: 'inv-both', grants: ['sales.read', 'inventory.read'] },
  ]);
  const seededInvOnly = await staff('sub-inv-seeded', 'inv-seeded@kodernet.com', [
    { key: 'inventory', grants: [] },
  ]);
  const outsider = await staff('sub-inv-out', 'inv-out@kodernet.com', []);

  // Fixtures: hardware terminal (serialized), bulk paper rolls, USD SKU, kit bundle, two confirmed sales orders, POS device.
  const termSku = await createProduct(admin, {
    sku: 'POS-TERM-15',
    name: 'Kodernet 15" Dual Terminal',
    kind: 'hardware',
    currency: 'LKR',
    listPrice: '165000.00',
    cost: '110000.00',
  });
  const paperSku = await createProduct(admin, {
    sku: 'ROLL-80MM',
    name: 'Thermal Paper Box (50 Rolls)',
    kind: 'other',
    currency: 'LKR',
    listPrice: '9500.00',
    cost: '6200.00',
  });
  const usdSku = await createProduct(admin, {
    sku: 'USD-DOCK-01',
    name: 'Imported Docking Hub',
    kind: 'hardware',
    currency: 'USD',
    listPrice: '120.00',
    cost: '85.00',
  });
  const kitBundle = await createProduct(admin, {
    sku: 'START-KIT-01',
    name: 'Retail Starter Kit',
    kind: 'hardware',
    currency: 'LKR',
    listPrice: '180000.00',
    isBundle: true,
  });
  await addBundleComponent(admin, { bundleId: kitBundle.id, componentId: termSku.id, quantity: 1 });
  await addBundleComponent(admin, { bundleId: kitBundle.id, componentId: paperSku.id, quantity: 2 });

  const today = colomboToday();
  const validUntil = addCalendarDays(today, 30);

  async function makeConfirmedOrder(name: string, productId: number, qty: number, unitPrice: string) {
    const lead = await createLead(salesOnly.token, {
      businessName: name,
      contactName: 'Contact One',
      phone: '0771112222',
      source: 'walk_in',
    });
    const quote = await createQuotation(salesOnly.token, {
      leadId: lead.id,
      validUntil,
      currency: 'LKR',
      lines: [{ productId, quantity: qty, discount: '0' }],
    });
    let v = (await getQuotationDetail(salesOnly.token, quote.id)).quotation.version;
    await transitionQuotation(salesOnly.token, { quotationId: quote.id, action: 'submit', expectedVersion: v });
    v = (await getQuotationDetail(salesOnly.token, quote.id)).quotation.version;
    await transitionQuotation(salesOnly.token, { quotationId: quote.id, action: 'accept', expectedVersion: v });
    const order = await createOrderFromQuotation(salesOnly.token, { quotationId: quote.id });
    const detail = await getOrderDetail(salesOnly.token, order.id);
    return { orderId: order.id, orderVersion: detail.order.version, lineId: detail.lines.length, leadId: lead.id, unitPrice };
  }

  const ordKit = await makeConfirmedOrder('Galle Retail Hub', kitBundle.id, 1, '180000.00');
  const ordDirect = await makeConfirmedOrder('Matara Mart', termSku.id, 2, '165000.00');
  const [{ id: kitLineId }] = await db.query(
    db.raw.sql`SELECT id FROM "SalesOrderLine" WHERE "orderId" = ${ordKit.orderId}::int4`
      .returnsRow({ id: 'pg/int4@1' })
      .build(),
  );
  const [{ id: directLineId }] = await db.query(
    db.raw.sql`SELECT id FROM "SalesOrderLine" WHERE "orderId" = ${ordDirect.orderId}::int4`
      .returnsRow({ id: 'pg/int4@1' })
      .build(),
  );

  const deviceId = 'POS-DEV-INV-01';
  await registerPosDevice({ machine_id: deviceId, hostname: 'INV-COUNTER' }, '127.0.0.1');

  await t.test('deny-by-default RBAC & order inventory permission boundary', async () => {
    await assert.rejects(getInventoryWorkspace(outsider.token), AccessError);
    await assert.rejects(getInventoryWorkspace(seededInvOnly.token), AccessError);
    await assert.rejects(
      createSupplier(reader.token, { code: 'READER-1', name: 'Denied' }),
      AccessError,
    );
    await assert.rejects(
      adjustStock(reader.token, { productId: paperSku.id, direction: 'in', quantity: 1, reason: 'Denied' }),
      AccessError,
    );
    await assert.rejects(
      reserveOrderStock(reader.token, { orderId: ordDirect.orderId, productId: termSku.id, quantity: 1 }),
      AccessError,
    );

    const salesOrderWithoutInv = await getOrderDetail(salesOnly.token, ordDirect.orderId);
    assert.equal(salesOrderWithoutInv.inventory, null);
    const salesOrderWithInv = await getOrderDetail(salesAndInv.token, ordDirect.orderId);
    assert.ok(salesOrderWithInv.inventory);
  });

  let supId = 0;
  let poId = 0;

  await t.test('suppliers normalize codes, guard uniqueness and block POs when inactive', async () => {
    const res = await createSupplier(manager.token, {
      code: 'ceylon-dist',
      name: 'Ceylon POS Distribution',
      contactName: 'Rohan Silva',
      phone: '+94 11 222 3344',
      currency: 'LKR',
      leadTimeDays: '5',
    });
    supId = res.id;

    await rejects(
      createSupplier(manager.token, { code: 'CEYLON-DIST', name: 'Duplicate Code' }),
      /already exists/i,
    );

    await updateSupplier(manager.token, {
      supplierId: supId,
      expectedVersion: 0,
      name: 'Ceylon POS Distributors (Pvt) Ltd',
      leadTimeDays: '7',
    });
    await rejects(
      updateSupplier(manager.token, { supplierId: supId, expectedVersion: 0, name: 'Stale' }),
      /updated by someone else/i,
    );

    await setSupplierStatus(manager.token, { supplierId: supId, status: 'inactive', expectedVersion: 1 });
    await rejects(
      createPurchaseOrder(manager.token, {
        supplierId: supId,
        lines: [{ productId: paperSku.id, quantityOrdered: 2, unitCost: '6000.00' }],
      }),
      /Reactivate this supplier/i,
    );
    await setSupplierStatus(manager.token, { supplierId: supId, status: 'active', expectedVersion: 2 });
  });

  await t.test('purchase orders block bundles/currency mismatches, support partial receipts and lock received POs against cancel', async () => {
    await rejects(
      createPurchaseOrder(manager.token, {
        supplierId: supId,
        lines: [{ productId: kitBundle.id, quantityOrdered: 1, unitCost: '150000.00' }],
      }),
      /Bundle/i,
    );
    await rejects(
      createPurchaseOrder(manager.token, {
        supplierId: supId,
        lines: [{ productId: usdSku.id, quantityOrdered: 1, unitCost: '85.00' }],
      }),
      /currency/i,
    );

    // Enable serial tracking on terminal SKU cleanly while zero stock.
    await configureStockSku(manager.token, { productId: termSku.id, requiresSerial: true, reorderLevel: 1 });

    const created = await createPurchaseOrder(manager.token, {
      supplierId: supId,
      expectedOn: today,
      reference: 'PROFORMA-99',
      lines: [{ productId: termSku.id, quantityOrdered: 2, unitCost: '108000.00' }],
    });
    poId = created.id;

    await addPurchaseOrderLine(manager.token, {
      purchaseOrderId: poId,
      productId: paperSku.id,
      quantityOrdered: 5,
      unitCost: '6100.00',
      expectedVersion: 0,
    });
    let poView = await getPurchaseOrderDetail(reader.token, poId);
    assert.equal(poView.lines.length, 2);
    assert.equal(poView.po.subtotal, '246500.00'); // 2*108000 + 5*6100

    // Remove and re-add paper line cleanly in draft.
    const paperLineId = poView.lines.find((l) => l.productId === paperSku.id)!.id;
    await removePurchaseOrderLine(manager.token, {
      purchaseOrderId: poId,
      lineId: paperLineId,
      expectedVersion: 1,
    });
    await addPurchaseOrderLine(manager.token, {
      purchaseOrderId: poId,
      productId: paperSku.id,
      quantityOrdered: 4,
      unitCost: '6000.00',
      expectedVersion: 2,
    });
    await submitPurchaseOrder(manager.token, { purchaseOrderId: poId, expectedVersion: 3 });

    poView = await getPurchaseOrderDetail(reader.token, poId);
    assert.equal(poView.po.status, 'ordered');
    assert.equal(poView.po.subtotal, '240000.00');

    const termLineId = poView.lines.find((l) => l.productId === termSku.id)!.id;
    const bulkLineId = poView.lines.find((l) => l.productId === paperSku.id)!.id;

    // Receipt on serialized SKU requires exact count and rejects duplicates.
    await rejects(
      receivePurchaseOrderLine(manager.token, {
        purchaseOrderId: poId,
        lineId: termLineId,
        quantityReceived: 1,
        serialNumbers: '',
      }),
      /exact serial numbers/i,
    );

    const partialRes = await receivePurchaseOrderLine(manager.token, {
      purchaseOrderId: poId,
      lineId: termLineId,
      quantityReceived: 1,
      serialNumbers: 'SN-TERM-A01',
    });
    assert.equal(partialRes.status, 'partially_received');

    // Cannot cancel once partial goods arrived; cannot over-receive.
    poView = await getPurchaseOrderDetail(reader.token, poId);
    await rejects(
      cancelPurchaseOrder(manager.token, { purchaseOrderId: poId, reason: 'Changed mind', expectedVersion: poView.po.version }),
      /cannot be cancelled/i,
    );
    await rejects(
      receivePurchaseOrderLine(manager.token, {
        purchaseOrderId: poId,
        lineId: termLineId,
        quantityReceived: 2,
        serialNumbers: 'SN-X, SN-Y',
      }),
      /only 1 unit/i,
    );

    // Duplicate serial number blocked cleanly!
    await rejects(
      receivePurchaseOrderLine(manager.token, {
        purchaseOrderId: poId,
        lineId: termLineId,
        quantityReceived: 1,
        serialNumbers: 'sn-term-a01',
      }),
      /already registered/i,
    );

    await receivePurchaseOrderLine(manager.token, {
      purchaseOrderId: poId,
      lineId: termLineId,
      quantityReceived: 1,
      serialNumbers: 'SN-TERM-A02',
    });
    const finalRes = await receivePurchaseOrderLine(manager.token, {
      purchaseOrderId: poId,
      lineId: bulkLineId,
      quantityReceived: 4,
    });
    assert.equal(finalRes.status, 'received');

    // Separate draft PO can be cancelled cleanly.
    const cancelDraft = await createPurchaseOrder(manager.token, {
      supplierId: supId,
      lines: [{ productId: paperSku.id, quantityOrdered: 1, unitCost: '6000.00' }],
    });
    await cancelPurchaseOrder(manager.token, { purchaseOrderId: cancelDraft.id, reason: 'Duplicate draft', expectedVersion: 0 });
  });

  await t.test('stock adjustments, DB non-negative CHECKs and serial-mode locks hold strictly', async () => {
    // Cannot flip requiresSerial while stock > 0.
    await rejects(
      configureStockSku(manager.token, { productId: termSku.id, requiresSerial: false, reorderLevel: 0 }),
      /zero/i,
    );

    // Direct SQL violation of inv_stock_non_negative and inv_stock_reserved_within_hand blocked by PostgreSQL.
    await assert.rejects(
      db.execute(
        db.raw.sql`UPDATE "InventoryStock" SET "onHandQty" = -1 WHERE "productId" = ${paperSku.id}::int4`
          .affectedCount()
          .build(),
      ),
      /inv_stock_non_negative/,
    );
    await assert.rejects(
      db.execute(
        db.raw.sql`UPDATE "InventoryStock" SET "reservedQty" = 999 WHERE "productId" = ${paperSku.id}::int4`
          .affectedCount()
          .build(),
      ),
      /inv_stock_reserved_within_hand/,
    );

    await adjustStock(manager.token, {
      productId: termSku.id,
      direction: 'in',
      quantity: 1,
      serialNumbers: 'SN-TERM-A03',
      reason: 'Opening count surplus terminal',
    });
    await adjustStock(manager.token, {
      productId: termSku.id,
      direction: 'out',
      quantity: 1,
      serialNumbers: 'SN-TERM-A03',
      reason: 'Scratched chassis retired to QA',
    });
  });

  await t.test('atomic order reservations handle concurrency races, bundle unpacking, order cancel lock, dispatch and returns', async () => {
    // Reserve components for the retail kit bundle order (1 terminal + 2 paper rolls).
    const kitTermRes = await reserveOrderStock(manager.token, {
      orderId: ordKit.orderId,
      orderLineId: kitLineId,
      productId: termSku.id,
      quantity: 1,
      serialNumbers: 'SN-TERM-A01',
    });
    await reserveOrderStock(manager.token, {
      orderId: ordKit.orderId,
      orderLineId: kitLineId,
      productId: paperSku.id,
      quantity: 2,
    });

    // Cannot over-reserve beyond bundle line demand.
    await rejects(
      reserveOrderStock(manager.token, {
        orderId: ordKit.orderId,
        orderLineId: kitLineId,
        productId: paperSku.id,
        quantity: 1,
      }),
      /already reserved/i,
    );

    // Only 1 unreserved terminal (SN-TERM-A02) remains! Race 2 reservations of qty=1 -> strictly 1 wins, 1 rejects cleanly!
    const racing = await Promise.allSettled([
      reserveOrderStock(manager.token, {
        orderId: ordDirect.orderId,
        orderLineId: directLineId,
        productId: termSku.id,
        quantity: 1,
      }),
      reserveOrderStock(manager.token, {
        orderId: ordDirect.orderId,
        orderLineId: directLineId,
        productId: termSku.id,
        quantity: 1,
      }),
    ]);
    assert.equal(racing.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(racing.filter((r) => r.status === 'rejected').length, 1);
    const secondTermResId = (racing.find((r) => r.status === 'fulfilled') as PromiseFulfilledResult<{ id: number }>).value.id;

    // Trying to assign SN-TERM-A01 (already reserved for ordKit) fails cleanly.
    await rejects(
      assignReservationSerials(manager.token, {
        reservationId: secondTermResId,
        serialNumbers: 'SN-TERM-A01',
        expectedVersion: 0,
      }),
      /already reserved|allocated|reserved and cannot be assigned/i,
    );

    // Order with active reservation cannot be cancelled by Sales!
    await rejects(
      cancelOrder(salesOnly.token, {
        orderId: ordDirect.orderId,
        reason: 'Customer paused',
        expectedVersion: ordDirect.orderVersion,
      }),
      /stock reservations/i,
    );

    // Release secondTermResId -> order can now be cancelled cleanly; SN/qty returns to available!
    await releaseReservation(manager.token, {
      reservationId: secondTermResId,
      reason: 'Releasing before order cancellation',
      expectedVersion: 0,
    });
    await cancelOrder(salesOnly.token, {
      orderId: ordDirect.orderId,
      reason: 'Customer paused after releasing stock',
      expectedVersion: ordDirect.orderVersion,
    });

    // Cannot reserve for cancelled order.
    await rejects(
      reserveOrderStock(manager.token, {
        orderId: ordDirect.orderId,
        productId: termSku.id,
        quantity: 1,
      }),
      /confirmed/i,
    );

    // Fulfill/dispatch kitTermRes with linked PosInstallation!
    await fulfillReservation(manager.token, {
      reservationId: kitTermRes.id,
      machineId: deviceId,
      expectedVersion: 0,
    });

    // Return dispatched unit and verify it returns cleanly to in_stock (+1 onHandQty)!
    const [unitRow] = await db.query(
      db.raw.sql`SELECT id, version FROM "InventorySerialUnit" WHERE "serialNumber" = 'SN-TERM-A01'`
        .returnsRow({ id: 'pg/int4@1', version: 'pg/int4@1' })
        .build(),
    );
    assert.ok(unitRow);
    await returnSerialUnit(manager.token, {
      serialId: unitRow.id,
      restock: true,
      reason: 'Customer swapped hardware unit during install',
      expectedVersion: unitRow.version,
    });

    // Movement ledger reconciliation invariant: SUM(deltas) === InventoryStock balances!
    const stockCheck = await db.query(
      db.raw.sql`
        SELECT s."productId", s."onHandQty", s."reservedQty",
          COALESCE((SELECT SUM(m."onHandDelta") FROM "InventoryMovement" m WHERE m."productId" = s."productId"), 0)::int AS "sumOnHand",
          COALESCE((SELECT SUM(m."reservedDelta") FROM "InventoryMovement" m WHERE m."productId" = s."productId"), 0)::int AS "sumReserved"
        FROM "InventoryStock" s
      `
        .returnsRow({
          productId: 'pg/int4@1',
          onHandQty: 'pg/int4@1',
          reservedQty: 'pg/int4@1',
          sumOnHand: 'pg/int4@1',
          sumReserved: 'pg/int4@1',
        })
        .build(),
    );
    assert.ok(stockCheck.length >= 2);
    for (const row of stockCheck) {
      assert.equal(row.onHandQty, row.sumOnHand, `Product ${row.productId} onHandQty must equal ledger sum`);
      assert.equal(row.reservedQty, row.sumReserved, `Product ${row.productId} reservedQty must equal ledger sum`);
    }

    // Verify serials workspace & movement workspace load cleanly and AuditLog has zero raw customer PII.
    const serialsView = await getInventoryWorkspace(reader.token, { tab: 'serials' });
    assert.ok(serialsView.serials.some((u) => u.serialNumber === 'SN-TERM-A01' && u.status === 'in_stock'));
    const auditRows = await db.query(
      db.raw.sql`SELECT action, target, reason FROM "AuditLog" WHERE action LIKE 'inventory.%'`
        .returnsRow({ action: 'pg/text@1', target: 'pg/text@1', reason: 'pg/text@1' })
        .build(),
    );
    assert.ok(auditRows.length >= 10);
    for (const row of auditRows) {
      assert.ok(!row.reason.includes('0771112222'));
      assert.ok(!row.reason.includes('@'));
    }
  });
});
