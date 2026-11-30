import 'server-only';
import { colomboToday } from '@/lib/format';
import { centsToDecimal, DEFAULT_CURRENCY, isCurrencyCode, normalizeCurrency, parseMoney } from '@/lib/money';
import { field, InputError } from '@/modules/identity/policy';
import { audit, authorize, type Tx } from '@/modules/identity/store';
import {
  addLeadEvent,
  calendarDate,
  expectedVersion,
  isUniqueViolation,
  lockLead,
  optionalParagraph,
  optionalText,
  positiveId,
  requiredNote,
} from '@/modules/sales/shared';
import { db } from '@/prisma/db';
import {
  CAMPAIGN_CODE_PATTERN,
  computeCampaignRoiSummary,
  MARKETING_ATTRIBUTION_MODELS,
  MARKETING_CAMPAIGN_STATUSES,
  MARKETING_CAMPAIGN_TRANSITIONS,
  MARKETING_CHANNELS,
  MARKETING_PAGE_SIZE,
  MARKETING_TABS,
  MARKETING_TASK_STATUSES,
  MARKETING_TASK_TYPES,
  MAX_MARKETING_PAGE,
  marketingSpendNumber,
  marketingTaskNumber,
  normalizeCampaignCode,
  type MarketingAttributionModel,
  type MarketingAttributedLeadRow,
  type MarketingCampaignDetail,
  type MarketingCampaignDetailView,
  type MarketingCampaignRow,
  type MarketingCampaignStatus,
  type MarketingChannel,
  type MarketingChannelRollup,
  type MarketingCurrencyTotals,
  type MarketingOption,
  type MarketingSpendRecord,
  type MarketingTab,
  type MarketingTaskRow,
  type MarketingTaskStatus,
  type MarketingTaskType,
  type MarketingWorkspaceView,
} from './types';

function likePattern(query: string) {
  return `%${query.replace(/[\\%_]/g, '\\$&')}%`;
}

function parseEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  label: string,
): T {
  if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  throw new InputError(`Choose a valid ${label}.`);
}

function parseTab(value: unknown): MarketingTab {
  if (typeof value === 'string' && (MARKETING_TABS as readonly string[]).includes(value)) {
    return value as MarketingTab;
  }
  return 'campaigns';
}

function parseCode(value: unknown, label: string): string {
  const raw = field(value, label, 40);
  const normalized = normalizeCampaignCode(raw);
  if (!CAMPAIGN_CODE_PATTERN.test(normalized)) {
    throw new InputError(`Enter a valid ${label} (2–40 chars: A-Z, 0-9, ., _, -).`);
  }
  return normalized;
}

function parseOptionalCode(value: unknown, label: string): string | null {
  const raw = optionalText(value, label, 40);
  if (raw === null) return null;
  const normalized = normalizeCampaignCode(raw);
  if (!CAMPAIGN_CODE_PATTERN.test(normalized)) {
    throw new InputError(`Enter a valid ${label} (2–40 chars: A-Z, 0-9, ., _, -).`);
  }
  return normalized;
}

function parseOptionalBudget(value: unknown): string | null {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!text) return null;
  const parsed = parseMoney(text);
  if (!parsed.ok) throw new InputError(`Budget ${parsed.reason}.`);
  if (parsed.cents < BigInt(0)) throw new InputError('Budget cannot be negative.');
  return centsToDecimal(parsed.cents);
}

function parsePositiveAmount(value: unknown, label: string): string {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  const parsed = parseMoney(text);
  if (!parsed.ok) throw new InputError(`${label} ${parsed.reason}.`);
  if (parsed.cents <= BigInt(0)) throw new InputError(`${label} must be greater than zero.`);
  return centsToDecimal(parsed.cents);
}

function parseOptionalId(value: unknown, label: string): number | null {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  return positiveId(value, label);
}

async function assertActiveEmployee(tx: Tx, userId: number, label = 'employee') {
  const [row] = await tx.query(
    tx.raw.sql`
      SELECT u.id
      FROM "User" u JOIN "Employee" e ON e."userId" = u.id
      WHERE u.id = ${userId}::int4 AND u.approved AND e.active
    `
      .returnsRow({ id: 'pg/int4@1' })
      .build(),
  );
  if (!row) throw new InputError(`Choose an active approved employee for ${label}.`);
}

async function employeeOptions(tx: Pick<Tx, 'query' | 'raw'>): Promise<MarketingOption[]> {
  return tx.query(
    tx.raw.sql`
      SELECT u.id, COALESCE(u.name, u.email) AS label
      FROM "User" u JOIN "Employee" e ON e."userId" = u.id
      WHERE u.approved AND e.active
      ORDER BY COALESCE(u.name, u.email) ASC
      LIMIT 200
    `
      .returnsRow({ id: 'pg/int4@1', label: 'pg/text@1' })
      .build(),
  );
}

async function candidateLeadOptions(tx: Pick<Tx, 'query' | 'raw'>): Promise<MarketingOption[]> {
  const rows = await tx.query(
    tx.raw.sql`
      SELECT id, "businessName", stage
      FROM "SalesLead"
      ORDER BY "campaignId" NULLS FIRST, "updatedAt" DESC, id DESC
      LIMIT 200
    `
      .returnsRow({ id: 'pg/int4@1', businessName: 'pg/text@1', stage: 'pg/text@1' })
      .build(),
  );
  return rows.map((r) => ({
    id: r.id,
    label: `SL-${String(r.id).padStart(5, '0')} · ${r.businessName} (${r.stage})`,
  }));
}

async function lockCampaign(tx: Tx, campaignId: number) {
  const [row] = await tx.query(
    tx.raw.sql`
      SELECT id, code, name, status, currency::text AS currency, "attributionModel",
        "utmSource", "utmMedium", version
      FROM "MarketingCampaign"
      WHERE id = ${campaignId}::int4
      FOR UPDATE
    `
      .returnsRow({
        id: 'pg/int4@1',
        code: 'pg/text@1',
        name: 'pg/text@1',
        status: 'pg/text@1',
        currency: 'pg/text@1',
        attributionModel: 'pg/text@1',
        utmSource: 'pg/text@1',
        utmMedium: 'pg/text@1',
        version: 'pg/int4@1',
      })
      .build(),
  );
  if (!row) throw new InputError('Campaign not found.');
  return { ...row, status: row.status as MarketingCampaignStatus };
}

async function loadCampaignRows(
  tx: Pick<Tx, 'query' | 'raw'>,
  filters: { status: string; channel: string; pattern: string; offset: number; limit: number },
): Promise<MarketingCampaignRow[]> {
  const rows = await tx.query(
    tx.raw.sql`
      WITH spend_agg AS (
        SELECT "campaignId", COALESCE(SUM(amount), 0)::numeric(18,2)::text AS spend
        FROM "MarketingCampaignSpend"
        WHERE "reversedAt" IS NULL
        GROUP BY "campaignId"
      ),
      lead_agg AS (
        SELECT l."campaignId",
          COUNT(*)::int AS lead_count,
          COUNT(*) FILTER (WHERE l.stage = 'won')::int AS won_count,
          COALESCE(SUM(l."estimatedValue") FILTER (WHERE l.stage NOT IN ('won', 'lost') AND l.currency = mc.currency), 0)::numeric(18,2)::text AS est_pipeline
        FROM "SalesLead" l
        JOIN "MarketingCampaign" mc ON mc.id = l."campaignId"
        GROUP BY l."campaignId"
      ),
      order_agg AS (
        SELECT l."campaignId",
          COALESCE(SUM(o.total) FILTER (WHERE o.status = 'confirmed' AND o.currency = mc.currency), 0)::numeric(18,2)::text AS order_rev
        FROM "SalesLead" l
        JOIN "MarketingCampaign" mc ON mc.id = l."campaignId"
        JOIN "SalesOrder" o ON o."leadId" = l.id
        GROUP BY l."campaignId"
      ),
      collected_agg AS (
        SELECT l."campaignId",
          COALESCE(SUM(a.amount) FILTER (
            WHERE a."reversedAt" IS NULL AND cl.status = 'verified' AND inv.status <> 'void' AND inv.currency = mc.currency
          ), 0)::numeric(18,2)::text AS collected_rev
        FROM "SalesLead" l
        JOIN "MarketingCampaign" mc ON mc.id = l."campaignId"
        JOIN "SalesOrder" o ON o."leadId" = l.id
        JOIN "FinanceInvoice" inv ON inv."orderId" = o.id
        JOIN "FinancePaymentClaim" cl ON cl."invoiceId" = inv.id
        JOIN "FinanceAllocation" a ON a."claimId" = cl.id
        GROUP BY l."campaignId"
      ),
      task_agg AS (
        SELECT "campaignId",
          COUNT(*) FILTER (WHERE status IN ('todo', 'in_progress', 'blocked'))::int AS open_tasks
        FROM "MarketingTask"
        GROUP BY "campaignId"
      )
      SELECT c.id, c.code, c.name, c.channel, c.status, c."attributionModel",
        c."referralCode", c."utmCampaign", c.currency::text AS currency,
        c.budget::text AS budget, c."startDate"::text AS "startDate", c."endDate"::text AS "endDate",
        COALESCE(u.name, u.email) AS "ownerName",
        COALESCE(la.lead_count, 0)::int AS "leadCount",
        COALESCE(la.won_count, 0)::int AS "wonCount",
        COALESCE(ta.open_tasks, 0)::int AS "openTaskCount",
        COALESCE(sa.spend, '0.00') AS spend,
        COALESCE(oa.order_rev, '0.00') AS "orderRevenue",
        COALESCE(ca.collected_rev, '0.00') AS "collectedRevenue",
        COALESCE(la.est_pipeline, '0.00') AS "estimatedPipeline"
      FROM "MarketingCampaign" c
      LEFT JOIN "User" u ON u.id = c."ownerId"
      LEFT JOIN spend_agg sa ON sa."campaignId" = c.id
      LEFT JOIN lead_agg la ON la."campaignId" = c.id
      LEFT JOIN order_agg oa ON oa."campaignId" = c.id
      LEFT JOIN collected_agg ca ON ca."campaignId" = c.id
      LEFT JOIN task_agg ta ON ta."campaignId" = c.id
      WHERE (${filters.status}::text = 'all' OR c.status = ${filters.status}::text)
        AND (${filters.channel}::text = 'all' OR c.channel = ${filters.channel}::text)
        AND (${filters.pattern}::text = '%%' OR c.code ILIKE ${filters.pattern} OR c.name ILIKE ${filters.pattern} OR COALESCE(c."referralCode", '') ILIKE ${filters.pattern})
      ORDER BY c."startDate" DESC, c.id DESC
      LIMIT ${filters.limit}::int4 OFFSET ${filters.offset}::int4
    `
      .returnsRow({
        id: 'pg/int4@1',
        code: 'pg/text@1',
        name: 'pg/text@1',
        channel: 'pg/text@1',
        status: 'pg/text@1',
        attributionModel: 'pg/text@1',
        referralCode: 'pg/text@1',
        utmCampaign: 'pg/text@1',
        currency: 'pg/text@1',
        budget: 'pg/text@1',
        startDate: 'pg/text@1',
        endDate: 'pg/text@1',
        ownerName: 'pg/text@1',
        leadCount: 'pg/int4@1',
        wonCount: 'pg/int4@1',
        openTaskCount: 'pg/int4@1',
        spend: 'pg/text@1',
        orderRevenue: 'pg/text@1',
        collectedRevenue: 'pg/text@1',
        estimatedPipeline: 'pg/text@1',
      })
      .build(),
  );

  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    channel: r.channel as MarketingChannel,
    status: r.status as MarketingCampaignStatus,
    attributionModel: r.attributionModel as MarketingAttributionModel,
    referralCode: r.referralCode,
    utmCampaign: r.utmCampaign,
    currency: r.currency,
    budget: r.budget,
    startDate: r.startDate,
    endDate: r.endDate,
    ownerName: r.ownerName,
    leadCount: r.leadCount,
    wonCount: r.wonCount,
    openTaskCount: r.openTaskCount,
    roi: computeCampaignRoiSummary({
      spend: r.spend,
      orderRevenue: r.orderRevenue,
      collectedRevenue: r.collectedRevenue,
      estimatedPipeline: r.estimatedPipeline,
      leadCount: r.leadCount,
      wonCount: r.wonCount,
    }),
  }));
}

async function loadTasks(
  tx: Pick<Tx, 'query' | 'raw'>,
  options: { campaignId?: number; limit: number },
): Promise<MarketingTaskRow[]> {
  const campaignId = options.campaignId ?? 0;
  const rows = await tx.query(
    tx.raw.sql`
      SELECT t.id, t."campaignId", c.code AS "campaignCode", c.name AS "campaignName",
        t.title, t."taskType", t.status, t."dueDate"::text AS "dueDate",
        t."assigneeId", COALESCE(a.name, a.email) AS "assigneeName",
        t.notes, t."completedAt", t.version
      FROM "MarketingTask" t
      JOIN "MarketingCampaign" c ON c.id = t."campaignId"
      LEFT JOIN "User" a ON a.id = t."assigneeId"
      WHERE (${campaignId}::int4 = 0 OR t."campaignId" = ${campaignId}::int4)
      ORDER BY CASE WHEN t.status IN ('todo','in_progress','blocked') THEN 0 ELSE 1 END ASC,
        t."dueDate" ASC NULLS LAST, t.id DESC
      LIMIT ${options.limit}::int4
    `
      .returnsRow({
        id: 'pg/int4@1',
        campaignId: 'pg/int4@1',
        campaignCode: 'pg/text@1',
        campaignName: 'pg/text@1',
        title: 'pg/text@1',
        taskType: 'pg/text@1',
        status: 'pg/text@1',
        dueDate: 'pg/text@1',
        assigneeId: 'pg/int4@1',
        assigneeName: 'pg/text@1',
        notes: 'pg/text@1',
        completedAt: 'pg/timestamptz-date@1',
        version: 'pg/int4@1',
      })
      .build(),
  );
  return rows.map((r) => ({
    ...r,
    taskType: r.taskType as MarketingTaskType,
    status: r.status as MarketingTaskStatus,
    completedAt: r.completedAt ? r.completedAt.toISOString() : null,
  }));
}

async function loadAttributedLeads(
  tx: Pick<Tx, 'query' | 'raw'>,
  options: { campaignId?: number; limit: number },
): Promise<MarketingAttributedLeadRow[]> {
  const campaignId = options.campaignId ?? 0;
  return tx.query(
    tx.raw.sql`
      SELECT l.id, l."businessName", l.stage, l.source,
        l."campaignId", c.code AS "campaignCode", l."utmSource", l."utmMedium", l."attributionNote",
        l."estimatedValue"::text AS "estimatedValue", l.currency::text AS currency,
        COALESCE((
          SELECT SUM(o.total)
          FROM "SalesOrder" o
          WHERE o."leadId" = l.id AND o.status = 'confirmed' AND o.currency = l.currency
        ), 0)::numeric(18,2)::text AS "confirmedOrderTotal",
        COALESCE((
          SELECT SUM(a.amount)
          FROM "SalesOrder" o
          JOIN "FinanceInvoice" inv ON inv."orderId" = o.id AND inv.status <> 'void'
          JOIN "FinancePaymentClaim" cl ON cl."invoiceId" = inv.id AND cl.status = 'verified'
          JOIN "FinanceAllocation" a ON a."claimId" = cl.id AND a."reversedAt" IS NULL
          WHERE o."leadId" = l.id AND inv.currency = l.currency
        ), 0)::numeric(18,2)::text AS "collectedTotal"
      FROM "SalesLead" l
      LEFT JOIN "MarketingCampaign" c ON c.id = l."campaignId"
      WHERE (${campaignId}::int4 = 0 AND l."campaignId" IS NOT NULL)
         OR (${campaignId}::int4 > 0 AND l."campaignId" = ${campaignId}::int4)
      ORDER BY l."updatedAt" DESC, l.id DESC
      LIMIT ${options.limit}::int4
    `
      .returnsRow({
        id: 'pg/int4@1',
        businessName: 'pg/text@1',
        stage: 'pg/text@1',
        source: 'pg/text@1',
        campaignId: 'pg/int4@1',
        campaignCode: 'pg/text@1',
        utmSource: 'pg/text@1',
        utmMedium: 'pg/text@1',
        attributionNote: 'pg/text@1',
        estimatedValue: 'pg/text@1',
        currency: 'pg/text@1',
        confirmedOrderTotal: 'pg/text@1',
        collectedTotal: 'pg/text@1',
      })
      .build(),
  );
}

export async function getMarketingWorkspace(
  token: string | undefined,
  filters: { tab?: unknown; status?: unknown; channel?: unknown; q?: unknown; page?: unknown } = {},
): Promise<MarketingWorkspaceView> {
  const tab = parseTab(filters.tab);
  const statusFilter: MarketingCampaignStatus | 'all' =
    typeof filters.status === 'string' &&
    (MARKETING_CAMPAIGN_STATUSES as readonly string[]).includes(filters.status)
      ? (filters.status as MarketingCampaignStatus)
      : 'all';
  const channelFilter: MarketingChannel | 'all' =
    typeof filters.channel === 'string' &&
    (MARKETING_CHANNELS as readonly string[]).includes(filters.channel)
      ? (filters.channel as MarketingChannel)
      : 'all';
  const searchQuery = typeof filters.q === 'string' ? filters.q.trim().slice(0, 80) : '';
  const pattern = searchQuery ? likePattern(searchQuery) : '%%';
  const pageNum = Number(filters.page);
  const requestedPage =
    Number.isSafeInteger(pageNum) && pageNum >= 1 ? Math.min(pageNum, MAX_MARKETING_PAGE) : 1;
  const today = colomboToday();

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'marketing.read');
    const canManage = actor.permissions.includes('marketing.manage');

    const [kpiCounts] = await tx.query(
      tx.raw.sql`
        SELECT
          (SELECT COUNT(*)::int FROM "MarketingCampaign" WHERE status = 'active') AS "activeCampaigns",
          (SELECT COUNT(*)::int FROM "MarketingCampaign" WHERE status = 'draft') AS "draftCampaigns",
          (SELECT COUNT(*)::int FROM "MarketingTask" WHERE status IN ('todo', 'in_progress', 'blocked')) AS "openTasks",
          (SELECT COUNT(*)::int FROM "SalesLead" WHERE "campaignId" IS NOT NULL) AS "attributedLeads",
          (SELECT COUNT(*)::int FROM "SalesLead" WHERE "campaignId" IS NOT NULL AND stage = 'won') AS "wonAttributedLeads"
      `
        .returnsRow({
          activeCampaigns: 'pg/int4@1',
          draftCampaigns: 'pg/int4@1',
          openTasks: 'pg/int4@1',
          attributedLeads: 'pg/int4@1',
          wonAttributedLeads: 'pg/int4@1',
        })
        .build(),
    );

    const [matchingRow] = await tx.query(
      tx.raw.sql`
        SELECT COUNT(*)::int AS cnt
        FROM "MarketingCampaign" c
        WHERE (${statusFilter}::text = 'all' OR c.status = ${statusFilter}::text)
          AND (${channelFilter}::text = 'all' OR c.channel = ${channelFilter}::text)
          AND (${pattern}::text = '%%' OR c.code ILIKE ${pattern} OR c.name ILIKE ${pattern} OR COALESCE(c."referralCode", '') ILIKE ${pattern})
      `
        .returnsRow({ cnt: 'pg/int4@1' })
        .build(),
    );

    const pageCount = Math.max(1, Math.ceil(matchingRow.cnt / MARKETING_PAGE_SIZE));
    const page = Math.min(requestedPage, pageCount);
    const offset = (page - 1) * MARKETING_PAGE_SIZE;

    const campaigns = await loadCampaignRows(tx, {
      status: statusFilter,
      channel: channelFilter,
      pattern,
      offset,
      limit: MARKETING_PAGE_SIZE,
    });

    const currencyRows = await tx.query(
      tx.raw.sql`
        WITH currencies AS (
          SELECT DISTINCT currency::text AS currency FROM "MarketingCampaign"
        ),
        spend_cur AS (
          SELECT currency::text AS currency, COALESCE(SUM(amount), 0)::numeric(18,2)::text AS spend
          FROM "MarketingCampaignSpend"
          WHERE "reversedAt" IS NULL
          GROUP BY currency
        ),
        est_cur AS (
          SELECT l.currency::text AS currency,
            COALESCE(SUM(l."estimatedValue"), 0)::numeric(18,2)::text AS est
          FROM "SalesLead" l
          WHERE l."campaignId" IS NOT NULL AND l.stage NOT IN ('won', 'lost')
          GROUP BY l.currency
        ),
        ord_cur AS (
          SELECT o.currency::text AS currency,
            COALESCE(SUM(o.total), 0)::numeric(18,2)::text AS rev
          FROM "SalesLead" l
          JOIN "SalesOrder" o ON o."leadId" = l.id AND o.status = 'confirmed'
          WHERE l."campaignId" IS NOT NULL
          GROUP BY o.currency
        ),
        col_cur AS (
          SELECT inv.currency::text AS currency,
            COALESCE(SUM(a.amount), 0)::numeric(18,2)::text AS col
          FROM "SalesLead" l
          JOIN "SalesOrder" o ON o."leadId" = l.id
          JOIN "FinanceInvoice" inv ON inv."orderId" = o.id AND inv.status <> 'void'
          JOIN "FinancePaymentClaim" cl ON cl."invoiceId" = inv.id AND cl.status = 'verified'
          JOIN "FinanceAllocation" a ON a."claimId" = cl.id AND a."reversedAt" IS NULL
          WHERE l."campaignId" IS NOT NULL
          GROUP BY inv.currency
        )
        SELECT cur.currency,
          COALESCE(s.spend, '0.00') AS spend,
          COALESCE(o.rev, '0.00') AS "orderRevenue",
          COALESCE(col.col, '0.00') AS "collectedRevenue",
          COALESCE(e.est, '0.00') AS "estimatedPipeline"
        FROM currencies cur
        LEFT JOIN spend_cur s ON s.currency = cur.currency
        LEFT JOIN ord_cur o ON o.currency = cur.currency
        LEFT JOIN col_cur col ON col.currency = cur.currency
        LEFT JOIN est_cur e ON e.currency = cur.currency
        ORDER BY cur.currency ASC
      `
        .returnsRow({
          currency: 'pg/text@1',
          spend: 'pg/text@1',
          orderRevenue: 'pg/text@1',
          collectedRevenue: 'pg/text@1',
          estimatedPipeline: 'pg/text@1',
        })
        .build(),
    );
    const totalsByCurrency: MarketingCurrencyTotals[] = currencyRows;

    const rollupRows = await tx.query(
      tx.raw.sql`
        WITH camp_spend AS (
          SELECT "campaignId", COALESCE(SUM(amount), 0)::numeric(18,2) AS spend
          FROM "MarketingCampaignSpend" WHERE "reversedAt" IS NULL GROUP BY "campaignId"
        ),
        camp_leads AS (
          SELECT l."campaignId",
            COUNT(*)::int AS lead_count,
            COUNT(*) FILTER (WHERE l.stage = 'won')::int AS won_count,
            COALESCE(SUM(l."estimatedValue") FILTER (WHERE l.stage NOT IN ('won','lost') AND l.currency = mc.currency), 0)::numeric(18,2) AS est
          FROM "SalesLead" l
          JOIN "MarketingCampaign" mc ON mc.id = l."campaignId"
          GROUP BY l."campaignId"
        ),
        camp_orders AS (
          SELECT l."campaignId",
            COALESCE(SUM(o.total) FILTER (WHERE o.status = 'confirmed' AND o.currency = mc.currency), 0)::numeric(18,2) AS rev
          FROM "SalesLead" l
          JOIN "MarketingCampaign" mc ON mc.id = l."campaignId"
          JOIN "SalesOrder" o ON o."leadId" = l.id
          GROUP BY l."campaignId"
        ),
        camp_col AS (
          SELECT l."campaignId",
            COALESCE(SUM(a.amount) FILTER (
              WHERE a."reversedAt" IS NULL AND cl.status = 'verified' AND inv.status <> 'void' AND inv.currency = mc.currency
            ), 0)::numeric(18,2) AS col
          FROM "SalesLead" l
          JOIN "MarketingCampaign" mc ON mc.id = l."campaignId"
          JOIN "SalesOrder" o ON o."leadId" = l.id
          JOIN "FinanceInvoice" inv ON inv."orderId" = o.id
          JOIN "FinancePaymentClaim" cl ON cl."invoiceId" = inv.id
          JOIN "FinanceAllocation" a ON a."claimId" = cl.id
          GROUP BY l."campaignId"
        )
        SELECT c.channel, c.currency::text AS currency,
          COUNT(*)::int AS "campaignCount",
          COALESCE(SUM(cl.lead_count), 0)::int AS "leadCount",
          COALESCE(SUM(cl.won_count), 0)::int AS "wonCount",
          COALESCE(SUM(cs.spend), 0)::numeric(18,2)::text AS spend,
          COALESCE(SUM(co.rev), 0)::numeric(18,2)::text AS "orderRevenue",
          COALESCE(SUM(cc.col), 0)::numeric(18,2)::text AS "collectedRevenue",
          COALESCE(SUM(cl.est), 0)::numeric(18,2)::text AS "estimatedPipeline"
        FROM "MarketingCampaign" c
        LEFT JOIN camp_spend cs ON cs."campaignId" = c.id
        LEFT JOIN camp_leads cl ON cl."campaignId" = c.id
        LEFT JOIN camp_orders co ON co."campaignId" = c.id
        LEFT JOIN camp_col cc ON cc."campaignId" = c.id
        GROUP BY c.channel, c.currency
        ORDER BY c.channel ASC, c.currency ASC
      `
        .returnsRow({
          channel: 'pg/text@1',
          currency: 'pg/text@1',
          campaignCount: 'pg/int4@1',
          leadCount: 'pg/int4@1',
          wonCount: 'pg/int4@1',
          spend: 'pg/text@1',
          orderRevenue: 'pg/text@1',
          collectedRevenue: 'pg/text@1',
          estimatedPipeline: 'pg/text@1',
        })
        .build(),
    );
    const channelRollups: MarketingChannelRollup[] = rollupRows.map((r) => ({
      ...r,
      channel: r.channel as MarketingChannel,
    }));

    const tasks = tab === 'tasks' ? await loadTasks(tx, { limit: 100 }) : [];
    const attributedLeads = tab === 'attribution' ? await loadAttributedLeads(tx, { limit: 100 }) : [];

    const activeCampaignRows = canManage
      ? await tx.query(
          tx.raw.sql`
            SELECT id, code, name, channel, status
            FROM "MarketingCampaign"
            WHERE status <> 'cancelled'
            ORDER BY id DESC
            LIMIT 100
          `
            .returnsRow({
              id: 'pg/int4@1',
              code: 'pg/text@1',
              name: 'pg/text@1',
              channel: 'pg/text@1',
              status: 'pg/text@1',
            })
            .build(),
        )
      : [];

    return {
      actorPermissions: actor.permissions,
      today,
      tab,
      statusFilter,
      channelFilter,
      searchQuery,
      page,
      pageCount,
      totalMatching: matchingRow.cnt,
      counts: kpiCounts,
      totalsByCurrency,
      campaigns,
      tasks,
      attributedLeads,
      channelRollups,
      owners: canManage ? await employeeOptions(tx) : [],
      activeCampaignOptions: activeCampaignRows.map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        channel: c.channel as MarketingChannel,
        status: c.status as MarketingCampaignStatus,
      })),
      candidateLeads: canManage ? await candidateLeadOptions(tx) : [],
    };
  });
}

export async function getCampaignDetail(
  token: string | undefined,
  campaignIdInput: unknown,
): Promise<MarketingCampaignDetailView> {
  const campaignId = positiveId(campaignIdInput, 'campaign');
  const today = colomboToday();
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'marketing.read');
    const canManage = actor.permissions.includes('marketing.manage');

    const [row] = await tx.query(
      tx.raw.sql`
        SELECT c.id, c.code, c.name, c.channel, c.status, c."attributionModel",
          c."utmSource", c."utmMedium", c."utmCampaign", c."referralCode",
          c.budget::text AS budget, c.currency::text AS currency,
          c."startDate"::text AS "startDate", c."endDate"::text AS "endDate",
          c.notes, c."ownerId", COALESCE(o.name, o.email) AS "ownerName",
          COALESCE(cr.name, cr.email) AS "createdByName",
          c."createdAt", c."updatedAt", c.version
        FROM "MarketingCampaign" c
        LEFT JOIN "User" o ON o.id = c."ownerId"
        LEFT JOIN "User" cr ON cr.id = c."createdById"
        WHERE c.id = ${campaignId}::int4
      `
        .returnsRow({
          id: 'pg/int4@1',
          code: 'pg/text@1',
          name: 'pg/text@1',
          channel: 'pg/text@1',
          status: 'pg/text@1',
          attributionModel: 'pg/text@1',
          utmSource: 'pg/text@1',
          utmMedium: 'pg/text@1',
          utmCampaign: 'pg/text@1',
          referralCode: 'pg/text@1',
          budget: 'pg/text@1',
          currency: 'pg/text@1',
          startDate: 'pg/text@1',
          endDate: 'pg/text@1',
          notes: 'pg/text@1',
          ownerId: 'pg/int4@1',
          ownerName: 'pg/text@1',
          createdByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
          updatedAt: 'pg/timestamptz-date@1',
          version: 'pg/int4@1',
        })
        .build(),
    );
    if (!row) throw new InputError('Campaign not found.');

    const [agg] = await tx.query(
      tx.raw.sql`
        SELECT
          (SELECT COALESCE(SUM(amount), 0)::numeric(18,2)::text FROM "MarketingCampaignSpend"
           WHERE "campaignId" = ${campaignId}::int4 AND "reversedAt" IS NULL) AS spend,
          (SELECT COUNT(*)::int FROM "SalesLead" WHERE "campaignId" = ${campaignId}::int4) AS "leadCount",
          (SELECT COUNT(*)::int FROM "SalesLead" WHERE "campaignId" = ${campaignId}::int4 AND stage = 'won') AS "wonCount",
          (SELECT COALESCE(SUM("estimatedValue"), 0)::numeric(18,2)::text FROM "SalesLead"
           WHERE "campaignId" = ${campaignId}::int4 AND stage NOT IN ('won','lost') AND currency = ${row.currency}::char(3)) AS "estimatedPipeline",
          (SELECT COALESCE(SUM(o.total), 0)::numeric(18,2)::text FROM "SalesLead" l
           JOIN "SalesOrder" o ON o."leadId" = l.id AND o.status = 'confirmed' AND o.currency = ${row.currency}::char(3)
           WHERE l."campaignId" = ${campaignId}::int4) AS "orderRevenue",
          (SELECT COALESCE(SUM(a.amount), 0)::numeric(18,2)::text FROM "SalesLead" l
           JOIN "SalesOrder" o ON o."leadId" = l.id
           JOIN "FinanceInvoice" inv ON inv."orderId" = o.id AND inv.status <> 'void' AND inv.currency = ${row.currency}::char(3)
           JOIN "FinancePaymentClaim" cl ON cl."invoiceId" = inv.id AND cl.status = 'verified'
           JOIN "FinanceAllocation" a ON a."claimId" = cl.id AND a."reversedAt" IS NULL
           WHERE l."campaignId" = ${campaignId}::int4) AS "collectedRevenue",
          (SELECT COUNT(*)::int FROM "SalesLead" l
           JOIN "SalesOrder" o ON o."leadId" = l.id AND o.status = 'confirmed' AND o.currency <> ${row.currency}::char(3)
           WHERE l."campaignId" = ${campaignId}::int4) AS "foreignOrderCount"
      `
        .returnsRow({
          spend: 'pg/text@1',
          leadCount: 'pg/int4@1',
          wonCount: 'pg/int4@1',
          estimatedPipeline: 'pg/text@1',
          orderRevenue: 'pg/text@1',
          collectedRevenue: 'pg/text@1',
          foreignOrderCount: 'pg/int4@1',
        })
        .build(),
    );

    const spendRows = await tx.query(
      tx.raw.sql`
        SELECT s.id, s."campaignId", s."spendDate"::text AS "spendDate", s.amount::text AS amount,
          s.currency::text AS currency, s.vendor, s.reference, s.note,
          COALESCE(rec.name, rec.email) AS "recordedByName", s."createdAt",
          s."reversedAt", COALESCE(rev.name, rev.email) AS "reversedByName", s."reverseReason"
        FROM "MarketingCampaignSpend" s
        LEFT JOIN "User" rec ON rec.id = s."recordedById"
        LEFT JOIN "User" rev ON rev.id = s."reversedById"
        WHERE s."campaignId" = ${campaignId}::int4
        ORDER BY s."spendDate" DESC, s.id DESC
        LIMIT 200
      `
        .returnsRow({
          id: 'pg/int4@1',
          campaignId: 'pg/int4@1',
          spendDate: 'pg/text@1',
          amount: 'pg/text@1',
          currency: 'pg/text@1',
          vendor: 'pg/text@1',
          reference: 'pg/text@1',
          note: 'pg/text@1',
          recordedByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
          reversedAt: 'pg/timestamptz-date@1',
          reversedByName: 'pg/text@1',
          reverseReason: 'pg/text@1',
        })
        .build(),
    );
    const spends: MarketingSpendRecord[] = spendRows.map((s) => ({
      ...s,
      createdAt: s.createdAt.toISOString(),
      reversedAt: s.reversedAt ? s.reversedAt.toISOString() : null,
    }));

    const campaign: MarketingCampaignDetail = {
      ...row,
      channel: row.channel as MarketingChannel,
      status: row.status as MarketingCampaignStatus,
      attributionModel: row.attributionModel as MarketingAttributionModel,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };

    return {
      actorPermissions: actor.permissions,
      today,
      campaign,
      roi: computeCampaignRoiSummary({
        spend: agg.spend,
        orderRevenue: agg.orderRevenue,
        collectedRevenue: agg.collectedRevenue,
        estimatedPipeline: agg.estimatedPipeline,
        leadCount: agg.leadCount,
        wonCount: agg.wonCount,
      }),
      foreignCurrencyOrdersNote:
        agg.foreignOrderCount > 0
          ? `${agg.foreignOrderCount} confirmed order(s) in another currency were excluded from ${row.currency} ROI totals.`
          : null,
      spends,
      tasks: await loadTasks(tx, { campaignId, limit: 100 }),
      leads: await loadAttributedLeads(tx, { campaignId, limit: 100 }),
      owners: canManage ? await employeeOptions(tx) : [],
      candidateLeads: canManage ? await candidateLeadOptions(tx) : [],
    };
  });
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

export interface CampaignInput {
  code?: unknown;
  name: unknown;
  channel: unknown;
  attributionModel: unknown;
  utmSource?: unknown;
  utmMedium?: unknown;
  utmCampaign?: unknown;
  referralCode?: unknown;
  budget?: unknown;
  currency?: unknown;
  startDate: unknown;
  endDate?: unknown;
  ownerId?: unknown;
  notes?: unknown;
}

export async function createCampaign(
  token: string | undefined,
  input: CampaignInput,
): Promise<{ id: number; code: string }> {
  const code = parseCode(input.code, 'campaign code');
  const name = field(input.name, 'campaign name', 120);
  const channel = parseEnum(input.channel, MARKETING_CHANNELS, 'channel');
  const attributionModel = parseEnum(
    input.attributionModel,
    MARKETING_ATTRIBUTION_MODELS,
    'attribution model',
  );
  const utmSource = optionalText(input.utmSource, 'UTM source', 80);
  const utmMedium = optionalText(input.utmMedium, 'UTM medium', 80);
  const utmCampaign = optionalText(input.utmCampaign, 'UTM campaign', 80);
  const referralCode = parseOptionalCode(input.referralCode, 'referral/QR code');
  const budget = parseOptionalBudget(input.budget);
  const currency = normalizeCurrency(input.currency ?? DEFAULT_CURRENCY);
  if (!isCurrencyCode(currency)) throw new InputError('Use a 3-letter ISO currency code.');
  const startDate = calendarDate(input.startDate, 'start date');
  const endText = typeof input.endDate === 'string' ? input.endDate.trim() : '';
  const endDate = endText ? calendarDate(endText, 'end date') : null;
  if (endDate && endDate < startDate) {
    throw new InputError('End date cannot be earlier than start date.');
  }
  const ownerId = parseOptionalId(input.ownerId, 'owner');
  const notes = optionalParagraph(input.notes, 'notes', 1000);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'marketing.manage');
    if (ownerId !== null) await assertActiveEmployee(tx, ownerId, 'campaign owner');
    try {
      const [created] = await tx.query(
        tx.raw.sql`
          INSERT INTO "MarketingCampaign" (
            code, name, channel, "attributionModel", "utmSource", "utmMedium", "utmCampaign",
            "referralCode", budget, currency, "startDate", "endDate", notes, "ownerId", "createdById"
          )
          VALUES (
            ${code}, ${name}, ${channel}, ${attributionModel},
            NULLIF(${utmSource ?? ''}, ''), NULLIF(${utmMedium ?? ''}, ''), NULLIF(${utmCampaign ?? ''}, ''),
            NULLIF(${referralCode ?? ''}, ''), NULLIF(${budget ?? ''}, '')::numeric(18,2), ${currency}::char(3),
            ${startDate}::date, NULLIF(${endDate ?? ''}, '')::date, NULLIF(${notes ?? ''}, ''),
            NULLIF(${ownerId ?? 0}::int4, 0), ${actor.id}::int4
          )
          RETURNING id
        `
          .returnsRow({ id: 'pg/int4@1' })
          .build(),
      );
      await audit(
        tx,
        actor.id,
        'marketing.campaign_created',
        `marketing_campaign:${created.id}`,
        `Created campaign ${code} (${channel})`,
      );
      return { id: created.id, code };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new InputError('A campaign with that code or referral/QR code already exists.');
      }
      throw error;
    }
  });
}

export async function updateCampaign(
  token: string | undefined,
  input: Omit<CampaignInput, 'code' | 'currency'> & { campaignId: unknown; expectedVersion: unknown },
) {
  const campaignId = positiveId(input.campaignId, 'campaign');
  const version = expectedVersion(input.expectedVersion);
  const name = field(input.name, 'campaign name', 120);
  const channel = parseEnum(input.channel, MARKETING_CHANNELS, 'channel');
  const attributionModel = parseEnum(
    input.attributionModel,
    MARKETING_ATTRIBUTION_MODELS,
    'attribution model',
  );
  const utmSource = optionalText(input.utmSource, 'UTM source', 80);
  const utmMedium = optionalText(input.utmMedium, 'UTM medium', 80);
  const utmCampaign = optionalText(input.utmCampaign, 'UTM campaign', 80);
  const referralCode = parseOptionalCode(input.referralCode, 'referral/QR code');
  const budget = parseOptionalBudget(input.budget);
  const startDate = calendarDate(input.startDate, 'start date');
  const endText = typeof input.endDate === 'string' ? input.endDate.trim() : '';
  const endDate = endText ? calendarDate(endText, 'end date') : null;
  if (endDate && endDate < startDate) {
    throw new InputError('End date cannot be earlier than start date.');
  }
  const ownerId = parseOptionalId(input.ownerId, 'owner');
  const notes = optionalParagraph(input.notes, 'notes', 1000);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'marketing.manage');
    const campaign = await lockCampaign(tx, campaignId);
    if (campaign.version !== version) {
      throw new InputError('This campaign was updated by someone else. Reload and try again.');
    }
    if (campaign.status === 'completed' || campaign.status === 'cancelled') {
      throw new InputError(`A ${campaign.status} campaign cannot be edited.`);
    }
    if (ownerId !== null) await assertActiveEmployee(tx, ownerId, 'campaign owner');
    try {
      await tx.execute(
        tx.raw.sql`
          UPDATE "MarketingCampaign"
          SET name = ${name}, channel = ${channel}, "attributionModel" = ${attributionModel},
            "utmSource" = NULLIF(${utmSource ?? ''}, ''), "utmMedium" = NULLIF(${utmMedium ?? ''}, ''),
            "utmCampaign" = NULLIF(${utmCampaign ?? ''}, ''), "referralCode" = NULLIF(${referralCode ?? ''}, ''),
            budget = NULLIF(${budget ?? ''}, '')::numeric(18,2), "startDate" = ${startDate}::date,
            "endDate" = NULLIF(${endDate ?? ''}, '')::date, notes = NULLIF(${notes ?? ''}, ''),
            "ownerId" = NULLIF(${ownerId ?? 0}::int4, 0), "updatedAt" = now(), version = version + 1
          WHERE id = ${campaignId}::int4
        `
          .affectedCount()
          .build(),
      );
      await audit(
        tx,
        actor.id,
        'marketing.campaign_updated',
        `marketing_campaign:${campaignId}`,
        `Updated campaign ${campaign.code}`,
      );
      return { id: campaignId };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new InputError('That referral/QR code is already assigned to another campaign.');
      }
      throw error;
    }
  });
}

export async function transitionCampaign(
  token: string | undefined,
  input: { campaignId: unknown; status: unknown; expectedVersion: unknown; note?: unknown },
) {
  const campaignId = positiveId(input.campaignId, 'campaign');
  const nextStatus = parseEnum(input.status, MARKETING_CAMPAIGN_STATUSES, 'campaign status');
  const version = expectedVersion(input.expectedVersion);
  const note =
    nextStatus === 'cancelled'
      ? requiredNote(input.note, 'reason for cancelling this campaign')
      : optionalText(input.note, 'note', 400);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'marketing.manage');
    const campaign = await lockCampaign(tx, campaignId);
    if (campaign.version !== version) {
      throw new InputError('This campaign was updated by someone else. Reload and try again.');
    }
    if (!MARKETING_CAMPAIGN_TRANSITIONS[campaign.status].includes(nextStatus)) {
      throw new InputError(`A ${campaign.status} campaign cannot move to ${nextStatus}.`);
    }
    await tx.execute(
      tx.raw.sql`
        UPDATE "MarketingCampaign"
        SET status = ${nextStatus}, "updatedAt" = now(), version = version + 1
        WHERE id = ${campaignId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'marketing.campaign_status_changed',
      `marketing_campaign:${campaignId}`,
      `Moved campaign ${campaign.code} from ${campaign.status} to ${nextStatus}${note ? `: ${note}` : ''}`,
    );
    return { id: campaignId, status: nextStatus };
  });
}

export async function recordCampaignSpend(
  token: string | undefined,
  input: {
    campaignId: unknown;
    spendDate: unknown;
    amount: unknown;
    currency?: unknown;
    vendor: unknown;
    reference?: unknown;
    note?: unknown;
  },
) {
  const campaignId = positiveId(input.campaignId, 'campaign');
  const spendDate = calendarDate(input.spendDate, 'spend date');
  const amount = parsePositiveAmount(input.amount, 'Spend amount');
  const currency = normalizeCurrency(input.currency ?? DEFAULT_CURRENCY);
  if (!isCurrencyCode(currency)) throw new InputError('Use a 3-letter ISO currency code.');
  const vendor = field(input.vendor, 'vendor or channel platform', 120);
  const reference = optionalText(input.reference, 'reference', 80);
  const note = optionalParagraph(input.note, 'note', 400);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'marketing.manage');
    const campaign = await lockCampaign(tx, campaignId);
    if (campaign.status === 'cancelled') {
      throw new InputError('Cannot record spend on a cancelled campaign.');
    }
    if (currency !== campaign.currency) {
      throw new InputError(`Campaign spend must use the campaign currency (${campaign.currency}).`);
    }
    const [created] = await tx.query(
      tx.raw.sql`
        INSERT INTO "MarketingCampaignSpend" (
          "campaignId", "spendDate", amount, currency, vendor, reference, note, "recordedById"
        )
        VALUES (
          ${campaignId}::int4, ${spendDate}::date, ${amount}::numeric(18,2), ${currency}::char(3),
          ${vendor}, NULLIF(${reference ?? ''}, ''), NULLIF(${note ?? ''}, ''), ${actor.id}::int4
        )
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'marketing.spend_recorded',
      `marketing_spend:${created.id}`,
      `Recorded ${marketingSpendNumber(created.id)} (${amount} ${currency}) on campaign ${campaign.code}`,
    );
    return { id: created.id };
  });
}

export async function reverseCampaignSpend(
  token: string | undefined,
  input: { spendId: unknown; reason: unknown },
) {
  const spendId = positiveId(input.spendId, 'spend entry');
  const reason = requiredNote(input.reason, 'reason for reversing this spend entry');

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'marketing.manage');
    const [spend] = await tx.query(
      tx.raw.sql`
        SELECT s.id, s."campaignId", s."reversedAt", c.code
        FROM "MarketingCampaignSpend" s
        JOIN "MarketingCampaign" c ON c.id = s."campaignId"
        WHERE s.id = ${spendId}::int4
        FOR UPDATE OF s
      `
        .returnsRow({
          id: 'pg/int4@1',
          campaignId: 'pg/int4@1',
          reversedAt: 'pg/timestamptz-date@1',
          code: 'pg/text@1',
        })
        .build(),
    );
    if (!spend) throw new InputError('Spend entry not found.');
    if (spend.reversedAt) throw new InputError('This spend entry is already reversed.');

    await tx.execute(
      tx.raw.sql`
        UPDATE "MarketingCampaignSpend"
        SET "reversedAt" = now(), "reversedById" = ${actor.id}::int4, "reverseReason" = ${reason}
        WHERE id = ${spendId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'marketing.spend_reversed',
      `marketing_spend:${spendId}`,
      `Reversed ${marketingSpendNumber(spendId)} on campaign ${spend.code}: ${reason}`,
    );
    return { id: spendId };
  });
}

export async function createMarketingTask(
  token: string | undefined,
  input: {
    campaignId: unknown;
    title: unknown;
    taskType: unknown;
    dueDate?: unknown;
    assigneeId?: unknown;
    notes?: unknown;
  },
) {
  const campaignId = positiveId(input.campaignId, 'campaign');
  const title = field(input.title, 'task title', 160);
  const taskType = parseEnum(input.taskType, MARKETING_TASK_TYPES, 'task type');
  const dueText = typeof input.dueDate === 'string' ? input.dueDate.trim() : '';
  const dueDate = dueText ? calendarDate(dueText, 'due date') : null;
  const assigneeId = parseOptionalId(input.assigneeId, 'assignee');
  const notes = optionalParagraph(input.notes, 'notes', 1000);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'marketing.manage');
    const campaign = await lockCampaign(tx, campaignId);
    if (campaign.status === 'cancelled') {
      throw new InputError('Cannot add tasks to a cancelled campaign.');
    }
    if (assigneeId !== null) await assertActiveEmployee(tx, assigneeId, 'assignee');

    const [created] = await tx.query(
      tx.raw.sql`
        INSERT INTO "MarketingTask" (
          "campaignId", title, "taskType", "dueDate", "assigneeId", notes, "createdById"
        )
        VALUES (
          ${campaignId}::int4, ${title}, ${taskType}, NULLIF(${dueDate ?? ''}, '')::date,
          NULLIF(${assigneeId ?? 0}::int4, 0), NULLIF(${notes ?? ''}, ''), ${actor.id}::int4
        )
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'marketing.task_created',
      `marketing_task:${created.id}`,
      `Created ${marketingTaskNumber(created.id)} on campaign ${campaign.code}`,
    );
    return { id: created.id };
  });
}

export async function updateMarketingTaskStatus(
  token: string | undefined,
  input: { taskId: unknown; status: unknown; expectedVersion: unknown; notes?: unknown },
) {
  const taskId = positiveId(input.taskId, 'task');
  const nextStatus = parseEnum(input.status, MARKETING_TASK_STATUSES, 'task status');
  const version = expectedVersion(input.expectedVersion);
  const note = optionalParagraph(input.notes, 'notes', 1000);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'marketing.manage');
    const [task] = await tx.query(
      tx.raw.sql`
        SELECT id, "campaignId", status, version
        FROM "MarketingTask"
        WHERE id = ${taskId}::int4
        FOR UPDATE
      `
        .returnsRow({
          id: 'pg/int4@1',
          campaignId: 'pg/int4@1',
          status: 'pg/text@1',
          version: 'pg/int4@1',
        })
        .build(),
    );
    if (!task) throw new InputError('Marketing task not found.');
    if (task.version !== version) {
      throw new InputError('This task was modified by someone else. Reload and try again.');
    }
    if (task.status === nextStatus) {
      throw new InputError(`Task is already ${nextStatus.replaceAll('_', ' ')}.`);
    }

    if (nextStatus === 'done') {
      await tx.execute(
        tx.raw.sql`
          UPDATE "MarketingTask"
          SET status = ${nextStatus}, "completedAt" = now(), "completedById" = ${actor.id}::int4,
            notes = COALESCE(NULLIF(${note ?? ''}, ''), notes), "updatedAt" = now(), version = version + 1
          WHERE id = ${taskId}::int4
        `
          .affectedCount()
          .build(),
      );
    } else {
      await tx.execute(
        tx.raw.sql`
          UPDATE "MarketingTask"
          SET status = ${nextStatus}, "completedAt" = NULL, "completedById" = NULL,
            notes = COALESCE(NULLIF(${note ?? ''}, ''), notes), "updatedAt" = now(), version = version + 1
          WHERE id = ${taskId}::int4
        `
          .affectedCount()
          .build(),
      );
    }
    await audit(
      tx,
      actor.id,
      'marketing.task_updated',
      `marketing_task:${taskId}`,
      `Moved ${marketingTaskNumber(taskId)} from ${task.status} to ${nextStatus}`,
    );
    return { id: taskId, status: nextStatus };
  });
}

export async function attributeLeadToCampaign(
  token: string | undefined,
  input: {
    leadId: unknown;
    campaignId?: unknown;
    utmSource?: unknown;
    utmMedium?: unknown;
    attributionNote?: unknown;
  },
) {
  const leadId = positiveId(input.leadId, 'lead');
  const campaignId = parseOptionalId(input.campaignId, 'campaign');
  const utmSource = optionalText(input.utmSource, 'UTM source', 80);
  const utmMedium = optionalText(input.utmMedium, 'UTM medium', 80);
  const explicitNote = optionalText(input.attributionNote, 'attribution note', 240);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'marketing.manage');
    // Consistent lock order: MarketingCampaign -> SalesLead.
    const campaign = campaignId !== null ? await lockCampaign(tx, campaignId) : null;
    if (campaign && campaign.status === 'cancelled') {
      throw new InputError('Cannot attribute leads to a cancelled campaign.');
    }
    const lead = await lockLead(tx, leadId);

    const finalUtmSource = utmSource ?? campaign?.utmSource ?? null;
    const finalUtmMedium = utmMedium ?? campaign?.utmMedium ?? null;
    const finalNote =
      explicitNote ??
      (campaign
        ? `Attributed to ${campaign.code} (${campaign.attributionModel.replaceAll('_', ' ')})`
        : 'Cleared explicit campaign attribution');

    if (campaign === null && explicitNote === null) {
      throw new InputError('Provide a reason when clearing campaign attribution.');
    }

    await tx.execute(
      tx.raw.sql`
        UPDATE "SalesLead"
        SET "campaignId" = NULLIF(${campaignId ?? 0}::int4, 0),
          "utmSource" = NULLIF(${finalUtmSource ?? ''}, ''),
          "utmMedium" = NULLIF(${finalUtmMedium ?? ''}, ''),
          "attributionNote" = ${finalNote},
          "updatedAt" = now(),
          version = version + 1
        WHERE id = ${lead.id}::int4
      `
        .affectedCount()
        .build(),
    );

    await addLeadEvent(tx, {
      leadId: lead.id,
      kind: 'campaign_attributed',
      note: finalNote,
      actorId: actor.id,
    });

    await audit(
      tx,
      actor.id,
      'marketing.lead_attributed',
      `sales_lead:${lead.id}`,
      campaign
        ? `Attributed SL-${String(lead.id).padStart(5, '0')} to campaign ${campaign.code}`
        : `Cleared campaign attribution on SL-${String(lead.id).padStart(5, '0')}`,
    );
    return { leadId: lead.id, campaignId };
  });
}
