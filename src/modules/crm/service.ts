import 'server-only';
import { colomboToday } from '@/lib/format';
import { paymentState, type InvoiceStatus } from '@/modules/finance/receivables-types';
import { field, InputError } from '@/modules/identity/policy';
import { audit, authorize, type Tx } from '@/modules/identity/store';
import { maskLicenseKey } from '@/modules/licensing/keygen';
import {
  addLeadEvent,
  expectedVersion,
  isUniqueViolation,
  optionalParagraph,
  optionalText,
  positiveId,
  requiredNote,
} from '@/modules/sales/shared';
import type { LeadStage, OrderStatus } from '@/modules/sales/types';
import { customerSupportSummary } from '@/modules/support/service';
import { db } from '@/prisma/db';
import {
  CUSTOMER_PAGE_SIZE,
  CUSTOMER_STATUSES,
  MAX_CUSTOMER_PAGE,
  customerNumber,
  type CustomerContactRecord,
  type CustomerDetailView,
  type CustomerLeadRecord,
  type CustomerLicenseRecord,
  type CustomerListView,
  type CustomerOrderRecord,
  type CustomerStatus,
  type LinkableLeadOption,
  type LinkableLicenseOption,
} from './types';

const PHONE_PATTERN = /^[0-9+()\-\s]{6,20}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function likePattern(query: string) {
  return `%${query.replace(/[\\%_]/g, '\\$&')}%`;
}

function parseStatusFilter(value: unknown): CustomerStatus | 'all' {
  if (value === 'all') return 'all';
  if (typeof value === 'string' && (CUSTOMER_STATUSES as readonly string[]).includes(value)) {
    return value as CustomerStatus;
  }
  return 'active';
}

function parseStatus(value: unknown): CustomerStatus {
  if (typeof value === 'string' && (CUSTOMER_STATUSES as readonly string[]).includes(value)) {
    return value as CustomerStatus;
  }
  throw new InputError('Choose active or inactive.');
}

function parseContactInput(input: {
  name: unknown;
  roleTitle?: unknown;
  phone?: unknown;
  email?: unknown;
}) {
  const name = field(input.name, 'contact name', 120);
  const roleTitle = optionalText(input.roleTitle, 'role or title', 80);
  const phone = optionalText(input.phone, 'phone number', 20);
  if (phone !== null && !PHONE_PATTERN.test(phone)) throw new InputError('Enter a valid phone number.');
  const email = optionalText(input.email, 'email address', 254);
  if (email !== null && !EMAIL_PATTERN.test(email)) throw new InputError('Enter a valid email address.');
  if (phone === null && email === null) {
    throw new InputError('Enter a phone number or an email address.');
  }
  return { name, roleTitle, phone, email };
}

function parseCustomerProfile(input: {
  businessName: unknown;
  address?: unknown;
  city?: unknown;
  registrationNo?: unknown;
  notes?: unknown;
}) {
  const businessName = field(input.businessName, 'business name', 120);
  const address = optionalParagraph(input.address, 'address', 300);
  const city = optionalText(input.city, 'city', 80);
  const registrationNo = optionalText(input.registrationNo, 'business registration number', 64);
  const notes = optionalParagraph(input.notes, 'notes', 1000);
  return { businessName, address, city, registrationNo, notes };
}

async function lockCustomer(tx: Tx, customerId: number) {
  const [customer] = await tx.query(
    tx.raw.sql`
      SELECT id, status, version, "businessName"
      FROM "Customer" WHERE id = ${customerId}::int4 FOR UPDATE
    `
      .returnsRow({
        id: 'pg/int4@1',
        status: 'pg/text@1',
        version: 'pg/int4@1',
        businessName: 'pg/text@1',
      })
      .build(),
  );
  if (!customer) throw new InputError('Customer not found.');
  return { ...customer, status: customer.status as CustomerStatus };
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function customerOptions(tx: Pick<Tx, 'query' | 'raw'>): Promise<{ id: number; businessName: string }[]> {
  return tx.query(
    tx.raw.sql`
      SELECT id, "businessName" FROM "Customer"
      WHERE status = 'active'
      ORDER BY "businessName" ASC, id ASC
      LIMIT 300
    `
      .returnsRow({ id: 'pg/int4@1', businessName: 'pg/text@1' })
      .build(),
  );
}

export async function getCustomerList(
  token: string | undefined,
  filters: { status?: unknown; q?: unknown; page?: unknown } = {},
): Promise<CustomerListView> {
  const status = parseStatusFilter(filters.status);
  const q = typeof filters.q === 'string' ? filters.q.trim().slice(0, 60) : '';
  const pageNumber = Number(filters.page);
  const requestedPage =
    Number.isSafeInteger(pageNumber) && pageNumber >= 1 ? Math.min(pageNumber, MAX_CUSTOMER_PAGE) : 1;
  const hasStatus = status !== 'all';
  const hasQ = q.length > 0;
  const pattern = likePattern(q);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'customers.read');
    const canManage = actor.permissions.includes('customers.manage');

    const [counts] = await tx.query(
      tx.raw.sql`
        SELECT COUNT(*) FILTER (WHERE status = 'active')::int AS active,
          COUNT(*) FILTER (WHERE status = 'inactive')::int AS inactive
        FROM "Customer"
      `
        .returnsRow({ active: 'pg/int4@1', inactive: 'pg/int4@1' })
        .build(),
    );

    const [{ matching }] = await tx.query(
      tx.raw.sql`
        SELECT COUNT(*)::int AS matching FROM "Customer" c
        WHERE (NOT ${hasStatus}::boolean OR c.status = ${hasStatus ? status : ''})
          AND (
            NOT ${hasQ}::boolean
            OR c."businessName" ILIKE ${pattern}
            OR COALESCE(c.city, '') ILIKE ${pattern}
            OR COALESCE(c."registrationNo", '') ILIKE ${pattern}
          )
      `
        .returnsRow({ matching: 'pg/int4@1' })
        .build(),
    );
    const pageCount = Math.max(1, Math.min(MAX_CUSTOMER_PAGE, Math.ceil(matching / CUSTOMER_PAGE_SIZE)));
    const page = Math.min(requestedPage, pageCount);
    const offset = (page - 1) * CUSTOMER_PAGE_SIZE;

    const rows = await tx.query(
      tx.raw.sql`
        SELECT c.id, c."businessName", c.city, c."registrationNo"::text AS "registrationNo", c.status,
          pc.name AS "primaryContactName", pc.phone AS "primaryContactPhone", pc.email AS "primaryContactEmail",
          (SELECT COUNT(*)::int FROM "SalesLead" l WHERE l."customerId" = c.id) AS "leadCount",
          (
            SELECT COUNT(*)::int FROM "SalesOrder" o
            JOIN "SalesLead" l ON l.id = o."leadId"
            WHERE l."customerId" = c.id
          ) AS "orderCount",
          (SELECT COUNT(*)::int FROM "PosLicense" p WHERE p."customerId" = c.id) AS "licenseCount",
          c."updatedAt"
        FROM "Customer" c
        LEFT JOIN LATERAL (
          SELECT name, phone, email FROM "CustomerContact"
          WHERE "customerId" = c.id AND active AND "isPrimary"
          LIMIT 1
        ) pc ON true
        WHERE (NOT ${hasStatus}::boolean OR c.status = ${hasStatus ? status : ''})
          AND (
            NOT ${hasQ}::boolean
            OR c."businessName" ILIKE ${pattern}
            OR COALESCE(c.city, '') ILIKE ${pattern}
            OR COALESCE(c."registrationNo", '') ILIKE ${pattern}
          )
        ORDER BY c."updatedAt" DESC, c.id DESC
        LIMIT ${CUSTOMER_PAGE_SIZE}::int4 OFFSET ${offset}::int4
      `
        .returnsRow({
          id: 'pg/int4@1',
          businessName: 'pg/text@1',
          city: 'pg/text@1',
          registrationNo: 'pg/text@1',
          status: 'pg/text@1',
          primaryContactName: 'pg/text@1',
          primaryContactPhone: 'pg/text@1',
          primaryContactEmail: 'pg/text@1',
          leadCount: 'pg/int4@1',
          orderCount: 'pg/int4@1',
          licenseCount: 'pg/int4@1',
          updatedAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );

    let convertibleLeads: LinkableLeadOption[] = [];
    if (canManage) {
      const leadRows = await tx.query(
        tx.raw.sql`
          SELECT id, "businessName", "contactName", stage
          FROM "SalesLead"
          WHERE "customerId" IS NULL AND stage <> 'lost'
          ORDER BY CASE WHEN stage = 'won' THEN 0 ELSE 1 END, "updatedAt" DESC
          LIMIT 100
        `
          .returnsRow({
            id: 'pg/int4@1',
            businessName: 'pg/text@1',
            contactName: 'pg/text@1',
            stage: 'pg/text@1',
          })
          .build(),
      );
      convertibleLeads = leadRows.map((l) => ({ ...l, stage: l.stage as LeadStage }));
    }

    return {
      actorPermissions: actor.permissions,
      counts,
      customers: rows.map((r) => ({
        ...r,
        status: r.status as CustomerStatus,
        updatedAt: r.updatedAt.toISOString(),
      })),
      convertibleLeads,
      filter: { status, q, page, pageCount, matching },
    };
  });
}

export async function getCustomerDetail(
  token: string | undefined,
  idInput: unknown,
): Promise<CustomerDetailView> {
  const id = positiveId(idInput, 'customer');
  const today = colomboToday();
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'customers.read');
    const canManage = actor.permissions.includes('customers.manage');
    const canSupport = actor.permissions.includes('support.read');

    const [row] = await tx.query(
      tx.raw.sql`
        SELECT c.id, c."businessName", c.address, c.city, c."registrationNo"::text AS "registrationNo",
          c.status, c.notes, c.version, COALESCE(u.name, u.email) AS "createdByName",
          c."createdAt", c."updatedAt"
        FROM "Customer" c
        LEFT JOIN "User" u ON u.id = c."createdById"
        WHERE c.id = ${id}::int4
      `
        .returnsRow({
          id: 'pg/int4@1',
          businessName: 'pg/text@1',
          address: 'pg/text@1',
          city: 'pg/text@1',
          registrationNo: 'pg/text@1',
          status: 'pg/text@1',
          notes: 'pg/text@1',
          version: 'pg/int4@1',
          createdByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
          updatedAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );
    if (!row) throw new InputError('Customer not found.');

    const contactRows = await tx.query(
      tx.raw.sql`
        SELECT id, name, "roleTitle", phone, email, "isPrimary", active, "createdAt"
        FROM "CustomerContact"
        WHERE "customerId" = ${id}::int4
        ORDER BY active DESC, "isPrimary" DESC, id ASC
        LIMIT 100
      `
        .returnsRow({
          id: 'pg/int4@1',
          name: 'pg/text@1',
          roleTitle: 'pg/text@1',
          phone: 'pg/text@1',
          email: 'pg/text@1',
          isPrimary: 'pg/bool@1',
          active: 'pg/bool@1',
          createdAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );
    const contacts: CustomerContactRecord[] = contactRows.map((c) => ({
      ...c,
      createdAt: c.createdAt.toISOString(),
    }));

    const leadRows = await tx.query(
      tx.raw.sql`
        SELECT id, "businessName", "contactName", stage,
          "estimatedValue"::text AS "estimatedValue", currency::text AS currency, "updatedAt"
        FROM "SalesLead"
        WHERE "customerId" = ${id}::int4
        ORDER BY "updatedAt" DESC, id DESC
        LIMIT 100
      `
        .returnsRow({
          id: 'pg/int4@1',
          businessName: 'pg/text@1',
          contactName: 'pg/text@1',
          stage: 'pg/text@1',
          estimatedValue: 'pg/text@1',
          currency: 'pg/text@1',
          updatedAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );
    const leads: CustomerLeadRecord[] = leadRows.map((l) => ({
      ...l,
      stage: l.stage as LeadStage,
      updatedAt: l.updatedAt.toISOString(),
    }));

    const orderRows = await tx.query(
      tx.raw.sql`
        SELECT o.id, o."leadId", o.status, o.currency::text AS currency, o.total::text AS total, o."createdAt",
          i.id AS "invoiceId", i.status AS "invoiceStatus", i."dueDate"::text AS "invoiceDueDate",
          i.total::text AS "invoiceTotal",
          COALESCE(v.verified, 0)::numeric(18,2)::text AS "invoiceVerified",
          (i.total - COALESCE(v.verified, 0))::numeric(18,2)::text AS "invoiceBalance"
        FROM "SalesOrder" o
        JOIN "SalesLead" l ON l.id = o."leadId"
        LEFT JOIN "FinanceInvoice" i ON i."orderId" = o.id AND i.status = 'issued'
        LEFT JOIN LATERAL (
          SELECT SUM(a.amount) AS verified FROM "FinanceAllocation" a
          JOIN "FinancePaymentClaim" pc ON pc.id = a."claimId"
          WHERE pc."invoiceId" = i.id AND a."reversedAt" IS NULL
        ) v ON true
        WHERE l."customerId" = ${id}::int4
        ORDER BY o."createdAt" DESC, o.id DESC
        LIMIT 100
      `
        .returnsRow({
          id: 'pg/int4@1',
          leadId: 'pg/int4@1',
          status: 'pg/text@1',
          currency: 'pg/text@1',
          total: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
          invoiceId: 'pg/int4@1',
          invoiceStatus: 'pg/text@1',
          invoiceDueDate: 'pg/text@1',
          invoiceTotal: 'pg/text@1',
          invoiceVerified: 'pg/text@1',
          invoiceBalance: 'pg/text@1',
        })
        .build(),
    );
    const orders: CustomerOrderRecord[] = orderRows.map((o) => ({
      id: o.id,
      leadId: o.leadId,
      status: o.status as OrderStatus,
      currency: o.currency,
      total: o.total,
      createdAt: o.createdAt.toISOString(),
      invoiceId: o.invoiceId,
      invoiceState:
        o.invoiceId !== null && o.invoiceStatus && o.invoiceTotal && o.invoiceDueDate
          ? paymentState(
              {
                status: o.invoiceStatus as InvoiceStatus,
                total: o.invoiceTotal,
                verified: o.invoiceVerified ?? '0.00',
                dueDate: o.invoiceDueDate,
              },
              today,
            )
          : null,
      invoiceVerified: o.invoiceId !== null ? o.invoiceVerified : null,
      invoiceBalance: o.invoiceId !== null ? o.invoiceBalance : null,
    }));

    const licenseRows = await tx.query(
      tx.raw.sql`
        SELECT p.id, p.key AS "keyRaw", p.type, p."isActive", p."installmentsPaid", p."expiresAt",
          p."machineId", d.nickname AS "deviceNickname", d."lastSeenAt" AS "deviceLastSeenAt",
          COALESCE(d."isLocked", false) AS "isLocked"
        FROM "PosLicense" p
        LEFT JOIN "PosInstallation" d ON d."machineId" = p."machineId"
        WHERE p."customerId" = ${id}::int4
        ORDER BY p.id DESC
        LIMIT 100
      `
        .returnsRow({
          id: 'pg/int4@1',
          keyRaw: 'pg/text@1',
          type: 'pg/text@1',
          isActive: 'pg/bool@1',
          installmentsPaid: 'pg/int4@1',
          expiresAt: 'pg/timestamptz-date@1',
          machineId: 'pg/text@1',
          deviceNickname: 'pg/text@1',
          deviceLastSeenAt: 'pg/timestamptz-date@1',
          isLocked: 'pg/bool@1',
        })
        .build(),
    );
    const licenses: CustomerLicenseRecord[] = licenseRows.map((p) => ({
      id: p.id,
      maskedKey: maskLicenseKey(p.keyRaw).masked,
      type: p.type,
      isActive: p.isActive,
      installmentsPaid: p.installmentsPaid,
      expiresAt: p.expiresAt ? p.expiresAt.toISOString() : null,
      machineId: p.machineId,
      deviceNickname: p.deviceNickname,
      deviceLastSeenAt: p.deviceLastSeenAt ? p.deviceLastSeenAt.toISOString() : null,
      isLocked: p.isLocked,
    }));

    let linkableLeads: LinkableLeadOption[] = [];
    let linkableLicenses: LinkableLicenseOption[] = [];
    if (canManage && row.status === 'active') {
      const lRows = await tx.query(
        tx.raw.sql`
          SELECT id, "businessName", "contactName", stage
          FROM "SalesLead"
          WHERE "customerId" IS NULL AND stage <> 'lost'
          ORDER BY "updatedAt" DESC, id DESC
          LIMIT 200
        `
          .returnsRow({
            id: 'pg/int4@1',
            businessName: 'pg/text@1',
            contactName: 'pg/text@1',
            stage: 'pg/text@1',
          })
          .build(),
      );
      linkableLeads = lRows.map((l) => ({ ...l, stage: l.stage as LeadStage }));

      const licRows = await tx.query(
        tx.raw.sql`
          SELECT id, key AS "keyRaw", type, "customerName", "machineId"
          FROM "PosLicense"
          WHERE "customerId" IS NULL
          ORDER BY id DESC
          LIMIT 200
        `
          .returnsRow({
            id: 'pg/int4@1',
            keyRaw: 'pg/text@1',
            type: 'pg/text@1',
            customerName: 'pg/text@1',
            machineId: 'pg/text@1',
          })
          .build(),
      );
      linkableLicenses = licRows.map((lic) => ({
        id: lic.id,
        maskedKey: maskLicenseKey(lic.keyRaw).masked,
        type: lic.type,
        customerName: lic.customerName,
        machineId: lic.machineId,
      }));
    }

    return {
      actorPermissions: actor.permissions,
      customer: {
        ...row,
        status: row.status as CustomerStatus,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      },
      contacts,
      leads,
      orders,
      licenses,
      linkableLeads,
      linkableLicenses,
      support: canSupport ? await customerSupportSummary(tx, id, today) : null,
    };
  });
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

export interface CreateCustomerInput {
  businessName: unknown;
  address?: unknown;
  city?: unknown;
  registrationNo?: unknown;
  notes?: unknown;
  contactName: unknown;
  contactRole?: unknown;
  phone?: unknown;
  email?: unknown;
}

export async function createCustomer(
  token: string | undefined,
  input: CreateCustomerInput,
): Promise<{ id: number }> {
  const profile = parseCustomerProfile(input);
  const contact = parseContactInput({
    name: input.contactName,
    roleTitle: input.contactRole,
    phone: input.phone,
    email: input.email,
  });

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'customers.manage');
    const [created] = await tx.query(
      tx.raw.sql`
        INSERT INTO "Customer" ("businessName", address, city, "registrationNo", notes, "createdById")
        VALUES (${profile.businessName}, NULLIF(${profile.address ?? ''}, ''), NULLIF(${profile.city ?? ''}, ''),
          NULLIF(${profile.registrationNo ?? ''}, ''), NULLIF(${profile.notes ?? ''}, ''), ${actor.id}::int4)
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    await tx.execute(
      tx.raw.sql`
        INSERT INTO "CustomerContact" ("customerId", name, "roleTitle", phone, email, "isPrimary", active)
        VALUES (${created.id}::int4, ${contact.name}, NULLIF(${contact.roleTitle ?? ''}, ''),
          NULLIF(${contact.phone ?? ''}, ''), NULLIF(${contact.email ?? ''}, ''), true, true)
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'crm.customer_created',
      `customer:${created.id}`,
      `Created customer ${customerNumber(created.id)}`,
    );
    return { id: created.id };
  });
}

export async function updateCustomer(
  token: string | undefined,
  input: {
    customerId: unknown;
    businessName: unknown;
    address?: unknown;
    city?: unknown;
    registrationNo?: unknown;
    notes?: unknown;
    expectedVersion: unknown;
  },
): Promise<{ id: number }> {
  const customerId = positiveId(input.customerId, 'customer');
  const version = expectedVersion(input.expectedVersion);
  const profile = parseCustomerProfile(input);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'customers.manage');
    const current = await lockCustomer(tx, customerId);
    if (current.version !== version) {
      throw new InputError('This customer was updated by someone else. Reload and try again.');
    }
    await tx.execute(
      tx.raw.sql`
        UPDATE "Customer"
        SET "businessName" = ${profile.businessName},
          address = NULLIF(${profile.address ?? ''}, ''),
          city = NULLIF(${profile.city ?? ''}, ''),
          "registrationNo" = NULLIF(${profile.registrationNo ?? ''}, ''),
          notes = NULLIF(${profile.notes ?? ''}, ''),
          "updatedAt" = now(),
          version = version + 1
        WHERE id = ${customerId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'crm.customer_updated',
      `customer:${customerId}`,
      `Updated profile of ${customerNumber(customerId)}`,
    );
    return { id: customerId };
  });
}

export async function setCustomerStatus(
  token: string | undefined,
  input: { customerId: unknown; status: unknown; reason: unknown; expectedVersion: unknown },
): Promise<{ id: number; status: CustomerStatus }> {
  const customerId = positiveId(input.customerId, 'customer');
  const status = parseStatus(input.status);
  const version = expectedVersion(input.expectedVersion);
  const reason = requiredNote(input.reason, 'reason');

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'customers.manage');
    const current = await lockCustomer(tx, customerId);
    if (current.version !== version) {
      throw new InputError('This customer was updated by someone else. Reload and try again.');
    }
    if (current.status === status) {
      throw new InputError(`Customer is already ${status}.`);
    }
    await tx.execute(
      tx.raw.sql`
        UPDATE "Customer" SET status = ${status}, "updatedAt" = now(), version = version + 1
        WHERE id = ${customerId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      `crm.customer_${status}`,
      `customer:${customerId}`,
      `${customerNumber(customerId)}: ${reason}`.slice(0, 400),
    );
    return { id: customerId, status };
  });
}

export async function addCustomerContact(
  token: string | undefined,
  input: {
    customerId: unknown;
    name: unknown;
    roleTitle?: unknown;
    phone?: unknown;
    email?: unknown;
    isPrimary?: unknown;
  },
): Promise<{ id: number }> {
  const customerId = positiveId(input.customerId, 'customer');
  const contact = parseContactInput(input);
  const makePrimary =
    input.isPrimary === true || input.isPrimary === 'true' || input.isPrimary === 'on';

  try {
    return await db.transaction(async (tx) => {
      const actor = await authorize(tx, token, 'customers.manage');
      const customer = await lockCustomer(tx, customerId);
      if (customer.status !== 'active') {
        throw new InputError('Reactivate this customer before adding contacts.');
      }
      const [existingPrimary] = await tx.query(
        tx.raw.sql`
          SELECT id FROM "CustomerContact"
          WHERE "customerId" = ${customerId}::int4 AND active AND "isPrimary"
        `
          .returnsRow({ id: 'pg/int4@1' })
          .build(),
      );
      const isPrimary = makePrimary || !existingPrimary;
      if (isPrimary && existingPrimary) {
        await tx.execute(
          tx.raw.sql`
            UPDATE "CustomerContact" SET "isPrimary" = false
            WHERE "customerId" = ${customerId}::int4 AND "isPrimary" = true
          `
            .affectedCount()
            .build(),
        );
      }
      const [created] = await tx.query(
        tx.raw.sql`
          INSERT INTO "CustomerContact" ("customerId", name, "roleTitle", phone, email, "isPrimary", active)
          VALUES (${customerId}::int4, ${contact.name}, NULLIF(${contact.roleTitle ?? ''}, ''),
            NULLIF(${contact.phone ?? ''}, ''), NULLIF(${contact.email ?? ''}, ''), ${isPrimary}::boolean, true)
          RETURNING id
        `
          .returnsRow({ id: 'pg/int4@1' })
          .build(),
      );
      await tx.execute(
        tx.raw.sql`UPDATE "Customer" SET "updatedAt" = now() WHERE id = ${customerId}::int4`
          .affectedCount()
          .build(),
      );
      await audit(
        tx,
        actor.id,
        'crm.contact_added',
        `customer:${customerId}/contact:${created.id}`,
        `Added ${isPrimary ? 'primary ' : ''}contact to ${customerNumber(customerId)}`,
      );
      return { id: created.id };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new InputError('Another contact was made primary at the same time. Reload and try again.');
    }
    throw error;
  }
}

export async function setPrimaryContact(
  token: string | undefined,
  input: { customerId: unknown; contactId: unknown },
): Promise<{ id: number }> {
  const customerId = positiveId(input.customerId, 'customer');
  const contactId = positiveId(input.contactId, 'contact');
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'customers.manage');
    await lockCustomer(tx, customerId);
    const [target] = await tx.query(
      tx.raw.sql`
        SELECT id, active, "isPrimary" FROM "CustomerContact"
        WHERE id = ${contactId}::int4 AND "customerId" = ${customerId}::int4 FOR UPDATE
      `
        .returnsRow({ id: 'pg/int4@1', active: 'pg/bool@1', isPrimary: 'pg/bool@1' })
        .build(),
    );
    if (!target) throw new InputError('Contact not found.');
    if (!target.active) throw new InputError('An inactive contact cannot be made primary.');
    if (target.isPrimary) throw new InputError('This contact is already primary.');

    await tx.execute(
      tx.raw.sql`
        UPDATE "CustomerContact" SET "isPrimary" = false
        WHERE "customerId" = ${customerId}::int4 AND "isPrimary" = true
      `
        .affectedCount()
        .build(),
    );
    await tx.execute(
      tx.raw.sql`UPDATE "CustomerContact" SET "isPrimary" = true WHERE id = ${contactId}::int4`
        .affectedCount()
        .build(),
    );
    await tx.execute(
      tx.raw.sql`UPDATE "Customer" SET "updatedAt" = now() WHERE id = ${customerId}::int4`
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'crm.primary_contact_set',
      `customer:${customerId}/contact:${contactId}`,
      `Set primary contact on ${customerNumber(customerId)}`,
    );
    return { id: contactId };
  });
}

export async function setContactActive(
  token: string | undefined,
  input: { customerId: unknown; contactId: unknown; active: boolean },
): Promise<{ id: number; active: boolean }> {
  const customerId = positiveId(input.customerId, 'customer');
  const contactId = positiveId(input.contactId, 'contact');
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'customers.manage');
    await lockCustomer(tx, customerId);
    const [target] = await tx.query(
      tx.raw.sql`
        SELECT id, active, "isPrimary" FROM "CustomerContact"
        WHERE id = ${contactId}::int4 AND "customerId" = ${customerId}::int4 FOR UPDATE
      `
        .returnsRow({ id: 'pg/int4@1', active: 'pg/bool@1', isPrimary: 'pg/bool@1' })
        .build(),
    );
    if (!target) throw new InputError('Contact not found.');
    if (target.active === input.active) {
      throw new InputError(input.active ? 'Contact is already active.' : 'Contact is already inactive.');
    }
    if (!input.active && target.isPrimary) {
      throw new InputError('Make another contact primary before deactivating this one.');
    }
    await tx.execute(
      tx.raw.sql`UPDATE "CustomerContact" SET active = ${input.active}::boolean WHERE id = ${contactId}::int4`
        .affectedCount()
        .build(),
    );
    await tx.execute(
      tx.raw.sql`UPDATE "Customer" SET "updatedAt" = now() WHERE id = ${customerId}::int4`
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      input.active ? 'crm.contact_activated' : 'crm.contact_deactivated',
      `customer:${customerId}/contact:${contactId}`,
      `${input.active ? 'Activated' : 'Deactivated'} contact on ${customerNumber(customerId)}`,
    );
    return { id: contactId, active: input.active };
  });
}

export async function convertLeadToCustomer(
  token: string | undefined,
  input: {
    leadId: unknown;
    address?: unknown;
    city?: unknown;
    registrationNo?: unknown;
    notes?: unknown;
  },
): Promise<{ id: number }> {
  const leadId = positiveId(input.leadId, 'lead');
  const address = optionalParagraph(input.address, 'address', 300);
  const city = optionalText(input.city, 'city', 80);
  const registrationNo = optionalText(input.registrationNo, 'business registration number', 64);
  const notes = optionalParagraph(input.notes, 'notes', 1000);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'customers.manage');
    const [lead] = await tx.query(
      tx.raw.sql`
        SELECT id, "businessName", "contactName", phone, email, stage, "customerId"
        FROM "SalesLead" WHERE id = ${leadId}::int4 FOR UPDATE
      `
        .returnsRow({
          id: 'pg/int4@1',
          businessName: 'pg/text@1',
          contactName: 'pg/text@1',
          phone: 'pg/text@1',
          email: 'pg/text@1',
          stage: 'pg/text@1',
          customerId: 'pg/int4@1',
        })
        .build(),
    );
    if (!lead) throw new InputError('Lead not found.');
    if (lead.stage === 'lost') {
      throw new InputError('Reopen this lost lead before converting it to a customer.');
    }
    if (lead.customerId !== null) {
      throw new InputError(`This lead is already linked to ${customerNumber(lead.customerId)}.`);
    }

    const [created] = await tx.query(
      tx.raw.sql`
        INSERT INTO "Customer" ("businessName", address, city, "registrationNo", notes, "createdById")
        VALUES (${lead.businessName}, NULLIF(${address ?? ''}, ''), NULLIF(${city ?? ''}, ''),
          NULLIF(${registrationNo ?? ''}, ''), NULLIF(${notes ?? ''}, ''), ${actor.id}::int4)
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    await tx.execute(
      tx.raw.sql`
        INSERT INTO "CustomerContact" ("customerId", name, "roleTitle", phone, email, "isPrimary", active)
        VALUES (${created.id}::int4, ${lead.contactName}, NULL, NULLIF(${lead.phone ?? ''}, ''),
          NULLIF(${lead.email ?? ''}, ''), true, true)
      `
        .affectedCount()
        .build(),
    );
    await tx.execute(
      tx.raw.sql`
        UPDATE "SalesLead" SET "customerId" = ${created.id}::int4, "updatedAt" = now()
        WHERE id = ${leadId}::int4
      `
        .affectedCount()
        .build(),
    );
    await addLeadEvent(tx, {
      leadId,
      kind: 'customer_linked',
      note: `Converted to customer ${customerNumber(created.id)}`,
      actorId: actor.id,
    });
    await audit(
      tx,
      actor.id,
      'crm.lead_converted',
      `customer:${created.id}/lead:${leadId}`,
      `Converted lead #${leadId} to ${customerNumber(created.id)}`,
    );
    return { id: created.id };
  });
}

export async function linkLeadToCustomer(
  token: string | undefined,
  input: { customerId: unknown; leadId: unknown },
): Promise<{ customerId: number; leadId: number }> {
  const customerId = positiveId(input.customerId, 'customer');
  const leadId = positiveId(input.leadId, 'lead');

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'customers.manage');
    const customer = await lockCustomer(tx, customerId);
    if (customer.status !== 'active') {
      throw new InputError('Cannot link a lead to an inactive customer.');
    }
    const [lead] = await tx.query(
      tx.raw.sql`
        SELECT id, stage, "customerId" FROM "SalesLead" WHERE id = ${leadId}::int4 FOR UPDATE
      `
        .returnsRow({ id: 'pg/int4@1', stage: 'pg/text@1', customerId: 'pg/int4@1' })
        .build(),
    );
    if (!lead) throw new InputError('Lead not found.');
    if (lead.stage === 'lost') throw new InputError('Cannot link a lost lead.');
    if (lead.customerId === customerId) {
      throw new InputError(`This lead is already linked to ${customerNumber(customerId)}.`);
    }
    if (lead.customerId !== null) {
      throw new InputError(`This lead is already linked to ${customerNumber(lead.customerId)}; unlink it there first.`);
    }

    await tx.execute(
      tx.raw.sql`
        UPDATE "SalesLead" SET "customerId" = ${customerId}::int4, "updatedAt" = now()
        WHERE id = ${leadId}::int4
      `
        .affectedCount()
        .build(),
    );
    await tx.execute(
      tx.raw.sql`UPDATE "Customer" SET "updatedAt" = now() WHERE id = ${customerId}::int4`
        .affectedCount()
        .build(),
    );
    await addLeadEvent(tx, {
      leadId,
      kind: 'customer_linked',
      note: `Linked to customer ${customerNumber(customerId)}`,
      actorId: actor.id,
    });
    await audit(
      tx,
      actor.id,
      'crm.lead_linked',
      `customer:${customerId}/lead:${leadId}`,
      `Linked lead #${leadId} to ${customerNumber(customerId)}`,
    );
    return { customerId, leadId };
  });
}

export async function unlinkLeadFromCustomer(
  token: string | undefined,
  input: { customerId: unknown; leadId: unknown; reason: unknown },
): Promise<{ customerId: number; leadId: number }> {
  const customerId = positiveId(input.customerId, 'customer');
  const leadId = positiveId(input.leadId, 'lead');
  const reason = requiredNote(input.reason, 'reason');

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'customers.manage');
    await lockCustomer(tx, customerId);
    const [lead] = await tx.query(
      tx.raw.sql`
        SELECT id, "customerId" FROM "SalesLead" WHERE id = ${leadId}::int4 FOR UPDATE
      `
        .returnsRow({ id: 'pg/int4@1', customerId: 'pg/int4@1' })
        .build(),
    );
    if (!lead || lead.customerId !== customerId) {
      throw new InputError('This lead is not linked to this customer.');
    }
    await tx.execute(
      tx.raw.sql`
        UPDATE "SalesLead" SET "customerId" = NULL, "updatedAt" = now()
        WHERE id = ${leadId}::int4
      `
        .affectedCount()
        .build(),
    );
    await addLeadEvent(tx, {
      leadId,
      kind: 'customer_linked',
      note: `Unlinked from ${customerNumber(customerId)}: ${reason}`,
      actorId: actor.id,
    });
    await audit(
      tx,
      actor.id,
      'crm.lead_unlinked',
      `customer:${customerId}/lead:${leadId}`,
      `${customerNumber(customerId)} / lead #${leadId}: ${reason}`.slice(0, 400),
    );
    return { customerId, leadId };
  });
}

export async function linkLicenseToCustomer(
  token: string | undefined,
  input: { customerId: unknown; licenseId: unknown },
): Promise<{ customerId: number; licenseId: number }> {
  const customerId = positiveId(input.customerId, 'customer');
  const licenseId = positiveId(input.licenseId, 'license');

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'customers.manage');
    const customer = await lockCustomer(tx, customerId);
    if (customer.status !== 'active') {
      throw new InputError('Cannot link a license to an inactive customer.');
    }
    const [license] = await tx.query(
      tx.raw.sql`
        SELECT id, key, "customerId" FROM "PosLicense" WHERE id = ${licenseId}::int4 FOR UPDATE
      `
        .returnsRow({ id: 'pg/int4@1', key: 'pg/text@1', customerId: 'pg/int4@1' })
        .build(),
    );
    if (!license) throw new InputError('License not found.');
    if (license.customerId === customerId) {
      throw new InputError(`This license is already linked to ${customerNumber(customerId)}.`);
    }
    if (license.customerId !== null) {
      throw new InputError(
        `This license is already linked to ${customerNumber(license.customerId)}; unlink it there first.`,
      );
    }
    await tx.execute(
      tx.raw.sql`UPDATE "PosLicense" SET "customerId" = ${customerId}::int4 WHERE id = ${licenseId}::int4`
        .affectedCount()
        .build(),
    );
    await tx.execute(
      tx.raw.sql`UPDATE "Customer" SET "updatedAt" = now() WHERE id = ${customerId}::int4`
        .affectedCount()
        .build(),
    );
    const { last4 } = maskLicenseKey(license.key);
    await audit(
      tx,
      actor.id,
      'crm.license_linked',
      `customer:${customerId}/license:${licenseId}`,
      `Linked license #${licenseId} (••${last4}) to ${customerNumber(customerId)}`,
    );
    return { customerId, licenseId };
  });
}

export async function unlinkLicenseFromCustomer(
  token: string | undefined,
  input: { customerId: unknown; licenseId: unknown; reason: unknown },
): Promise<{ customerId: number; licenseId: number }> {
  const customerId = positiveId(input.customerId, 'customer');
  const licenseId = positiveId(input.licenseId, 'license');
  const reason = requiredNote(input.reason, 'reason');

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'customers.manage');
    await lockCustomer(tx, customerId);
    const [license] = await tx.query(
      tx.raw.sql`
        SELECT id, key, "customerId" FROM "PosLicense" WHERE id = ${licenseId}::int4 FOR UPDATE
      `
        .returnsRow({ id: 'pg/int4@1', key: 'pg/text@1', customerId: 'pg/int4@1' })
        .build(),
    );
    if (!license || license.customerId !== customerId) {
      throw new InputError('This license is not linked to this customer.');
    }
    await tx.execute(
      tx.raw.sql`UPDATE "PosLicense" SET "customerId" = NULL WHERE id = ${licenseId}::int4`
        .affectedCount()
        .build(),
    );
    const { last4 } = maskLicenseKey(license.key);
    await audit(
      tx,
      actor.id,
      'crm.license_unlinked',
      `customer:${customerId}/license:${licenseId}`,
      `${customerNumber(customerId)} / license #${licenseId} (••${last4}): ${reason}`.slice(0, 400),
    );
    return { customerId, licenseId };
  });
}
