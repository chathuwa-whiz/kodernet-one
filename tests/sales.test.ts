import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { addCalendarDays, colomboToday } from '@/lib/format';
import { administer, bootstrap } from '@/modules/identity/admin';
import { AccessError, InputError } from '@/modules/identity/policy';
import { signIn } from '@/modules/identity/store';
import {
  cancelOrder,
  copyQuotation,
  createOrderFromQuotation,
  createQuotation,
  getOrderDetail,
  getQuotationDetail,
  transitionQuotation,
  updateQuotationDraft,
} from '@/modules/sales/quotation-service';
import { DISCOUNT_APPROVAL_THRESHOLD_BPS, isCalendarDate, priceQuotation } from '@/modules/sales/pricing';
import {
  addLeadNote,
  assignLead,
  changeLeadStage,
  createLead,
  getLeadDetail,
  getSalesWorkspace,
  setLeadFollowUp,
  updateLead,
} from '@/modules/sales/service';
import { db } from '@/prisma/db';

// All customer, lead and price data below is synthetic.
after(() => db.close());

const line = (over: Record<string, unknown> = {}) => ({
  kind: 'software',
  description: 'Kodernet POS lifetime licence',
  quantity: 1,
  unitPrice: '100000.00',
  discount: '0',
  ...over,
});

function priced(lines: unknown) {
  const result = priceQuotation(lines);
  assert.ok(result.ok, result.ok ? '' : result.error);
  return result.value;
}

test('quotation pricing is exact, pre-tax and never rounds', () => {
  const one = priced([line({ quantity: 3, unitPrice: '1250.50', discount: '0.10' })]);
  assert.equal(one.subtotal, '3751.50');
  assert.equal(one.discountTotal, '0.10');
  assert.equal(one.total, '3751.40');
  assert.equal(one.lines[0].lineTotal, '3751.40');

  // 0.1 + 0.2 style sums stay exact because everything is integer cents.
  const sums = priced([line({ unitPrice: '0.10' }), line({ unitPrice: '0.20' })]);
  assert.equal(sums.total, '0.30');

  const bad = (lines: unknown, pattern: RegExp) => {
    const result = priceQuotation(lines);
    assert.ok(!result.ok && pattern.test(result.error), JSON.stringify(result));
  };
  bad([], /at least one line/);
  bad('nope', /at least one line/);
  bad([line({ unitPrice: '10.005' })], /more than 2 decimal places/);
  bad([line({ unitPrice: '-5' })], /cannot be negative/);
  bad([line({ quantity: 0 })], /between 1 and/);
  bad([line({ quantity: '1.5' })], /whole number/);
  bad([line({ kind: 'magic' })], /choose a line type/);
  bad([line({ description: '  ' })], /describe the item/);
  bad([line({ discount: '100000.01' })], /cannot exceed the line value/);
  bad([line({ unitPrice: '0' })], /greater than zero/);
  bad([line({ quantity: 100000, unitPrice: '999999999.99' })], /too large/);
  bad(Array.from({ length: 51 }, () => line()), /at most 50 lines/);
});

test('discount approval triggers strictly above the threshold, on exact amounts', () => {
  assert.equal(DISCOUNT_APPROVAL_THRESHOLD_BPS, 1000);
  const at = priced([line({ discount: '10000.00' })]); // exactly 10%
  assert.equal(at.discountBps, 1000);
  assert.equal(at.requiresApproval, false);
  const above = priced([line({ discount: '10000.01' })]); // 10.00001%
  assert.equal(above.requiresApproval, true);
  assert.equal(above.discountBps, 1001); // percentage is rounded up, never understated
  // The threshold applies to the whole quotation, not each line.
  const mixed = priced([line({ discount: '30000.00' }), line({ unitPrice: '400000.00' })]);
  assert.equal(mixed.requiresApproval, false);
});

test('calendar helpers work on dates, not instants', () => {
  assert.equal(addCalendarDays('2026-11-29', 30), '2026-12-29');
  assert.equal(addCalendarDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addCalendarDays('2028-02-28', 1), '2028-02-29');
  assert.ok(isCalendarDate('2028-02-29'));
  assert.ok(!isCalendarDate('2026-02-29'));
  assert.ok(!isCalendarDate('2026-13-01'));
  assert.match(colomboToday(new Date('2026-11-29T20:00:00Z')), /^2026-11-30$/); // UTC+05:30
});

test('sales pipeline: leads, discount approval, orders and RBAC on PostgreSQL', async (t) => {
  await bootstrap(
    { name: 'Sales Admin', email: 'sales-admin@kodernet.com', subject: 'sub-sales-admin', department: 'Management' },
    'sales-fixture',
  );
  const adminToken = await signIn('sub-sales-admin');
  assert.ok(adminToken);

  async function staff(subject: string, email: string, roles: { key: string; grants: string[] }[]) {
    for (const role of roles) {
      if (!(await db.orm.public.Role.where({ key: role.key }).first())) {
        await administer(adminToken!, { kind: 'role', role: role.key, name: role.key }, 'Fixture role');
      }
      for (const permission of role.grants) {
        await administer(adminToken!, { kind: 'permission', role: role.key, permission, grant: true }, 'Fixture grant');
      }
    }
    await administer(
      adminToken!,
      { kind: 'approve', input: { name: subject, email, subject, department: 'Sales' } },
      'Fixture employee',
    );
    const user = await db.orm.public.User.where({ email }).first();
    assert.ok(user);
    for (const role of roles) {
      await administer(adminToken!, { kind: 'membership', id: user.id, role: role.key, grant: true }, 'Fixture membership');
    }
    const token = await signIn(subject);
    assert.ok(token);
    return { token, id: user.id };
  }

  const reader = await staff('sub-s-reader', 's-reader@kodernet.com', [{ key: 's-reader', grants: ['sales.read'] }]);
  const seller = await staff('sub-s-seller', 's-seller@kodernet.com', [
    { key: 's-seller', grants: ['sales.read', 'sales.manage'] },
  ]);
  const seller2 = await staff('sub-s-seller2', 's-seller2@kodernet.com', [{ key: 's-seller', grants: [] }]);
  const approver = await staff('sub-s-approver', 's-approver@kodernet.com', [
    { key: 's-approver', grants: ['sales.read', 'sales.approve'] },
  ]);
  const selfApprover = await staff('sub-s-self', 's-self@kodernet.com', [
    { key: 's-self', grants: ['sales.read', 'sales.manage', 'sales.approve'] },
  ]);
  // The seeded "sales" role carries no implicit grants.
  const salesRoleOnly = await staff('sub-s-role', 's-role@kodernet.com', [{ key: 'sales', grants: [] }]);
  const outsider = await staff('sub-s-outsider', 's-outsider@kodernet.com', []);

  const leadInput = {
    businessName: 'Synthetic Bakery (Pvt) Ltd',
    contactName: 'Nimali Perera',
    phone: '+94 77 123 4567',
    email: 'orders@synthetic-bakery.invalid',
    source: 'referral',
    estimatedValue: '450000.00',
  };
  const validUntil = addCalendarDays(colomboToday(), 30);
  let leadId = 0;

  await t.test('access is deny-by-default and write permissions are separate', async () => {
    await assert.rejects(getSalesWorkspace(outsider.token), AccessError);
    await assert.rejects(getSalesWorkspace(salesRoleOnly.token), AccessError);
    await assert.rejects(getSalesWorkspace(undefined), AccessError);
    await assert.rejects(createLead(reader.token, leadInput), AccessError);
    const empty = await getSalesWorkspace(reader.token);
    assert.equal(empty.leads.length, 0);
    assert.equal(empty.owners.length, 0, 'read-only staff are not offered the owner list');
  });

  await t.test('lead creation validates contact details, money and dates', async () => {
    const reject = (over: Record<string, unknown>, pattern: RegExp) =>
      assert.rejects(createLead(seller.token, { ...leadInput, ...over }), (e: unknown) => e instanceof InputError && pattern.test(e.message));
    await reject({ businessName: '  ' }, /business name/);
    await reject({ phone: 'call me', email: '' }, /phone number/);
    await reject({ phone: '', email: '' }, /phone number or an email/);
    await reject({ email: 'not-an-email' }, /email/);
    await reject({ source: 'psychic' }, /where the lead came from/);
    await reject({ estimatedValue: '10.005' }, /decimal places/);
    await reject({ estimatedValue: '-1' }, /negative/);
    await reject({ currency: 'RUPEE' }, /ISO currency/);
    await reject({ nextFollowUpOn: '2020-01-01' }, /in the past/);
    await reject({ ownerId: outsider.id + 9999 }, /active employee/);

    const created = await createLead(seller.token, leadInput);
    leadId = created.id;
    const detail = await getLeadDetail(reader.token, leadId);
    assert.equal(detail.lead.stage, 'new');
    assert.equal(detail.lead.estimatedValue, '450000.00');
    assert.equal(detail.lead.ownerId, seller.id, 'creator owns the lead by default');
    assert.equal(detail.events[0].kind, 'created');
    assert.equal(detail.owners.length, 0);
  });

  await t.test('stage changes follow the state machine with versions and required reasons', async () => {
    let detail = await getLeadDetail(seller.token, leadId);
    const stale = detail.lead.version;
    await changeLeadStage(seller.token, { leadId, stage: 'contacted', note: '', expectedVersion: stale });
    await assert.rejects(
      changeLeadStage(seller.token, { leadId, stage: 'qualified', note: '', expectedVersion: stale }),
      /changed by someone else/,
    );
    detail = await getLeadDetail(seller.token, leadId);
    await assert.rejects(
      changeLeadStage(seller.token, { leadId, stage: 'won', note: 'x', expectedVersion: detail.lead.version }),
      /confirming an order/,
    );
    await assert.rejects(
      changeLeadStage(seller.token, { leadId, stage: 'lost', note: '', expectedVersion: detail.lead.version }),
      /reason the lead was lost/,
    );
    await assert.rejects(
      changeLeadStage(reader.token, { leadId, stage: 'qualified', note: '', expectedVersion: detail.lead.version }),
      AccessError,
    );
    await changeLeadStage(seller.token, { leadId, stage: 'qualified', note: 'Budget confirmed', expectedVersion: detail.lead.version });
    detail = await getLeadDetail(seller.token, leadId);
    assert.equal(detail.lead.stage, 'qualified');
    assert.equal(detail.events[0].fromStage, 'contacted');
    assert.equal(detail.events[0].toStage, 'qualified');
  });

  await t.test('follow-ups, ownership and notes are validated and recorded', async () => {
    let detail = await getLeadDetail(seller.token, leadId);
    await assert.rejects(
      setLeadFollowUp(seller.token, { leadId, date: '2020-01-01', note: '', expectedVersion: detail.lead.version }),
      /in the past/,
    );
    await assert.rejects(
      setLeadFollowUp(seller.token, { leadId, date: '2026-02-30', note: '', expectedVersion: detail.lead.version }),
      /valid follow-up date/,
    );
    const tomorrow = addCalendarDays(colomboToday(), 1);
    await setLeadFollowUp(seller.token, { leadId, date: tomorrow, note: 'Demo call', expectedVersion: detail.lead.version });
    detail = await getLeadDetail(seller.token, leadId);
    assert.equal(detail.lead.nextFollowUpOn, tomorrow);
    assert.ok(detail.owners.some((o) => o.id === seller2.id), 'managers can pick any active employee as owner');

    await assert.rejects(
      assignLead(seller.token, { leadId, ownerId: seller.id, expectedVersion: detail.lead.version }),
      /already has this owner/,
    );
    await assignLead(seller.token, { leadId, ownerId: seller2.id, expectedVersion: detail.lead.version });
    await addLeadNote(seller2.token, { leadId, note: 'Prefers morning calls' }).catch((e) => {
      assert.ok(e instanceof AccessError, 'seller2 only has an empty role');
    });
    await addLeadNote(seller.token, { leadId, note: 'Prefers morning calls' });
    detail = await getLeadDetail(seller.token, leadId);
    assert.equal(detail.lead.ownerId, seller2.id);
    assert.equal(detail.events[0].note, 'Prefers morning calls');

    await assert.rejects(
      updateLead(seller.token, { ...leadInput, leadId, expectedVersion: detail.lead.version - 1 }),
      /changed by someone else/,
    );
    await updateLead(seller.token, { ...leadInput, notes: 'Wants 3 terminals', leadId, expectedVersion: detail.lead.version });
    assert.equal((await getLeadDetail(seller.token, leadId)).lead.notes, 'Wants 3 terminals');
  });

  let largeDiscountQuote = 0;
  let smallDiscountQuote = 0;

  await t.test('quotations are recomputed server-side and start the lead quotation stage', async () => {
    const lines = [
      line({ quantity: 2, unitPrice: '125000.00', discount: '10000.00' }),
      line({ kind: 'hardware', description: 'Receipt printer', quantity: 3, unitPrice: '32500.50', discount: '0' }),
    ];
    await assert.rejects(createLead(seller.token, { ...leadInput, source: 'x' }), InputError);
    await assert.rejects(createQuotation(reader.token, { leadId, validUntil, lines }), AccessError);
    await assert.rejects(createQuotation(seller.token, { leadId, validUntil: '2020-01-01', lines }), /in the past/);
    await assert.rejects(
      createQuotation(seller.token, { leadId, validUntil: addCalendarDays(colomboToday(), 400), lines }),
      /at most 365 days/,
    );
    await assert.rejects(createQuotation(seller.token, { leadId, validUntil, lines: [] }), /at least one line/);

    const small = await createQuotation(seller.token, { leadId, validUntil, terms: '50% advance', lines });
    smallDiscountQuote = small.id;
    const view = await getQuotationDetail(reader.token, small.id);
    assert.equal(view.quotation.status, 'draft');
    assert.equal(view.quotation.subtotal, '347501.50');
    assert.equal(view.quotation.discountTotal, '10000.00');
    assert.equal(view.quotation.total, '337501.50');
    assert.equal(view.quotation.requiresApproval, false);
    assert.equal(view.lines.length, 2);
    assert.equal((await getLeadDetail(seller.token, leadId)).lead.stage, 'quotation');

    const large = await createQuotation(seller.token, {
      leadId,
      validUntil,
      lines: [line({ unitPrice: '200000.00', discount: '40000.00' })],
    });
    largeDiscountQuote = large.id;
    assert.equal((await getQuotationDetail(seller.token, large.id)).quotation.requiresApproval, true);
  });

  await t.test('only the creator edits a draft and edits replace lines atomically', async () => {
    const before = await getQuotationDetail(seller.token, smallDiscountQuote);
    await assert.rejects(
      updateQuotationDraft(selfApprover.token, {
        quotationId: smallDiscountQuote,
        expectedVersion: before.quotation.version,
        validUntil,
        lines: [line()],
      }),
      /Only the person who created a draft/,
    );
    await assert.rejects(
      updateQuotationDraft(seller.token, {
        quotationId: smallDiscountQuote,
        expectedVersion: before.quotation.version,
        validUntil,
        lines: [line({ unitPrice: '1.001' })],
      }),
      /decimal places/,
    );
    assert.equal((await getQuotationDetail(seller.token, smallDiscountQuote)).lines.length, 2, 'rejected edit changes nothing');
    await updateQuotationDraft(seller.token, {
      quotationId: smallDiscountQuote,
      expectedVersion: before.quotation.version,
      validUntil,
      terms: 'Full payment on delivery',
      lines: [line({ quantity: 2, unitPrice: '125000.00', discount: '10000.00' }), line({ kind: 'service', description: 'On-site installation', unitPrice: '15000.00' })],
    });
    const after = await getQuotationDetail(seller.token, smallDiscountQuote);
    assert.equal(after.quotation.version, before.quotation.version + 1);
    assert.equal(after.quotation.total, '255000.00');
    assert.equal(after.quotation.terms, 'Full payment on delivery');
    await assert.rejects(
      updateQuotationDraft(seller.token, {
        quotationId: smallDiscountQuote,
        expectedVersion: before.quotation.version,
        validUntil,
        lines: [line()],
      }),
      /changed elsewhere/,
    );
  });

  await t.test('large discounts need an independent approver', async () => {
    let q = await getQuotationDetail(seller.token, largeDiscountQuote);
    await transitionQuotation(seller.token, {
      quotationId: largeDiscountQuote,
      action: 'submit',
      expectedVersion: q.quotation.version,
    });
    q = await getQuotationDetail(seller.token, largeDiscountQuote);
    assert.equal(q.quotation.status, 'pending_approval');
    const version = q.quotation.version;

    // Creator cannot approve; a manager without sales.approve cannot; stale versions fail.
    await assert.rejects(
      transitionQuotation(seller.token, { quotationId: largeDiscountQuote, action: 'approve', expectedVersion: version }),
      AccessError,
    );
    await assert.rejects(
      transitionQuotation(reader.token, { quotationId: largeDiscountQuote, action: 'approve', expectedVersion: version }),
      AccessError,
    );
    await assert.rejects(
      transitionQuotation(approver.token, { quotationId: largeDiscountQuote, action: 'approve', expectedVersion: version - 1 }),
      /changed by someone else/,
    );
    await assert.rejects(
      transitionQuotation(approver.token, { quotationId: largeDiscountQuote, action: 'accept', expectedVersion: version }),
      /cannot be accepted/,
    );
    await transitionQuotation(approver.token, { quotationId: largeDiscountQuote, action: 'approve', expectedVersion: version });
    q = await getQuotationDetail(seller.token, largeDiscountQuote);
    assert.equal(q.quotation.status, 'sent');
    assert.equal(q.quotation.approvedByName, 'sub-s-approver');
    assert.ok(q.quotation.sentAt && q.quotation.approvedAt);

    // The database also refuses a self-approved row, whatever the application does.
    await assert.rejects(
      db.transaction((tx) =>
        tx.execute(
          tx.raw.sql`UPDATE "SalesQuotation" SET "approvedById" = "createdById" WHERE id = ${largeDiscountQuote}::int4`
            .affectedCount()
            .build(),
        ),
      ),
    );
  });

  await t.test('a manager who also approves still cannot approve their own quotation', async () => {
    const created = await createQuotation(selfApprover.token, {
      leadId,
      validUntil,
      lines: [line({ discount: '50000.00' })],
    });
    let q = await getQuotationDetail(selfApprover.token, created.id);
    await transitionQuotation(selfApprover.token, { quotationId: created.id, action: 'submit', expectedVersion: q.quotation.version });
    q = await getQuotationDetail(selfApprover.token, created.id);
    assert.equal(q.quotation.status, 'pending_approval');
    await assert.rejects(
      transitionQuotation(selfApprover.token, { quotationId: created.id, action: 'approve', expectedVersion: q.quotation.version }),
      /different person must approve/,
    );
    await assert.rejects(
      transitionQuotation(approver.token, { quotationId: created.id, action: 'return', note: '', expectedVersion: q.quotation.version }),
      /reason/,
    );
    await transitionQuotation(approver.token, { quotationId: created.id, action: 'return', note: 'Reduce discount', expectedVersion: q.quotation.version });
    q = await getQuotationDetail(selfApprover.token, created.id);
    assert.equal(q.quotation.status, 'draft');
    assert.match(q.events[0].note, /Reduce discount/);
    await transitionQuotation(selfApprover.token, { quotationId: created.id, action: 'cancel', note: 'Superseded', expectedVersion: q.quotation.version });
    assert.equal((await getQuotationDetail(selfApprover.token, created.id)).quotation.status, 'cancelled');
  });

  let orderId = 0;
  await t.test('accepted quotations become exactly one order with copied terms', async () => {
    let q = await getQuotationDetail(seller.token, smallDiscountQuote);
    await assert.rejects(createOrderFromQuotation(seller.token, { quotationId: smallDiscountQuote }), /accepted quotation/);
    await transitionQuotation(seller.token, { quotationId: smallDiscountQuote, action: 'submit', expectedVersion: q.quotation.version });
    q = await getQuotationDetail(seller.token, smallDiscountQuote);
    assert.equal(q.quotation.status, 'sent', 'small discounts skip approval');
    await assert.rejects(
      changeLeadStage(seller.token, {
        leadId,
        stage: 'lost',
        note: 'Went elsewhere',
        expectedVersion: (await getLeadDetail(seller.token, leadId)).lead.version,
      }),
      /open quotation/,
    );
    await transitionQuotation(seller.token, { quotationId: smallDiscountQuote, action: 'accept', expectedVersion: q.quotation.version });

    // Concurrent confirmations still produce a single order.
    const results = await Promise.all([
      createOrderFromQuotation(seller.token, { quotationId: smallDiscountQuote }),
      createOrderFromQuotation(seller.token, { quotationId: smallDiscountQuote }),
      createOrderFromQuotation(seller.token, { quotationId: smallDiscountQuote }),
    ]);
    orderId = results[0].id;
    assert.ok(results.every((r) => r.id === orderId));
    assert.equal(results.filter((r) => r.created).length, 1);
    const [{ count }] = await db.transaction((tx) =>
      tx.query(
        tx.raw.sql`SELECT COUNT(*)::int AS count FROM "SalesOrder" WHERE "quotationId" = ${smallDiscountQuote}::int4`
          .returnsRow({ count: 'pg/int4@1' })
          .build(),
      ),
    );
    assert.equal(count, 1);

    const order = await getOrderDetail(reader.token, orderId);
    assert.equal(order.order.total, '255000.00');
    assert.equal(order.order.businessName, 'Synthetic Bakery (Pvt) Ltd');
    assert.equal(order.order.terms, 'Full payment on delivery');
    assert.equal(order.lines.length, 2);
    assert.equal((await getLeadDetail(seller.token, leadId)).lead.stage, 'won');

    // The order keeps what was agreed even if the lead record is edited later.
    await assert.rejects(updateLead(seller.token, { ...leadInput, businessName: 'Renamed Ltd', leadId, expectedVersion: (await getLeadDetail(seller.token, leadId)).lead.version }), /locked/);
    assert.equal((await getOrderDetail(reader.token, orderId)).order.businessName, 'Synthetic Bakery (Pvt) Ltd');

    // Order rows cannot be silently re-priced: lines must match the stored total.
    await assert.rejects(
      db.transaction((tx) =>
        tx.execute(
          tx.raw.sql`UPDATE "SalesOrderLine" SET "unitPrice" = 1 WHERE "orderId" = ${orderId}::int4 AND position = 1`
            .affectedCount()
            .build(),
        ),
      ),
    );
  });

  await t.test('orders can be cancelled with a reason and keep their history', async () => {
    const order = await getOrderDetail(seller.token, orderId);
    await assert.rejects(cancelOrder(reader.token, { orderId, reason: 'Not permitted', expectedVersion: order.order.version }), AccessError);
    await assert.rejects(cancelOrder(seller.token, { orderId, reason: '', expectedVersion: order.order.version }), /cancellation reason/);
    await assert.rejects(cancelOrder(seller.token, { orderId, reason: 'Customer withdrew', expectedVersion: order.order.version + 1 }), /changed by someone else/);
    await cancelOrder(seller.token, { orderId, reason: 'Customer withdrew', expectedVersion: order.order.version });
    const cancelled = await getOrderDetail(seller.token, orderId);
    assert.equal(cancelled.order.status, 'cancelled');
    assert.equal(cancelled.order.cancelReason, 'Customer withdrew');
    assert.equal(cancelled.lines.length, 2);
    await assert.rejects(cancelOrder(seller.token, { orderId, reason: 'Again', expectedVersion: cancelled.order.version }), /confirmed order/);
    // The accepted quotation cannot spawn a second order; it can be copied to quote again.
    const replay = await createOrderFromQuotation(seller.token, { quotationId: smallDiscountQuote });
    assert.deepEqual(replay, { id: orderId, created: false });
    const copy = await copyQuotation(seller.token, { quotationId: smallDiscountQuote });
    const copied = await getQuotationDetail(seller.token, copy.id);
    assert.equal(copied.quotation.status, 'draft');
    assert.equal(copied.quotation.total, '255000.00');
    assert.match(copied.events[0].note, /Copied from QT-/);
  });

  await t.test('validity dates gate acceptance and expiry', async () => {
    const created = await createQuotation(seller.token, { leadId, validUntil, lines: [line()] });
    let q = await getQuotationDetail(seller.token, created.id);
    await transitionQuotation(seller.token, { quotationId: created.id, action: 'submit', expectedVersion: q.quotation.version });
    q = await getQuotationDetail(seller.token, created.id);
    await assert.rejects(
      transitionQuotation(seller.token, { quotationId: created.id, action: 'expire', expectedVersion: q.quotation.version }),
      /still within/,
    );
    await db.transaction((tx) =>
      tx.execute(
        tx.raw.sql`UPDATE "SalesQuotation" SET "validUntil" = ${addCalendarDays(colomboToday(), -1)}::date WHERE id = ${created.id}::int4`
          .affectedCount()
          .build(),
      ),
    );
    await assert.rejects(
      transitionQuotation(seller.token, { quotationId: created.id, action: 'accept', expectedVersion: q.quotation.version }),
      /passed its valid-until/,
    );
    await transitionQuotation(seller.token, { quotationId: created.id, action: 'expire', expectedVersion: q.quotation.version });
    assert.equal((await getQuotationDetail(seller.token, created.id)).quotation.status, 'expired');
  });

  await t.test('lost leads can be reopened and the workspace summarizes real rows', async () => {
    const other = await createLead(seller.token, { ...leadInput, businessName: 'Second Synthetic Shop', phone: '', email: 'second@synthetic.invalid', estimatedValue: '' });
    let detail = await getLeadDetail(seller.token, other.id);
    await changeLeadStage(seller.token, { leadId: other.id, stage: 'lost', note: 'Chose a competitor', expectedVersion: detail.lead.version });
    detail = await getLeadDetail(seller.token, other.id);
    assert.equal(detail.lead.stage, 'lost');
    assert.equal(detail.lead.lostReason, 'Chose a competitor');
    await assert.rejects(createQuotation(seller.token, { leadId: other.id, validUntil, lines: [line()] }), /Reopen this lead/);
    await assert.rejects(changeLeadStage(seller.token, { leadId: other.id, stage: 'new', note: '', expectedVersion: detail.lead.version }), /reason for reopening/);
    await changeLeadStage(seller.token, { leadId: other.id, stage: 'new', note: 'They called back', expectedVersion: detail.lead.version });
    detail = await getLeadDetail(seller.token, other.id);
    assert.equal(detail.lead.stage, 'new');
    assert.equal(detail.lead.lostReason, null);

    const workspace = await getSalesWorkspace(seller.token, { view: 'leads', stage: 'all' });
    assert.equal(workspace.stageCounts.won, 1);
    assert.equal(workspace.stageCounts.new, 1);
    assert.equal(workspace.matching, 2);
    assert.equal(workspace.leads.length, 2);
    assert.equal(workspace.orderCounts.cancelled, 1);
    assert.equal(workspace.orderCounts.confirmed, 0);
    assert.deepEqual(workspace.confirmedOrderValue, []);
    const quotes = await getSalesWorkspace(seller.token, { view: 'quotations', status: 'accepted' });
    assert.equal(quotes.quotations.length, 1);
    assert.equal(quotes.quotations[0].total, '255000.00');
    const orders = await getSalesWorkspace(seller.token, { view: 'orders' });
    assert.equal(orders.orders[0].status, 'cancelled');
  });

  await t.test('every sensitive change is audited without customer details', async () => {
    const rows = await db.orm.public.AuditLog.all();
    const sales = rows.filter((r) => r.action.startsWith('sales.'));
    for (const action of [
      'sales.lead_created',
      'sales.lead_stage_changed',
      'sales.lead_assigned',
      'sales.quotation_created',
      'sales.quotation_submitted',
      'sales.quotation_approved',
      'sales.quotation_accepted',
      'sales.order_created',
      'sales.order_cancelled',
    ]) {
      assert.ok(sales.some((r) => r.action === action), action);
    }
    assert.ok(sales.every((r) => r.actorId !== null && r.correlationId));
    const text = JSON.stringify(sales);
    assert.ok(!text.includes('Synthetic Bakery'), 'business names stay out of the audit log');
    assert.ok(!text.includes('synthetic-bakery.invalid'));
    assert.ok(!text.includes('Nimali'));
  });
});
