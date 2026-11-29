import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { addCalendarDays, colomboToday } from '@/lib/format';
import {
  addCustomerContact,
  convertLeadToCustomer,
  createCustomer,
  getCustomerDetail,
  getCustomerList,
  linkLeadToCustomer,
  linkLicenseToCustomer,
  setContactActive,
  setCustomerStatus,
  setPrimaryContact,
  unlinkLeadFromCustomer,
  unlinkLicenseFromCustomer,
  updateCustomer,
} from '@/modules/crm/service';
import { customerNumber } from '@/modules/crm/types';
import { issueInvoice } from '@/modules/finance/receivables';
import { administer, bootstrap } from '@/modules/identity/admin';
import { AccessError, InputError } from '@/modules/identity/policy';
import { signIn } from '@/modules/identity/store';
import { activatePosLicense, registerPosDevice } from '@/modules/licensing/pos-protocol';
import { generateLicenses } from '@/modules/licensing/service';
import {
  createOrderFromQuotation,
  createQuotation,
  getQuotationDetail,
  transitionQuotation,
} from '@/modules/sales/quotation-service';
import { changeLeadStage, createLead, getLeadDetail } from '@/modules/sales/service';
import { db } from '@/prisma/db';

// All customer, lead, order and license data below is synthetic.
after(() => db.close());

const rejects = (promise: Promise<unknown>, pattern: RegExp) =>
  assert.rejects(promise, (e: unknown) => {
    assert.ok(e instanceof Error, `Expected Error, got ${String(e)}`);
    assert.match(e.message, pattern);
    return true;
  });

test('customer number formatting works', () => {
  assert.equal(customerNumber(1), 'CU-00001');
  assert.equal(customerNumber(42), 'CU-00042');
});

test('CRM Customer 360: contacts, lead conversion, licenses, RBAC and invariants on PostgreSQL', async (t) => {
  await bootstrap(
    { name: 'CRM Admin', email: 'crm-admin@kodernet.com', subject: 'sub-crm-admin', department: 'Management' },
    'crm-fixture',
  );
  const admin = (await signIn('sub-crm-admin'))!;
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

  const reader = await staff('sub-crm-reader', 'crm-reader@kodernet.com', [{ key: 'crm-reader', grants: ['customers.read'] }]);
  const manager = await staff('sub-crm-mgr', 'crm-mgr@kodernet.com', [
    { key: 'crm-mgr', grants: ['customers.read', 'customers.manage'] },
  ]);
  const seller = await staff('sub-crm-seller', 'crm-seller@kodernet.com', [
    { key: 'crm-seller', grants: ['sales.read', 'sales.manage'] },
  ]);
  const seededSalesOnly = await staff('sub-crm-seeded', 'crm-seeded@kodernet.com', [{ key: 'sales', grants: [] }]);
  const outsider = await staff('sub-crm-out', 'crm-out@kodernet.com', []);

  const today = colomboToday();
  const validUntil = addCalendarDays(today, 30);

  let customerAId = 0;
  let customerBId = 0;

  await t.test('access is deny-by-default and customer creation validates inputs & audits cleanly', async () => {
    await assert.rejects(getCustomerList(outsider.token), AccessError);
    await assert.rejects(getCustomerList(seededSalesOnly.token), AccessError);
    await assert.rejects(getCustomerList(seller.token), AccessError);
    await assert.rejects(getCustomerList(undefined), AccessError);
    await assert.rejects(
      createCustomer(reader.token, {
        businessName: 'Forbidden Cafe',
        contactName: 'No Write',
        phone: '+94 77 111 2222',
      }),
      AccessError,
    );

    const rejectCreate = (over: Record<string, unknown>, pattern: RegExp) =>
      assert.rejects(
        createCustomer(manager.token, {
          businessName: 'Synthetic Mart',
          contactName: 'Kamal Silva',
          phone: '+94 77 123 4567',
          ...over,
        }),
        (e: unknown) => e instanceof InputError && pattern.test(e.message),
      );

    await rejectCreate({ businessName: '  ' }, /business name/);
    await rejectCreate({ contactName: '  ' }, /contact name/);
    await rejectCreate({ phone: '', email: '' }, /phone number or an email/);
    await rejectCreate({ phone: 'abc' }, /phone number/);
    await rejectCreate({ phone: '', email: 'not-an-email' }, /email/);

    const created = await createCustomer(manager.token, {
      businessName: 'Synthetic Ceylon Mart (Pvt) Ltd',
      address: '45 Galle Road, Colombo 03',
      city: 'Colombo',
      registrationNo: 'PV-00112233',
      notes: 'Main branch setup',
      contactName: 'Kamal Silva',
      contactRole: 'Managing Director',
      phone: '+94 77 123 4567',
      email: 'kamal@synthetic-mart.invalid',
    });
    customerAId = created.id;

    const listReader = await getCustomerList(reader.token);
    assert.equal(listReader.counts.active, 1);
    assert.equal(listReader.convertibleLeads.length, 0, 'customers.read only is not offered lead conversion list');
    const detail = await getCustomerDetail(reader.token, customerAId);
    assert.equal(detail.customer.businessName, 'Synthetic Ceylon Mart (Pvt) Ltd');
    assert.equal(detail.customer.city, 'Colombo');
    assert.equal(detail.contacts.length, 1);
    assert.equal(detail.contacts[0].isPrimary, true);
    assert.equal(detail.contacts[0].active, true);
    assert.equal(detail.linkableLeads.length, 0);
    assert.equal(detail.linkableLicenses.length, 0);

    const createdAudit = await db.orm.public.AuditLog.where({ action: 'crm.customer_created' }).first();
    assert.ok(createdAudit);
    assert.equal(createdAudit.reason.includes('Kamal'), false, 'audit log does not leak contact PII');
    assert.equal(createdAudit.reason.includes('kamal@'), false);
    assert.equal(createdAudit.reason.includes('+94'), false);
  });

  await t.test('contacts maintain one active primary contact atomically and honor customer status', async () => {
    const c2 = await addCustomerContact(manager.token, {
      customerId: customerAId,
      name: 'Ruwan Fernando',
      roleTitle: 'Store Manager',
      phone: '+94 77 222 3333',
      isPrimary: false,
    });
    let detail = await getCustomerDetail(manager.token, customerAId);
    assert.equal(detail.contacts.length, 2);
    assert.equal(detail.contacts.filter((c) => c.isPrimary).length, 1);

    // Concurrent primary swaps / additions stay consistent via lockCustomer + partial unique index.
    await Promise.all([
      addCustomerContact(manager.token, {
        customerId: customerAId,
        name: 'Dilani Perera',
        email: 'dilani@synthetic-mart.invalid',
        isPrimary: true,
      }),
      addCustomerContact(manager.token, {
        customerId: customerAId,
        name: 'Saman Jayawardena',
        phone: '+94 77 444 5555',
        isPrimary: true,
      }),
    ]);

    detail = await getCustomerDetail(manager.token, customerAId);
    assert.equal(detail.contacts.length, 4);
    assert.equal(detail.contacts.filter((c) => c.isPrimary && c.active).length, 1, 'strictly one active primary');

    // Database partial unique index rejects a direct duplicate active primary contact.
    await assert.rejects(
      db.execute(
        db.raw.sql`
          INSERT INTO "CustomerContact" ("customerId", name, phone, "isPrimary", active)
          VALUES (${customerAId}::int4, 'DB Bypass', '+94 77 999 9999', true, true)
        `
          .affectedCount()
          .build(),
      ),
    );

    const primary = detail.contacts.find((c) => c.isPrimary)!;
    await rejects(
      setContactActive(manager.token, { customerId: customerAId, contactId: primary.id, active: false }),
      /Make another contact primary/,
    );
    await rejects(setPrimaryContact(manager.token, { customerId: customerAId, contactId: primary.id }), /already primary/);

    await setContactActive(manager.token, { customerId: customerAId, contactId: c2.id, active: false });
    await rejects(setPrimaryContact(manager.token, { customerId: customerAId, contactId: c2.id }), /inactive contact/);
    await setContactActive(manager.token, { customerId: customerAId, contactId: c2.id, active: true });
    await setPrimaryContact(manager.token, { customerId: customerAId, contactId: c2.id });

    detail = await getCustomerDetail(manager.token, customerAId);
    assert.equal(detail.contacts.find((c) => c.id === c2.id)?.isPrimary, true);
    assert.equal(detail.contacts.filter((c) => c.isPrimary).length, 1);

    // Update customer with optimistic version check.
    const staleVersion = detail.customer.version;
    await updateCustomer(manager.token, {
      customerId: customerAId,
      businessName: 'Synthetic Ceylon Mart (Pvt) Ltd',
      address: '48 Galle Road, Colombo 03',
      city: 'Colombo',
      registrationNo: 'PV-00112233',
      notes: 'Updated branch address',
      expectedVersion: staleVersion,
    });
    await rejects(
      updateCustomer(manager.token, {
        customerId: customerAId,
        businessName: 'Stale Write',
        expectedVersion: staleVersion,
      }),
      /updated by someone else/,
    );

    // Deactivate requires reason; inactive customer blocks contact additions.
    detail = await getCustomerDetail(manager.token, customerAId);
    await rejects(
      setCustomerStatus(manager.token, {
        customerId: customerAId,
        status: 'inactive',
        reason: '',
        expectedVersion: detail.customer.version,
      }),
      /reason/,
    );
    await setCustomerStatus(manager.token, {
      customerId: customerAId,
      status: 'inactive',
      reason: 'Temporary pause during renovation',
      expectedVersion: detail.customer.version,
    });
    await rejects(
      addCustomerContact(manager.token, {
        customerId: customerAId,
        name: 'Blocked Contact',
        phone: '+94 77 000 1111',
      }),
      /Reactivate this customer/,
    );
    detail = await getCustomerDetail(manager.token, customerAId);
    await setCustomerStatus(manager.token, {
      customerId: customerAId,
      status: 'active',
      reason: 'Reopened branch',
      expectedVersion: detail.customer.version,
    });
  });

  await t.test('lead conversion, explicit linking without name-matching, and order/invoice 360 summary', async () => {
    const leadA = await createLead(seller.token, {
      businessName: 'Kandy Hillside Bakers',
      contactName: 'Anura Bandara',
      phone: '+94 81 222 4444',
      email: 'anura@hillside.invalid',
      source: 'referral',
      estimatedValue: '150000.00',
    });
    // Separate lead with the EXACT same business name — CRM must NEVER auto-match by name.
    const leadSameName = await createLead(seller.token, {
      businessName: 'Kandy Hillside Bakers',
      contactName: 'Second Outlet Contact',
      phone: '+94 81 555 6666',
      source: 'website',
    });
    const leadLost = await createLead(seller.token, {
      businessName: 'Dormant Tea Shop',
      contactName: 'Siriwardena',
      phone: '+94 71 333 4444',
      source: 'phone',
    });
    const lostDetail = await getLeadDetail(seller.token, leadLost.id);
    await changeLeadStage(seller.token, {
      leadId: leadLost.id,
      stage: 'lost',
      note: 'Postponed indefinitely',
      expectedVersion: lostDetail.lead.version,
    });

    await assert.rejects(convertLeadToCustomer(reader.token, { leadId: leadA.id }), AccessError);
    await rejects(convertLeadToCustomer(manager.token, { leadId: leadLost.id }), /Reopen this lost lead/);

    const listBefore = await getCustomerList(manager.token);
    assert.ok(listBefore.convertibleLeads.some((l) => l.id === leadA.id));
    assert.ok(!listBefore.convertibleLeads.some((l) => l.id === leadLost.id), 'lost leads are not convertible');

    const converted = await convertLeadToCustomer(manager.token, {
      leadId: leadA.id,
      city: 'Kandy',
      registrationNo: 'PV-KANDY-99',
      notes: 'Converted from referral lead',
    });
    customerBId = converted.id;

    // Duplicate conversion is blocked.
    await rejects(convertLeadToCustomer(manager.token, { leadId: leadA.id }), /already linked to/);

    // Sales lead view shows customer link and customer_linked event.
    const leadView = await getLeadDetail(seller.token, leadA.id);
    assert.equal(leadView.lead.customerId, customerBId);
    assert.equal(leadView.lead.customerBusinessName, 'Kandy Hillside Bakers');
    assert.equal(leadView.events[0].kind, 'customer_linked');

    // Create quotation -> accept -> confirmed order -> issue invoice under leadA -> visible on Customer 360!
    const quote = await createQuotation(seller.token, {
      leadId: leadA.id,
      validUntil,
      terms: 'Net 14',
      lines: [{ kind: 'software', description: 'Kodernet POS Pro', quantity: 1, unitPrice: '150000.00', discount: '0' }],
    });
    let qv = (await getQuotationDetail(seller.token, quote.id)).quotation.version;
    await transitionQuotation(seller.token, { quotationId: quote.id, action: 'submit', expectedVersion: qv });
    qv = (await getQuotationDetail(seller.token, quote.id)).quotation.version;
    await transitionQuotation(seller.token, { quotationId: quote.id, action: 'accept', expectedVersion: qv });
    const order = await createOrderFromQuotation(seller.token, { quotationId: quote.id });
    const inv = await issueInvoice(seller.token, { orderId: order.id });

    const customerB = await getCustomerDetail(reader.token, customerBId);
    assert.equal(customerB.contacts[0].name, 'Anura Bandara');
    assert.equal(customerB.contacts[0].isPrimary, true);
    assert.equal(customerB.leads.length, 1, 'same-name lead was NOT auto-merged');
    assert.equal(customerB.leads[0].id, leadA.id);
    assert.equal(customerB.orders.length, 1);
    assert.equal(customerB.orders[0].id, order.id);
    assert.equal(customerB.orders[0].invoiceId, inv.id);
    assert.equal(customerB.orders[0].invoiceState, 'unpaid');
    assert.equal(customerB.orders[0].invoiceBalance, '150000.00');

    // Explicit linking and unlinking.
    await rejects(linkLeadToCustomer(manager.token, { customerId: customerBId, leadId: leadLost.id }), /lost lead/);
    await linkLeadToCustomer(manager.token, { customerId: customerBId, leadId: leadSameName.id });
    await rejects(
      linkLeadToCustomer(manager.token, { customerId: customerAId, leadId: leadSameName.id }),
      /already linked/,
    );
    await rejects(
      unlinkLeadFromCustomer(manager.token, { customerId: customerBId, leadId: leadSameName.id, reason: '' }),
      /reason/,
    );
    await unlinkLeadFromCustomer(manager.token, {
      customerId: customerBId,
      leadId: leadSameName.id,
      reason: 'Separate legal entity',
    });
    const afterUnlink = await getCustomerDetail(manager.token, customerBId);
    assert.equal(afterUnlink.leads.length, 1);
    assert.ok(afterUnlink.linkableLeads.some((l) => l.id === leadSameName.id));
  });

  await t.test('license and device linking never leaks raw license keys', async () => {
    const gen = await generateLicenses(admin, {
      type: '1year',
      count: 2,
      customerName: 'Kandy Hillside Bakers',
    });
    const key1 = gen.keys[0].key;
    const id1 = gen.keys[0].id;
    const key2 = gen.keys[1].key;
    const id2 = gen.keys[1].id;

    await registerPosDevice(
      {
        machine_id: 'MACH-CRM-001',
        hostname: 'HILLSIDE-POS-01',
        cpu_model: 'Intel Core i3',
        platform: 'win32',
        os_version: '10.0.22631',
        arch: 'x64',
        total_ram_gb: 8,
        app_version: '2.0.14',
        trial_started_at: '2026-11-29T10:00:00.000Z',
      },
      '127.0.0.1',
    );
    const act = await activatePosLicense({ key: key1, machine_id: 'MACH-CRM-001' }, '127.0.0.1');
    assert.equal(act.status, 200);

    await assert.rejects(linkLicenseToCustomer(reader.token, { customerId: customerBId, licenseId: id1 }), AccessError);
    await linkLicenseToCustomer(manager.token, { customerId: customerBId, licenseId: id1 });
    await rejects(
      linkLicenseToCustomer(manager.token, { customerId: customerAId, licenseId: id1 }),
      /already linked/,
    );

    const detailReader = await getCustomerDetail(reader.token, customerBId);
    assert.equal(detailReader.licenses.length, 1);
    assert.equal(detailReader.licenses[0].machineId, 'MACH-CRM-001');
    assert.ok(detailReader.licenses[0].maskedKey.startsWith('BAKE-••••'));

    const detailManager = await getCustomerDetail(manager.token, customerBId);
    const serialized = JSON.stringify({ detailReader, detailManager });
    assert.equal(serialized.includes(key1), false, 'raw linked key must never appear in CRM payloads');
    assert.equal(serialized.includes(key2), false, 'raw linkable key must never appear in CRM payloads');

    const auditLink = await db.orm.public.AuditLog.where({ action: 'crm.license_linked' }).first();
    assert.ok(auditLink);
    assert.equal(auditLink.reason.includes(key1), false);

    await rejects(
      unlinkLicenseFromCustomer(manager.token, { customerId: customerBId, licenseId: id1, reason: '' }),
      /reason/,
    );
    await unlinkLicenseFromCustomer(manager.token, {
      customerId: customerBId,
      licenseId: id1,
      reason: 'Assigned to wrong store record',
    });
    const after = await getCustomerDetail(manager.token, customerBId);
    assert.equal(after.licenses.length, 0);
    assert.ok(after.linkableLicenses.some((l) => l.id === id1));
    assert.ok(after.linkableLicenses.some((l) => l.id === id2));
  });

  await t.test('search, LIKE wildcard escaping, status filter and page bounds work safely', async () => {
    const percentSearch = await getCustomerList(reader.token, { q: '%', status: 'all' });
    assert.equal(percentSearch.customers.length, 0, 'LIKE wildcard % must be escaped');

    const found = await getCustomerList(reader.token, { q: 'Hillside', status: 'active' });
    assert.equal(found.customers.length, 1);
    assert.equal(found.customers[0].id, customerBId);

    const invalidFilter = await getCustomerList(reader.token, { status: 'bogus', page: '-99' });
    assert.equal(invalidFilter.filter.status, 'active');
    assert.equal(invalidFilter.filter.page, 1);
  });
});
