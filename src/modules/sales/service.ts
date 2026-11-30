import 'server-only';
import { colomboToday } from '@/lib/format';
import { centsToDecimal, isCurrencyCode, normalizeCurrency, parseMoney, DEFAULT_CURRENCY } from '@/lib/money';
import { customerOptions } from '@/modules/crm/service';
import { field, InputError } from '@/modules/identity/policy';
import { audit, authorize, type Tx } from '@/modules/identity/store';
import { db } from '@/prisma/db';
import {
  addLeadEvent,
  calendarDate,
  expectedVersion,
  lockLead,
  optionalParagraph,
  optionalText,
  positiveId,
  requiredNote,
  touchLead,
} from './shared';
import {
  LEAD_MANUAL_TRANSITIONS,
  LEAD_SOURCES,
  LEAD_STAGES,
  LIVE_QUOTATION_STATUSES,
  MAX_SALES_PAGE,
  OPEN_LEAD_STAGES,
  ORDER_STATUSES,
  QUOTATION_STATUSES,
  SALES_PAGE_SIZE,
  SALES_VIEWS,
  leadNumber,
  type LeadDetail,
  type LeadDetailView,
  type LeadEventKind,
  type LeadEventRecord,
  type LeadRow,
  type LeadSource,
  type LeadStage,
  type MoneyByCurrency,
  type OrderRow,
  type OrderStatus,
  type OwnerOption,
  type QuotationRow,
  type QuotationStatus,
  type SalesView,
  type SalesWorkspaceView,
} from './types';

export function parseLeadStage(value: unknown): LeadStage {
  if (typeof value === 'string' && (LEAD_STAGES as readonly string[]).includes(value)) {
    return value as LeadStage;
  }
  throw new InputError('Unknown lead stage.');
}

export async function ownerOptions(tx: Pick<Tx, 'query' | 'raw'>): Promise<OwnerOption[]> {
  return tx.query(
    tx.raw.sql`
      SELECT u.id, COALESCE(u.name, u.email) AS name
      FROM "User" u JOIN "Employee" e ON e."userId" = u.id
      WHERE u.approved AND e.active
      ORDER BY COALESCE(u.name, u.email) ASC
      LIMIT 200
    `
      .returnsRow({ id: 'pg/int4@1', name: 'pg/text@1' })
      .build(),
  );
}

function moneyBuckets<K extends string>(
  rows: { key: K; currency: string; cnt: number; total: string }[],
  keys: readonly K[],
): Record<K, MoneyByCurrency[]> {
  const result = Object.fromEntries(keys.map((key) => [key, [] as MoneyByCurrency[]])) as Record<
    K,
    MoneyByCurrency[]
  >;
  for (const row of rows) {
    if (row.key in result) result[row.key].push({ currency: row.currency, total: row.total, count: row.cnt });
  }
  return result;
}

function sumByCurrency(groups: MoneyByCurrency[][]): MoneyByCurrency[] {
  const totals = new Map<string, { cents: bigint; count: number }>();
  for (const group of groups) {
    for (const item of group) {
      const parsed = parseMoney(item.total);
      if (!parsed.ok) continue;
      const entry = totals.get(item.currency) ?? { cents: BigInt(0), count: 0 };
      entry.cents += parsed.cents;
      entry.count += item.count;
      totals.set(item.currency, entry);
    }
  }
  return [...totals.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, { cents, count }]) => ({ currency, total: centsToDecimal(cents), count }));
}

export async function getSalesWorkspace(
  token: string | undefined,
  filters: { view?: unknown; stage?: unknown; status?: unknown; page?: unknown } = {},
): Promise<SalesWorkspaceView> {
  const view: SalesView =
    typeof filters.view === 'string' && (SALES_VIEWS as readonly string[]).includes(filters.view)
      ? (filters.view as SalesView)
      : 'leads';
  const stage: LeadStage | 'all' | 'open' =
    typeof filters.stage === 'string' &&
    (filters.stage === 'all' || (LEAD_STAGES as readonly string[]).includes(filters.stage))
      ? (filters.stage as LeadStage | 'all')
      : 'open';
  const quotationStatus: QuotationStatus | 'all' =
    typeof filters.status === 'string' && (QUOTATION_STATUSES as readonly string[]).includes(filters.status)
      ? (filters.status as QuotationStatus)
      : 'all';
  const pageNumber = Number(filters.page);
  const requestedPage =
    Number.isSafeInteger(pageNumber) && pageNumber >= 1 ? Math.min(pageNumber, MAX_SALES_PAGE) : 1;
  const today = colomboToday();

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'sales.read');

    const leadGroups = await tx.query(
      tx.raw.sql`
        SELECT stage, currency::text AS currency, COUNT(*)::int AS cnt,
          COALESCE(SUM("estimatedValue"), 0)::numeric(18,2)::text AS total
        FROM "SalesLead" GROUP BY stage, currency ORDER BY currency
      `
        .returnsRow({ stage: 'pg/text@1', currency: 'pg/text@1', cnt: 'pg/int4@1', total: 'pg/text@1' })
        .build(),
    );
    const stageCounts = Object.fromEntries(LEAD_STAGES.map((s) => [s, 0])) as Record<LeadStage, number>;
    for (const row of leadGroups) {
      if (row.stage in stageCounts) stageCounts[row.stage as LeadStage] += row.cnt;
    }
    const stageEstimates = moneyBuckets(
      leadGroups.map((r) => ({ key: r.stage as LeadStage, currency: r.currency, cnt: r.cnt, total: r.total })),
      LEAD_STAGES,
    );

    const [{ due }] = await tx.query(
      tx.raw.sql`
        SELECT COUNT(*)::int AS due FROM "SalesLead"
        WHERE "nextFollowUpOn" IS NOT NULL AND "nextFollowUpOn" <= ${today}::date
          AND stage IN ('new','contacted','qualified','quotation')
      `
        .returnsRow({ due: 'pg/int4@1' })
        .build(),
    );

    const quoteGroups = await tx.query(
      tx.raw.sql`
        SELECT status, currency::text AS currency, COUNT(*)::int AS cnt,
          COALESCE(SUM(total), 0)::numeric(18,2)::text AS total
        FROM "SalesQuotation" GROUP BY status, currency ORDER BY currency
      `
        .returnsRow({ status: 'pg/text@1', currency: 'pg/text@1', cnt: 'pg/int4@1', total: 'pg/text@1' })
        .build(),
    );
    const quotationCounts = Object.fromEntries(QUOTATION_STATUSES.map((s) => [s, 0])) as Record<
      QuotationStatus,
      number
    >;
    for (const row of quoteGroups) {
      if (row.status in quotationCounts) quotationCounts[row.status as QuotationStatus] += row.cnt;
    }
    const quoteBuckets = moneyBuckets(
      quoteGroups.map((r) => ({ key: r.status as QuotationStatus, currency: r.currency, cnt: r.cnt, total: r.total })),
      QUOTATION_STATUSES,
    );
    const openQuoteValue = sumByCurrency([quoteBuckets.pending_approval, quoteBuckets.sent]);

    const orderGroups = await tx.query(
      tx.raw.sql`
        SELECT status, currency::text AS currency, COUNT(*)::int AS cnt,
          COALESCE(SUM(total), 0)::numeric(18,2)::text AS total
        FROM "SalesOrder" GROUP BY status, currency ORDER BY currency
      `
        .returnsRow({ status: 'pg/text@1', currency: 'pg/text@1', cnt: 'pg/int4@1', total: 'pg/text@1' })
        .build(),
    );
    const orderCounts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0])) as Record<OrderStatus, number>;
    for (const row of orderGroups) {
      if (row.status in orderCounts) orderCounts[row.status as OrderStatus] += row.cnt;
    }
    const orderBuckets = moneyBuckets(
      orderGroups.map((r) => ({ key: r.status as OrderStatus, currency: r.currency, cnt: r.cnt, total: r.total })),
      ORDER_STATUSES,
    );

    const canManage = actor.permissions.includes('sales.manage');
    const owners = canManage && view === 'leads' ? await ownerOptions(tx) : [];

    let matching = 0;
    if (view === 'leads') matching = stage === 'all' ? sum(stageCounts) : stage === 'open' ? openSum(stageCounts) : stageCounts[stage];
    if (view === 'quotations') {
      matching = quotationStatus === 'all' ? sum(quotationCounts) : quotationCounts[quotationStatus];
    }
    if (view === 'orders') matching = sum(orderCounts);
    const pageCount = Math.max(1, Math.min(MAX_SALES_PAGE, Math.ceil(matching / SALES_PAGE_SIZE)));
    const page = Math.min(requestedPage, pageCount);
    const offset = (page - 1) * SALES_PAGE_SIZE;

    let leads: LeadRow[] = [];
    let quotations: QuotationRow[] = [];
    let orders: OrderRow[] = [];

    if (view === 'leads') {
      const rows = await tx.query(
        tx.raw.sql`
          SELECT l.id, l."businessName", l."contactName", l.phone, l.email, l.source, l.stage,
            COALESCE(o.name, o.email) AS "ownerName", l."estimatedValue"::text AS "estimatedValue",
            l.currency::text AS currency, l."nextFollowUpOn"::text AS "nextFollowUpOn",
            (l."nextFollowUpOn" IS NOT NULL AND l."nextFollowUpOn" <= ${today}::date
              AND l.stage IN ('new','contacted','qualified','quotation')) AS "followUpDue",
            l."updatedAt"
          FROM "SalesLead" l LEFT JOIN "User" o ON o.id = l."ownerId"
          WHERE (${stage}::text = 'all'
            OR (${stage}::text = 'open' AND l.stage IN ('new','contacted','qualified','quotation'))
            OR l.stage = ${stage}::text)
          ORDER BY l."updatedAt" DESC, l.id DESC
          LIMIT ${SALES_PAGE_SIZE}::int4 OFFSET ${offset}::int4
        `
          .returnsRow({
            id: 'pg/int4@1',
            businessName: 'pg/text@1',
            contactName: 'pg/text@1',
            phone: 'pg/text@1',
            email: 'pg/text@1',
            source: 'pg/text@1',
            stage: 'pg/text@1',
            ownerName: 'pg/text@1',
            estimatedValue: 'pg/text@1',
            currency: 'pg/text@1',
            nextFollowUpOn: 'pg/text@1',
            followUpDue: 'pg/bool@1',
            updatedAt: 'pg/timestamptz-date@1',
          })
          .build(),
      );
      leads = rows.map((r) => ({
        ...r,
        source: r.source as LeadSource,
        stage: r.stage as LeadStage,
        updatedAt: r.updatedAt.toISOString(),
      }));
    } else if (view === 'quotations') {
      quotations = await quotationRows(tx, { status: quotationStatus, offset, limit: SALES_PAGE_SIZE });
    } else {
      orders = await orderRows(tx, { offset, limit: SALES_PAGE_SIZE });
    }

    return {
      actorPermissions: actor.permissions,
      today,
      view,
      stage,
      quotationStatus,
      stageCounts,
      stageEstimates,
      followUpsDue: due,
      quotationCounts,
      openQuoteValue,
      orderCounts,
      confirmedOrderValue: orderBuckets.confirmed,
      leads,
      quotations,
      orders,
      owners,
      page,
      pageCount,
      matching,
    };
  });
}

function sum(counts: Record<string, number>) {
  return Object.values(counts).reduce((a, b) => a + b, 0);
}
function openSum(counts: Record<LeadStage, number>) {
  return OPEN_LEAD_STAGES.reduce((total, s) => total + counts[s], 0);
}

export async function quotationRows(
  tx: Pick<Tx, 'query' | 'raw'>,
  options: { status?: QuotationStatus | 'all'; leadId?: number; offset?: number; limit: number },
): Promise<QuotationRow[]> {
  const status = options.status ?? 'all';
  const leadId = options.leadId ?? 0;
  const rows = await tx.query(
    tx.raw.sql`
      SELECT q.id, q."leadId", l."businessName", q.status, q.currency::text AS currency,
        q.total::text AS total, q."discountBps", q."requiresApproval", q."validUntil"::text AS "validUntil",
        COALESCE(c.name, c.email) AS "createdByName", q."updatedAt"
      FROM "SalesQuotation" q
      JOIN "SalesLead" l ON l.id = q."leadId"
      LEFT JOIN "User" c ON c.id = q."createdById"
      WHERE (${status}::text = 'all' OR q.status = ${status}::text)
        AND (${leadId}::int4 = 0 OR q."leadId" = ${leadId}::int4)
      ORDER BY q."updatedAt" DESC, q.id DESC
      LIMIT ${options.limit}::int4 OFFSET ${options.offset ?? 0}::int4
    `
      .returnsRow({
        id: 'pg/int4@1',
        leadId: 'pg/int4@1',
        businessName: 'pg/text@1',
        status: 'pg/text@1',
        currency: 'pg/text@1',
        total: 'pg/text@1',
        discountBps: 'pg/int4@1',
        requiresApproval: 'pg/bool@1',
        validUntil: 'pg/text@1',
        createdByName: 'pg/text@1',
        updatedAt: 'pg/timestamptz-date@1',
      })
      .build(),
  );
  return rows.map((r) => ({ ...r, status: r.status as QuotationStatus, updatedAt: r.updatedAt.toISOString() }));
}

export async function orderRows(
  tx: Pick<Tx, 'query' | 'raw'>,
  options: { leadId?: number; offset?: number; limit: number },
): Promise<OrderRow[]> {
  const leadId = options.leadId ?? 0;
  const rows = await tx.query(
    tx.raw.sql`
      SELECT o.id, o."quotationId", o."leadId", o."businessName", o.status, o.currency::text AS currency,
        o.total::text AS total, COALESCE(c.name, c.email) AS "createdByName", o."createdAt"
      FROM "SalesOrder" o LEFT JOIN "User" c ON c.id = o."createdById"
      WHERE (${leadId}::int4 = 0 OR o."leadId" = ${leadId}::int4)
      ORDER BY o."createdAt" DESC, o.id DESC
      LIMIT ${options.limit}::int4 OFFSET ${options.offset ?? 0}::int4
    `
      .returnsRow({
        id: 'pg/int4@1',
        quotationId: 'pg/int4@1',
        leadId: 'pg/int4@1',
        businessName: 'pg/text@1',
        status: 'pg/text@1',
        currency: 'pg/text@1',
        total: 'pg/text@1',
        createdByName: 'pg/text@1',
        createdAt: 'pg/timestamptz-date@1',
      })
      .build(),
  );
  return rows.map((r) => ({ ...r, status: r.status as OrderStatus, createdAt: r.createdAt.toISOString() }));
}

export async function getLeadDetail(token: string | undefined, leadIdInput: unknown): Promise<LeadDetailView> {
  const leadId = positiveId(leadIdInput, 'lead');
  const today = colomboToday();
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'sales.read');
    const [row] = await tx.query(
      tx.raw.sql`
        SELECT l.id, l."businessName", l."contactName", l.phone, l.email, l.source, l."sourceDetail", l.stage,
          l."lostReason", l."ownerId", COALESCE(o.name, o.email) AS "ownerName",
          l."estimatedValue"::text AS "estimatedValue", l.currency::text AS currency,
          l."nextFollowUpOn"::text AS "nextFollowUpOn", l.notes,
          l."customerId", cu."businessName" AS "customerBusinessName",
          l."campaignId", mc.code AS "campaignCode", mc.name AS "campaignName", l."attributionNote",
          l.version,
          COALESCE(c.name, c.email) AS "createdByName", l."createdAt", l."updatedAt"
        FROM "SalesLead" l
        LEFT JOIN "User" o ON o.id = l."ownerId"
        LEFT JOIN "User" c ON c.id = l."createdById"
        LEFT JOIN "Customer" cu ON cu.id = l."customerId"
        LEFT JOIN "MarketingCampaign" mc ON mc.id = l."campaignId"
        WHERE l.id = ${leadId}::int4
      `
        .returnsRow({
          id: 'pg/int4@1',
          businessName: 'pg/text@1',
          contactName: 'pg/text@1',
          phone: 'pg/text@1',
          email: 'pg/text@1',
          source: 'pg/text@1',
          sourceDetail: 'pg/text@1',
          stage: 'pg/text@1',
          lostReason: 'pg/text@1',
          ownerId: 'pg/int4@1',
          ownerName: 'pg/text@1',
          estimatedValue: 'pg/text@1',
          currency: 'pg/text@1',
          nextFollowUpOn: 'pg/text@1',
          notes: 'pg/text@1',
          customerId: 'pg/int4@1',
          customerBusinessName: 'pg/text@1',
          campaignId: 'pg/int4@1',
          campaignCode: 'pg/text@1',
          campaignName: 'pg/text@1',
          attributionNote: 'pg/text@1',
          version: 'pg/int4@1',
          createdByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
          updatedAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );
    if (!row) throw new InputError('Lead not found.');
    const lead: LeadDetail = {
      ...row,
      source: row.source as LeadSource,
      stage: row.stage as LeadStage,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };

    const eventRows = await tx.query(
      tx.raw.sql`
        SELECT e.id, e.kind, e."fromStage", e."toStage", e.note, COALESCE(u.name, u.email) AS "actorName", e."createdAt"
        FROM "SalesLeadEvent" e LEFT JOIN "User" u ON u.id = e."actorId"
        WHERE e."leadId" = ${leadId}::int4
        ORDER BY e."createdAt" DESC, e.id DESC
        LIMIT 100
      `
        .returnsRow({
          id: 'pg/int4@1',
          kind: 'pg/text@1',
          fromStage: 'pg/text@1',
          toStage: 'pg/text@1',
          note: 'pg/text@1',
          actorName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );
    const events: LeadEventRecord[] = eventRows.map((e) => ({
      ...e,
      kind: e.kind as LeadEventKind,
      fromStage: e.fromStage as LeadStage | null,
      toStage: e.toStage as LeadStage | null,
      createdAt: e.createdAt.toISOString(),
    }));

    const canManage = actor.permissions.includes('sales.manage');
    const canManageCustomers = actor.permissions.includes('customers.manage');
    return {
      actorId: actor.id,
      actorPermissions: actor.permissions,
      today,
      lead,
      events,
      quotations: await quotationRows(tx, { leadId, limit: 50 }),
      orders: await orderRows(tx, { leadId, limit: 20 }),
      owners: canManage ? await ownerOptions(tx) : [],
      customers: canManageCustomers && !lead.customerId ? await customerOptions(tx) : [],
    };
  });
}

// ---------------------------------------------------------------------------
// Lead commands
// ---------------------------------------------------------------------------

const PHONE_PATTERN = /^[0-9+()\-\s]{6,20}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface LeadInput {
  businessName: unknown;
  contactName: unknown;
  phone?: unknown;
  email?: unknown;
  source: unknown;
  sourceDetail?: unknown;
  estimatedValue?: unknown;
  currency?: unknown;
  notes?: unknown;
}

function parseLeadInput(input: LeadInput) {
  const businessName = field(input.businessName, 'business name', 120);
  const contactName = field(input.contactName, 'contact name', 120);
  const phone = optionalText(input.phone, 'phone number', 20);
  if (phone !== null && !PHONE_PATTERN.test(phone)) throw new InputError('Enter a valid phone number.');
  const email = optionalText(input.email, 'email address', 254);
  if (email !== null && !EMAIL_PATTERN.test(email)) throw new InputError('Enter a valid email address.');
  if (phone === null && email === null) {
    throw new InputError('Enter a phone number or an email address so the lead can be contacted.');
  }
  const source = input.source;
  if (typeof source !== 'string' || !(LEAD_SOURCES as readonly string[]).includes(source)) {
    throw new InputError('Choose where the lead came from.');
  }
  const sourceDetail = optionalText(input.sourceDetail, 'source detail', 200);
  const currency = normalizeCurrency(input.currency ?? DEFAULT_CURRENCY);
  if (!isCurrencyCode(currency)) throw new InputError('Use a 3-letter ISO currency code.');
  let estimatedValue: string | null = null;
  const estimateText = typeof input.estimatedValue === 'string' ? input.estimatedValue.trim() : '';
  if (estimateText) {
    const parsed = parseMoney(estimateText);
    if (!parsed.ok) throw new InputError(`Estimated value ${parsed.reason}.`);
    if (parsed.cents < BigInt(0)) throw new InputError('Estimated value cannot be negative.');
    estimatedValue = centsToDecimal(parsed.cents);
  }
  const notes = optionalParagraph(input.notes, 'notes', 1000);
  return { businessName, contactName, phone, email, source, sourceDetail, currency, estimatedValue, notes };
}

export async function createLead(
  token: string | undefined,
  input: LeadInput & { ownerId?: unknown; nextFollowUpOn?: unknown },
): Promise<{ id: number }> {
  const data = parseLeadInput(input);
  const today = colomboToday();
  const followUpText = typeof input.nextFollowUpOn === 'string' ? input.nextFollowUpOn.trim() : '';
  const nextFollowUpOn = followUpText ? calendarDate(followUpText, 'follow-up date') : null;
  if (nextFollowUpOn && nextFollowUpOn < today) throw new InputError('The follow-up date cannot be in the past.');
  const ownerText = typeof input.ownerId === 'string' ? input.ownerId.trim() : input.ownerId;
  const requestedOwner = ownerText === undefined || ownerText === null || ownerText === '' ? null : positiveId(ownerText, 'owner');

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'sales.manage');
    const ownerId = requestedOwner ?? actor.id;
    await assertAssignableOwner(tx, ownerId);
    const [created] = await tx.query(
      tx.raw.sql`
        INSERT INTO "SalesLead" ("businessName", "contactName", phone, email, source, "sourceDetail",
          "ownerId", "estimatedValue", currency, "nextFollowUpOn", notes, "createdById")
        VALUES (${data.businessName}, ${data.contactName}, NULLIF(${data.phone ?? ''}, ''),
          NULLIF(${data.email ?? ''}, ''), ${data.source}, NULLIF(${data.sourceDetail ?? ''}, ''),
          ${ownerId}::int4, NULLIF(${data.estimatedValue ?? ''}, '')::numeric(18,2), ${data.currency}::char(3),
          NULLIF(${nextFollowUpOn ?? ''}, '')::date, NULLIF(${data.notes ?? ''}, ''), ${actor.id}::int4)
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    await addLeadEvent(tx, {
      leadId: created.id,
      kind: 'created',
      note: `Lead created from ${data.source.replace('_', ' ')}`,
      actorId: actor.id,
      toStage: 'new',
    });
    await audit(tx, actor.id, 'sales.lead_created', `sales_lead:${created.id}`, `Created lead ${leadNumber(created.id)}`);
    return { id: created.id };
  });
}

async function assertAssignableOwner(tx: Tx, ownerId: number) {
  const [owner] = await tx.query(
    tx.raw.sql`
      SELECT u.id FROM "User" u JOIN "Employee" e ON e."userId" = u.id
      WHERE u.id = ${ownerId}::int4 AND u.approved AND e.active
    `
      .returnsRow({ id: 'pg/int4@1' })
      .build(),
  );
  if (!owner) throw new InputError('Choose an active employee as the lead owner.');
}

export async function updateLead(
  token: string | undefined,
  input: LeadInput & { leadId: unknown; expectedVersion: unknown },
) {
  const leadId = positiveId(input.leadId, 'lead');
  const version = expectedVersion(input.expectedVersion);
  const data = parseLeadInput(input);
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'sales.manage');
    const lead = await lockLead(tx, leadId);
    if (lead.version !== version) throw new InputError('This lead was changed by someone else. Reload and try again.');
    if (lead.stage === 'won') throw new InputError('A won lead is locked; its order holds the agreed details.');
    await tx.execute(
      tx.raw.sql`
        UPDATE "SalesLead" SET "businessName" = ${data.businessName}, "contactName" = ${data.contactName},
          phone = NULLIF(${data.phone ?? ''}, ''), email = NULLIF(${data.email ?? ''}, ''),
          source = ${data.source}, "sourceDetail" = NULLIF(${data.sourceDetail ?? ''}, ''),
          "estimatedValue" = NULLIF(${data.estimatedValue ?? ''}, '')::numeric(18,2),
          currency = ${data.currency}::char(3), notes = NULLIF(${data.notes ?? ''}, ''),
          "updatedAt" = now(), version = version + 1
        WHERE id = ${leadId}::int4
      `
        .affectedCount()
        .build(),
    );
    await addLeadEvent(tx, { leadId, kind: 'note', note: 'Lead details updated', actorId: actor.id });
    await audit(tx, actor.id, 'sales.lead_updated', `sales_lead:${leadId}`, `Updated details of ${leadNumber(leadId)}`);
    return { id: leadId };
  });
}

export async function changeLeadStage(
  token: string | undefined,
  input: { leadId: unknown; stage: unknown; note: unknown; expectedVersion: unknown },
) {
  const leadId = positiveId(input.leadId, 'lead');
  const next = parseLeadStage(input.stage);
  const version = expectedVersion(input.expectedVersion);
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'sales.manage');
    const lead = await lockLead(tx, leadId);
    if (lead.version !== version) throw new InputError('This lead was changed by someone else. Reload and try again.');
    if (!LEAD_MANUAL_TRANSITIONS[lead.stage].includes(next)) {
      throw new InputError(
        next === 'won'
          ? 'A lead is won by confirming an order from an accepted quotation.'
          : `A ${lead.stage} lead cannot move to ${next}.`,
      );
    }
    // A reason is required for losing or reopening a lead; routine progress may omit it.
    const reasonRequired = next === 'lost' || lead.stage === 'lost';
    const note = reasonRequired
      ? requiredNote(input.note, next === 'lost' ? 'reason the lead was lost' : 'reason for reopening')
      : (optionalText(input.note, 'note', 400) ?? `Moved to ${next}`);

    if (next === 'lost') {
      const [live] = await tx.query(
        tx.raw.sql`
          SELECT COUNT(*)::int AS cnt FROM "SalesQuotation"
          WHERE "leadId" = ${leadId}::int4 AND status IN ('pending_approval','sent','accepted')
        `
          .returnsRow({ cnt: 'pg/int4@1' })
          .build(),
      );
      if (live.cnt > 0) {
        throw new InputError(
          `Resolve the ${live.cnt} open quotation${live.cnt === 1 ? '' : 's'} (${LIVE_QUOTATION_STATUSES.join(', ').replaceAll('_', ' ')}) before closing this lead as lost.`,
        );
      }
    }
    await tx.execute(
      tx.raw.sql`
        UPDATE "SalesLead"
        SET stage = ${next}, "lostReason" = CASE WHEN ${next === 'lost'}::boolean THEN ${note} ELSE NULL END,
          "updatedAt" = now(), version = version + 1
        WHERE id = ${leadId}::int4
      `
        .affectedCount()
        .build(),
    );
    await addLeadEvent(tx, {
      leadId,
      kind: 'stage_changed',
      note,
      actorId: actor.id,
      fromStage: lead.stage,
      toStage: next,
    });
    await audit(tx, actor.id, 'sales.lead_stage_changed', `sales_lead:${leadId}`, `${lead.stage} -> ${next}`);
    return { id: leadId, stage: next };
  });
}

export async function addLeadNote(token: string | undefined, input: { leadId: unknown; note: unknown }) {
  const leadId = positiveId(input.leadId, 'lead');
  const note = requiredNote(input.note, 'note', 2, 1000);
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'sales.manage');
    await lockLead(tx, leadId);
    await addLeadEvent(tx, { leadId, kind: 'note', note, actorId: actor.id });
    await touchLead(tx, leadId, false);
    await audit(tx, actor.id, 'sales.lead_note_added', `sales_lead:${leadId}`, 'Added a lead note');
    return { id: leadId };
  });
}

export async function setLeadFollowUp(
  token: string | undefined,
  input: { leadId: unknown; date: unknown; note: unknown; expectedVersion: unknown },
) {
  const leadId = positiveId(input.leadId, 'lead');
  const version = expectedVersion(input.expectedVersion);
  const dateText = typeof input.date === 'string' ? input.date.trim() : '';
  const date = dateText ? calendarDate(dateText, 'follow-up date') : null;
  if (date && date < colomboToday()) throw new InputError('The follow-up date cannot be in the past.');
  const note = optionalText(input.note, 'follow-up note', 400);
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'sales.manage');
    const lead = await lockLead(tx, leadId);
    if (lead.version !== version) throw new InputError('This lead was changed by someone else. Reload and try again.');
    if (!OPEN_LEAD_STAGES.includes(lead.stage)) throw new InputError('Only open leads can have follow-ups.');
    await tx.execute(
      tx.raw.sql`
        UPDATE "SalesLead" SET "nextFollowUpOn" = NULLIF(${date ?? ''}, '')::date,
          "updatedAt" = now(), version = version + 1
        WHERE id = ${leadId}::int4
      `
        .affectedCount()
        .build(),
    );
    await addLeadEvent(tx, {
      leadId,
      kind: 'follow_up_set',
      note: date ? `Follow-up set for ${date}${note ? `: ${note}` : ''}` : 'Follow-up cleared',
      actorId: actor.id,
    });
    await audit(tx, actor.id, 'sales.lead_follow_up_set', `sales_lead:${leadId}`, date ? `Follow-up ${date}` : 'Follow-up cleared');
    return { id: leadId };
  });
}

export async function assignLead(
  token: string | undefined,
  input: { leadId: unknown; ownerId: unknown; expectedVersion: unknown },
) {
  const leadId = positiveId(input.leadId, 'lead');
  const ownerId = positiveId(input.ownerId, 'owner');
  const version = expectedVersion(input.expectedVersion);
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'sales.manage');
    const lead = await lockLead(tx, leadId);
    if (lead.version !== version) throw new InputError('This lead was changed by someone else. Reload and try again.');
    if (lead.ownerId === ownerId) throw new InputError('The lead already has this owner.');
    await assertAssignableOwner(tx, ownerId);
    const [owner] = await tx.query(
      tx.raw.sql`SELECT COALESCE(name, email) AS name FROM "User" WHERE id = ${ownerId}::int4`
        .returnsRow({ name: 'pg/text@1' })
        .build(),
    );
    await tx.execute(
      tx.raw.sql`
        UPDATE "SalesLead" SET "ownerId" = ${ownerId}::int4, "updatedAt" = now(), version = version + 1
        WHERE id = ${leadId}::int4
      `
        .affectedCount()
        .build(),
    );
    await addLeadEvent(tx, { leadId, kind: 'assigned', note: `Assigned to ${owner?.name ?? `user ${ownerId}`}`, actorId: actor.id });
    await audit(tx, actor.id, 'sales.lead_assigned', `sales_lead:${leadId}`, `Owner set to user ${ownerId}`);
    return { id: leadId };
  });
}
