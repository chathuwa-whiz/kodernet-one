import 'server-only';
import { AccessError, field, InputError, type Permission } from '@/modules/identity/policy';
import type { Tx } from '@/modules/identity/store';
import { isCalendarDate } from './pricing';
import type { LeadEventKind, LeadStage } from './types';

export function positiveId(value: unknown, label: string) {
  const id = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  if (!Number.isSafeInteger(id) || id < 1 || id > 2_147_483_647) {
    throw new InputError(`Invalid ${label}.`);
  }
  return id;
}

export function optionalText(value: unknown, label: string, max: number) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new InputError(`Enter a valid ${label}.`);
  const text = value.trim();
  if (!text) return null;
  return field(text, label, max);
}

/** Multi-line free text (notes, terms): newlines are allowed, other control characters are not. */
export function optionalParagraph(value: unknown, label: string, max: number) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new InputError(`Enter a valid ${label}.`);
  const text = value.replace(/\r\n/g, '\n').trim();
  if (!text) return null;
  if (text.length > max || /[\u0000-\u0009\u000b-\u001f\u007f]/.test(text)) {
    throw new InputError(`Enter a valid ${label} (up to ${max} characters).`);
  }
  return text;
}

export function requiredNote(value: unknown, label: string, min = 3, max = 400) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length < min) throw new InputError(`Describe the ${label} (at least ${min} characters).`);
  return field(text, label, max);
}

export function calendarDate(value: unknown, label: string) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!isCalendarDate(text)) throw new InputError(`Enter a valid ${label} (YYYY-MM-DD).`);
  return text;
}

export function expectedVersion(value: unknown) {
  const version = Number(value);
  if (!Number.isSafeInteger(version) || version < 0) {
    throw new InputError('Reload the page before saving changes.');
  }
  return version;
}

export function isUniqueViolation(error: unknown): boolean {
  for (let current = error, depth = 0; current && depth < 5; depth += 1) {
    if (typeof current !== 'object') return false;
    const record = current as { code?: unknown; cause?: unknown; meta?: unknown };
    if (record.code === '23505') return true;
    const meta = record.meta as { code?: unknown } | undefined;
    if (meta?.code === '23505') return true;
    current = record.cause;
  }
  return false;
}

export function requirePermission(actor: { permissions: string[] }, permission: Permission) {
  if (!actor.permissions.includes(permission)) throw new AccessError('Access denied.');
}

export interface LockedLead {
  id: number;
  stage: LeadStage;
  version: number;
  ownerId: number | null;
  businessName: string;
  contactName: string;
  phone: string | null;
  email: string | null;
  currency: string;
  nextFollowUpOn: string | null;
}

/** Locks the lead row so stage, ownership and quotation creation serialize per lead. */
export async function lockLead(tx: Tx, leadId: number): Promise<LockedLead> {
  const [lead] = await tx.query(
    tx.raw.sql`
      SELECT id, stage, version, "ownerId", "businessName", "contactName", phone, email,
        currency::text AS currency, "nextFollowUpOn"::text AS "nextFollowUpOn"
      FROM "SalesLead" WHERE id = ${leadId}::int4 FOR UPDATE
    `
      .returnsRow({
        id: 'pg/int4@1',
        stage: 'pg/text@1',
        version: 'pg/int4@1',
        ownerId: 'pg/int4@1',
        businessName: 'pg/text@1',
        contactName: 'pg/text@1',
        phone: 'pg/text@1',
        email: 'pg/text@1',
        currency: 'pg/text@1',
        nextFollowUpOn: 'pg/text@1',
      })
      .build(),
  );
  if (!lead) throw new InputError('Lead not found.');
  return { ...lead, stage: lead.stage as LeadStage };
}

export async function addLeadEvent(
  tx: Tx,
  event: {
    leadId: number;
    kind: LeadEventKind;
    note: string;
    actorId: number;
    fromStage?: LeadStage | null;
    toStage?: LeadStage | null;
  },
) {
  await tx.execute(
    tx.raw.sql`
      INSERT INTO "SalesLeadEvent" ("leadId", kind, "fromStage", "toStage", note, "actorId")
      VALUES (${event.leadId}::int4, ${event.kind}, NULLIF(${event.fromStage ?? ''}, ''),
        NULLIF(${event.toStage ?? ''}, ''), ${event.note}, ${event.actorId}::int4)
    `
      .affectedCount()
      .build(),
  );
}

/** Records activity on the lead; bumps the optimistic version only when asked to. */
export async function touchLead(tx: Tx, leadId: number, bumpVersion: boolean) {
  await tx.execute(
    tx.raw.sql`
      UPDATE "SalesLead"
      SET "updatedAt" = now(), version = version + ${bumpVersion ? 1 : 0}::int4
      WHERE id = ${leadId}::int4
    `
      .affectedCount()
      .build(),
  );
}
