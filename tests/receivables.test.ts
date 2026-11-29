import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { addCalendarDays, colomboToday } from '@/lib/format';
import { createFinanceAccount, getFinanceWorkspace, recordStatement, reviewTransaction } from '@/modules/finance/service';
import {
  createPaymentClaim,
  getInvoiceDetail,
  getReceivablesWorkspace,
  issueInvoice,
  rejectPaymentClaim,
  reversePaymentClaim,
  verifyPaymentClaim,
  voidInvoice,
  withdrawPaymentClaim,
} from '@/modules/finance/receivables';
import { claimNumber, invoiceNumber, paymentState } from '@/modules/finance/receivables-types';
import { administer, bootstrap } from '@/modules/identity/admin';
import { AccessError } from '@/modules/identity/policy';
import { signIn } from '@/modules/identity/store';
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

// All customer, invoice and bank data below is synthetic.
after(() => db.close());

const rejects = (promise: Promise<unknown>, pattern: RegExp) =>
  assert.rejects(promise, (e: unknown) => e instanceof Error && pattern.test(e.message), String(pattern));

test('payment state is derived from verified collections, never stored', () => {
  const base = { status: 'issued' as const, total: '1000.00', dueDate: '2026-12-10' };
  assert.equal(paymentState({ ...base, verified: '0.00' }, '2026-12-01'), 'unpaid');
  assert.equal(paymentState({ ...base, verified: '0.01' }, '2026-12-01'), 'partial');
  assert.equal(paymentState({ ...base, verified: '1000.00' }, '2026-12-01'), 'paid');
  assert.equal(paymentState({ ...base, verified: '999.99' }, '2026-12-11'), 'overdue');
  assert.equal(paymentState({ ...base, verified: '1000.00' }, '2026-12-11'), 'paid', 'a settled invoice is never overdue');
  assert.equal(paymentState({ ...base, status: 'void', verified: '0.00' }, '2026-12-01'), 'void');
  assert.equal(invoiceNumber(42), 'INV-00042');
  assert.equal(claimNumber(7), 'PC-00007');
});

test('receivables: invoices, payment claims and verification on PostgreSQL', async (t) => {
  await bootstrap(
    { name: 'Receivables Admin', email: 'rec-admin@kodernet.com', subject: 'sub-rec-admin', department: 'Management' },
    'receivables-fixture',
  );
  const admin = (await signIn('sub-rec-admin'))!;
  assert.ok(admin);

  async function staff(subject: string, email: string, key: string, grants: string[]) {
    await administer(admin, { kind: 'role', role: key, name: key }, 'Fixture role');
    for (const permission of grants) {
      await administer(admin, { kind: 'permission', role: key, permission, grant: true }, 'Fixture grant');
    }
    await administer(admin, { kind: 'approve', input: { name: subject, email, subject, department: 'Sales' } }, 'Fixture employee');
    const user = await db.orm.public.User.where({ email }).first();
    assert.ok(user);
    await administer(admin, { kind: 'membership', id: user.id, role: key, grant: true }, 'Fixture membership');
    const token = await signIn(subject);
    assert.ok(token);
    return { token, id: user.id };
  }

  const seller = await staff('sub-r-seller', 'r-seller@kodernet.com', 'r-seller', ['sales.read', 'sales.manage']);
  const seller2 = await staff('sub-r-seller2', 'r-seller2@kodernet.com', 'r-seller2', ['sales.read', 'sales.manage']);
  const reader = await staff('sub-r-reader', 'r-reader@kodernet.com', 'r-reader', ['sales.read']);
  const finance = await staff('sub-r-fin', 'r-fin@kodernet.com', 'r-fin', ['finance.read', 'finance.review']);
  const both = await staff('sub-r-both', 'r-both@kodernet.com', 'r-both', ['sales.read', 'sales.manage', 'finance.read', 'finance.review']);
  const outsider = await staff('sub-r-out', 'r-out@kodernet.com', 'r-out', []);

  const today = colomboToday();
  const validUntil = addCalendarDays(today, 30);

  /** Lead -> quotation -> accepted -> confirmed order, all through the real services. */
  async function makeOrder(business: string, unitPrice: string) {
    const lead = await createLead(seller.token, {
      businessName: business,
      contactName: 'Synthetic Contact',
      phone: '+94 77 000 0000',
      source: 'referral',
    });
    const quote = await createQuotation(seller.token, {
      leadId: lead.id,
      validUntil,
      terms: 'Net 14',
      lines: [{ kind: 'software', description: 'Kodernet POS licence', quantity: 1, unitPrice, discount: '0' }],
    });
    let version = (await getQuotationDetail(seller.token, quote.id)).quotation.version;
    await transitionQuotation(seller.token, { quotationId: quote.id, action: 'submit', expectedVersion: version });
    version = (await getQuotationDetail(seller.token, quote.id)).quotation.version;
    await transitionQuotation(seller.token, { quotationId: quote.id, action: 'accept', expectedVersion: version });
    const order = await createOrderFromQuotation(seller.token, { quotationId: quote.id });
    return order.id;
  }

  const orderA = await makeOrder('Synthetic Bakery A', '100000.00');
  const orderB = await makeOrder('Synthetic Cafe B', '100000.00');
  let invoiceA = 0;
  let invoiceB = 0;

  await t.test('invoices are issued once per confirmed order, with copied snapshots', async () => {
    await assert.rejects(issueInvoice(reader.token, { orderId: orderA }), AccessError);
    await assert.rejects(issueInvoice(outsider.token, { orderId: orderA }), AccessError);
    await rejects(issueInvoice(seller.token, { orderId: orderA, dueDate: addCalendarDays(today, -1) }), /in the past/);
    await rejects(issueInvoice(seller.token, { orderId: orderA, dueDate: addCalendarDays(today, 400) }), /at most 365/);
    await rejects(issueInvoice(seller.token, { orderId: orderA, dueDate: '2026-02-30' }), /valid due date/);
    await rejects(issueInvoice(seller.token, { orderId: 999_999 }), /Order not found/);

    // Five simultaneous requests create exactly one invoice.
    const results = await Promise.all(Array.from({ length: 5 }, () => issueInvoice(seller.token, { orderId: orderA, notes: 'Thank you' })));
    assert.equal(results.filter((r) => r.created).length, 1);
    assert.equal(new Set(results.map((r) => r.id)).size, 1);
    invoiceA = results[0].id;
    invoiceB = (await issueInvoice(seller.token, { orderId: orderB, dueDate: addCalendarDays(today, 7) })).id;

    const detail = await getInvoiceDetail(reader.token, invoiceA);
    assert.equal(detail.invoice.status, 'issued');
    assert.equal(detail.invoice.total, '100000.00');
    assert.equal(detail.invoice.businessName, 'Synthetic Bakery A');
    assert.equal(detail.invoice.terms, 'Net 14');
    assert.equal(detail.invoice.notes, 'Thank you');
    assert.equal(detail.invoice.dueDate, addCalendarDays(today, 14), 'default terms are 14 days');
    assert.equal(detail.invoice.issueDate, today);
    assert.equal(detail.lines.length, 1);
    assert.equal(detail.invoice.state, 'unpaid');
    assert.equal(detail.invoice.balance, '100000.00');
    await assert.rejects(getInvoiceDetail(outsider.token, invoiceA), AccessError);

    const order = await getOrderDetail(seller.token, orderA);
    assert.equal(order.invoice?.id, invoiceA);
    assert.equal(order.invoice?.balance, '100000.00');
  });

  await t.test('an invoiced order cannot be cancelled until the invoice is void', async () => {
    await rejects(
      cancelOrder(seller.token, { orderId: orderA, reason: 'Changed mind', expectedVersion: (await getOrderDetail(seller.token, orderA)).order.version }),
      /Void this order.s invoice/,
    );
  });

  let claimId = 0;

  await t.test('claims are validated, bounded by the invoice total and never money by themselves', async () => {
    const base = { invoiceId: invoiceA, amount: '40000.00', method: 'bank_transfer', paidOn: today };
    await assert.rejects(createPaymentClaim(reader.token, base), AccessError);
    await rejects(createPaymentClaim(seller.token, { ...base, amount: '10.005' }), /decimal places/);
    await rejects(createPaymentClaim(seller.token, { ...base, amount: '0' }), /greater than zero/);
    await rejects(createPaymentClaim(seller.token, { ...base, amount: '-5' }), /greater than zero/);
    await rejects(createPaymentClaim(seller.token, { ...base, amount: 'lots' }), /amount/);
    await rejects(createPaymentClaim(seller.token, { ...base, method: 'barter' }), /how the customer paid/);
    await rejects(createPaymentClaim(seller.token, { ...base, paidOn: addCalendarDays(today, 1) }), /future/);
    await rejects(createPaymentClaim(seller.token, { ...base, amount: '100000.01' }), /left to claim/);

    const created = await createPaymentClaim(seller.token, { ...base, payerReference: 'SLIP-77', note: 'Customer sent slip' });
    claimId = created.id;
    await rejects(createPaymentClaim(seller.token, { ...base, amount: '1.00', payerReference: 'SLIP-77' }), /already uses this payment reference/);
    await rejects(createPaymentClaim(seller.token, { ...base, amount: '60000.01' }), /Only LKR 60000.00 is left to claim/);

    const detail = await getInvoiceDetail(seller.token, invoiceA);
    assert.equal(detail.invoice.pending, '40000.00');
    assert.equal(detail.invoice.verified, '0.00', 'a claim is not a collection');
    assert.equal(detail.invoice.balance, '100000.00');
    assert.equal(detail.claims[0].status, 'submitted');
    assert.equal(detail.claims[0].claimedByName, 'sub-r-seller');
    assert.deepEqual(detail.candidates, [], 'sales staff do not see bank rows');

    // Only the person who recorded a claim may withdraw it.
    const version = detail.claims[0].version;
    await assert.rejects(withdrawPaymentClaim(seller2.token, { claimId, reason: 'Not mine', expectedVersion: version }), AccessError);
    await rejects(withdrawPaymentClaim(seller.token, { claimId, reason: '', expectedVersion: version }), /withdrawal reason/);
    await withdrawPaymentClaim(seller.token, { claimId, reason: 'Entered on the wrong invoice', expectedVersion: version });
    await rejects(withdrawPaymentClaim(seller.token, { claimId, reason: 'Again', expectedVersion: version + 1 }), /awaiting verification/);
    assert.equal((await getInvoiceDetail(seller.token, invoiceA)).invoice.pending, '0.00');

    // Entering it again afterwards works, and the withdrawn claim frees its payer reference.
    claimId = (await createPaymentClaim(seller.token, { ...base, payerReference: 'SLIP-77' })).id;
  });

  const accountId = await createFinanceAccount(admin, { code: 'BOC-REC', name: 'BOC receipts', kind: 'bank' });
  const usdAccount = await createFinanceAccount(admin, { code: 'USD-REC', name: 'USD receipts', kind: 'bank', currency: 'USD' });
  await recordStatement(admin, {
    accountId: accountId.id,
    statementLabel: 'Receipts statement',
    entries: [
      { bookingDate: '2026-11-10', description: 'Transfer from Bakery', reference: 'FT-1', direction: 'credit', amount: '40000.00' },
      { bookingDate: '2026-11-11', description: 'Transfer shared payment', reference: 'FT-2', direction: 'credit', amount: '100000.00' },
      { bookingDate: '2026-11-12', description: 'Small transfer', reference: 'FT-3', direction: 'credit', amount: '20000.00' },
      { bookingDate: '2026-11-13', description: 'Suspicious transfer', reference: 'FT-4', direction: 'credit', amount: '15000.00' },
      { bookingDate: '2026-11-14', description: 'Bank charges', reference: 'FT-D', direction: 'debit', amount: '5000.00' },
    ],
  });
  await recordStatement(admin, {
    accountId: usdAccount.id,
    statementLabel: 'USD receipts',
    entries: [{ bookingDate: '2026-11-10', description: 'Dollar transfer', reference: 'US-1', direction: 'credit', amount: '500.00' }],
  });
  const workspace = await getFinanceWorkspace(admin);
  const txnId = (reference: string) => {
    const found = workspace.transactions.find((row) => row.reference === reference);
    assert.ok(found, reference);
    return found.id;
  };

  const versionOf = async (invoice: number, claim: number) => {
    const found = (await getInvoiceDetail(admin, invoice)).claims.find((c) => c.id === claim);
    assert.ok(found);
    return found.version;
  };

  await t.test('verification needs an independent reviewer and a suitable bank credit', async () => {
    const version = await versionOf(invoiceA, claimId);
    const input = { claimId, transactionId: txnId('FT-1'), expectedVersion: version };
    await assert.rejects(verifyPaymentClaim(seller.token, input), AccessError);
    await assert.rejects(verifyPaymentClaim(reader.token, input), AccessError);
    await rejects(verifyPaymentClaim(finance.token, { ...input, transactionId: txnId('FT-D') }), /bank credit/);
    await rejects(verifyPaymentClaim(finance.token, { ...input, transactionId: txnId('US-1') }), /different currency/);
    await rejects(verifyPaymentClaim(finance.token, { ...input, transactionId: txnId('FT-3') }), /enough unallocated/);
    await rejects(verifyPaymentClaim(finance.token, { ...input, transactionId: 999_999 }), /not found/);
    await rejects(verifyPaymentClaim(finance.token, { ...input, expectedVersion: version + 5 }), /changed by someone else/);

    // The exception queue blocks allocation until finance resolves the row.
    const flagged = workspace.transactions.find((row) => row.reference === 'FT-4')!;
    await reviewTransaction(finance.token, { transactionId: flagged.id, status: 'exception', note: 'Unknown payer', expectedVersion: flagged.version });
    await rejects(verifyPaymentClaim(finance.token, { ...input, transactionId: flagged.id }), /exception queue/);

    // The person who raised a claim cannot verify it, even with finance.review.
    const own = await createPaymentClaim(both.token, { invoiceId: invoiceB, amount: '1000.00', method: 'cash_deposit', paidOn: today });
    await rejects(
      verifyPaymentClaim(both.token, { claimId: own.id, transactionId: txnId('FT-1'), expectedVersion: await versionOf(invoiceB, own.id) }),
      /Someone other than the person who recorded/,
    );
    // ...but may reject it, since rejecting creates no money.
    await rejectPaymentClaim(both.token, { claimId: own.id, reason: 'Duplicate entry', expectedVersion: await versionOf(invoiceB, own.id) });
    const rejected = (await getInvoiceDetail(admin, invoiceB)).claims.find((c) => c.id === own.id);
    assert.equal(rejected?.status, 'rejected');
    assert.equal(rejected?.decisionNote, 'Duplicate entry');

    // The database itself refuses a self-verified claim, whatever the application does.
    const second = await createPaymentClaim(both.token, { invoiceId: invoiceB, amount: '500.00', method: 'card', paidOn: today });
    await assert.rejects(
      db.transaction(async (tx) =>
        tx.execute(
          tx.raw.sql`
            UPDATE "FinancePaymentClaim" SET status = 'verified', "decidedById" = "claimedById",
              "decidedAt" = now(), "decisionNote" = 'self'
            WHERE id = ${second.id}::int4
          `
            .affectedCount()
            .build(),
        ),
      ),
    );
    await withdrawPaymentClaim(both.token, { claimId: second.id, reason: 'Test cleanup', expectedVersion: await versionOf(invoiceB, second.id) });
  });

  await t.test('verified claims reduce the balance and split one bank credit safely', async () => {
    const exact = await getInvoiceDetail(finance.token, invoiceA);
    assert.equal(exact.candidates[0].reference, 'FT-1', 'an exact-amount credit is offered first');
    assert.ok(!exact.candidates.some((c) => c.reference === 'FT-D' || c.reference === 'US-1' || c.reference === 'FT-4'));

    // Two reviewers racing on one claim: exactly one wins.
    const race = await Promise.allSettled([
      verifyPaymentClaim(finance.token, { claimId, transactionId: txnId('FT-1'), expectedVersion: exact.claims[0].version }),
      verifyPaymentClaim(admin, { claimId, transactionId: txnId('FT-1'), expectedVersion: exact.claims[0].version }),
    ]);
    assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);

    let detail = await getInvoiceDetail(admin, invoiceA);
    assert.equal(detail.invoice.verified, '40000.00');
    assert.equal(detail.invoice.balance, '60000.00');
    assert.equal(detail.invoice.state, 'partial');
    assert.equal(detail.claims.find((c) => c.id === claimId)?.allocation?.reference, 'FT-1');

    // Two more claims draw on the same 100,000.00 credit.
    const b = await createPaymentClaim(seller.token, { invoiceId: invoiceA, amount: '30000.00', method: 'bank_transfer', paidOn: today });
    const c = await createPaymentClaim(seller2.token, { invoiceId: invoiceA, amount: '30000.00', method: 'bank_transfer', paidOn: today });
    await verifyPaymentClaim(finance.token, { claimId: b.id, transactionId: txnId('FT-2'), note: 'Shared payment', expectedVersion: await versionOf(invoiceA, b.id) });
    await verifyPaymentClaim(finance.token, { claimId: c.id, transactionId: txnId('FT-2'), expectedVersion: await versionOf(invoiceA, c.id) });
    detail = await getInvoiceDetail(admin, invoiceA);
    assert.equal(detail.invoice.verified, '100000.00');
    assert.equal(detail.invoice.balance, '0.00');
    assert.equal(detail.invoice.state, 'paid');
    await rejects(createPaymentClaim(seller.token, { invoiceId: invoiceA, amount: '0.01', method: 'cash_deposit', paidOn: today }), /already cover/);

    // 40,000.00 is left on FT-2, so a 50,000.00 claim elsewhere cannot use it.
    const d = await createPaymentClaim(seller.token, { invoiceId: invoiceB, amount: '50000.00', method: 'bank_transfer', paidOn: today });
    await rejects(
      verifyPaymentClaim(finance.token, { claimId: d.id, transactionId: txnId('FT-2'), expectedVersion: await versionOf(invoiceB, d.id) }),
      /enough unallocated/,
    );
    const e = await createPaymentClaim(seller.token, { invoiceId: invoiceB, amount: '40000.00', method: 'bank_transfer', paidOn: today });
    await verifyPaymentClaim(finance.token, { claimId: e.id, transactionId: txnId('FT-2'), expectedVersion: await versionOf(invoiceB, e.id) });
    await rejects(
      verifyPaymentClaim(finance.token, { claimId: d.id, transactionId: txnId('FT-2'), expectedVersion: await versionOf(invoiceB, d.id) }),
      /enough unallocated/, // the credit is now fully allocated across both invoices
    );
    await rejectPaymentClaim(finance.token, { claimId: d.id, reason: 'No matching deposit found', expectedVersion: await versionOf(invoiceB, d.id) });
  });

  await t.test('the workspace separates invoiced, claimed and verified amounts', async () => {
    await assert.rejects(getReceivablesWorkspace(seller.token), AccessError);
    const view = await getReceivablesWorkspace(finance.token);
    assert.equal(view.stateCounts.paid, 1);
    assert.equal(view.stateCounts.partial + view.stateCounts.unpaid, 1);
    assert.equal(view.invoices.length, 2);
    const lkr = view.totals.find((row) => row.currency === 'LKR')!;
    assert.equal(lkr.verified, '140000.00');
    assert.equal(lkr.outstanding, '60000.00');
    assert.equal(lkr.pendingClaims, '0.00');
    assert.equal(view.queue.length, 0);

    const paid = await getReceivablesWorkspace(finance.token, { state: 'paid' });
    assert.deepEqual(paid.invoices.map((i) => i.id), [invoiceA]);
    const bogus = await getReceivablesWorkspace(finance.token, { state: 'nonsense', page: '-4' });
    assert.equal(bogus.filter.state, 'all');
    assert.equal(bogus.filter.page, 1);
  });

  await t.test('reversing a verified payment keeps history and frees the bank credit', async () => {
    const detail = await getInvoiceDetail(admin, invoiceA);
    const target = detail.claims.find((c) => c.allocation?.reference === 'FT-2' && c.amount === '30000.00' && c.status === 'verified')!;
    await assert.rejects(reversePaymentClaim(seller.token, { claimId: target.id, reason: 'Bank error', expectedVersion: target.version }), AccessError);
    await rejects(reversePaymentClaim(finance.token, { claimId: target.id, reason: '', expectedVersion: target.version }), /reversal reason/);
    await reversePaymentClaim(finance.token, { claimId: target.id, reason: 'Bank reversed the credit', expectedVersion: target.version });
    await rejects(
      reversePaymentClaim(finance.token, { claimId: target.id, reason: 'Again', expectedVersion: target.version + 1 }),
      /Only a verified payment/,
    );
    const after = await getInvoiceDetail(admin, invoiceA);
    assert.equal(after.invoice.verified, '70000.00');
    assert.equal(after.invoice.balance, '30000.00');
    const reversed = after.claims.find((c) => c.id === target.id)!;
    assert.equal(reversed.status, 'reversed');
    assert.equal(reversed.decisionNote, 'Bank reversed the credit');
    assert.ok(reversed.allocation?.reversedAt, 'the allocation row is kept, marked reversed');
    // The 30,000.00 is available again, so a replacement claim can be verified.
    const replacement = await createPaymentClaim(seller.token, { invoiceId: invoiceA, amount: '30000.00', method: 'bank_transfer', paidOn: today });
    await verifyPaymentClaim(finance.token, { claimId: replacement.id, transactionId: txnId('FT-2'), expectedVersion: await versionOf(invoiceA, replacement.id) });
    assert.equal((await getInvoiceDetail(admin, invoiceA)).invoice.state, 'paid');
  });

  await t.test('invoices are voided with a reason, not edited, and only once nothing is open', async () => {
    const detail = await getInvoiceDetail(admin, invoiceB);
    await assert.rejects(voidInvoice(seller.token, { invoiceId: invoiceB, reason: 'Wrong customer', expectedVersion: detail.invoice.version }), AccessError);
    await rejects(voidInvoice(admin, { invoiceId: invoiceB, reason: 'x', expectedVersion: detail.invoice.version }), /void reason/);
    await rejects(voidInvoice(admin, { invoiceId: invoiceB, reason: 'Wrong customer', expectedVersion: detail.invoice.version }), /reverse verified payments/);
    const verified = detail.claims.find((c) => c.status === 'verified')!;
    await reversePaymentClaim(finance.token, { claimId: verified.id, reason: 'Invoice issued to wrong customer', expectedVersion: verified.version });
    const fresh = await getInvoiceDetail(admin, invoiceB);
    await rejects(voidInvoice(admin, { invoiceId: invoiceB, reason: 'Wrong customer', expectedVersion: fresh.invoice.version + 3 }), /changed by someone else/);
    await voidInvoice(admin, { invoiceId: invoiceB, reason: 'Wrong customer', expectedVersion: fresh.invoice.version });
    const voided = await getInvoiceDetail(admin, invoiceB);
    assert.equal(voided.invoice.status, 'void');
    assert.equal(voided.invoice.state, 'void');
    assert.equal(voided.invoice.voidReason, 'Wrong customer');
    await rejects(createPaymentClaim(seller.token, { invoiceId: invoiceB, amount: '1.00', method: 'card', paidOn: today }), /void invoice/);
    await rejects(voidInvoice(admin, { invoiceId: invoiceB, reason: 'Again', expectedVersion: voided.invoice.version }), /already void/);

    // The order can be invoiced again; the void invoice stays on record.
    const again = await issueInvoice(seller.token, { orderId: orderB });
    assert.equal(again.created, true);
    assert.notEqual(again.id, invoiceB);
    assert.equal((await getOrderDetail(seller.token, orderB)).invoice?.id, again.id);

    // And with no live invoice the order can be cancelled.
    await voidInvoice(admin, {
      invoiceId: again.id,
      reason: 'Customer withdrew',
      expectedVersion: (await getInvoiceDetail(admin, again.id)).invoice.version,
    });
    await cancelOrder(seller.token, {
      orderId: orderB,
      reason: 'Customer withdrew',
      expectedVersion: (await getOrderDetail(seller.token, orderB)).order.version,
    });
    await rejects(issueInvoice(seller.token, { orderId: orderB }), /confirmed order/);
  });

  await t.test('every receivables change is audited without customer details or bank text', async () => {
    const rows = await db.orm.public.AuditLog.all();
    const finance_rows = rows.filter((r) => r.action.startsWith('finance.invoice') || r.action.startsWith('finance.claim'));
    const actions = new Set(finance_rows.map((r) => r.action));
    for (const expected of [
      'finance.invoice_issued',
      'finance.invoice_voided',
      'finance.claim_submitted',
      'finance.claim_withdrawn',
      'finance.claim_rejected',
      'finance.claim_verified',
      'finance.claim_reversed',
    ]) {
      assert.ok(actions.has(expected), `missing audit action ${expected}`);
    }
    for (const row of finance_rows) {
      assert.ok(row.reason.length > 0 && row.target.length > 0);
      assert.ok(!/Synthetic|Bakery|Cafe|r-seller|@/.test(`${row.reason} ${row.target}`), `PII in audit: ${row.reason}`);
    }
  });
});
