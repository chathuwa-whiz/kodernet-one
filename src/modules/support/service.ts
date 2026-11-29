import 'server-only';
import { addCalendarDays, colomboToday } from '@/lib/format';
import { field, InputError } from '@/modules/identity/policy';
import { audit, authorize, type Tx } from '@/modules/identity/store';
import { maskLicenseKey } from '@/modules/licensing/keygen';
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
  INSTALLATION_STATUSES,
  INSTALLATION_TRANSITIONS,
  MAX_SUPPORT_PAGE,
  SUPPORT_PAGE_SIZE,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  TICKET_TRANSITIONS,
  WARRANTY_DERIVED_STATES,
  computeSlaDueAt,
  computeWarrantyEndDate,
  installationNumber,
  isTicketSlaBreached,
  ticketNumber,
  warrantyDerivedState,
  warrantyNumber,
  type CustomerSupportSummary,
  type InstallationStatus,
  type SupportCustomerOption,
  type SupportDeviceDiagnostics,
  type SupportDeviceOption,
  type SupportInstallationDetailView,
  type SupportInstallationRow,
  type SupportOrderOption,
  type SupportProductOption,
  type SupportStaffOption,
  type SupportTicketDetailView,
  type SupportTicketEventRecord,
  type SupportTicketRow,
  type SupportWarrantyRow,
  type SupportWorkspaceView,
  type TicketCategory,
  type TicketEventKind,
  type TicketPriority,
  type TicketStatus,
  type WarrantyDerivedState,
  type WarrantyStatus,
} from './types';
export type { CustomerSupportSummary } from './types';

const PHONE_PATTERN = /^[0-9+()\-\s]{6,20}$/;
const SERIAL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{1,79}$/;

function likePattern(query: string) {
  return `%${query.replace(/[\\%_]/g, '\\$&')}%`;
}

function parseTab(value: unknown): SupportWorkspaceView['tab'] {
  if (value === 'installations' || value === 'warranties') return value;
  return 'tickets';
}

function parsePriority(value: unknown, fallback?: TicketPriority): TicketPriority {
  if ((value === undefined || value === null || value === '') && fallback) return fallback;
  if (typeof value === 'string' && (TICKET_PRIORITIES as readonly string[]).includes(value)) {
    return value as TicketPriority;
  }
  throw new InputError('Choose a valid ticket priority.');
}

function parseCategory(value: unknown): TicketCategory {
  if (typeof value === 'string' && (TICKET_CATEGORIES as readonly string[]).includes(value)) {
    return value as TicketCategory;
  }
  throw new InputError('Choose a support category.');
}

function parseTicketStatus(value: unknown): TicketStatus {
  if (typeof value === 'string' && (TICKET_STATUSES as readonly string[]).includes(value)) {
    return value as TicketStatus;
  }
  throw new InputError('Choose a valid ticket status.');
}

function parseOptionalId(value: unknown, label: string): number | null {
  if (value === undefined || value === null || value === '') return null;
  return positiveId(value, label);
}

function parseOptionalMachineId(value: unknown): string | null {
  return optionalText(value, 'POS device machine ID', 120);
}

function deviceDisplayLabel(row: {
  machineId: string | null;
  deviceNickname: string | null;
  deviceHostname: string | null;
}) {
  if (!row.machineId) return null;
  return row.deviceNickname || row.deviceHostname || row.machineId;
}

// ---------------------------------------------------------------------------
// Reference validators & row locks
// ---------------------------------------------------------------------------

async function requireActiveCustomer(tx: Tx, customerId: number) {
  const [customer] = await tx.query(
    tx.raw.sql`
      SELECT id, status, "businessName" FROM "Customer" WHERE id = ${customerId}::int4
    `
      .returnsRow({ id: 'pg/int4@1', status: 'pg/text@1', businessName: 'pg/text@1' })
      .build(),
  );
  if (!customer) throw new InputError('Customer not found.');
  if (customer.status !== 'active') {
    throw new InputError('Reactivate this customer before creating new support records.');
  }
  return customer;
}

async function requireDevice(tx: Tx, machineId: string) {
  const [device] = await tx.query(
    tx.raw.sql`
      SELECT "machineId", hostname, nickname
      FROM "PosInstallation" WHERE "machineId" = ${machineId}
    `
      .returnsRow({ machineId: 'pg/text@1', hostname: 'pg/text@1', nickname: 'pg/text@1' })
      .build(),
  );
  if (!device) throw new InputError('POS device (PosInstallation) not found.');
  return device;
}

async function requireActiveAssignee(tx: Tx, userId: number) {
  const [row] = await tx.query(
    tx.raw.sql`
      SELECT u.id, COALESCE(u.name, u.email) AS name
      FROM "User" u
      JOIN "Employee" e ON e."userId" = u.id
      WHERE u.id = ${userId}::int4 AND u.approved AND e.active
    `
      .returnsRow({ id: 'pg/int4@1', name: 'pg/text@1' })
      .build(),
  );
  if (!row) throw new InputError('Assignee must be an active employee.');
  return row;
}

async function requireConfirmedOrderForCustomer(
  tx: Tx,
  orderId: number,
  customerId: number,
) {
  const [order] = await tx.query(
    tx.raw.sql`
      SELECT o.id, o.status, l."customerId"
      FROM "SalesOrder" o
      JOIN "SalesLead" l ON l.id = o."leadId"
      WHERE o.id = ${orderId}::int4
    `
      .returnsRow({ id: 'pg/int4@1', status: 'pg/text@1', customerId: 'pg/int4@1' })
      .build(),
  );
  if (!order) throw new InputError('Sales order not found.');
  if (order.status !== 'confirmed') {
    throw new InputError('Only confirmed sales orders can be linked.');
  }
  if (order.customerId !== null && order.customerId !== customerId) {
    throw new InputError('This sales order is linked to a different customer.');
  }
  return order;
}

async function requireCustomerJob(tx: Tx, jobId: number, customerId: number) {
  const [job] = await tx.query(
    tx.raw.sql`
      SELECT id, "customerId" FROM "SupportInstallationJob" WHERE id = ${jobId}::int4
    `
      .returnsRow({ id: 'pg/int4@1', customerId: 'pg/int4@1' })
      .build(),
  );
  if (!job) throw new InputError('Installation job not found.');
  if (job.customerId !== customerId) {
    throw new InputError('Installation job belongs to a different customer.');
  }
  return job;
}

async function requireCustomerWarranty(tx: Tx, warrantyId: number, customerId: number) {
  const [warranty] = await tx.query(
    tx.raw.sql`
      SELECT id, "customerId" FROM "SupportWarranty" WHERE id = ${warrantyId}::int4
    `
      .returnsRow({ id: 'pg/int4@1', customerId: 'pg/int4@1' })
      .build(),
  );
  if (!warranty) throw new InputError('Warranty record not found.');
  if (warranty.customerId !== customerId) {
    throw new InputError('Warranty record belongs to a different customer.');
  }
  return warranty;
}

async function lockTicket(tx: Tx, ticketId: number) {
  const [ticket] = await tx.query(
    tx.raw.sql`
      SELECT id, "customerId", "machineId", "installationJobId", "warrantyId",
        status, priority, "assignedToId", "resolutionNote", version
      FROM "SupportTicket" WHERE id = ${ticketId}::int4 FOR UPDATE
    `
      .returnsRow({
        id: 'pg/int4@1',
        customerId: 'pg/int4@1',
        machineId: 'pg/text@1',
        installationJobId: 'pg/int4@1',
        warrantyId: 'pg/int4@1',
        status: 'pg/text@1',
        priority: 'pg/text@1',
        assignedToId: 'pg/int4@1',
        resolutionNote: 'pg/text@1',
        version: 'pg/int4@1',
      })
      .build(),
  );
  if (!ticket) throw new InputError('Support ticket not found.');
  return {
    ...ticket,
    status: ticket.status as TicketStatus,
    priority: ticket.priority as TicketPriority,
  };
}

async function lockJob(tx: Tx, jobId: number) {
  const [job] = await tx.query(
    tx.raw.sql`
      SELECT id, "customerId", "machineId", status, "assignedToId", version
      FROM "SupportInstallationJob" WHERE id = ${jobId}::int4 FOR UPDATE
    `
      .returnsRow({
        id: 'pg/int4@1',
        customerId: 'pg/int4@1',
        machineId: 'pg/text@1',
        status: 'pg/text@1',
        assignedToId: 'pg/int4@1',
        version: 'pg/int4@1',
      })
      .build(),
  );
  if (!job) throw new InputError('Installation job not found.');
  return { ...job, status: job.status as InstallationStatus };
}

async function lockWarranty(tx: Tx, warrantyId: number) {
  const [warranty] = await tx.query(
    tx.raw.sql`
      SELECT id, "customerId", "machineId", status, version
      FROM "SupportWarranty" WHERE id = ${warrantyId}::int4 FOR UPDATE
    `
      .returnsRow({
        id: 'pg/int4@1',
        customerId: 'pg/int4@1',
        machineId: 'pg/text@1',
        status: 'pg/text@1',
        version: 'pg/int4@1',
      })
      .build(),
  );
  if (!warranty) throw new InputError('Warranty record not found.');
  return { ...warranty, status: warranty.status as WarrantyStatus };
}

async function addTicketEvent(
  tx: Tx,
  input: {
    ticketId: number;
    kind: TicketEventKind;
    fromStatus?: TicketStatus | null;
    toStatus?: TicketStatus | null;
    note: string;
    actorId: number;
  },
) {
  await tx.execute(
    tx.raw.sql`
      INSERT INTO "SupportTicketEvent" ("ticketId", kind, "fromStatus", "toStatus", note, "actorId")
      VALUES (${input.ticketId}::int4, ${input.kind}, NULLIF(${input.fromStatus ?? ''}, ''),
        NULLIF(${input.toStatus ?? ''}, ''), ${input.note}, ${input.actorId}::int4)
    `
      .affectedCount()
      .build(),
  );
}

// ---------------------------------------------------------------------------
// Diagnostic & picklist readers (never expose raw license keys)
// ---------------------------------------------------------------------------

async function fetchDeviceDiagnostics(
  tx: Pick<Tx, 'query' | 'raw'>,
  machineId: string | null,
): Promise<SupportDeviceDiagnostics | null> {
  if (!machineId) return null;
  const [row] = await tx.query(
    tx.raw.sql`
      SELECT d."machineId", d.hostname, d.nickname, d.platform, d."osVersion",
        d."appVersion", d."lastSeenAt", d."lastHeartbeatAt", d."isLocked", d."lockReason",
        l.key AS "licenseKeyRaw", l.type AS "licenseType", l."expiresAt" AS "licenseExpiresAt"
      FROM "PosInstallation" d
      LEFT JOIN LATERAL (
        SELECT p.key, p.type, p."expiresAt"
        FROM "PosLicense" p
        WHERE p."machineId" = d."machineId"
        ORDER BY p."isActive" DESC, p.id DESC
        LIMIT 1
      ) l ON true
      WHERE d."machineId" = ${machineId}
    `
      .returnsRow({
        machineId: 'pg/text@1',
        hostname: 'pg/text@1',
        nickname: 'pg/text@1',
        platform: 'pg/text@1',
        osVersion: 'pg/text@1',
        appVersion: 'pg/text@1',
        lastSeenAt: 'pg/timestamptz-date@1',
        lastHeartbeatAt: 'pg/timestamptz-date@1',
        isLocked: 'pg/bool@1',
        lockReason: 'pg/text@1',
        licenseKeyRaw: 'pg/text@1',
        licenseType: 'pg/text@1',
        licenseExpiresAt: 'pg/timestamptz-date@1',
      })
      .build(),
  );
  if (!row) return null;
  return {
    machineId: row.machineId,
    hostname: row.hostname,
    nickname: row.nickname,
    platform: row.platform,
    osVersion: row.osVersion,
    appVersion: row.appVersion,
    lastSeenAt: row.lastSeenAt.toISOString(),
    lastHeartbeatAt: row.lastHeartbeatAt ? row.lastHeartbeatAt.toISOString() : null,
    isLocked: row.isLocked,
    lockReason: row.lockReason,
    maskedLicenseKey: row.licenseKeyRaw ? maskLicenseKey(row.licenseKeyRaw).masked : null,
    licenseType: row.licenseType,
    licenseExpiresAt: row.licenseExpiresAt ? row.licenseExpiresAt.toISOString() : null,
  };
}

async function fetchDeviceOptions(tx: Pick<Tx, 'query' | 'raw'>): Promise<SupportDeviceOption[]> {
  const rows = await tx.query(
    tx.raw.sql`
      SELECT d."machineId", d.hostname, d.nickname, d."appVersion", d."isLocked", d."lastSeenAt",
        l."customerId", l.key AS "licenseKeyRaw"
      FROM "PosInstallation" d
      LEFT JOIN LATERAL (
        SELECT p."customerId", p.key
        FROM "PosLicense" p
        WHERE p."machineId" = d."machineId"
        ORDER BY p."isActive" DESC, p.id DESC
        LIMIT 1
      ) l ON true
      ORDER BY d."lastSeenAt" DESC, d.id DESC
      LIMIT 300
    `
      .returnsRow({
        machineId: 'pg/text@1',
        hostname: 'pg/text@1',
        nickname: 'pg/text@1',
        appVersion: 'pg/text@1',
        isLocked: 'pg/bool@1',
        lastSeenAt: 'pg/timestamptz-date@1',
        customerId: 'pg/int4@1',
        licenseKeyRaw: 'pg/text@1',
      })
      .build(),
  );
  return rows.map((r) => ({
    machineId: r.machineId,
    hostname: r.hostname,
    nickname: r.nickname,
    appVersion: r.appVersion,
    isLocked: r.isLocked,
    lastSeenAt: r.lastSeenAt.toISOString(),
    customerId: r.customerId,
    maskedLicenseKey: r.licenseKeyRaw ? maskLicenseKey(r.licenseKeyRaw).masked : null,
  }));
}

async function fetchStaffOptions(tx: Pick<Tx, 'query' | 'raw'>): Promise<SupportStaffOption[]> {
  return tx.query(
    tx.raw.sql`
      SELECT u.id, COALESCE(u.name, u.email) AS name
      FROM "User" u
      JOIN "Employee" e ON e."userId" = u.id
      WHERE u.approved AND e.active
      ORDER BY COALESCE(u.name, u.email) ASC, u.id ASC
      LIMIT 300
    `
      .returnsRow({ id: 'pg/int4@1', name: 'pg/text@1' })
      .build(),
  );
}

// ---------------------------------------------------------------------------
// Cross-module summary readers (Customer 360 & Device Console)
// ---------------------------------------------------------------------------

export async function customerSupportSummary(
  tx: Pick<Tx, 'query' | 'raw'>,
  customerId: number,
  today: string = colomboToday(),
): Promise<CustomerSupportSummary> {
  const now = new Date();
  const ticketRows = await tx.query(
    tx.raw.sql`
      SELECT t.id, t."customerId", c."businessName" AS "customerName", t."machineId",
        d.nickname AS "deviceNickname", d.hostname AS "deviceHostname",
        t.category, t.priority, t.status, t.subject, t."slaDueAt",
        COALESCE(a.name, a.email) AS "assignedToName", t."updatedAt"
      FROM "SupportTicket" t
      JOIN "Customer" c ON c.id = t."customerId"
      LEFT JOIN "PosInstallation" d ON d."machineId" = t."machineId"
      LEFT JOIN "User" a ON a.id = t."assignedToId"
      WHERE t."customerId" = ${customerId}::int4
      ORDER BY t."updatedAt" DESC, t.id DESC
      LIMIT 50
    `
      .returnsRow({
        id: 'pg/int4@1',
        customerId: 'pg/int4@1',
        customerName: 'pg/text@1',
        machineId: 'pg/text@1',
        deviceNickname: 'pg/text@1',
        deviceHostname: 'pg/text@1',
        category: 'pg/text@1',
        priority: 'pg/text@1',
        status: 'pg/text@1',
        subject: 'pg/text@1',
        slaDueAt: 'pg/timestamptz-date@1',
        assignedToName: 'pg/text@1',
        updatedAt: 'pg/timestamptz-date@1',
      })
      .build(),
  );

  const installRows = await tx.query(
    tx.raw.sql`
      SELECT j.id, j."customerId", c."businessName" AS "customerName", j."orderId",
        j."machineId", d.nickname AS "deviceNickname", d.hostname AS "deviceHostname",
        j."siteAddress", j."contactName", j."scheduledDate"::text AS "scheduledDate",
        j.status, COALESCE(a.name, a.email) AS "assignedToName", j."completedAt"
      FROM "SupportInstallationJob" j
      JOIN "Customer" c ON c.id = j."customerId"
      LEFT JOIN "PosInstallation" d ON d."machineId" = j."machineId"
      LEFT JOIN "User" a ON a.id = j."assignedToId"
      WHERE j."customerId" = ${customerId}::int4
      ORDER BY j."scheduledDate" DESC, j.id DESC
      LIMIT 50
    `
      .returnsRow({
        id: 'pg/int4@1',
        customerId: 'pg/int4@1',
        customerName: 'pg/text@1',
        orderId: 'pg/int4@1',
        machineId: 'pg/text@1',
        deviceNickname: 'pg/text@1',
        deviceHostname: 'pg/text@1',
        siteAddress: 'pg/text@1',
        contactName: 'pg/text@1',
        scheduledDate: 'pg/text@1',
        status: 'pg/text@1',
        assignedToName: 'pg/text@1',
        completedAt: 'pg/timestamptz-date@1',
      })
      .build(),
  );

  const warrantyRows = await tx.query(
    tx.raw.sql`
      SELECT w.id, w."customerId", c."businessName" AS "customerName", w."machineId",
        d.nickname AS "deviceNickname", d.hostname AS "deviceHostname",
        p.sku AS "productSku", w."itemName", w."serialNumber"::text AS "serialNumber",
        w."warrantyMonths", w."startDate"::text AS "startDate", w."endDate"::text AS "endDate",
        w.status, w.version
      FROM "SupportWarranty" w
      JOIN "Customer" c ON c.id = w."customerId"
      LEFT JOIN "PosInstallation" d ON d."machineId" = w."machineId"
      LEFT JOIN "Product" p ON p.id = w."productId"
      WHERE w."customerId" = ${customerId}::int4
      ORDER BY w."endDate" ASC, w.id DESC
      LIMIT 50
    `
      .returnsRow({
        id: 'pg/int4@1',
        customerId: 'pg/int4@1',
        customerName: 'pg/text@1',
        machineId: 'pg/text@1',
        deviceNickname: 'pg/text@1',
        deviceHostname: 'pg/text@1',
        productSku: 'pg/text@1',
        itemName: 'pg/text@1',
        serialNumber: 'pg/text@1',
        warrantyMonths: 'pg/int4@1',
        startDate: 'pg/text@1',
        endDate: 'pg/text@1',
        status: 'pg/text@1',
        version: 'pg/int4@1',
      })
      .build(),
  );

  return {
    tickets: ticketRows.map((t) => {
      const status = t.status as TicketStatus;
      const slaDueAt = t.slaDueAt.toISOString();
      return {
        id: t.id,
        customerId: t.customerId,
        customerName: t.customerName,
        machineId: t.machineId,
        deviceLabel: deviceDisplayLabel(t),
        category: t.category as TicketCategory,
        priority: t.priority as TicketPriority,
        status,
        subject: t.subject,
        slaDueAt,
        slaBreached: isTicketSlaBreached({ status, slaDueAt }, now),
        assignedToName: t.assignedToName,
        updatedAt: t.updatedAt.toISOString(),
      };
    }),
    installations: installRows.map((j) => ({
      id: j.id,
      customerId: j.customerId,
      customerName: j.customerName,
      orderId: j.orderId,
      machineId: j.machineId,
      deviceLabel: deviceDisplayLabel(j),
      siteAddress: j.siteAddress,
      contactName: j.contactName,
      scheduledDate: j.scheduledDate,
      status: j.status as InstallationStatus,
      assignedToName: j.assignedToName,
      completedAt: j.completedAt ? j.completedAt.toISOString() : null,
    })),
    warranties: warrantyRows.map((w) => {
      const status = w.status as WarrantyStatus;
      return {
        id: w.id,
        customerId: w.customerId,
        customerName: w.customerName,
        machineId: w.machineId,
        deviceLabel: deviceDisplayLabel(w),
        productSku: w.productSku,
        itemName: w.itemName,
        serialNumber: w.serialNumber,
        warrantyMonths: w.warrantyMonths,
        startDate: w.startDate,
        endDate: w.endDate,
        status,
        derivedState: warrantyDerivedState({ status, endDate: w.endDate }, today),
        version: w.version,
      };
    }),
  };
}

export async function deviceSupportSummary(
  tx: Pick<Tx, 'query' | 'raw'>,
  machineId: string,
  today: string = colomboToday(),
): Promise<CustomerSupportSummary> {
  const now = new Date();
  const ticketRows = await tx.query(
    tx.raw.sql`
      SELECT t.id, t."customerId", c."businessName" AS "customerName", t."machineId",
        d.nickname AS "deviceNickname", d.hostname AS "deviceHostname",
        t.category, t.priority, t.status, t.subject, t."slaDueAt",
        COALESCE(a.name, a.email) AS "assignedToName", t."updatedAt"
      FROM "SupportTicket" t
      JOIN "Customer" c ON c.id = t."customerId"
      LEFT JOIN "PosInstallation" d ON d."machineId" = t."machineId"
      LEFT JOIN "User" a ON a.id = t."assignedToId"
      WHERE t."machineId" = ${machineId}
      ORDER BY t."updatedAt" DESC, t.id DESC
      LIMIT 30
    `
      .returnsRow({
        id: 'pg/int4@1',
        customerId: 'pg/int4@1',
        customerName: 'pg/text@1',
        machineId: 'pg/text@1',
        deviceNickname: 'pg/text@1',
        deviceHostname: 'pg/text@1',
        category: 'pg/text@1',
        priority: 'pg/text@1',
        status: 'pg/text@1',
        subject: 'pg/text@1',
        slaDueAt: 'pg/timestamptz-date@1',
        assignedToName: 'pg/text@1',
        updatedAt: 'pg/timestamptz-date@1',
      })
      .build(),
  );

  const installRows = await tx.query(
    tx.raw.sql`
      SELECT j.id, j."customerId", c."businessName" AS "customerName", j."orderId",
        j."machineId", d.nickname AS "deviceNickname", d.hostname AS "deviceHostname",
        j."siteAddress", j."contactName", j."scheduledDate"::text AS "scheduledDate",
        j.status, COALESCE(a.name, a.email) AS "assignedToName", j."completedAt"
      FROM "SupportInstallationJob" j
      JOIN "Customer" c ON c.id = j."customerId"
      LEFT JOIN "PosInstallation" d ON d."machineId" = j."machineId"
      LEFT JOIN "User" a ON a.id = j."assignedToId"
      WHERE j."machineId" = ${machineId}
      ORDER BY j."scheduledDate" DESC, j.id DESC
      LIMIT 20
    `
      .returnsRow({
        id: 'pg/int4@1',
        customerId: 'pg/int4@1',
        customerName: 'pg/text@1',
        orderId: 'pg/int4@1',
        machineId: 'pg/text@1',
        deviceNickname: 'pg/text@1',
        deviceHostname: 'pg/text@1',
        siteAddress: 'pg/text@1',
        contactName: 'pg/text@1',
        scheduledDate: 'pg/text@1',
        status: 'pg/text@1',
        assignedToName: 'pg/text@1',
        completedAt: 'pg/timestamptz-date@1',
      })
      .build(),
  );

  const warrantyRows = await tx.query(
    tx.raw.sql`
      SELECT w.id, w."customerId", c."businessName" AS "customerName", w."machineId",
        d.nickname AS "deviceNickname", d.hostname AS "deviceHostname",
        p.sku AS "productSku", w."itemName", w."serialNumber"::text AS "serialNumber",
        w."warrantyMonths", w."startDate"::text AS "startDate", w."endDate"::text AS "endDate",
        w.status, w.version
      FROM "SupportWarranty" w
      JOIN "Customer" c ON c.id = w."customerId"
      LEFT JOIN "PosInstallation" d ON d."machineId" = w."machineId"
      LEFT JOIN "Product" p ON p.id = w."productId"
      WHERE w."machineId" = ${machineId}
      ORDER BY w."endDate" ASC, w.id DESC
      LIMIT 30
    `
      .returnsRow({
        id: 'pg/int4@1',
        customerId: 'pg/int4@1',
        customerName: 'pg/text@1',
        machineId: 'pg/text@1',
        deviceNickname: 'pg/text@1',
        deviceHostname: 'pg/text@1',
        productSku: 'pg/text@1',
        itemName: 'pg/text@1',
        serialNumber: 'pg/text@1',
        warrantyMonths: 'pg/int4@1',
        startDate: 'pg/text@1',
        endDate: 'pg/text@1',
        status: 'pg/text@1',
        version: 'pg/int4@1',
      })
      .build(),
  );

  return {
    tickets: ticketRows.map((t) => {
      const status = t.status as TicketStatus;
      const slaDueAt = t.slaDueAt.toISOString();
      return {
        id: t.id,
        customerId: t.customerId,
        customerName: t.customerName,
        machineId: t.machineId,
        deviceLabel: deviceDisplayLabel(t),
        category: t.category as TicketCategory,
        priority: t.priority as TicketPriority,
        status,
        subject: t.subject,
        slaDueAt,
        slaBreached: isTicketSlaBreached({ status, slaDueAt }, now),
        assignedToName: t.assignedToName,
        updatedAt: t.updatedAt.toISOString(),
      };
    }),
    installations: installRows.map((j) => ({
      id: j.id,
      customerId: j.customerId,
      customerName: j.customerName,
      orderId: j.orderId,
      machineId: j.machineId,
      deviceLabel: deviceDisplayLabel(j),
      siteAddress: j.siteAddress,
      contactName: j.contactName,
      scheduledDate: j.scheduledDate,
      status: j.status as InstallationStatus,
      assignedToName: j.assignedToName,
      completedAt: j.completedAt ? j.completedAt.toISOString() : null,
    })),
    warranties: warrantyRows.map((w) => {
      const status = w.status as WarrantyStatus;
      return {
        id: w.id,
        customerId: w.customerId,
        customerName: w.customerName,
        machineId: w.machineId,
        deviceLabel: deviceDisplayLabel(w),
        productSku: w.productSku,
        itemName: w.itemName,
        serialNumber: w.serialNumber,
        warrantyMonths: w.warrantyMonths,
        startDate: w.startDate,
        endDate: w.endDate,
        status,
        derivedState: warrantyDerivedState({ status, endDate: w.endDate }, today),
        version: w.version,
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Workspace & Detail Queries
// ---------------------------------------------------------------------------

export async function getSupportWorkspace(
  token: string | undefined,
  filters: { tab?: unknown; status?: unknown; q?: unknown; page?: unknown } = {},
): Promise<SupportWorkspaceView> {
  const tab = parseTab(filters.tab);
  const statusRaw = typeof filters.status === 'string' ? filters.status : 'all';
  const q = typeof filters.q === 'string' ? filters.q.trim().slice(0, 60) : '';
  const hasQ = q.length > 0;
  const pattern = likePattern(q);
  const pageNumber = Number(filters.page);
  const requestedPage =
    Number.isSafeInteger(pageNumber) && pageNumber >= 1
      ? Math.min(pageNumber, MAX_SUPPORT_PAGE)
      : 1;
  const today = colomboToday();
  const soonCutoff = addCalendarDays(today, 30);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'support.read');
    const canManage = actor.permissions.includes('support.manage');
    const now = new Date();

    // Summary & tab counts in bounded aggregations.
    const tCountRows = await tx.query(
      tx.raw.sql`
        SELECT status, COUNT(*)::int AS cnt FROM "SupportTicket" GROUP BY status
      `
        .returnsRow({ status: 'pg/text@1', cnt: 'pg/int4@1' })
        .build(),
    );
    const ticketCounts = Object.fromEntries(
      TICKET_STATUSES.map((s) => [s, 0]),
    ) as Record<TicketStatus, number>;
    for (const r of tCountRows) {
      if (r.status in ticketCounts) ticketCounts[r.status as TicketStatus] = r.cnt;
    }

    const [{ slaBreached }] = await tx.query(
      tx.raw.sql`
        SELECT COUNT(*)::int AS "slaBreached"
        FROM "SupportTicket"
        WHERE status IN ('open', 'in_progress', 'waiting_customer') AND "slaDueAt" < now()
      `
        .returnsRow({ slaBreached: 'pg/int4@1' })
        .build(),
    );

    const iCountRows = await tx.query(
      tx.raw.sql`
        SELECT status, COUNT(*)::int AS cnt FROM "SupportInstallationJob" GROUP BY status
      `
        .returnsRow({ status: 'pg/text@1', cnt: 'pg/int4@1' })
        .build(),
    );
    const installCounts = Object.fromEntries(
      INSTALLATION_STATUSES.map((s) => [s, 0]),
    ) as Record<InstallationStatus, number>;
    for (const r of iCountRows) {
      if (r.status in installCounts) installCounts[r.status as InstallationStatus] = r.cnt;
    }

    const wCountRows = await tx.query(
      tx.raw.sql`
        SELECT CASE
            WHEN status = 'void' THEN 'void'
            WHEN "endDate" < ${today}::date THEN 'expired'
            WHEN "endDate" <= ${soonCutoff}::date THEN 'expiring_soon'
            ELSE 'active'
          END AS state,
          COUNT(*)::int AS cnt
        FROM "SupportWarranty"
        GROUP BY state
      `
        .returnsRow({ state: 'pg/text@1', cnt: 'pg/int4@1' })
        .build(),
    );
    const warrantyCounts = Object.fromEntries(
      WARRANTY_DERIVED_STATES.map((s) => [s, 0]),
    ) as Record<WarrantyDerivedState, number>;
    for (const r of wCountRows) {
      if (r.state in warrantyCounts) warrantyCounts[r.state as WarrantyDerivedState] = r.cnt;
    }

    let status = 'all';
    let matching = 0;
    let page = 1;
    let pageCount = 1;
    let tickets: SupportTicketRow[] = [];
    let installations: SupportInstallationRow[] = [];
    let warranties: SupportWarrantyRow[] = [];

    if (tab === 'tickets') {
      status =
        statusRaw === 'breached' || (TICKET_STATUSES as readonly string[]).includes(statusRaw)
          ? statusRaw
          : 'all';
      const hasStatus = status !== 'all' && status !== 'breached';
      const onlyBreached = status === 'breached';
      [{ matching }] = await tx.query(
        tx.raw.sql`
          SELECT COUNT(*)::int AS matching
          FROM "SupportTicket" t
          JOIN "Customer" c ON c.id = t."customerId"
          LEFT JOIN "PosInstallation" d ON d."machineId" = t."machineId"
          WHERE (NOT ${hasStatus}::boolean OR t.status = ${hasStatus ? status : ''})
            AND (
              NOT ${onlyBreached}::boolean
              OR (t.status IN ('open', 'in_progress', 'waiting_customer') AND t."slaDueAt" < now())
            )
            AND (
              NOT ${hasQ}::boolean
              OR t.subject ILIKE ${pattern}
              OR c."businessName" ILIKE ${pattern}
              OR COALESCE(t."machineId", '') ILIKE ${pattern}
              OR COALESCE(d.nickname, '') ILIKE ${pattern}
            )
        `
          .returnsRow({ matching: 'pg/int4@1' })
          .build(),
      );
      pageCount = Math.max(1, Math.ceil(matching / SUPPORT_PAGE_SIZE));
      page = Math.min(requestedPage, pageCount);
      const offset = (page - 1) * SUPPORT_PAGE_SIZE;

      const rows = await tx.query(
        tx.raw.sql`
          SELECT t.id, t."customerId", c."businessName" AS "customerName", t."machineId",
            d.nickname AS "deviceNickname", d.hostname AS "deviceHostname",
            t.category, t.priority, t.status, t.subject, t."slaDueAt",
            COALESCE(a.name, a.email) AS "assignedToName", t."updatedAt"
          FROM "SupportTicket" t
          JOIN "Customer" c ON c.id = t."customerId"
          LEFT JOIN "PosInstallation" d ON d."machineId" = t."machineId"
          LEFT JOIN "User" a ON a.id = t."assignedToId"
          WHERE (NOT ${hasStatus}::boolean OR t.status = ${hasStatus ? status : ''})
            AND (
              NOT ${onlyBreached}::boolean
              OR (t.status IN ('open', 'in_progress', 'waiting_customer') AND t."slaDueAt" < now())
            )
            AND (
              NOT ${hasQ}::boolean
              OR t.subject ILIKE ${pattern}
              OR c."businessName" ILIKE ${pattern}
              OR COALESCE(t."machineId", '') ILIKE ${pattern}
              OR COALESCE(d.nickname, '') ILIKE ${pattern}
            )
          ORDER BY
            CASE WHEN t.status IN ('open', 'in_progress', 'waiting_customer') THEN 0 ELSE 1 END,
            t."slaDueAt" ASC, t.id DESC
          LIMIT ${SUPPORT_PAGE_SIZE}::int4 OFFSET ${offset}::int4
        `
          .returnsRow({
            id: 'pg/int4@1',
            customerId: 'pg/int4@1',
            customerName: 'pg/text@1',
            machineId: 'pg/text@1',
            deviceNickname: 'pg/text@1',
            deviceHostname: 'pg/text@1',
            category: 'pg/text@1',
            priority: 'pg/text@1',
            status: 'pg/text@1',
            subject: 'pg/text@1',
            slaDueAt: 'pg/timestamptz-date@1',
            assignedToName: 'pg/text@1',
            updatedAt: 'pg/timestamptz-date@1',
          })
          .build(),
      );
      tickets = rows.map((t) => {
        const st = t.status as TicketStatus;
        const slaDueAt = t.slaDueAt.toISOString();
        return {
          id: t.id,
          customerId: t.customerId,
          customerName: t.customerName,
          machineId: t.machineId,
          deviceLabel: deviceDisplayLabel(t),
          category: t.category as TicketCategory,
          priority: t.priority as TicketPriority,
          status: st,
          subject: t.subject,
          slaDueAt,
          slaBreached: isTicketSlaBreached({ status: st, slaDueAt }, now),
          assignedToName: t.assignedToName,
          updatedAt: t.updatedAt.toISOString(),
        };
      });
    } else if (tab === 'installations') {
      status = (INSTALLATION_STATUSES as readonly string[]).includes(statusRaw) ? statusRaw : 'all';
      const hasStatus = status !== 'all';
      [{ matching }] = await tx.query(
        tx.raw.sql`
          SELECT COUNT(*)::int AS matching
          FROM "SupportInstallationJob" j
          JOIN "Customer" c ON c.id = j."customerId"
          LEFT JOIN "PosInstallation" d ON d."machineId" = j."machineId"
          WHERE (NOT ${hasStatus}::boolean OR j.status = ${hasStatus ? status : ''})
            AND (
              NOT ${hasQ}::boolean
              OR c."businessName" ILIKE ${pattern}
              OR j."siteAddress" ILIKE ${pattern}
              OR COALESCE(j."machineId", '') ILIKE ${pattern}
              OR COALESCE(d.nickname, '') ILIKE ${pattern}
            )
        `
          .returnsRow({ matching: 'pg/int4@1' })
          .build(),
      );
      pageCount = Math.max(1, Math.ceil(matching / SUPPORT_PAGE_SIZE));
      page = Math.min(requestedPage, pageCount);
      const offset = (page - 1) * SUPPORT_PAGE_SIZE;

      const rows = await tx.query(
        tx.raw.sql`
          SELECT j.id, j."customerId", c."businessName" AS "customerName", j."orderId",
            j."machineId", d.nickname AS "deviceNickname", d.hostname AS "deviceHostname",
            j."siteAddress", j."contactName", j."scheduledDate"::text AS "scheduledDate",
            j.status, COALESCE(a.name, a.email) AS "assignedToName", j."completedAt"
          FROM "SupportInstallationJob" j
          JOIN "Customer" c ON c.id = j."customerId"
          LEFT JOIN "PosInstallation" d ON d."machineId" = j."machineId"
          LEFT JOIN "User" a ON a.id = j."assignedToId"
          WHERE (NOT ${hasStatus}::boolean OR j.status = ${hasStatus ? status : ''})
            AND (
              NOT ${hasQ}::boolean
              OR c."businessName" ILIKE ${pattern}
              OR j."siteAddress" ILIKE ${pattern}
              OR COALESCE(j."machineId", '') ILIKE ${pattern}
              OR COALESCE(d.nickname, '') ILIKE ${pattern}
            )
          ORDER BY
            CASE WHEN j.status IN ('scheduled', 'in_progress') THEN 0 ELSE 1 END,
            j."scheduledDate" ASC, j.id DESC
          LIMIT ${SUPPORT_PAGE_SIZE}::int4 OFFSET ${offset}::int4
        `
          .returnsRow({
            id: 'pg/int4@1',
            customerId: 'pg/int4@1',
            customerName: 'pg/text@1',
            orderId: 'pg/int4@1',
            machineId: 'pg/text@1',
            deviceNickname: 'pg/text@1',
            deviceHostname: 'pg/text@1',
            siteAddress: 'pg/text@1',
            contactName: 'pg/text@1',
            scheduledDate: 'pg/text@1',
            status: 'pg/text@1',
            assignedToName: 'pg/text@1',
            completedAt: 'pg/timestamptz-date@1',
          })
          .build(),
      );
      installations = rows.map((j) => ({
        id: j.id,
        customerId: j.customerId,
        customerName: j.customerName,
        orderId: j.orderId,
        machineId: j.machineId,
        deviceLabel: deviceDisplayLabel(j),
        siteAddress: j.siteAddress,
        contactName: j.contactName,
        scheduledDate: j.scheduledDate,
        status: j.status as InstallationStatus,
        assignedToName: j.assignedToName,
        completedAt: j.completedAt ? j.completedAt.toISOString() : null,
      }));
    } else {
      status = (WARRANTY_DERIVED_STATES as readonly string[]).includes(statusRaw) ? statusRaw : 'all';
      const hasStatus = status !== 'all';
      [{ matching }] = await tx.query(
        tx.raw.sql`
          WITH enriched AS (
            SELECT w.id, w."customerId", c."businessName" AS "customerName", w."machineId",
              d.nickname AS "deviceNickname", d.hostname AS "deviceHostname",
              w."itemName", w."serialNumber"::text AS "serialNumber",
              CASE
                WHEN w.status = 'void' THEN 'void'
                WHEN w."endDate" < ${today}::date THEN 'expired'
                WHEN w."endDate" <= ${soonCutoff}::date THEN 'expiring_soon'
                ELSE 'active'
              END AS state
            FROM "SupportWarranty" w
            JOIN "Customer" c ON c.id = w."customerId"
            LEFT JOIN "PosInstallation" d ON d."machineId" = w."machineId"
          )
          SELECT COUNT(*)::int AS matching FROM enriched e
          WHERE (NOT ${hasStatus}::boolean OR e.state = ${hasStatus ? status : ''})
            AND (
              NOT ${hasQ}::boolean
              OR e."customerName" ILIKE ${pattern}
              OR e."itemName" ILIKE ${pattern}
              OR COALESCE(e."serialNumber", '') ILIKE ${pattern}
              OR COALESCE(e."machineId", '') ILIKE ${pattern}
              OR COALESCE(e."deviceNickname", '') ILIKE ${pattern}
            )
        `
          .returnsRow({ matching: 'pg/int4@1' })
          .build(),
      );
      pageCount = Math.max(1, Math.ceil(matching / SUPPORT_PAGE_SIZE));
      page = Math.min(requestedPage, pageCount);
      const offset = (page - 1) * SUPPORT_PAGE_SIZE;

      const rows = await tx.query(
        tx.raw.sql`
          WITH enriched AS (
            SELECT w.id, w."customerId", c."businessName" AS "customerName", w."machineId",
              d.nickname AS "deviceNickname", d.hostname AS "deviceHostname",
              p.sku AS "productSku", w."itemName", w."serialNumber"::text AS "serialNumber",
              w."warrantyMonths", w."startDate"::text AS "startDate", w."endDate",
              w.status, w.version,
              CASE
                WHEN w.status = 'void' THEN 'void'
                WHEN w."endDate" < ${today}::date THEN 'expired'
                WHEN w."endDate" <= ${soonCutoff}::date THEN 'expiring_soon'
                ELSE 'active'
              END AS state
            FROM "SupportWarranty" w
            JOIN "Customer" c ON c.id = w."customerId"
            LEFT JOIN "PosInstallation" d ON d."machineId" = w."machineId"
            LEFT JOIN "Product" p ON p.id = w."productId"
          )
          SELECT id, "customerId", "customerName", "machineId", "deviceNickname", "deviceHostname",
            "productSku", "itemName", "serialNumber", "warrantyMonths", "startDate", "endDate"::text AS "endDate", status, version, state
          FROM enriched e
          WHERE (NOT ${hasStatus}::boolean OR e.state = ${hasStatus ? status : ''})
            AND (
              NOT ${hasQ}::boolean
              OR e."customerName" ILIKE ${pattern}
              OR e."itemName" ILIKE ${pattern}
              OR COALESCE(e."serialNumber", '') ILIKE ${pattern}
              OR COALESCE(e."machineId", '') ILIKE ${pattern}
              OR COALESCE(e."deviceNickname", '') ILIKE ${pattern}
            )
          ORDER BY
            CASE WHEN e.status = 'void' THEN 2 WHEN e."endDate" < ${today}::date THEN 1 ELSE 0 END,
            e."endDate" ASC, e.id DESC
          LIMIT ${SUPPORT_PAGE_SIZE}::int4 OFFSET ${offset}::int4
        `
          .returnsRow({
            id: 'pg/int4@1',
            customerId: 'pg/int4@1',
            customerName: 'pg/text@1',
            machineId: 'pg/text@1',
            deviceNickname: 'pg/text@1',
            deviceHostname: 'pg/text@1',
            productSku: 'pg/text@1',
            itemName: 'pg/text@1',
            serialNumber: 'pg/text@1',
            warrantyMonths: 'pg/int4@1',
            startDate: 'pg/text@1',
            endDate: 'pg/text@1',
            status: 'pg/text@1',
            version: 'pg/int4@1',
            state: 'pg/text@1',
          })
          .build(),
      );
      warranties = rows.map((w) => ({
        id: w.id,
        customerId: w.customerId,
        customerName: w.customerName,
        machineId: w.machineId,
        deviceLabel: deviceDisplayLabel(w),
        productSku: w.productSku,
        itemName: w.itemName,
        serialNumber: w.serialNumber,
        warrantyMonths: w.warrantyMonths,
        startDate: w.startDate,
        endDate: w.endDate,
        status: w.status as WarrantyStatus,
        derivedState: w.state as WarrantyDerivedState,
        version: w.version,
      }));
    }

    let customers: SupportCustomerOption[] = [];
    let devices: SupportDeviceOption[] = [];
    let products: SupportProductOption[] = [];
    let orders: SupportOrderOption[] = [];
    let staff: SupportStaffOption[] = [];
    if (canManage) {
      customers = await tx.query(
        tx.raw.sql`
          SELECT id, "businessName" FROM "Customer"
          WHERE status = 'active'
          ORDER BY "businessName" ASC, id ASC
          LIMIT 300
        `
          .returnsRow({ id: 'pg/int4@1', businessName: 'pg/text@1' })
          .build(),
      );
      devices = await fetchDeviceOptions(tx);
      products = await tx.query(
        tx.raw.sql`
          SELECT id, sku::text AS sku, name, "warrantyMonths"
          FROM "Product"
          WHERE status = 'active'
          ORDER BY sku ASC, id ASC
          LIMIT 300
        `
          .returnsRow({
            id: 'pg/int4@1',
            sku: 'pg/text@1',
            name: 'pg/text@1',
            warrantyMonths: 'pg/int4@1',
          })
          .build(),
      );
      orders = await tx.query(
        tx.raw.sql`
          SELECT o.id, o."businessName", l."customerId"
          FROM "SalesOrder" o
          JOIN "SalesLead" l ON l.id = o."leadId"
          WHERE o.status = 'confirmed'
          ORDER BY o."createdAt" DESC, o.id DESC
          LIMIT 200
        `
          .returnsRow({ id: 'pg/int4@1', businessName: 'pg/text@1', customerId: 'pg/int4@1' })
          .build(),
      );
      staff = await fetchStaffOptions(tx);
    }

    return {
      actorPermissions: actor.permissions,
      today,
      tab,
      counts: {
        openTickets:
          ticketCounts.open + ticketCounts.in_progress + ticketCounts.waiting_customer,
        slaBreached,
        activeInstallations: installCounts.scheduled + installCounts.in_progress,
        expiringOrActiveWarranties: warrantyCounts.active + warrantyCounts.expiring_soon,
      },
      ticketCounts,
      installCounts,
      warrantyCounts,
      tickets,
      installations,
      warranties,
      customers,
      devices,
      products,
      orders,
      staff,
      filter: { status, q, page, pageCount, matching },
    };
  });
}

export async function getTicketDetail(
  token: string | undefined,
  idInput: unknown,
): Promise<SupportTicketDetailView> {
  const id = positiveId(idInput, 'support ticket');
  const today = colomboToday();
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'support.read');
    const canManage = actor.permissions.includes('support.manage');
    const now = new Date();

    const [row] = await tx.query(
      tx.raw.sql`
        SELECT t.id, t."customerId", c."businessName" AS "customerName",
          t."machineId", t."installationJobId", t."warrantyId",
          t.category, t.priority, t.status, t.subject, t.description,
          t."slaDueAt", t."assignedToId", COALESCE(a.name, a.email) AS "assignedToName",
          t."resolutionNote", t."resolvedAt", t."closedAt",
          COALESCE(u.name, u.email) AS "createdByName",
          t."createdAt", t."updatedAt", t.version
        FROM "SupportTicket" t
        JOIN "Customer" c ON c.id = t."customerId"
        LEFT JOIN "User" a ON a.id = t."assignedToId"
        LEFT JOIN "User" u ON u.id = t."createdById"
        WHERE t.id = ${id}::int4
      `
        .returnsRow({
          id: 'pg/int4@1',
          customerId: 'pg/int4@1',
          customerName: 'pg/text@1',
          machineId: 'pg/text@1',
          installationJobId: 'pg/int4@1',
          warrantyId: 'pg/int4@1',
          category: 'pg/text@1',
          priority: 'pg/text@1',
          status: 'pg/text@1',
          subject: 'pg/text@1',
          description: 'pg/text@1',
          slaDueAt: 'pg/timestamptz-date@1',
          assignedToId: 'pg/int4@1',
          assignedToName: 'pg/text@1',
          resolutionNote: 'pg/text@1',
          resolvedAt: 'pg/timestamptz-date@1',
          closedAt: 'pg/timestamptz-date@1',
          createdByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
          updatedAt: 'pg/timestamptz-date@1',
          version: 'pg/int4@1',
        })
        .build(),
    );
    if (!row) throw new InputError('Support ticket not found.');

    const eventRows = await tx.query(
      tx.raw.sql`
        SELECT e.id, e.kind, e."fromStatus", e."toStatus", e.note,
          COALESCE(u.name, u.email) AS "actorName", e."createdAt"
        FROM "SupportTicketEvent" e
        LEFT JOIN "User" u ON u.id = e."actorId"
        WHERE e."ticketId" = ${id}::int4
        ORDER BY e."createdAt" DESC, e.id DESC
        LIMIT 100
      `
        .returnsRow({
          id: 'pg/int4@1',
          kind: 'pg/text@1',
          fromStatus: 'pg/text@1',
          toStatus: 'pg/text@1',
          note: 'pg/text@1',
          actorName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );
    const events: SupportTicketEventRecord[] = eventRows.map((e) => ({
      id: e.id,
      kind: e.kind as TicketEventKind,
      fromStatus: e.fromStatus as TicketStatus | null,
      toStatus: e.toStatus as TicketStatus | null,
      note: e.note,
      actorName: e.actorName,
      createdAt: e.createdAt.toISOString(),
    }));

    const device = await fetchDeviceDiagnostics(tx, row.machineId);

    const jobRows = await tx.query(
      tx.raw.sql`
        SELECT id, "siteAddress", status
        FROM "SupportInstallationJob"
        WHERE "customerId" = ${row.customerId}::int4
        ORDER BY id DESC
        LIMIT 50
      `
        .returnsRow({ id: 'pg/int4@1', siteAddress: 'pg/text@1', status: 'pg/text@1' })
        .build(),
    );
    const warrantyRows = await tx.query(
      tx.raw.sql`
        SELECT id, "itemName", status, "endDate"::text AS "endDate"
        FROM "SupportWarranty"
        WHERE "customerId" = ${row.customerId}::int4
        ORDER BY id DESC
        LIMIT 50
      `
        .returnsRow({
          id: 'pg/int4@1',
          itemName: 'pg/text@1',
          status: 'pg/text@1',
          endDate: 'pg/text@1',
        })
        .build(),
    );

    const staff = canManage ? await fetchStaffOptions(tx) : [];
    const devices = canManage ? await fetchDeviceOptions(tx) : [];
    const status = row.status as TicketStatus;
    const slaDueAt = row.slaDueAt.toISOString();

    return {
      actorPermissions: actor.permissions,
      today,
      ticket: {
        id: row.id,
        customerId: row.customerId,
        customerName: row.customerName,
        machineId: row.machineId,
        installationJobId: row.installationJobId,
        warrantyId: row.warrantyId,
        category: row.category as TicketCategory,
        priority: row.priority as TicketPriority,
        status,
        subject: row.subject,
        description: row.description,
        slaDueAt,
        slaBreached: isTicketSlaBreached({ status, slaDueAt }, now),
        assignedToId: row.assignedToId,
        assignedToName: row.assignedToName,
        resolutionNote: row.resolutionNote,
        resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
        closedAt: row.closedAt ? row.closedAt.toISOString() : null,
        createdByName: row.createdByName,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        version: row.version,
      },
      device,
      events,
      staff,
      devices,
      customerJobs: jobRows.map((j) => ({
        id: j.id,
        siteAddress: j.siteAddress,
        status: j.status as InstallationStatus,
      })),
      customerWarranties: warrantyRows.map((w) => ({
        id: w.id,
        itemName: w.itemName,
        derivedState: warrantyDerivedState(
          { status: w.status as WarrantyStatus, endDate: w.endDate },
          today,
        ),
      })),
    };
  });
}

export async function getInstallationDetail(
  token: string | undefined,
  idInput: unknown,
): Promise<SupportInstallationDetailView> {
  const id = positiveId(idInput, 'installation job');
  const today = colomboToday();
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'support.read');
    const canManage = actor.permissions.includes('support.manage');
    const now = new Date();

    const [row] = await tx.query(
      tx.raw.sql`
        SELECT j.id, j."customerId", c."businessName" AS "customerName", j."orderId",
          j."machineId", j."siteAddress", j."contactName", j."contactPhone",
          j."scheduledDate"::text AS "scheduledDate", j.status,
          j."assignedToId", COALESCE(a.name, a.email) AS "assignedToName",
          j."startedAt", j."completedAt", COALESCE(comp.name, comp.email) AS "completedByName",
          j."handoverNote", j."cancelledAt", COALESCE(canc.name, canc.email) AS "cancelledByName",
          j."cancelReason", j.notes, COALESCE(cr.name, cr.email) AS "createdByName",
          j."createdAt", j."updatedAt", j.version
        FROM "SupportInstallationJob" j
        JOIN "Customer" c ON c.id = j."customerId"
        LEFT JOIN "User" a ON a.id = j."assignedToId"
        LEFT JOIN "User" comp ON comp.id = j."completedById"
        LEFT JOIN "User" canc ON canc.id = j."cancelledById"
        LEFT JOIN "User" cr ON cr.id = j."createdById"
        WHERE j.id = ${id}::int4
      `
        .returnsRow({
          id: 'pg/int4@1',
          customerId: 'pg/int4@1',
          customerName: 'pg/text@1',
          orderId: 'pg/int4@1',
          machineId: 'pg/text@1',
          siteAddress: 'pg/text@1',
          contactName: 'pg/text@1',
          contactPhone: 'pg/text@1',
          scheduledDate: 'pg/text@1',
          status: 'pg/text@1',
          assignedToId: 'pg/int4@1',
          assignedToName: 'pg/text@1',
          startedAt: 'pg/timestamptz-date@1',
          completedAt: 'pg/timestamptz-date@1',
          completedByName: 'pg/text@1',
          handoverNote: 'pg/text@1',
          cancelledAt: 'pg/timestamptz-date@1',
          cancelledByName: 'pg/text@1',
          cancelReason: 'pg/text@1',
          notes: 'pg/text@1',
          createdByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
          updatedAt: 'pg/timestamptz-date@1',
          version: 'pg/int4@1',
        })
        .build(),
    );
    if (!row) throw new InputError('Installation job not found.');

    const device = await fetchDeviceDiagnostics(tx, row.machineId);

    const ticketRows = await tx.query(
      tx.raw.sql`
        SELECT t.id, t."customerId", c."businessName" AS "customerName", t."machineId",
          d.nickname AS "deviceNickname", d.hostname AS "deviceHostname",
          t.category, t.priority, t.status, t.subject, t."slaDueAt",
          COALESCE(a.name, a.email) AS "assignedToName", t."updatedAt"
        FROM "SupportTicket" t
        JOIN "Customer" c ON c.id = t."customerId"
        LEFT JOIN "PosInstallation" d ON d."machineId" = t."machineId"
        LEFT JOIN "User" a ON a.id = t."assignedToId"
        WHERE t."installationJobId" = ${id}::int4
        ORDER BY t."updatedAt" DESC, t.id DESC
        LIMIT 30
      `
        .returnsRow({
          id: 'pg/int4@1',
          customerId: 'pg/int4@1',
          customerName: 'pg/text@1',
          machineId: 'pg/text@1',
          deviceNickname: 'pg/text@1',
          deviceHostname: 'pg/text@1',
          category: 'pg/text@1',
          priority: 'pg/text@1',
          status: 'pg/text@1',
          subject: 'pg/text@1',
          slaDueAt: 'pg/timestamptz-date@1',
          assignedToName: 'pg/text@1',
          updatedAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );

    const staff = canManage ? await fetchStaffOptions(tx) : [];
    const devices = canManage ? await fetchDeviceOptions(tx) : [];

    return {
      actorPermissions: actor.permissions,
      today,
      job: {
        ...row,
        status: row.status as InstallationStatus,
        startedAt: row.startedAt ? row.startedAt.toISOString() : null,
        completedAt: row.completedAt ? row.completedAt.toISOString() : null,
        cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      },
      device,
      tickets: ticketRows.map((t) => {
        const st = t.status as TicketStatus;
        const slaDueAt = t.slaDueAt.toISOString();
        return {
          id: t.id,
          customerId: t.customerId,
          customerName: t.customerName,
          machineId: t.machineId,
          deviceLabel: deviceDisplayLabel(t),
          category: t.category as TicketCategory,
          priority: t.priority as TicketPriority,
          status: st,
          subject: t.subject,
          slaDueAt,
          slaBreached: isTicketSlaBreached({ status: st, slaDueAt }, now),
          assignedToName: t.assignedToName,
          updatedAt: t.updatedAt.toISOString(),
        };
      }),
      staff,
      devices,
    };
  });
}

// ---------------------------------------------------------------------------
// Ticket commands
// ---------------------------------------------------------------------------

export async function createTicket(
  token: string | undefined,
  input: {
    customerId: unknown;
    machineId?: unknown;
    installationJobId?: unknown;
    warrantyId?: unknown;
    category: unknown;
    priority?: unknown;
    subject: unknown;
    description: unknown;
    assignedToId?: unknown;
  },
): Promise<{ id: number }> {
  const customerId = positiveId(input.customerId, 'customer');
  const machineId = parseOptionalMachineId(input.machineId);
  const installationJobId = parseOptionalId(input.installationJobId, 'installation job');
  const warrantyId = parseOptionalId(input.warrantyId, 'warranty');
  const category = parseCategory(input.category);
  const priority = parsePriority(input.priority, 'normal');
  const subject = field(input.subject, 'ticket subject', 160);
  const description = optionalParagraph(input.description, 'description', 3000);
  if (!description) throw new InputError('Describe the support issue.');
  const assignedToId = parseOptionalId(input.assignedToId, 'assignee');
  const slaDueAt = computeSlaDueAt(priority).toISOString();

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'support.manage');
    await requireActiveCustomer(tx, customerId);
    if (machineId) await requireDevice(tx, machineId);
    if (installationJobId) await requireCustomerJob(tx, installationJobId, customerId);
    if (warrantyId) await requireCustomerWarranty(tx, warrantyId, customerId);
    if (assignedToId) await requireActiveAssignee(tx, assignedToId);

    const [created] = await tx.query(
      tx.raw.sql`
        INSERT INTO "SupportTicket" ("customerId", "machineId", "installationJobId", "warrantyId",
          category, priority, status, subject, description, "slaDueAt", "assignedToId", "createdById")
        VALUES (${customerId}::int4, NULLIF(${machineId ?? ''}, ''),
          NULLIF(${installationJobId ?? 0}::int4, 0), NULLIF(${warrantyId ?? 0}::int4, 0),
          ${category}, ${priority}, 'open', ${subject}, ${description},
          ${slaDueAt}::timestamptz, NULLIF(${assignedToId ?? 0}::int4, 0), ${actor.id}::int4)
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );

    await addTicketEvent(tx, {
      ticketId: created.id,
      kind: 'created',
      toStatus: 'open',
      note: `Opened ${ticketNumber(created.id)} (${category}, ${priority} priority)`,
      actorId: actor.id,
    });
    await audit(
      tx,
      actor.id,
      'support.ticket_created',
      `support_ticket:${created.id}`,
      `Opened ${ticketNumber(created.id)} (${category}, ${priority})`,
    );
    return { id: created.id };
  });
}

export async function transitionTicketStatus(
  token: string | undefined,
  input: {
    ticketId: unknown;
    status: unknown;
    note?: unknown;
    resolutionNote?: unknown;
    expectedVersion: unknown;
  },
): Promise<{ id: number; status: TicketStatus }> {
  const ticketId = positiveId(input.ticketId, 'support ticket');
  const nextStatus = parseTicketStatus(input.status);
  const version = expectedVersion(input.expectedVersion);
  const noteInput = optionalParagraph(input.note, 'note', 1000);
  const resolutionInput = optionalParagraph(input.resolutionNote, 'resolution summary', 1500);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'support.manage');
    const current = await lockTicket(tx, ticketId);
    if (current.version !== version) {
      throw new InputError('This ticket was updated by someone else. Reload and try again.');
    }
    if (!TICKET_TRANSITIONS[current.status].includes(nextStatus)) {
      throw new InputError(`Cannot move a ${current.status} ticket to ${nextStatus}.`);
    }

    const closingOrResolving = nextStatus === 'resolved' || nextStatus === 'closed';
    const reopening =
      (current.status === 'resolved' || current.status === 'closed') &&
      !closingOrResolving;

    const finalResolution = closingOrResolving
      ? resolutionInput ?? current.resolutionNote
      : reopening
        ? null
        : current.resolutionNote;
    if (closingOrResolving && (!finalResolution || finalResolution.length < 3)) {
      throw new InputError('Describe the resolution (at least 3 characters) before resolving or closing.');
    }

    const eventNote =
      closingOrResolving
        ? finalResolution!
        : reopening
          ? requiredNote(noteInput ?? '', 'reopen reason')
          : noteInput ?? `Moved to ${nextStatus.replace('_', ' ')}`;

    await tx.execute(
      tx.raw.sql`
        UPDATE "SupportTicket"
        SET status = ${nextStatus},
          "resolutionNote" = NULLIF(${finalResolution ?? ''}, ''),
          "resolvedAt" = CASE
            WHEN ${closingOrResolving}::boolean THEN COALESCE("resolvedAt", now())
            WHEN ${reopening}::boolean THEN NULL
            ELSE "resolvedAt"
          END,
          "closedAt" = CASE
            WHEN ${nextStatus === 'closed'}::boolean THEN now()
            WHEN ${reopening}::boolean THEN NULL
            ELSE "closedAt"
          END,
          "updatedAt" = now(),
          version = version + 1
        WHERE id = ${ticketId}::int4
      `
        .affectedCount()
        .build(),
    );

    await addTicketEvent(tx, {
      ticketId,
      kind: 'status_changed',
      fromStatus: current.status,
      toStatus: nextStatus,
      note: eventNote,
      actorId: actor.id,
    });
    await audit(
      tx,
      actor.id,
      'support.ticket_status',
      `support_ticket:${ticketId}`,
      `${ticketNumber(ticketId)} ${current.status} -> ${nextStatus}`,
    );
    return { id: ticketId, status: nextStatus };
  });
}

export async function assignTicket(
  token: string | undefined,
  input: { ticketId: unknown; assignedToId: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const ticketId = positiveId(input.ticketId, 'support ticket');
  const assignedToId = parseOptionalId(input.assignedToId, 'assignee');
  const version = expectedVersion(input.expectedVersion);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'support.manage');
    const current = await lockTicket(tx, ticketId);
    if (current.version !== version) {
      throw new InputError('This ticket was updated by someone else. Reload and try again.');
    }
    if (current.assignedToId === assignedToId) {
      throw new InputError('Ticket already has this assignee.');
    }
    let assigneeName = 'Unassigned';
    if (assignedToId) {
      assigneeName = (await requireActiveAssignee(tx, assignedToId)).name;
    }

    await tx.execute(
      tx.raw.sql`
        UPDATE "SupportTicket"
        SET "assignedToId" = NULLIF(${assignedToId ?? 0}::int4, 0), "updatedAt" = now(), version = version + 1
        WHERE id = ${ticketId}::int4
      `
        .affectedCount()
        .build(),
    );
    await addTicketEvent(tx, {
      ticketId,
      kind: 'assigned',
      note: assignedToId ? `Assigned to ${assigneeName}` : 'Cleared assignee',
      actorId: actor.id,
    });
    await audit(
      tx,
      actor.id,
      'support.ticket_assigned',
      `support_ticket:${ticketId}`,
      `${ticketNumber(ticketId)} -> ${assignedToId ? `user:${assignedToId}` : 'unassigned'}`,
    );
    return { id: ticketId };
  });
}

export async function changeTicketPriority(
  token: string | undefined,
  input: { ticketId: unknown; priority: unknown; expectedVersion: unknown },
): Promise<{ id: number; priority: TicketPriority }> {
  const ticketId = positiveId(input.ticketId, 'support ticket');
  const priority = parsePriority(input.priority);
  const version = expectedVersion(input.expectedVersion);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'support.manage');
    const current = await lockTicket(tx, ticketId);
    if (current.version !== version) {
      throw new InputError('This ticket was updated by someone else. Reload and try again.');
    }
    if (current.priority === priority) {
      throw new InputError(`Priority is already ${priority}.`);
    }
    if (current.status === 'closed') {
      throw new InputError('Reopen a closed ticket before changing its priority.');
    }
    const nextDue = computeSlaDueAt(priority).toISOString();
    await tx.execute(
      tx.raw.sql`
        UPDATE "SupportTicket"
        SET priority = ${priority}, "slaDueAt" = ${nextDue}::timestamptz,
          "updatedAt" = now(), version = version + 1
        WHERE id = ${ticketId}::int4
      `
        .affectedCount()
        .build(),
    );
    await addTicketEvent(tx, {
      ticketId,
      kind: 'priority_changed',
      note: `Priority changed from ${current.priority} to ${priority}`,
      actorId: actor.id,
    });
    await audit(
      tx,
      actor.id,
      'support.ticket_priority',
      `support_ticket:${ticketId}`,
      `${ticketNumber(ticketId)} ${current.priority} -> ${priority}`,
    );
    return { id: ticketId, priority };
  });
}

export async function addTicketNote(
  token: string | undefined,
  input: { ticketId: unknown; note: unknown },
): Promise<{ id: number }> {
  const ticketId = positiveId(input.ticketId, 'support ticket');
  const note = requiredNote(input.note, 'note', 2, 1500);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'support.manage');
    await lockTicket(tx, ticketId);
    await tx.execute(
      tx.raw.sql`UPDATE "SupportTicket" SET "updatedAt" = now() WHERE id = ${ticketId}::int4`
        .affectedCount()
        .build(),
    );
    await addTicketEvent(tx, {
      ticketId,
      kind: 'note',
      note,
      actorId: actor.id,
    });
    return { id: ticketId };
  });
}

export async function linkTicketContext(
  token: string | undefined,
  input: {
    ticketId: unknown;
    machineId?: unknown;
    installationJobId?: unknown;
    warrantyId?: unknown;
    expectedVersion: unknown;
  },
): Promise<{ id: number }> {
  const ticketId = positiveId(input.ticketId, 'support ticket');
  const machineId = parseOptionalMachineId(input.machineId);
  const installationJobId = parseOptionalId(input.installationJobId, 'installation job');
  const warrantyId = parseOptionalId(input.warrantyId, 'warranty');
  const version = expectedVersion(input.expectedVersion);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'support.manage');
    const current = await lockTicket(tx, ticketId);
    if (current.version !== version) {
      throw new InputError('This ticket was updated by someone else. Reload and try again.');
    }
    if (machineId) await requireDevice(tx, machineId);
    if (installationJobId) await requireCustomerJob(tx, installationJobId, current.customerId);
    if (warrantyId) await requireCustomerWarranty(tx, warrantyId, current.customerId);

    await tx.execute(
      tx.raw.sql`
        UPDATE "SupportTicket"
        SET "machineId" = NULLIF(${machineId ?? ''}, ''),
          "installationJobId" = NULLIF(${installationJobId ?? 0}::int4, 0),
          "warrantyId" = NULLIF(${warrantyId ?? 0}::int4, 0),
          "updatedAt" = now(),
          version = version + 1
        WHERE id = ${ticketId}::int4
      `
        .affectedCount()
        .build(),
    );

    const parts: string[] = [];
    if (machineId !== current.machineId) {
      parts.push(machineId ? `device ${machineId}` : 'cleared device link');
    }
    if (installationJobId !== current.installationJobId) {
      parts.push(installationJobId ? installationNumber(installationJobId) : 'cleared job link');
    }
    if (warrantyId !== current.warrantyId) {
      parts.push(warrantyId ? warrantyNumber(warrantyId) : 'cleared warranty link');
    }
    const kind: TicketEventKind =
      installationJobId !== current.installationJobId
        ? 'installation_linked'
        : warrantyId !== current.warrantyId
          ? 'warranty_linked'
          : 'note';
    await addTicketEvent(tx, {
      ticketId,
      kind,
      note: parts.length ? `Updated links: ${parts.join(', ')}` : 'Confirmed support links',
      actorId: actor.id,
    });
    await audit(
      tx,
      actor.id,
      'support.ticket_links_updated',
      `support_ticket:${ticketId}`,
      `${ticketNumber(ticketId)} links updated`,
    );
    return { id: ticketId };
  });
}

// ---------------------------------------------------------------------------
// Installation job commands
// ---------------------------------------------------------------------------

export async function createInstallationJob(
  token: string | undefined,
  input: {
    customerId: unknown;
    orderId?: unknown;
    machineId?: unknown;
    siteAddress: unknown;
    contactName: unknown;
    contactPhone?: unknown;
    scheduledDate: unknown;
    assignedToId?: unknown;
    notes?: unknown;
  },
): Promise<{ id: number }> {
  const customerId = positiveId(input.customerId, 'customer');
  const orderId = parseOptionalId(input.orderId, 'sales order');
  const machineId = parseOptionalMachineId(input.machineId);
  const siteAddress = field(input.siteAddress, 'site address', 300);
  const contactName = field(input.contactName, 'on-site contact name', 120);
  const contactPhone = optionalText(input.contactPhone, 'contact phone', 20);
  if (contactPhone !== null && !PHONE_PATTERN.test(contactPhone)) {
    throw new InputError('Enter a valid phone number.');
  }
  const scheduledDate = calendarDate(input.scheduledDate, 'scheduled date');
  const assignedToId = parseOptionalId(input.assignedToId, 'assignee');
  const notes = optionalParagraph(input.notes, 'notes', 1000);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'support.manage');
    await requireActiveCustomer(tx, customerId);
    if (orderId) await requireConfirmedOrderForCustomer(tx, orderId, customerId);
    if (machineId) await requireDevice(tx, machineId);
    if (assignedToId) await requireActiveAssignee(tx, assignedToId);

    const [created] = await tx.query(
      tx.raw.sql`
        INSERT INTO "SupportInstallationJob" ("customerId", "orderId", "machineId", "siteAddress",
          "contactName", "contactPhone", "scheduledDate", status, "assignedToId", notes, "createdById")
        VALUES (${customerId}::int4, NULLIF(${orderId ?? 0}::int4, 0), NULLIF(${machineId ?? ''}, ''),
          ${siteAddress}, ${contactName}, NULLIF(${contactPhone ?? ''}, ''),
          ${scheduledDate}::date, 'scheduled', NULLIF(${assignedToId ?? 0}::int4, 0),
          NULLIF(${notes ?? ''}, ''), ${actor.id}::int4)
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'support.installation_created',
      `support_install:${created.id}`,
      `Scheduled ${installationNumber(created.id)} for customer #${customerId} on ${scheduledDate}`,
    );
    return { id: created.id };
  });
}

export async function assignInstallationJob(
  token: string | undefined,
  input: { jobId: unknown; assignedToId: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const jobId = positiveId(input.jobId, 'installation job');
  const assignedToId = parseOptionalId(input.assignedToId, 'technician');
  const version = expectedVersion(input.expectedVersion);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'support.manage');
    const current = await lockJob(tx, jobId);
    if (current.version !== version) {
      throw new InputError('This installation job was updated by someone else. Reload and try again.');
    }
    if (current.status === 'completed' || current.status === 'cancelled') {
      throw new InputError('Cannot reassign a completed or cancelled installation job.');
    }
    if (assignedToId) await requireActiveAssignee(tx, assignedToId);

    await tx.execute(
      tx.raw.sql`
        UPDATE "SupportInstallationJob"
        SET "assignedToId" = NULLIF(${assignedToId ?? 0}::int4, 0), "updatedAt" = now(), version = version + 1
        WHERE id = ${jobId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'support.installation_assigned',
      `support_install:${jobId}`,
      `${installationNumber(jobId)} -> ${assignedToId ? `user:${assignedToId}` : 'unassigned'}`,
    );
    return { id: jobId };
  });
}

export async function startInstallationJob(
  token: string | undefined,
  input: { jobId: unknown; machineId?: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const jobId = positiveId(input.jobId, 'installation job');
  const nextMachineId = parseOptionalMachineId(input.machineId);
  const version = expectedVersion(input.expectedVersion);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'support.manage');
    const current = await lockJob(tx, jobId);
    if (current.version !== version) {
      throw new InputError('This installation job was updated by someone else. Reload and try again.');
    }
    if (!INSTALLATION_TRANSITIONS[current.status].includes('in_progress')) {
      throw new InputError('Only scheduled installation jobs can be started.');
    }
    const machineId = nextMachineId ?? current.machineId;
    if (nextMachineId) await requireDevice(tx, nextMachineId);

    await tx.execute(
      tx.raw.sql`
        UPDATE "SupportInstallationJob"
        SET status = 'in_progress',
          "startedAt" = now(),
          "machineId" = NULLIF(${machineId ?? ''}, ''),
          "updatedAt" = now(),
          version = version + 1
        WHERE id = ${jobId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'support.installation_started',
      `support_install:${jobId}`,
      `Started ${installationNumber(jobId)}`,
    );
    return { id: jobId };
  });
}

export async function completeInstallationJob(
  token: string | undefined,
  input: { jobId: unknown; machineId?: unknown; handoverNote: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const jobId = positiveId(input.jobId, 'installation job');
  const nextMachineId = parseOptionalMachineId(input.machineId);
  const handoverNote = requiredNote(input.handoverNote, 'handover note', 3, 1000);
  const version = expectedVersion(input.expectedVersion);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'support.manage');
    const current = await lockJob(tx, jobId);
    if (current.version !== version) {
      throw new InputError('This installation job was updated by someone else. Reload and try again.');
    }
    if (!INSTALLATION_TRANSITIONS[current.status].includes('completed')) {
      throw new InputError('Start this installation job before marking it completed.');
    }
    const machineId = nextMachineId ?? current.machineId;
    if (!machineId) {
      throw new InputError('Link a registered POS device (PosInstallation) before completing handover.');
    }
    await requireDevice(tx, machineId);

    await tx.execute(
      tx.raw.sql`
        UPDATE "SupportInstallationJob"
        SET status = 'completed',
          "machineId" = ${machineId},
          "completedAt" = now(),
          "completedById" = ${actor.id}::int4,
          "handoverNote" = ${handoverNote},
          "updatedAt" = now(),
          version = version + 1
        WHERE id = ${jobId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'support.installation_completed',
      `support_install:${jobId}`,
      `Completed ${installationNumber(jobId)} on device ${machineId}`,
    );
    return { id: jobId };
  });
}

export async function cancelInstallationJob(
  token: string | undefined,
  input: { jobId: unknown; reason: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const jobId = positiveId(input.jobId, 'installation job');
  const reason = requiredNote(input.reason, 'cancellation reason');
  const version = expectedVersion(input.expectedVersion);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'support.manage');
    const current = await lockJob(tx, jobId);
    if (current.version !== version) {
      throw new InputError('This installation job was updated by someone else. Reload and try again.');
    }
    if (!INSTALLATION_TRANSITIONS[current.status].includes('cancelled')) {
      throw new InputError('Completed or already cancelled installation jobs cannot be cancelled.');
    }

    await tx.execute(
      tx.raw.sql`
        UPDATE "SupportInstallationJob"
        SET status = 'cancelled',
          "cancelledAt" = now(),
          "cancelledById" = ${actor.id}::int4,
          "cancelReason" = ${reason},
          "updatedAt" = now(),
          version = version + 1
        WHERE id = ${jobId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'support.installation_cancelled',
      `support_install:${jobId}`,
      `${installationNumber(jobId)}: ${reason}`.slice(0, 400),
    );
    return { id: jobId };
  });
}

// ---------------------------------------------------------------------------
// Warranty commands
// ---------------------------------------------------------------------------

export async function registerWarranty(
  token: string | undefined,
  input: {
    customerId: unknown;
    machineId?: unknown;
    productId?: unknown;
    orderId?: unknown;
    itemName?: unknown;
    serialNumber?: unknown;
    warrantyMonths?: unknown;
    startDate: unknown;
    notes?: unknown;
  },
): Promise<{ id: number }> {
  const customerId = positiveId(input.customerId, 'customer');
  const machineId = parseOptionalMachineId(input.machineId);
  const productId = parseOptionalId(input.productId, 'product');
  const orderId = parseOptionalId(input.orderId, 'sales order');
  const rawItemName = optionalText(input.itemName, 'covered item name', 140);
  const rawSerial = optionalText(input.serialNumber, 'serial number', 80);
  if (rawSerial !== null && !SERIAL_PATTERN.test(rawSerial)) {
    throw new InputError('Use letters, digits, or . _ / - for the serial number.');
  }
  const serialNumber = rawSerial ? rawSerial.toUpperCase() : null;
  const startDate = calendarDate(input.startDate, 'warranty start date');
  const notes = optionalParagraph(input.notes, 'notes', 1000);

  let explicitMonths: number | null = null;
  if (
    input.warrantyMonths !== undefined &&
    input.warrantyMonths !== null &&
    input.warrantyMonths !== ''
  ) {
    const parsed = Number(String(input.warrantyMonths).trim());
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 120) {
      throw new InputError('Warranty length must be a whole number of months (1 to 120).');
    }
    explicitMonths = parsed;
  }

  try {
    return await db.transaction(async (tx) => {
      const actor = await authorize(tx, token, 'support.manage');
      await requireActiveCustomer(tx, customerId);
      if (machineId) await requireDevice(tx, machineId);
      if (orderId) await requireConfirmedOrderForCustomer(tx, orderId, customerId);

      let productName: string | null = null;
      let productMonths: number | null = null;
      if (productId) {
        const [product] = await tx.query(
          tx.raw.sql`
            SELECT id, name, "warrantyMonths" FROM "Product" WHERE id = ${productId}::int4
          `
            .returnsRow({
              id: 'pg/int4@1',
              name: 'pg/text@1',
              warrantyMonths: 'pg/int4@1',
            })
            .build(),
        );
        if (!product) throw new InputError('Product not found.');
        productName = product.name;
        productMonths = product.warrantyMonths;
      }

      const itemName = rawItemName ?? productName;
      if (!itemName) throw new InputError('Enter the covered item name or pick a catalogue product.');
      const warrantyMonths = explicitMonths ?? productMonths;
      if (!warrantyMonths || warrantyMonths < 1 || warrantyMonths > 120) {
        throw new InputError('Enter a warranty duration in months (1 to 120).');
      }
      const endDate = computeWarrantyEndDate(startDate, warrantyMonths);

      const [created] = await tx.query(
        tx.raw.sql`
          INSERT INTO "SupportWarranty" ("customerId", "machineId", "productId", "orderId",
            "itemName", "serialNumber", "warrantyMonths", "startDate", "endDate",
            status, notes, "createdById")
          VALUES (${customerId}::int4, NULLIF(${machineId ?? ''}, ''),
            NULLIF(${productId ?? 0}::int4, 0), NULLIF(${orderId ?? 0}::int4, 0), ${itemName},
            NULLIF(${serialNumber ?? ''}, ''), ${warrantyMonths}::int4,
            ${startDate}::date, ${endDate}::date, 'active',
            NULLIF(${notes ?? ''}, ''), ${actor.id}::int4)
          RETURNING id
        `
          .returnsRow({ id: 'pg/int4@1' })
          .build(),
      );

      await audit(
        tx,
        actor.id,
        'support.warranty_registered',
        `support_warranty:${created.id}`,
        `Registered ${warrantyNumber(created.id)} (${warrantyMonths}m, until ${endDate})`,
      );
      return { id: created.id };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new InputError('An active warranty is already registered for this serial number.');
    }
    throw error;
  }
}

export async function linkWarrantyDevice(
  token: string | undefined,
  input: { warrantyId: unknown; machineId: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const warrantyId = positiveId(input.warrantyId, 'warranty');
  const machineId = parseOptionalMachineId(input.machineId);
  if (!machineId) throw new InputError('Choose a POS device machine ID to link.');
  const version = expectedVersion(input.expectedVersion);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'support.manage');
    const current = await lockWarranty(tx, warrantyId);
    if (current.version !== version) {
      throw new InputError('This warranty was updated by someone else. Reload and try again.');
    }
    if (current.status === 'void') {
      throw new InputError('Cannot link a device to a voided warranty.');
    }
    await requireDevice(tx, machineId);
    await tx.execute(
      tx.raw.sql`
        UPDATE "SupportWarranty"
        SET "machineId" = ${machineId}, version = version + 1
        WHERE id = ${warrantyId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'support.warranty_device_linked',
      `support_warranty:${warrantyId}`,
      `Linked ${warrantyNumber(warrantyId)} to device ${machineId}`,
    );
    return { id: warrantyId };
  });
}

export async function voidWarranty(
  token: string | undefined,
  input: { warrantyId: unknown; reason: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const warrantyId = positiveId(input.warrantyId, 'warranty');
  const reason = requiredNote(input.reason, 'void reason');
  const version = expectedVersion(input.expectedVersion);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'support.manage');
    const current = await lockWarranty(tx, warrantyId);
    if (current.version !== version) {
      throw new InputError('This warranty was updated by someone else. Reload and try again.');
    }
    if (current.status === 'void') {
      throw new InputError('This warranty is already voided.');
    }
    await tx.execute(
      tx.raw.sql`
        UPDATE "SupportWarranty"
        SET status = 'void',
          "voidedById" = ${actor.id}::int4,
          "voidedAt" = now(),
          "voidReason" = ${reason},
          version = version + 1
        WHERE id = ${warrantyId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'support.warranty_voided',
      `support_warranty:${warrantyId}`,
      `${warrantyNumber(warrantyId)}: ${reason}`.slice(0, 400),
    );
    return { id: warrantyId };
  });
}
