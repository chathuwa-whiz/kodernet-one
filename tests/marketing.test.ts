import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { addCalendarDays, colomboToday } from '@/lib/format';
import {
  createPaymentClaim,
  issueInvoice,
  verifyPaymentClaim,
} from '@/modules/finance/receivables';
import { createFinanceAccount, recordStatement } from '@/modules/finance/service';
import { administer, bootstrap } from '@/modules/identity/admin';
import { AccessError } from '@/modules/identity/policy';
import { signIn } from '@/modules/identity/store';
import {
  attributeLeadToCampaign,
  createCampaign,
  createMarketingTask,
  getCampaignDetail,
  getMarketingWorkspace,
  recordCampaignSpend,
  reverseCampaignSpend,
  transitionCampaign,
  updateCampaign,
  updateMarketingTaskStatus,
} from '@/modules/marketing/service';
import {
  computeCampaignRoiSummary,
  marketingSpendNumber,
  marketingTaskNumber,
  normalizeCampaignCode,
} from '@/modules/marketing/types';
import {
  createOrderFromQuotation,
  createQuotation,
  transitionQuotation,
} from '@/modules/sales/quotation-service';
import { createLead, getLeadDetail } from '@/modules/sales/service';
import { db } from '@/prisma/db';

// All campaigns, vendors, UTM tags, leads and financial figures below are synthetic.
after(() => db.close());

const rejects = (promise: Promise<unknown>, pattern: RegExp) =>
  assert.rejects(promise, (e: unknown) => {
    assert.ok(e instanceof Error, `Expected Error, got ${String(e)}`);
    assert.match(e.message, pattern);
    return true;
  });

test('Marketing pure helpers: codes, references and measured-vs-estimated ROI math', () => {
  assert.equal(normalizeCampaignCode(' camp-q4_fb '), 'CAMP-Q4_FB');
  assert.equal(marketingTaskNumber(7), 'MKT-00007');
  assert.equal(marketingSpendNumber(19), 'SPN-00019');

  const zeroSpend = computeCampaignRoiSummary({
    spend: '0.00',
    orderRevenue: '0.00',
    collectedRevenue: '0.00',
    estimatedPipeline: '400000.00',
    leadCount: 4,
    wonCount: 0,
  });
  assert.equal(zeroSpend.orderRoiPct, null);
  assert.equal(zeroSpend.collectedRoiPct, null);
  assert.equal(zeroSpend.costPerLead, '0.00');
  assert.equal(zeroSpend.conversionRatePct, 0);
  assert.equal(zeroSpend.estimatedPipeline, '400000.00');

  const active = computeCampaignRoiSummary({
    spend: '30000.00',
    orderRevenue: '120000.00',
    collectedRevenue: '50000.00',
    estimatedPipeline: '200000.00',
    leadCount: 2,
    wonCount: 1,
  });
  assert.equal(active.netOrderReturn, '90000.00');
  assert.equal(active.orderRoiPct, 300);
  assert.equal(active.netCollectedReturn, '20000.00');
  assert.equal(active.collectedRoiPct, 66.6);
  assert.equal(active.costPerLead, '15000.00');
  assert.equal(active.conversionRatePct, 50);
  assert.equal(active.estimatedPipeline, '200000.00');
});

test('Marketing workflow, RBAC boundaries, append-only spend reversals, measured vs estimated ROI and PII-free audits', async () => {
  await bootstrap(
    { name: 'Admin Mkt', email: 'admin.mkt@kodernet.com', subject: 'sub-admin-mkt', department: 'Management' },
    'test',
  );
  const adminToken = (await signIn('sub-admin-mkt'))!;
  assert.ok(adminToken);

  async function staff(
    subject: string,
    email: string,
    displayName: string,
    roleKey: string,
    grants: string[],
  ) {
    if (roleKey) {
      if (!(await db.orm.public.Role.where({ key: roleKey }).first())) {
        await administer(adminToken, { kind: 'role', role: roleKey, name: roleKey }, 'Fixture role');
      }
      for (const permission of grants) {
        await administer(
          adminToken,
          { kind: 'permission', role: roleKey, permission, grant: true },
          'Fixture grant',
        );
      }
    }
    await administer(
      adminToken,
      { kind: 'approve', input: { name: displayName, email, subject, department: 'Marketing' } },
      'Fixture employee',
    );
    const user = await db.orm.public.User.where({ email }).first();
    assert.ok(user);
    if (roleKey) {
      await administer(
        adminToken,
        { kind: 'membership', id: user.id, role: roleKey, grant: true },
        'Fixture membership',
      );
    }
    const token = await signIn(subject);
    assert.ok(token);
    return { token, id: user.id };
  }

  const reader = await staff('sub-mkt-reader', 'mkt.reader@kodernet.com', 'Reader User', 'mkt_viewer', [
    'marketing.read',
  ]);
  const mgr = await staff('sub-mkt-lead', 'mkt.lead@kodernet.com', 'Growth Lead', 'marketing', [
    'marketing.read',
    'marketing.manage',
  ]);
  const outsider = await staff('sub-tech-only', 'tech.only@kodernet.com', 'Support Tech', 'support', [
    'support.read',
  ]);
  const fin = await staff('sub-fin-mkt', 'fin.mkt@kodernet.com', 'Finance Verifier', 'finance', [
    'finance.read',
    'finance.manage',
    'finance.review',
  ]);

  const today = colomboToday();
  const nextWeek = addCalendarDays(today, 7);

  // 1. Deny-by-default and read-only enforcement.
  await assert.rejects(() => getMarketingWorkspace(undefined), AccessError);
  await assert.rejects(() => getMarketingWorkspace(outsider.token), AccessError);
  await assert.rejects(
    () =>
      createCampaign(reader.token, {
        code: 'CAMP-DENIED',
        name: 'Should Fail',
        channel: 'facebook_ads',
        attributionModel: 'utm_tagged',
        startDate: today,
      }),
    AccessError,
  );

  // 2. Campaign validation & optimistic locking.
  await rejects(
    createCampaign(mgr.token, {
      code: 'CAMP-BAD-DATE',
      name: 'Inverted dates',
      channel: 'qr_print',
      attributionModel: 'qr_scan_tag',
      startDate: nextWeek,
      endDate: today,
    }),
    /earlier than start date/i,
  );

  const camp = await createCampaign(mgr.token, {
    code: 'camp-kandy-pos',
    name: 'Kandy Retail QR Promo',
    channel: 'qr_print',
    attributionModel: 'qr_scan_tag',
    referralCode: 'qr-kandy26',
    utmSource: 'print_flyer',
    utmMedium: 'qr',
    utmCampaign: 'kandy_launch',
    budget: '80000.00',
    currency: 'LKR',
    startDate: today,
    endDate: nextWeek,
    ownerId: mgr.id,
  });
  assert.equal(camp.code, 'CAMP-KANDY-POS');

  // Duplicate code or referralCode refused.
  await rejects(
    createCampaign(mgr.token, {
      code: 'CAMP-OTHER',
      name: 'Duplicate QR Tag',
      channel: 'referral',
      attributionModel: 'referral_code',
      referralCode: 'QR-KANDY26',
      startDate: today,
    }),
    /already exists/i,
  );

  // Move draft -> active and check version mismatch.
  await transitionCampaign(mgr.token, {
    campaignId: camp.id,
    status: 'active',
    expectedVersion: 0,
  });
  await rejects(
    updateCampaign(mgr.token, {
      campaignId: camp.id,
      expectedVersion: 0,
      name: 'Stale Update',
      channel: 'qr_print',
      attributionModel: 'qr_scan_tag',
      startDate: today,
    }),
    /updated by someone else/i,
  );

  // 3. Spend currency check & append-only reversal.
  await rejects(
    recordCampaignSpend(mgr.token, {
      campaignId: camp.id,
      spendDate: today,
      amount: '100.00',
      currency: 'USD',
      vendor: 'Foreign Ad Network',
    }),
    /must use the campaign currency/i,
  );
  await recordCampaignSpend(mgr.token, {
    campaignId: camp.id,
    spendDate: today,
    amount: '30000.00',
    currency: 'LKR',
    vendor: 'Hill Country Print Hub',
    reference: 'INV-PR-01',
  });
  const spDup = await recordCampaignSpend(mgr.token, {
    campaignId: camp.id,
    spendDate: today,
    amount: '5000.00',
    currency: 'LKR',
    vendor: 'Accidental Entry',
  });
  await reverseCampaignSpend(mgr.token, {
    spendId: spDup.id,
    reason: 'Duplicate flyer bill entered twice',
  });
  await rejects(
    reverseCampaignSpend(mgr.token, { spendId: spDup.id, reason: 'Reverse again' }),
    /already reversed/i,
  );

  // Verify DB CHECK on spend reversal prevents corrupted half-reversed state.
  await db.transaction(async (tx) => {
    await rejects(
      tx.execute(
        tx.raw.sql`
          INSERT INTO "MarketingCampaignSpend" ("campaignId", "spendDate", amount, currency, vendor, "recordedById", "reversedAt")
          VALUES (${camp.id}::int4, ${today}::date, 100.00, 'LKR', 'Test', ${mgr.id}::int4, now())
        `
          .affectedCount()
          .build(),
      ),
      /marketing_spend_reversal/i,
    );
  });

  // 4. Campaign tasks & completion check.
  const t1 = await createMarketingTask(mgr.token, {
    campaignId: camp.id,
    title: 'Design A5 QR flyers',
    taskType: 'print_qr',
    dueDate: nextWeek,
    assigneeId: mgr.id,
  });
  await updateMarketingTaskStatus(mgr.token, {
    taskId: t1.id,
    status: 'done',
    expectedVersion: 0,
    notes: 'Approved artwork printed',
  });

  // 5. Attribute two SalesLeads: one open estimate (NOT revenue) and one closed won + partial verified payment!
  const leadOpen = await createLead(adminToken, {
    businessName: 'Open Pipeline Bakery',
    contactName: 'Nimal Perera',
    phone: '+94 77 100 2001',
    source: 'campaign',
    estimatedValue: '200000.00',
    currency: 'LKR',
  });
  const leadWon = await createLead(adminToken, {
    businessName: 'Converted Supermart',
    contactName: 'Sita Silva',
    email: 'sita@example.com',
    source: 'campaign',
    estimatedValue: '150000.00',
    currency: 'LKR',
  });

  await attributeLeadToCampaign(mgr.token, {
    leadId: leadOpen.id,
    campaignId: camp.id,
    attributionNote: 'Scanned QR-KANDY26 brochure',
  });
  await attributeLeadToCampaign(mgr.token, {
    leadId: leadWon.id,
    campaignId: camp.id,
    utmSource: 'kandy_expo',
    utmMedium: 'qr',
    attributionNote: 'Redeemed QR-KANDY26 at booth',
  });

  // Confirm quotation -> SalesOrder (LKR 120,000.00) -> Invoice -> partial verified collection (LKR 50,000.00).
  const quote = await createQuotation(adminToken, {
    leadId: leadWon.id,
    validUntil: nextWeek,
    lines: [
      { kind: 'software', description: 'Kodernet POS License', quantity: 1, unitPrice: '120000.00', discount: '0.00' },
    ],
  });
  await transitionQuotation(adminToken, { quotationId: quote.id, action: 'submit', expectedVersion: 0 });
  await transitionQuotation(adminToken, { quotationId: quote.id, action: 'accept', expectedVersion: 1 });
  const order = await createOrderFromQuotation(adminToken, { quotationId: quote.id });
  const invoice = await issueInvoice(adminToken, { orderId: order.id });

  const bank = await createFinanceAccount(adminToken, {
    code: 'MKT-BNK',
    name: 'Test Current Account',
    kind: 'bank',
    currency: 'LKR',
    accountMask: '9988',
  });
  await recordStatement(adminToken, {
    accountId: bank.id,
    submissionId: 'mkt-roi-sub-1',
    statementLabel: 'Bank Receipt Batch',
    entries: [
      {
        bookingDate: today,
        direction: 'credit',
        amount: '50000.00',
        description: 'Partial settlement INV',
        reference: 'FT-MKT-50K',
      },
    ],
  });
  const claim = await createPaymentClaim(adminToken, {
    invoiceId: invoice.id,
    amount: '50000.00',
    method: 'bank_transfer',
    paidOn: today,
    payerReference: 'FT-MKT-50K',
    note: 'Verified deposit slip',
  });

  const [txRow] = await db.query(
    db.raw.sql`SELECT id FROM "FinanceBankTransaction" WHERE "accountId" = ${bank.id}::int4 LIMIT 1`
      .returnsRow({ id: 'pg/int4@1' })
      .build(),
  );
  await verifyPaymentClaim(fin.token, {
    claimId: claim.id,
    transactionId: txRow.id,
    expectedVersion: 0,
    note: 'Matched observed LKR 50k credit',
  });

  // 6. Inspect campaign detail ROI & SalesLead attribution link.
  const detail = await getCampaignDetail(reader.token, camp.id);
  assert.equal(detail.spends.length, 2);
  assert.equal(detail.roi.spend, '30000.00');
  assert.equal(detail.roi.estimatedPipeline, '200000.00');
  assert.equal(detail.roi.orderRevenue, '120000.00');
  assert.equal(detail.roi.collectedRevenue, '50000.00');
  assert.equal(detail.roi.orderRoiPct, 300);
  assert.equal(detail.roi.collectedRoiPct, 66.6);
  assert.equal(detail.roi.costPerLead, '15000.00');
  assert.equal(detail.roi.conversionRatePct, 50);

  const leadDetail = await getLeadDetail(adminToken, leadWon.id);
  assert.equal(leadDetail.lead.campaignId, camp.id);
  assert.equal(leadDetail.lead.campaignCode, 'CAMP-KANDY-POS');
  assert.ok(leadDetail.events.some((e) => e.kind === 'campaign_attributed'));

  // Reader also sees workspace KPIs cleanly separated.
  const workspace = await getMarketingWorkspace(reader.token, { tab: 'attribution' });
  assert.equal(workspace.counts.activeCampaigns, 1);
  assert.equal(workspace.counts.attributedLeads, 2);
  assert.equal(workspace.counts.wonAttributedLeads, 1);

  // 7. AuditLog PII hygiene: zero customer/lead business names, emails, or phone numbers in Marketing audit entries.
  const logs = await db.query(
    db.raw.sql`
      SELECT action, target, reason FROM "AuditLog" WHERE action LIKE 'marketing.%'
    `
      .returnsRow({ action: 'pg/text@1', target: 'pg/text@1', reason: 'pg/text@1' })
      .build(),
  );
  assert.ok(logs.length >= 5);
  for (const log of logs) {
    assert.doesNotMatch(log.reason, /Open Pipeline Bakery|Converted Supermart|sita@|077|Nimal/);
    assert.doesNotMatch(log.target, /Open Pipeline Bakery|Converted Supermart|sita@/);
  }
});
