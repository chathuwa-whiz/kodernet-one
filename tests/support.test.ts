import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { addCalendarDays, colomboToday } from '@/lib/format';
import { createProduct } from '@/modules/catalog/service';
import { createCustomer, getCustomerDetail, linkLeadToCustomer } from '@/modules/crm/service';
import { administer, bootstrap } from '@/modules/identity/admin';
import { AccessError } from '@/modules/identity/policy';
import { signIn } from '@/modules/identity/store';
import { activatePosLicense, registerPosDevice } from '@/modules/licensing/pos-protocol';
import { generateLicenses, getDeviceDetail } from '@/modules/licensing/service';
import {
  createOrderFromQuotation,
  createQuotation,
  getQuotationDetail,
  transitionQuotation,
} from '@/modules/sales/quotation-service';
import { createLead } from '@/modules/sales/service';
import {
  addTicketNote,
  assignInstallationJob,
  assignTicket,
  cancelInstallationJob,
  changeTicketPriority,
  completeInstallationJob,
  createInstallationJob,
  createTicket,
  getInstallationDetail,
  getSupportWorkspace,
  getTicketDetail,
  linkTicketContext,
  linkWarrantyDevice,
  registerWarranty,
  startInstallationJob,
  transitionTicketStatus,
  voidWarranty,
} from '@/modules/support/service';
import {
  computeSlaDueAt,
  computeWarrantyEndDate,
  installationNumber,
  isTicketSlaBreached,
  ticketNumber,
  warrantyDerivedState,
  warrantyNumber,
} from '@/modules/support/types';
import { db } from '@/prisma/db';

// All customer, ticket, device, serial and license values below are synthetic.
after(() => db.close());

const rejects = (promise: Promise<unknown>, pattern: RegExp) =>
  assert.rejects(promise, (e: unknown) => {
    assert.ok(e instanceof Error, `Expected Error, got ${String(e)}`);
    assert.match(e.message, pattern);
    return true;
  });

test('Support pure helpers: reference formatting, warranty calendar end-dates and SLA checks', () => {
  assert.equal(ticketNumber(7), 'TK-00007');
  assert.equal(installationNumber(12), 'JOB-00012');
  assert.equal(warrantyNumber(3), 'WT-00003');

  // Month-end clamping across leap & non-leap February.
  assert.equal(computeWarrantyEndDate('2024-01-31', 1), '2024-02-29');
  assert.equal(computeWarrantyEndDate('2025-01-31', 1), '2025-02-28');
  assert.equal(computeWarrantyEndDate('2026-06-15', 12), '2027-06-15');
  assert.equal(computeWarrantyEndDate('2026-01-31', 13), '2027-02-28');

  assert.equal(warrantyDerivedState({ status: 'void', endDate: '2099-01-01' }, '2026-11-30'), 'void');
  assert.equal(warrantyDerivedState({ status: 'active', endDate: '2026-11-29' }, '2026-11-30'), 'expired');
  assert.equal(warrantyDerivedState({ status: 'active', endDate: '2026-12-30' }, '2026-11-30'), 'expiring_soon');
  assert.equal(warrantyDerivedState({ status: 'active', endDate: '2026-12-31' }, '2026-11-30'), 'active');

  const t0 = new Date('2026-11-30T00:00:00.000Z');
  assert.equal(computeSlaDueAt('urgent', t0).toISOString(), '2026-11-30T04:00:00.000Z');
  assert.equal(computeSlaDueAt('high', t0).toISOString(), '2026-11-30T12:00:00.000Z');
  assert.equal(computeSlaDueAt('normal', t0).toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(computeSlaDueAt('low', t0).toISOString(), '2026-12-03T00:00:00.000Z');

  assert.equal(
    isTicketSlaBreached({ status: 'open', slaDueAt: '2026-11-29T23:59:59.000Z' }, t0),
    true,
  );
  assert.equal(
    isTicketSlaBreached({ status: 'resolved', slaDueAt: '2026-11-29T23:59:59.000Z' }, t0),
    false,
  );
});

test('Support & Field Ops: tickets, installations linked to PosInstallation, warranties, RBAC and constraints on PostgreSQL', async (t) => {
  await bootstrap(
    { name: 'Support Admin', email: 'sup-admin@kodernet.com', subject: 'sub-sup-admin', department: 'Management' },
    'sup-fixture',
  );
  const admin = (await signIn('sub-sup-admin'))!;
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
      { kind: 'approve', input: { name: subject, email, subject, department: 'Support' } },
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

  const reader = await staff('sub-sup-reader', 'sup-reader@kodernet.com', [
    { key: 'sup-reader', grants: ['support.read'] },
  ]);
  const agent = await staff('sub-sup-agent', 'sup-agent@kodernet.com', [
    { key: 'sup-agent', grants: ['support.read', 'support.manage'] },
  ]);
  const crmReader = await staff('sub-sup-crm', 'sup-crm@kodernet.com', [
    { key: 'sup-crm', grants: ['customers.read'] },
  ]);
  const licReader = await staff('sub-sup-lic', 'sup-lic@kodernet.com', [
    { key: 'sup-lic', grants: ['licensing.read'] },
  ]);
  const crossReader = await staff('sub-sup-cross', 'sup-cross@kodernet.com', [
    { key: 'sup-cross', grants: ['customers.read', 'licensing.read', 'support.read'] },
  ]);
  const seededSupportOnly = await staff('sub-sup-seeded', 'sup-seeded@kodernet.com', [
    { key: 'support', grants: [] },
  ]);
  const outsider = await staff('sub-sup-out', 'sup-out@kodernet.com', []);

  // Fixtures: two active customers, one confirmed order, one product, and one registered licensed PosInstallation.
  const custA = await createCustomer(admin, {
    businessName: 'Serendib Grocers (Pvt) Ltd',
    city: 'Kandy',
    contactName: 'Nimal Perera',
    phone: '0771112222',
  });
  const custB = await createCustomer(admin, {
    businessName: 'Lanka Books Stationers',
    city: 'Galle',
    contactName: 'Ruwan Silva',
    phone: '0773334444',
  });

  const leadA = await createLead(admin, {
    businessName: 'Serendib Grocers (Pvt) Ltd',
    contactName: 'Nimal Perera',
    phone: '0771112222',
    source: 'referral',
  });
  await linkLeadToCustomer(admin, { customerId: custA.id, leadId: leadA.id });
  const today = colomboToday();
  const validUntil = addCalendarDays(today, 30);
  const quoteA = await createQuotation(admin, {
    leadId: leadA.id,
    validUntil,
    currency: 'LKR',
    lines: [{ kind: 'hardware', description: 'All-in-One POS Terminal', quantity: '1', unitPrice: '125000.00', discount: '0' }],
  });
  let qv = (await getQuotationDetail(admin, quoteA.id)).quotation.version;
  await transitionQuotation(admin, { quotationId: quoteA.id, action: 'submit', expectedVersion: qv });
  qv = (await getQuotationDetail(admin, quoteA.id)).quotation.version;
  await transitionQuotation(admin, { quotationId: quoteA.id, action: 'accept', expectedVersion: qv });
  const orderA = await createOrderFromQuotation(admin, { quotationId: quoteA.id });

  const productRes = await createProduct(admin, {
    sku: 'HW-POS-100',
    name: 'Kodernet Touch Terminal i5',
    kind: 'hardware',
    currency: 'LKR',
    listPrice: '125000.00',
    cost: '90000.00',
    warrantyMonths: '12',
  });

  const machineA = 'POS-KANDY-TEST-001';
  await registerPosDevice(
    {
      machine_id: machineA,
      hostname: 'COUNTER-01',
      platform: 'win32',
      os_version: '11.0',
      app_version: '4.2.1',
    },
    '127.0.0.1',
  );
  const { keys } = await generateLicenses(admin, {
    type: 'lifetime',
    count: 1,
    customerName: 'Serendib Grocers',
  });
  const rawLicenseKey = keys[0].key;
  await activatePosLicense({ machine_id: machineA, key: rawLicenseKey }, '127.0.0.1');

  await t.test('deny-by-default RBAC & cross-module support gate', async () => {
    await assert.rejects(getSupportWorkspace(outsider.token), AccessError);
    await assert.rejects(getSupportWorkspace(seededSupportOnly.token), AccessError);
    await assert.rejects(
      createTicket(reader.token, {
        customerId: custA.id,
        category: 'pos_software',
        subject: 'Readonly attempt',
        description: 'Should fail cleanly.',
      }),
      AccessError,
    );
    await assert.rejects(
      createInstallationJob(reader.token, {
        customerId: custA.id,
        siteAddress: '12 Temple St',
        contactName: 'Nimal',
        scheduledDate: today,
      }),
      AccessError,
    );
    await assert.rejects(
      registerWarranty(reader.token, {
        customerId: custA.id,
        itemName: 'Cash Drawer',
        warrantyMonths: '12',
        startDate: today,
      }),
      AccessError,
    );

    const custWithoutSupport = await getCustomerDetail(crmReader.token, custA.id);
    assert.equal(custWithoutSupport.support, null);
    const devWithoutSupport = await getDeviceDetail(licReader.token, machineA);
    assert.equal(devWithoutSupport?.support, null);
  });

  let jobAId = 0;
  let ticketAId = 0;
  let warrantyAId = 0;

  await t.test('installation jobs enforce confirmed order customer match and PosInstallation handover gate', async () => {
    // Cross-customer sales order link blocked.
    await rejects(
      createInstallationJob(agent.token, {
        customerId: custB.id,
        orderId: orderA.id,
        siteAddress: '45 Lighthouse St, Galle',
        contactName: 'Ruwan',
        scheduledDate: today,
      }),
      /different customer/i,
    );

    // Unknown PosInstallation rejected.
    await rejects(
      createInstallationJob(agent.token, {
        customerId: custA.id,
        machineId: 'UNKNOWN-DEVICE-999',
        siteAddress: '88 Peradeniya Rd, Kandy',
        contactName: 'Nimal',
        scheduledDate: today,
      }),
      /not found/i,
    );

    const created = await createInstallationJob(agent.token, {
      customerId: custA.id,
      orderId: orderA.id,
      siteAddress: '88 Peradeniya Rd, Kandy',
      contactName: 'Nimal Perera',
      contactPhone: '0771112222',
      scheduledDate: today,
      assignedToId: agent.id,
    });
    jobAId = created.id;

    // Assign & optimistic lock check.
    await rejects(
      assignInstallationJob(agent.token, { jobId: jobAId, assignedToId: '', expectedVersion: 99 }),
      /updated by someone else/i,
    );

    // Cannot complete while scheduled.
    await rejects(
      completeInstallationJob(agent.token, {
        jobId: jobAId,
        machineId: machineA,
        handoverNote: 'Handover check',
        expectedVersion: 0,
      }),
      /Start this installation job/i,
    );

    await startInstallationJob(agent.token, { jobId: jobAId, expectedVersion: 0 });

    // Cannot complete in_progress job without linked registered PosInstallation.
    await rejects(
      completeInstallationJob(agent.token, {
        jobId: jobAId,
        handoverNote: 'Tried without machineId',
        expectedVersion: 1,
      }),
      /Link a registered POS device/i,
    );

    // Database CHECK constraint support_install_completed also guards direct SQL bypass.
    await assert.rejects(
      db.execute(
        db.raw.sql`
          UPDATE "SupportInstallationJob"
          SET status = 'completed', "completedAt" = now(), "completedById" = ${agent.id}::int4, "handoverNote" = 'bypass'
          WHERE id = ${jobAId}::int4
        `.affectedCount().build(),
      ),
      /support_install_completed/,
    );

    await completeInstallationJob(agent.token, {
      jobId: jobAId,
      machineId: machineA,
      handoverNote: 'POS v4.2.1 verified with thermal printer and cash drawer; cashier trained.',
      expectedVersion: 1,
    });

    const jobDetail = await getInstallationDetail(reader.token, jobAId);
    assert.equal(jobDetail.job.status, 'completed');
    assert.equal(jobDetail.job.machineId, machineA);
    assert.ok(jobDetail.device);
    assert.ok(!JSON.stringify(jobDetail).includes(rawLicenseKey), 'Raw PosLicense key must never leak');

    // Terminal job cannot be cancelled or reassigned.
    await rejects(
      cancelInstallationJob(agent.token, { jobId: jobAId, reason: 'No longer needed', expectedVersion: 2 }),
      /cannot be cancelled/i,
    );
  });

  await t.test('warranties track product/manual terms, prevent duplicate active serials under concurrency and allow reuse after void', async () => {
    const reg = await registerWarranty(agent.token, {
      customerId: custA.id,
      productId: productRes.id,
      orderId: orderA.id,
      machineId: machineA,
      serialNumber: 'SN-POS-2026-01',
      startDate: '2024-01-31',
    });
    warrantyAId = reg.id;

    // Registering duplicate active serial rejects cleanly.
    await rejects(
      registerWarranty(agent.token, {
        customerId: custB.id,
        itemName: 'Duplicate Attempt',
        serialNumber: 'SN-POS-2026-01',
        warrantyMonths: '12',
        startDate: today,
      }),
      /active warranty is already registered/i,
    );

    // Concurrency test on partial unique index support_warranty_active_serial: only one wins!
    const results = await Promise.allSettled([
      registerWarranty(agent.token, {
        customerId: custA.id,
        itemName: 'Barcode Scanner A',
        serialNumber: 'SN-SCAN-RACE-99',
        warrantyMonths: '12',
        startDate: today,
      }),
      registerWarranty(agent.token, {
        customerId: custA.id,
        itemName: 'Barcode Scanner B',
        serialNumber: 'SN-SCAN-RACE-99',
        warrantyMonths: '12',
        startDate: today,
      }),
    ]);
    const okCount = results.filter((r) => r.status === 'fulfilled').length;
    const failCount = results.filter((r) => r.status === 'rejected').length;
    assert.equal(okCount, 1);
    assert.equal(failCount, 1);

    const raceWinnerId = (results.find((r) => r.status === 'fulfilled') as PromiseFulfilledResult<{ id: number }>).value.id;

    // Link device to warranty, then void it and verify serial becomes reusable.
    await linkWarrantyDevice(agent.token, {
      warrantyId: raceWinnerId,
      machineId: machineA,
      expectedVersion: 0,
    });
    await voidWarranty(agent.token, {
      warrantyId: raceWinnerId,
      reason: 'DOA unit swapped for replacement',
      expectedVersion: 1,
    });

    const replacement = await registerWarranty(agent.token, {
      customerId: custA.id,
      itemName: 'Barcode Scanner Replacement',
      serialNumber: 'SN-SCAN-RACE-99',
      warrantyMonths: '12',
      startDate: addCalendarDays(today, 10),
    });
    assert.ok(replacement.id > raceWinnerId);

    // Expiring soon warranty appears under expiring_soon filter cleanly.
    await registerWarranty(agent.token, {
      customerId: custB.id,
      itemName: 'Receipt Printer 80mm',
      warrantyMonths: '1',
      startDate: addCalendarDays(today, -15),
    });
    const expiringView = await getSupportWorkspace(reader.token, {
      tab: 'warranties',
      status: 'expiring_soon',
    });
    assert.ok(expiringView.warranties.some((w) => w.itemName === 'Receipt Printer 80mm'));
  });

  await t.test('tickets enforce SLA tracking, resolution requirement, timeline events, cross-customer isolation and optimistic concurrency', async () => {
    // Reject cross-customer warranty or installation link on ticket creation.
    await rejects(
      createTicket(agent.token, {
        customerId: custB.id,
        installationJobId: jobAId,
        category: 'installation_setup',
        subject: 'Wrong customer job link',
        description: 'Must fail because job belongs to customer A.',
      }),
      /different customer/i,
    );

    const created = await createTicket(agent.token, {
      customerId: custA.id,
      machineId: machineA,
      installationJobId: jobAId,
      warrantyId: warrantyAId,
      category: 'hardware_fault',
      priority: 'high',
      subject: 'Cash drawer solenoid intermittent',
      description: 'Solenoid intermittently stalls after shift close.',
    });
    ticketAId = created.id;

    // Resolution note required when closing or resolving.
    await rejects(
      transitionTicketStatus(agent.token, {
        ticketId: ticketAId,
        status: 'resolved',
        expectedVersion: 0,
      }),
      /resolution/i,
    );

    // DB CHECK support_ticket_resolved blocks bypassing resolution requirement.
    await assert.rejects(
      db.execute(
        db.raw.sql`UPDATE "SupportTicket" SET status = 'resolved' WHERE id = ${ticketAId}::int4`
          .affectedCount()
          .build(),
      ),
      /support_ticket_resolved/,
    );

    await transitionTicketStatus(agent.token, {
      ticketId: ticketAId,
      status: 'in_progress',
      note: 'Technician inspecting drawer voltage',
      expectedVersion: 0,
    });
    await assignTicket(agent.token, {
      ticketId: ticketAId,
      assignedToId: agent.id,
      expectedVersion: 1,
    });
    await changeTicketPriority(agent.token, {
      ticketId: ticketAId,
      priority: 'urgent',
      expectedVersion: 2,
    });
    await addTicketNote(agent.token, {
      ticketId: ticketAId,
      note: 'Replaced RJ11 kick cable.',
    });

    // Stale expectedVersion rejected cleanly.
    await rejects(
      linkTicketContext(agent.token, {
        ticketId: ticketAId,
        machineId: machineA,
        expectedVersion: 1,
      }),
      /updated by someone else/i,
    );

    // Simulate SLA breach and confirm workspace filter picks it up.
    await db.execute(
      db.raw.sql`UPDATE "SupportTicket" SET "slaDueAt" = now() - interval '1 hour' WHERE id = ${ticketAId}::int4`
        .affectedCount()
        .build(),
    );
    const breachedWorkspace = await getSupportWorkspace(reader.token, {
      tab: 'tickets',
      status: 'breached',
    });
    assert.equal(breachedWorkspace.counts.slaBreached, 1);
    assert.equal(breachedWorkspace.tickets[0]?.id, ticketAId);

    // Resolve and close, then verify SLA breach clears.
    await transitionTicketStatus(agent.token, {
      ticketId: ticketAId,
      status: 'resolved',
      resolutionNote: 'Replaced faulty RJ11 drawer cable; tested 10 cycles.',
      expectedVersion: 3,
    });
    await transitionTicketStatus(agent.token, {
      ticketId: ticketAId,
      status: 'closed',
      expectedVersion: 4,
    });

    const detail = await getTicketDetail(reader.token, ticketAId);
    assert.equal(detail.ticket.status, 'closed');
    assert.equal(detail.ticket.slaBreached, false);
    assert.ok(detail.events.length >= 6);
    assert.ok(!JSON.stringify(detail).includes(rawLicenseKey), 'Raw key must never appear in ticket detail');
  });

  await t.test('Customer 360 and Device Console surface support summaries when authorized and AuditLog contains no raw PII', async () => {
    const custView = await getCustomerDetail(crossReader.token, custA.id);
    assert.ok(custView.support);
    assert.equal(custView.support.tickets.length, 1);
    assert.equal(custView.support.installations.length, 1);
    assert.ok(custView.support.warranties.length >= 2);

    const devView = await getDeviceDetail(crossReader.token, machineA);
    assert.ok(devView?.support);
    assert.equal(devView.support.tickets.length, 1);
    assert.equal(devView.support.installations.length, 1);
    assert.ok(devView.support.warranties.length >= 1);

    const auditRows = await db.query(
      db.raw.sql`
        SELECT action, target, reason FROM "AuditLog" WHERE action LIKE 'support.%'
      `
        .returnsRow({ action: 'pg/text@1', target: 'pg/text@1', reason: 'pg/text@1' })
        .build(),
    );
    assert.ok(auditRows.length >= 8);
    for (const row of auditRows) {
      assert.ok(!row.reason.includes('@'), 'AuditLog reason must not contain email PII');
      assert.ok(!row.reason.includes('0771112222'), 'AuditLog reason must not contain customer phone PII');
      assert.ok(!row.reason.includes(rawLicenseKey), 'AuditLog reason must not contain raw license key');
    }
  });
});
