import 'server-only';
import { colomboToday } from '@/lib/format';
import { centsToDecimal, DEFAULT_CURRENCY, isCurrencyCode, normalizeCurrency, parseMoney } from '@/lib/money';
import { AccessError, field, InputError } from '@/modules/identity/policy';
import { audit, authorize, type Tx } from '@/modules/identity/store';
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
  calendarDaysInclusive,
  computeLeaveBalance,
  EMPLOYEE_CODE_PATTERN,
  HR_EMPLOYMENT_TYPES,
  HR_GOAL_STATUSES,
  HR_LEAVE_KINDS,
  HR_WORKLOG_CATEGORIES,
  hrAppealNumber,
  hrGoalNumber,
  hrIncentiveNumber,
  hrLeaveNumber,
  hrReviewNumber,
  parseHoursWorked,
  PEOPLE_TABS,
  type HrAppealRecord,
  type HrAppealStatus,
  type HrDepartmentRow,
  type HrEmploymentType,
  type HrGoalRow,
  type HrGoalStatus,
  type HrIncentiveRow,
  type HrIncentiveStatus,
  type HrLeaveKind,
  type HrLeaveRequestRow,
  type HrLeaveStatus,
  type HrProfileDetail,
  type HrReviewRow,
  type HrReviewStatus,
  type HrStaffDirectoryRow,
  type HrWorkLogCategory,
  type HrWorkLogRow,
  type PeopleOption,
  type PeopleTab,
  type PeopleWorkspaceView,
  type PersonDetailView,
} from './types';

function likePattern(query: string) {
  return `%${query.replace(/[\\%_]/g, '\\$&')}%`;
}

function parseTab(value: unknown): PeopleTab {
  if (typeof value === 'string' && (PEOPLE_TABS as readonly string[]).includes(value)) {
    return value as PeopleTab;
  }
  return 'directory';
}

function parseEnum<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  throw new InputError(`Choose a valid ${label}.`);
}

function parseEmployeeCode(value: unknown): string {
  const raw = field(value, 'employee code', 30).toUpperCase();
  if (!EMPLOYEE_CODE_PATTERN.test(raw)) {
    throw new InputError('Enter a valid employee code (2–30 chars: A-Z, 0-9, ., _, -).');
  }
  return raw;
}

function parseLeaveAllowance(value: unknown): number {
  const raw = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!raw) return 14;
  if (!/^\d{1,2}$/.test(raw)) throw new InputError('Leave allowance must be between 0 and 90 days.');
  const num = Number(raw);
  if (num < 0 || num > 90) throw new InputError('Leave allowance must be between 0 and 90 days.');
  return num;
}

function parseOptionalId(value: unknown, label: string): number | null {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  return positiveId(value, label);
}

function parsePositiveAmount(value: unknown, label: string): string {
  const raw = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  const parsed = parseMoney(raw);
  if (!parsed.ok) throw new InputError(`${label} ${parsed.reason}.`);
  if (parsed.cents <= BigInt(0)) throw new InputError(`${label} must be greater than zero.`);
  return centsToDecimal(parsed.cents);
}

function calendarDaysSafe(startDate: string, endDate: string): number {
  try {
    return calendarDaysInclusive(startDate, endDate);
  } catch (error) {
    throw new InputError(error instanceof Error ? error.message : 'Enter valid leave dates.');
  }
}

function hoursSafe(value: unknown): string {
  try {
    return parseHoursWorked(value);
  } catch (error) {
    throw new InputError(error instanceof Error ? error.message : 'Enter valid hours worked.');
  }
}

async function assertEmployeeExists(tx: Tx, userId: number, requireActive = false) {
  const [row] = await tx.query(
    tx.raw.sql`
      SELECT u.id, u.approved, e.id AS "employeeId", e.active
      FROM "User" u
      JOIN "Employee" e ON e."userId" = u.id
      WHERE u.id = ${userId}::int4
    `
      .returnsRow({
        id: 'pg/int4@1',
        approved: 'pg/bool@1',
        employeeId: 'pg/int4@1',
        active: 'pg/bool@1',
      })
      .build(),
  );
  if (!row) throw new InputError('Employee record not found.');
  if (requireActive && (!row.approved || !row.active)) {
    throw new InputError('Select an active approved employee.');
  }
  return row;
}

async function employeeOptionsList(tx: Pick<Tx, 'query' | 'raw'>): Promise<PeopleOption[]> {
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

export async function departmentOptionsList(tx: Pick<Tx, 'query' | 'raw'>): Promise<PeopleOption[]> {
  return tx.query(
    tx.raw.sql`
      SELECT id, name AS label
      FROM "Department"
      ORDER BY name ASC
      LIMIT 200
    `
      .returnsRow({ id: 'pg/int4@1', label: 'pg/text@1' })
      .build(),
  );
}

async function loadLeaveRequests(
  tx: Pick<Tx, 'query' | 'raw'>,
  options: { userId?: number; departmentId?: number; limit: number },
): Promise<HrLeaveRequestRow[]> {
  const userId = options.userId ?? 0;
  const departmentId = options.departmentId ?? 0;
  const rows = await tx.query(
    tx.raw.sql`
      SELECT lr.id, lr."userId", COALESCE(u.name, u.email) AS "employeeName",
        d.name AS "departmentName", lr.kind, lr."startDate"::text AS "startDate",
        lr."endDate"::text AS "endDate", lr."daysCount", lr.reason, lr.status,
        lr."submittedById", COALESCE(sb.name, sb.email) AS "submittedByName",
        COALESCE(dbu.name, dbu.email) AS "decidedByName",
        lr."decidedAt", lr."decisionNote", lr."createdAt", lr.version
      FROM "HrLeaveRequest" lr
      JOIN "User" u ON u.id = lr."userId"
      LEFT JOIN "Employee" e ON e."userId" = u.id
      LEFT JOIN "Department" d ON d.id = e."departmentId"
      LEFT JOIN "User" sb ON sb.id = lr."submittedById"
      LEFT JOIN "User" dbu ON dbu.id = lr."decidedById"
      WHERE (${userId}::int4 = 0 OR lr."userId" = ${userId}::int4)
        AND (${departmentId}::int4 = 0 OR e."departmentId" = ${departmentId}::int4)
      ORDER BY CASE WHEN lr.status = 'submitted' THEN 0 ELSE 1 END ASC, lr."startDate" DESC, lr.id DESC
      LIMIT ${options.limit}::int4
    `
      .returnsRow({
        id: 'pg/int4@1',
        userId: 'pg/int4@1',
        employeeName: 'pg/text@1',
        departmentName: 'pg/text@1',
        kind: 'pg/text@1',
        startDate: 'pg/text@1',
        endDate: 'pg/text@1',
        daysCount: 'pg/int4@1',
        reason: 'pg/text@1',
        status: 'pg/text@1',
        submittedById: 'pg/int4@1',
        submittedByName: 'pg/text@1',
        decidedByName: 'pg/text@1',
        decidedAt: 'pg/timestamptz-date@1',
        decisionNote: 'pg/text@1',
        createdAt: 'pg/timestamptz-date@1',
        version: 'pg/int4@1',
      })
      .build(),
  );
  return rows.map((r) => ({
    ...r,
    kind: r.kind as HrLeaveKind,
    status: r.status as HrLeaveStatus,
    decidedAt: r.decidedAt ? r.decidedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  }));
}

async function loadGoals(
  tx: Pick<Tx, 'query' | 'raw'>,
  options: { userId?: number; departmentId?: number; limit: number },
): Promise<HrGoalRow[]> {
  const userId = options.userId ?? 0;
  const departmentId = options.departmentId ?? 0;
  const rows = await tx.query(
    tx.raw.sql`
      SELECT g.id, g."userId", COALESCE(u.name, u.email) AS "employeeName",
        g."departmentId", d.name AS "departmentName", g.title, g."metricCriteria",
        g."targetDate"::text AS "targetDate", g.status, g."progressNote",
        COALESCE(c.name, c.email) AS "createdByName", g."updatedAt", g.version
      FROM "HrGoal" g
      JOIN "User" u ON u.id = g."userId"
      LEFT JOIN "Department" d ON d.id = g."departmentId"
      LEFT JOIN "User" c ON c.id = g."createdById"
      WHERE (${userId}::int4 = 0 OR g."userId" = ${userId}::int4)
        AND (${departmentId}::int4 = 0 OR g."departmentId" = ${departmentId}::int4)
      ORDER BY CASE WHEN g.status = 'active' THEN 0 ELSE 1 END ASC, g."targetDate" ASC, g.id DESC
      LIMIT ${options.limit}::int4
    `
      .returnsRow({
        id: 'pg/int4@1',
        userId: 'pg/int4@1',
        employeeName: 'pg/text@1',
        departmentId: 'pg/int4@1',
        departmentName: 'pg/text@1',
        title: 'pg/text@1',
        metricCriteria: 'pg/text@1',
        targetDate: 'pg/text@1',
        status: 'pg/text@1',
        progressNote: 'pg/text@1',
        createdByName: 'pg/text@1',
        updatedAt: 'pg/timestamptz-date@1',
        version: 'pg/int4@1',
      })
      .build(),
  );
  return rows.map((r) => ({
    ...r,
    status: r.status as HrGoalStatus,
    updatedAt: r.updatedAt.toISOString(),
  }));
}

async function loadReviewsWithAppeals(
  tx: Pick<Tx, 'query' | 'raw'>,
  options: { userId?: number; limit: number },
): Promise<HrReviewRow[]> {
  const userId = options.userId ?? 0;
  const reviewRows = await tx.query(
    tx.raw.sql`
      SELECT rv.id, rv."userId", COALESCE(emp.name, emp.email) AS "employeeName",
        rv."reviewerId", COALESCE(rev.name, rev.email) AS "reviewerName",
        rv."cycleLabel", rv."roleExpectations", rv.strengths, rv."growthAreas",
        rv."qualitySummary", rv.status, rv."sharedAt", rv."acknowledgedAt",
        rv."acknowledgementNote", rv."closedAt", COALESCE(cl.name, cl.email) AS "closedByName",
        rv."updatedAt", rv.version
      FROM "HrReview" rv
      JOIN "User" emp ON emp.id = rv."userId"
      LEFT JOIN "User" rev ON rev.id = rv."reviewerId"
      LEFT JOIN "User" cl ON cl.id = rv."closedById"
      WHERE (${userId}::int4 = 0 OR rv."userId" = ${userId}::int4)
      ORDER BY CASE WHEN rv.status = 'appealed' THEN 0 ELSE 1 END ASC, rv."updatedAt" DESC, rv.id DESC
      LIMIT ${options.limit}::int4
    `
      .returnsRow({
        id: 'pg/int4@1',
        userId: 'pg/int4@1',
        employeeName: 'pg/text@1',
        reviewerId: 'pg/int4@1',
        reviewerName: 'pg/text@1',
        cycleLabel: 'pg/text@1',
        roleExpectations: 'pg/text@1',
        strengths: 'pg/text@1',
        growthAreas: 'pg/text@1',
        qualitySummary: 'pg/text@1',
        status: 'pg/text@1',
        sharedAt: 'pg/timestamptz-date@1',
        acknowledgedAt: 'pg/timestamptz-date@1',
        acknowledgementNote: 'pg/text@1',
        closedAt: 'pg/timestamptz-date@1',
        closedByName: 'pg/text@1',
        updatedAt: 'pg/timestamptz-date@1',
        version: 'pg/int4@1',
      })
      .build(),
  );

  const appealRows = await tx.query(
    tx.raw.sql`
      SELECT ap.id, ap."reviewId", ap."submittedById", COALESCE(sub.name, sub.email) AS "submittedByName",
        ap.reason, ap.status, COALESCE(res.name, res.email) AS "resolvedByName",
        ap."resolvedAt", ap."resolutionNote", ap."createdAt", ap.version
      FROM "HrAppeal" ap
      JOIN "HrReview" rv ON rv.id = ap."reviewId"
      LEFT JOIN "User" sub ON sub.id = ap."submittedById"
      LEFT JOIN "User" res ON res.id = ap."resolvedById"
      WHERE (${userId}::int4 = 0 OR rv."userId" = ${userId}::int4)
      ORDER BY ap."createdAt" DESC, ap.id DESC
      LIMIT 300
    `
      .returnsRow({
        id: 'pg/int4@1',
        reviewId: 'pg/int4@1',
        submittedById: 'pg/int4@1',
        submittedByName: 'pg/text@1',
        reason: 'pg/text@1',
        status: 'pg/text@1',
        resolvedByName: 'pg/text@1',
        resolvedAt: 'pg/timestamptz-date@1',
        resolutionNote: 'pg/text@1',
        createdAt: 'pg/timestamptz-date@1',
        version: 'pg/int4@1',
      })
      .build(),
  );

  const appealsByReview = new Map<number, HrAppealRecord[]>();
  for (const a of appealRows) {
    const list = appealsByReview.get(a.reviewId) ?? [];
    list.push({
      id: a.id,
      reviewId: a.reviewId,
      submittedById: a.submittedById,
      submittedByName: a.submittedByName,
      reason: a.reason,
      status: a.status as HrAppealStatus,
      resolvedByName: a.resolvedByName,
      resolvedAt: a.resolvedAt ? a.resolvedAt.toISOString() : null,
      resolutionNote: a.resolutionNote,
      createdAt: a.createdAt.toISOString(),
      version: a.version,
    });
    appealsByReview.set(a.reviewId, list);
  }

  return reviewRows.map((r) => ({
    ...r,
    status: r.status as HrReviewStatus,
    sharedAt: r.sharedAt ? r.sharedAt.toISOString() : null,
    acknowledgedAt: r.acknowledgedAt ? r.acknowledgedAt.toISOString() : null,
    closedAt: r.closedAt ? r.closedAt.toISOString() : null,
    updatedAt: r.updatedAt.toISOString(),
    appeals: appealsByReview.get(r.id) ?? [],
  }));
}

async function loadIncentives(
  tx: Pick<Tx, 'query' | 'raw'>,
  options: { userId?: number; limit: number },
): Promise<HrIncentiveRow[]> {
  const userId = options.userId ?? 0;
  const rows = await tx.query(
    tx.raw.sql`
      SELECT inc.id, inc."userId", COALESCE(u.name, u.email) AS "employeeName",
        inc."periodLabel", inc.title, inc.basis, inc.amount::text AS amount, inc.currency::text AS currency,
        inc.status, inc."proposedById", COALESCE(pr.name, pr.email) AS "proposedByName",
        COALESCE(dc.name, dc.email) AS "decidedByName", inc."decidedAt", inc."decisionNote",
        COALESCE(pd.name, pd.email) AS "paidByName", inc."paidAt", inc."payoutReference",
        inc."createdAt", inc.version
      FROM "HrIncentive" inc
      JOIN "User" u ON u.id = inc."userId"
      LEFT JOIN "User" pr ON pr.id = inc."proposedById"
      LEFT JOIN "User" dc ON dc.id = inc."decidedById"
      LEFT JOIN "User" pd ON pd.id = inc."paidById"
      WHERE (${userId}::int4 = 0 OR inc."userId" = ${userId}::int4)
      ORDER BY CASE WHEN inc.status = 'proposed' THEN 0 ELSE 1 END ASC, inc."createdAt" DESC, inc.id DESC
      LIMIT ${options.limit}::int4
    `
      .returnsRow({
        id: 'pg/int4@1',
        userId: 'pg/int4@1',
        employeeName: 'pg/text@1',
        periodLabel: 'pg/text@1',
        title: 'pg/text@1',
        basis: 'pg/text@1',
        amount: 'pg/text@1',
        currency: 'pg/text@1',
        status: 'pg/text@1',
        proposedById: 'pg/int4@1',
        proposedByName: 'pg/text@1',
        decidedByName: 'pg/text@1',
        decidedAt: 'pg/timestamptz-date@1',
        decisionNote: 'pg/text@1',
        paidByName: 'pg/text@1',
        paidAt: 'pg/timestamptz-date@1',
        payoutReference: 'pg/text@1',
        createdAt: 'pg/timestamptz-date@1',
        version: 'pg/int4@1',
      })
      .build(),
  );
  return rows.map((r) => ({
    ...r,
    status: r.status as HrIncentiveStatus,
    decidedAt: r.decidedAt ? r.decidedAt.toISOString() : null,
    paidAt: r.paidAt ? r.paidAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function getPeopleWorkspace(
  token: string | undefined,
  filters: { tab?: unknown; dept?: unknown; q?: unknown } = {},
): Promise<PeopleWorkspaceView> {
  const tab = parseTab(filters.tab);
  const deptNum = Number(filters.dept);
  const departmentFilter = Number.isSafeInteger(deptNum) && deptNum >= 1 ? deptNum : 0;
  const searchQuery = typeof filters.q === 'string' ? filters.q.trim().slice(0, 80) : '';
  const pattern = searchQuery ? likePattern(searchQuery) : '%%';
  const today = colomboToday();

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'people.read');
    const canManage = actor.permissions.includes('people.manage');
    const canApprove = actor.permissions.includes('people.approve');

    const [counts] = await tx.query(
      tx.raw.sql`
        SELECT
          (SELECT COUNT(*)::int FROM "Employee" e JOIN "User" u ON u.id = e."userId" WHERE u.approved AND e.active) AS "activeStaff",
          (SELECT COUNT(*)::int FROM "Department") AS departments,
          (SELECT COUNT(*)::int FROM "HrLeaveRequest" WHERE status = 'submitted') AS "pendingLeave",
          (SELECT COUNT(*)::int FROM "HrGoal" WHERE status = 'active') AS "activeGoals",
          (SELECT COUNT(*)::int FROM "HrAppeal" WHERE status = 'open') AS "openAppeals",
          (SELECT COUNT(*)::int FROM "HrIncentive" WHERE status = 'proposed') AS "proposedIncentives"
      `
        .returnsRow({
          activeStaff: 'pg/int4@1',
          departments: 'pg/int4@1',
          pendingLeave: 'pg/int4@1',
          activeGoals: 'pg/int4@1',
          openAppeals: 'pg/int4@1',
          proposedIncentives: 'pg/int4@1',
        })
        .build(),
    );

    const departments: HrDepartmentRow[] = await tx.query(
      tx.raw.sql`
        SELECT d.id, d.name,
          COUNT(e.id) FILTER (WHERE e.active = true)::int AS "activeMemberCount"
        FROM "Department" d
        LEFT JOIN "Employee" e ON e."departmentId" = d.id
        GROUP BY d.id
        ORDER BY d.name ASC
        LIMIT 200
      `
        .returnsRow({
          id: 'pg/int4@1',
          name: 'pg/text@1',
          activeMemberCount: 'pg/int4@1',
        })
        .build(),
    );

    const directoryRows = await tx.query(
      tx.raw.sql`
        WITH leave_used AS (
          SELECT "userId", COALESCE(SUM("daysCount"), 0)::int AS used
          FROM "HrLeaveRequest"
          WHERE status = 'approved' AND kind IN ('annual', 'casual')
          GROUP BY "userId"
        ),
        goal_counts AS (
          SELECT "userId", COUNT(*)::int AS cnt
          FROM "HrGoal"
          WHERE status = 'active'
          GROUP BY "userId"
        )
        SELECT u.id AS "userId", COALESCE(u.name, u.email) AS name, u.email,
          e."departmentId", d.name AS "departmentName", e.active AS "employeeActive",
          p.id AS "profileId", p."employeeCode", p."jobTitle", p."employmentType",
          p."workLocation", p."joinedOn"::text AS "joinedOn",
          COALESCE(m.name, m.email) AS "managerName",
          COALESCE(p."leaveAllowanceDays", 14)::int AS "leaveAllowanceDays",
          COALESCE(lu.used, 0)::int AS "usedLeaveDays",
          COALESCE(gc.cnt, 0)::int AS "activeGoalCount"
        FROM "Employee" e
        JOIN "User" u ON u.id = e."userId"
        LEFT JOIN "Department" d ON d.id = e."departmentId"
        LEFT JOIN "HrProfile" p ON p."userId" = u.id
        LEFT JOIN "User" m ON m.id = p."managerId"
        LEFT JOIN leave_used lu ON lu."userId" = u.id
        LEFT JOIN goal_counts gc ON gc."userId" = u.id
        WHERE (${departmentFilter}::int4 = 0 OR e."departmentId" = ${departmentFilter}::int4)
          AND (${pattern}::text = '%%' OR u.name ILIKE ${pattern} OR u.email ILIKE ${pattern}
               OR COALESCE(p."employeeCode", '') ILIKE ${pattern} OR COALESCE(p."jobTitle", '') ILIKE ${pattern})
        ORDER BY e.active DESC, COALESCE(u.name, u.email) ASC
        LIMIT 100
      `
        .returnsRow({
          userId: 'pg/int4@1',
          name: 'pg/text@1',
          email: 'pg/text@1',
          departmentId: 'pg/int4@1',
          departmentName: 'pg/text@1',
          employeeActive: 'pg/bool@1',
          profileId: 'pg/int4@1',
          employeeCode: 'pg/text@1',
          jobTitle: 'pg/text@1',
          employmentType: 'pg/text@1',
          workLocation: 'pg/text@1',
          joinedOn: 'pg/text@1',
          managerName: 'pg/text@1',
          leaveAllowanceDays: 'pg/int4@1',
          usedLeaveDays: 'pg/int4@1',
          activeGoalCount: 'pg/int4@1',
        })
        .build(),
    );

    const directory: HrStaffDirectoryRow[] = directoryRows.map((r) => ({
      ...r,
      employmentType: r.employmentType as HrEmploymentType | null,
    }));

    return {
      actorId: actor.id,
      actorPermissions: actor.permissions,
      today,
      tab,
      departmentFilter,
      searchQuery,
      counts,
      departments,
      directory,
      leaveRequests: tab === 'leave' ? await loadLeaveRequests(tx, { departmentId: departmentFilter, limit: 100 }) : [],
      goals: tab === 'goals' ? await loadGoals(tx, { departmentId: departmentFilter, limit: 100 }) : [],
      reviews: tab === 'reviews' ? await loadReviewsWithAppeals(tx, { limit: 100 }) : [],
      incentives: tab === 'incentives' ? await loadIncentives(tx, { limit: 100 }) : [],
      employeeOptions: canManage || canApprove ? await employeeOptionsList(tx) : [],
    };
  });
}

export async function getPersonDetail(
  token: string | undefined,
  userIdInput: unknown,
): Promise<PersonDetailView> {
  const targetUserId = positiveId(userIdInput, 'employee');
  const today = colomboToday();
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'people.read');
    const canManage = actor.permissions.includes('people.manage');
    const canApprove = actor.permissions.includes('people.approve');

    const [personRow] = await tx.query(
      tx.raw.sql`
        SELECT u.id AS "userId", COALESCE(u.name, u.email) AS name, u.email,
          u.approved, e.active AS "employeeActive",
          e."departmentId", d.name AS "departmentName"
        FROM "Employee" e
        JOIN "User" u ON u.id = e."userId"
        LEFT JOIN "Department" d ON d.id = e."departmentId"
        WHERE u.id = ${targetUserId}::int4
      `
        .returnsRow({
          userId: 'pg/int4@1',
          name: 'pg/text@1',
          email: 'pg/text@1',
          approved: 'pg/bool@1',
          employeeActive: 'pg/bool@1',
          departmentId: 'pg/int4@1',
          departmentName: 'pg/text@1',
        })
        .build(),
    );
    if (!personRow) throw new InputError('Employee record not found.');

    const [profileRow] = await tx.query(
      tx.raw.sql`
        SELECT p.id, p."employeeCode", p."jobTitle", p."employmentType", p."workLocation",
          p."joinedOn"::text AS "joinedOn", p."managerId", COALESCE(m.name, m.email) AS "managerName",
          p."leaveAllowanceDays", p.notes, p.version
        FROM "HrProfile" p
        LEFT JOIN "User" m ON m.id = p."managerId"
        WHERE p."userId" = ${targetUserId}::int4
      `
        .returnsRow({
          id: 'pg/int4@1',
          employeeCode: 'pg/text@1',
          jobTitle: 'pg/text@1',
          employmentType: 'pg/text@1',
          workLocation: 'pg/text@1',
          joinedOn: 'pg/text@1',
          managerId: 'pg/int4@1',
          managerName: 'pg/text@1',
          leaveAllowanceDays: 'pg/int4@1',
          notes: 'pg/text@1',
          version: 'pg/int4@1',
        })
        .build(),
    );
    const profile: HrProfileDetail | null = profileRow
      ? {
          ...profileRow,
          employmentType: profileRow.employmentType as HrEmploymentType,
        }
      : null;

    const [leaveUsed] = await tx.query(
      tx.raw.sql`
        SELECT COALESCE(SUM("daysCount"), 0)::int AS used
        FROM "HrLeaveRequest"
        WHERE "userId" = ${targetUserId}::int4
          AND status = 'approved'
          AND kind IN ('annual', 'casual')
      `
        .returnsRow({ used: 'pg/int4@1' })
        .build(),
    );

    const workLogRows = await tx.query(
      tx.raw.sql`
        SELECT wl.id, wl."userId", COALESCE(u.name, u.email) AS "employeeName",
          wl."workDate"::text AS "workDate", wl.category, wl."hoursWorked"::text AS "hoursWorked",
          wl.summary, wl."outcomeNote", COALESCE(rec.name, rec.email) AS "recordedByName",
          wl."createdAt"
        FROM "HrWorkLog" wl
        JOIN "User" u ON u.id = wl."userId"
        LEFT JOIN "User" rec ON rec.id = wl."recordedById"
        WHERE wl."userId" = ${targetUserId}::int4
        ORDER BY wl."workDate" DESC, wl.id DESC
        LIMIT 100
      `
        .returnsRow({
          id: 'pg/int4@1',
          userId: 'pg/int4@1',
          employeeName: 'pg/text@1',
          workDate: 'pg/text@1',
          category: 'pg/text@1',
          hoursWorked: 'pg/text@1',
          summary: 'pg/text@1',
          outcomeNote: 'pg/text@1',
          recordedByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );
    const workLogs: HrWorkLogRow[] = workLogRows.map((w) => ({
      ...w,
      category: w.category as HrWorkLogCategory,
      createdAt: w.createdAt.toISOString(),
    }));

    const employees = canManage || canApprove ? await employeeOptionsList(tx) : [];
    const managers = employees.filter((e) => e.id !== targetUserId);

    return {
      actorId: actor.id,
      actorPermissions: actor.permissions,
      today,
      person: personRow,
      profile,
      leaveBalance: computeLeaveBalance(profile?.leaveAllowanceDays ?? 14, leaveUsed.used),
      leaveRequests: await loadLeaveRequests(tx, { userId: targetUserId, limit: 100 }),
      goals: await loadGoals(tx, { userId: targetUserId, limit: 100 }),
      workLogs,
      reviews: await loadReviewsWithAppeals(tx, { userId: targetUserId, limit: 50 }),
      incentives: await loadIncentives(tx, { userId: targetUserId, limit: 100 }),
      departments: canManage ? await departmentOptionsList(tx) : [],
      managers,
    };
  });
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

export async function createDepartment(token: string | undefined, input: { name: unknown }) {
  const name = field(input.name, 'department name', 80);
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'people.manage');
    try {
      const [created] = await tx.query(
        tx.raw.sql`
          INSERT INTO "Department" (name) VALUES (${name}) RETURNING id
        `
          .returnsRow({ id: 'pg/int4@1' })
          .build(),
      );
      await audit(
        tx,
        actor.id,
        'people.department_created',
        `department:${created.id}`,
        `Created department #${created.id}`,
      );
      return { id: created.id };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new InputError('A department with that name already exists.');
      }
      throw error;
    }
  });
}

export async function assignEmployeeDepartment(
  token: string | undefined,
  input: { userId: unknown; departmentId?: unknown },
) {
  const userId = positiveId(input.userId, 'employee');
  const departmentId = parseOptionalId(input.departmentId, 'department');
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'people.manage');
    await assertEmployeeExists(tx, userId);
    if (departmentId !== null) {
      const [dept] = await tx.query(
        tx.raw.sql`SELECT id FROM "Department" WHERE id = ${departmentId}::int4`
          .returnsRow({ id: 'pg/int4@1' })
          .build(),
      );
      if (!dept) throw new InputError('Department not found.');
    }
    await tx.execute(
      tx.raw.sql`
        UPDATE "Employee" SET "departmentId" = NULLIF(${departmentId ?? 0}::int4, 0)
        WHERE "userId" = ${userId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'people.department_assigned',
      `hr_employee:${userId}`,
      departmentId ? `Assigned employee #${userId} to department:${departmentId}` : `Cleared department on employee #${userId}`,
    );
    return { userId, departmentId };
  });
}

export async function saveHrProfile(
  token: string | undefined,
  input: {
    userId: unknown;
    employeeCode: unknown;
    jobTitle: unknown;
    employmentType: unknown;
    workLocation?: unknown;
    joinedOn: unknown;
    managerId?: unknown;
    leaveAllowanceDays?: unknown;
    notes?: unknown;
    expectedVersion?: unknown;
  },
) {
  const userId = positiveId(input.userId, 'employee');
  const employeeCode = parseEmployeeCode(input.employeeCode);
  const jobTitle = field(input.jobTitle, 'job title', 120);
  const employmentType = parseEnum(input.employmentType, HR_EMPLOYMENT_TYPES, 'employment type');
  const workLocation = optionalText(input.workLocation, 'work location', 120);
  const joinedOn = calendarDate(input.joinedOn, 'joined date');
  const managerId = parseOptionalId(input.managerId, 'manager');
  if (managerId === userId) throw new InputError('An employee cannot be set as their own manager.');
  const leaveAllowanceDays = parseLeaveAllowance(input.leaveAllowanceDays);
  const notes = optionalParagraph(input.notes, 'notes', 1000);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'people.manage');
    await assertEmployeeExists(tx, userId);
    if (managerId !== null) await assertEmployeeExists(tx, managerId, true);

    const [existing] = await tx.query(
      tx.raw.sql`
        SELECT id, version FROM "HrProfile" WHERE "userId" = ${userId}::int4 FOR UPDATE
      `
        .returnsRow({ id: 'pg/int4@1', version: 'pg/int4@1' })
        .build(),
    );

    try {
      if (!existing) {
        const [created] = await tx.query(
          tx.raw.sql`
            INSERT INTO "HrProfile" (
              "userId", "employeeCode", "jobTitle", "employmentType", "workLocation",
              "joinedOn", "managerId", "leaveAllowanceDays", notes, "createdById"
            )
            VALUES (
              ${userId}::int4, ${employeeCode}, ${jobTitle}, ${employmentType},
              NULLIF(${workLocation ?? ''}, ''), ${joinedOn}::date,
              NULLIF(${managerId ?? 0}::int4, 0), ${leaveAllowanceDays}::int4,
              NULLIF(${notes ?? ''}, ''), ${actor.id}::int4
            )
            RETURNING id
          `
            .returnsRow({ id: 'pg/int4@1' })
            .build(),
        );
        await audit(
          tx,
          actor.id,
          'people.profile_created',
          `hr_profile:${created.id}`,
          `Created HR profile ${employeeCode} for employee #${userId}`,
        );
        return { id: created.id };
      }

      if (input.expectedVersion !== undefined && String(input.expectedVersion).trim() !== '') {
        const version = expectedVersion(input.expectedVersion);
        if (existing.version !== version) {
          throw new InputError('This HR profile was updated by someone else. Reload and try again.');
        }
      }
      await tx.execute(
        tx.raw.sql`
          UPDATE "HrProfile"
          SET "employeeCode" = ${employeeCode}, "jobTitle" = ${jobTitle},
            "employmentType" = ${employmentType}, "workLocation" = NULLIF(${workLocation ?? ''}, ''),
            "joinedOn" = ${joinedOn}::date, "managerId" = NULLIF(${managerId ?? 0}::int4, 0),
            "leaveAllowanceDays" = ${leaveAllowanceDays}::int4, notes = NULLIF(${notes ?? ''}, ''),
            "updatedAt" = now(), version = version + 1
          WHERE id = ${existing.id}::int4
        `
          .affectedCount()
          .build(),
      );
      await audit(
        tx,
        actor.id,
        'people.profile_updated',
        `hr_profile:${existing.id}`,
        `Updated HR profile ${employeeCode}`,
      );
      return { id: existing.id };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new InputError('That employee code is already assigned to another staff member.');
      }
      throw error;
    }
  });
}

export async function submitLeaveRequest(
  token: string | undefined,
  input: {
    userId: unknown;
    kind: unknown;
    startDate: unknown;
    endDate: unknown;
    reason: unknown;
  },
) {
  const userId = positiveId(input.userId, 'employee');
  const kind = parseEnum(input.kind, HR_LEAVE_KINDS, 'leave type');
  const startDate = calendarDate(input.startDate, 'start date');
  const endDate = calendarDate(input.endDate, 'end date');
  const daysCount = calendarDaysSafe(startDate, endDate);
  const reason = requiredNote(input.reason, 'reason for leave', 3, 400);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'people.manage');
    await assertEmployeeExists(tx, userId, true);

    const [overlap] = await tx.query(
      tx.raw.sql`
        SELECT id FROM "HrLeaveRequest"
        WHERE "userId" = ${userId}::int4
          AND status IN ('submitted', 'approved')
          AND "startDate" <= ${endDate}::date
          AND "endDate" >= ${startDate}::date
        LIMIT 1
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    if (overlap) {
      throw new InputError(`Leave dates overlap with ${hrLeaveNumber(overlap.id)}.`);
    }

    const [created] = await tx.query(
      tx.raw.sql`
        INSERT INTO "HrLeaveRequest" (
          "userId", kind, "startDate", "endDate", "daysCount", reason, "submittedById"
        )
        VALUES (
          ${userId}::int4, ${kind}, ${startDate}::date, ${endDate}::date,
          ${daysCount}::int4, ${reason}, ${actor.id}::int4
        )
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'people.leave_submitted',
      `hr_leave:${created.id}`,
      `Submitted ${hrLeaveNumber(created.id)} (${kind}, ${daysCount}d) for employee #${userId}`,
    );
    return { id: created.id };
  });
}

export async function decideLeaveRequest(
  token: string | undefined,
  input: {
    leaveId: unknown;
    decision: unknown;
    note?: unknown;
    expectedVersion: unknown;
  },
) {
  const leaveId = positiveId(input.leaveId, 'leave request');
  const decision = parseEnum(input.decision, ['approve', 'reject', 'cancel'] as const, 'leave decision');
  const version = expectedVersion(input.expectedVersion);
  const requiredPerm = decision === 'cancel' ? 'people.manage' : 'people.approve';
  const decisionNote =
    decision === 'approve'
      ? (optionalText(input.note, 'approval note', 400) ?? 'Approved by HR / management')
      : requiredNote(input.note, decision === 'reject' ? 'reason for rejecting leave' : 'reason for cancelling leave');

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, requiredPerm);
    const [row] = await tx.query(
      tx.raw.sql`
        SELECT id, "userId", kind, "startDate"::text AS "startDate", "endDate"::text AS "endDate",
          status, version
        FROM "HrLeaveRequest"
        WHERE id = ${leaveId}::int4
        FOR UPDATE
      `
        .returnsRow({
          id: 'pg/int4@1',
          userId: 'pg/int4@1',
          kind: 'pg/text@1',
          startDate: 'pg/text@1',
          endDate: 'pg/text@1',
          status: 'pg/text@1',
          version: 'pg/int4@1',
        })
        .build(),
    );
    if (!row) throw new InputError('Leave request not found.');
    if (row.version !== version) {
      throw new InputError('This leave request was updated by someone else. Reload and try again.');
    }

    if (decision === 'approve' || decision === 'reject') {
      if (row.status !== 'submitted') {
        throw new InputError(`Only submitted leave requests can be ${decision}d.`);
      }
      if (actor.id === row.userId) {
        throw new AccessError('Employees cannot approve or reject their own leave request.');
      }
    } else {
      if (row.status !== 'submitted' && row.status !== 'approved') {
        throw new InputError(`A ${row.status} leave request cannot be cancelled.`);
      }
    }

    const nextStatus: HrLeaveStatus =
      decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : 'cancelled';

    await tx.execute(
      tx.raw.sql`
        UPDATE "HrLeaveRequest"
        SET status = ${nextStatus}, "decidedById" = ${actor.id}::int4,
          "decidedAt" = now(), "decisionNote" = ${decisionNote}, version = version + 1
        WHERE id = ${leaveId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      `people.leave_${nextStatus}`,
      `hr_leave:${leaveId}`,
      `${nextStatus === 'approved' ? 'Approved' : nextStatus === 'rejected' ? 'Rejected' : 'Cancelled'} ${hrLeaveNumber(leaveId)}`,
    );
    return { id: leaveId, status: nextStatus };
  });
}

export async function createGoal(
  token: string | undefined,
  input: {
    userId: unknown;
    departmentId?: unknown;
    title: unknown;
    metricCriteria: unknown;
    targetDate: unknown;
  },
) {
  const userId = positiveId(input.userId, 'employee');
  const departmentId = parseOptionalId(input.departmentId, 'department');
  const title = field(input.title, 'goal title', 160);
  const metricCriteria = requiredNote(input.metricCriteria, 'success criteria', 5, 600);
  const targetDate = calendarDate(input.targetDate, 'target date');

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'people.manage');
    await assertEmployeeExists(tx, userId, true);
    if (departmentId !== null) {
      const [dept] = await tx.query(
        tx.raw.sql`SELECT id FROM "Department" WHERE id = ${departmentId}::int4`
          .returnsRow({ id: 'pg/int4@1' })
          .build(),
      );
      if (!dept) throw new InputError('Department not found.');
    }
    const [created] = await tx.query(
      tx.raw.sql`
        INSERT INTO "HrGoal" (
          "userId", "departmentId", title, "metricCriteria", "targetDate", "createdById"
        )
        VALUES (
          ${userId}::int4, NULLIF(${departmentId ?? 0}::int4, 0),
          ${title}, ${metricCriteria}, ${targetDate}::date, ${actor.id}::int4
        )
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'people.goal_created',
      `hr_goal:${created.id}`,
      `Created ${hrGoalNumber(created.id)} for employee #${userId}`,
    );
    return { id: created.id };
  });
}

export async function updateGoal(
  token: string | undefined,
  input: {
    goalId: unknown;
    status: unknown;
    progressNote?: unknown;
    expectedVersion: unknown;
  },
) {
  const goalId = positiveId(input.goalId, 'goal');
  const status = parseEnum(input.status, HR_GOAL_STATUSES, 'goal status');
  const progressNote = optionalParagraph(input.progressNote, 'progress note', 600);
  const version = expectedVersion(input.expectedVersion);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'people.manage');
    const [goal] = await tx.query(
      tx.raw.sql`SELECT id, status, version FROM "HrGoal" WHERE id = ${goalId}::int4 FOR UPDATE`
        .returnsRow({ id: 'pg/int4@1', status: 'pg/text@1', version: 'pg/int4@1' })
        .build(),
    );
    if (!goal) throw new InputError('Goal not found.');
    if (goal.version !== version) {
      throw new InputError('This goal was updated by someone else. Reload and try again.');
    }
    await tx.execute(
      tx.raw.sql`
        UPDATE "HrGoal"
        SET status = ${status}, "progressNote" = COALESCE(NULLIF(${progressNote ?? ''}, ''), "progressNote"),
          "updatedAt" = now(), version = version + 1
        WHERE id = ${goalId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'people.goal_updated',
      `hr_goal:${goalId}`,
      `Updated ${hrGoalNumber(goalId)} to ${status}`,
    );
    return { id: goalId, status };
  });
}

export async function recordWorkLog(
  token: string | undefined,
  input: {
    userId: unknown;
    workDate: unknown;
    category: unknown;
    hoursWorked: unknown;
    summary: unknown;
    outcomeNote?: unknown;
  },
) {
  const userId = positiveId(input.userId, 'employee');
  const workDate = calendarDate(input.workDate, 'work date');
  const category = parseEnum(input.category, HR_WORKLOG_CATEGORIES, 'category');
  const hoursWorked = hoursSafe(input.hoursWorked);
  const summary = requiredNote(input.summary, 'work summary', 5, 500);
  const outcomeNote = optionalParagraph(input.outcomeNote, 'outcome note', 500);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'people.manage');
    await assertEmployeeExists(tx, userId, true);
    const [created] = await tx.query(
      tx.raw.sql`
        INSERT INTO "HrWorkLog" (
          "userId", "workDate", category, "hoursWorked", summary, "outcomeNote", "recordedById"
        )
        VALUES (
          ${userId}::int4, ${workDate}::date, ${category}, ${hoursWorked}::numeric(5,2),
          ${summary}, NULLIF(${outcomeNote ?? ''}, ''), ${actor.id}::int4
        )
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'people.worklog_recorded',
      `hr_worklog:${created.id}`,
      `Recorded work log #${created.id} (${category}) for employee #${userId}`,
    );
    return { id: created.id };
  });
}

export async function createReview(
  token: string | undefined,
  input: {
    userId: unknown;
    reviewerId?: unknown;
    cycleLabel: unknown;
    roleExpectations: unknown;
    strengths: unknown;
    growthAreas: unknown;
    qualitySummary: unknown;
  },
) {
  const userId = positiveId(input.userId, 'employee');
  const requestedReviewer = parseOptionalId(input.reviewerId, 'reviewer');
  const cycleLabel = field(input.cycleLabel, 'review cycle', 60);
  const roleExpectations = requiredNote(input.roleExpectations, 'role expectations', 5, 1000);
  const strengths = requiredNote(input.strengths, 'observed strengths', 5, 1000);
  const growthAreas = requiredNote(input.growthAreas, 'growth areas', 5, 1000);
  const qualitySummary = requiredNote(input.qualitySummary, 'quality summary', 5, 1000);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'people.manage');
    const reviewerId = requestedReviewer ?? actor.id;
    if (reviewerId === userId) {
      throw new InputError('A performance review must be authored by an independent reviewer.');
    }
    await assertEmployeeExists(tx, userId, true);
    await assertEmployeeExists(tx, reviewerId, true);

    const [created] = await tx.query(
      tx.raw.sql`
        INSERT INTO "HrReview" (
          "userId", "reviewerId", "cycleLabel", "roleExpectations", strengths, "growthAreas", "qualitySummary"
        )
        VALUES (
          ${userId}::int4, ${reviewerId}::int4, ${cycleLabel}, ${roleExpectations},
          ${strengths}, ${growthAreas}, ${qualitySummary}
        )
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'people.review_created',
      `hr_review:${created.id}`,
      `Created ${hrReviewNumber(created.id)} (${cycleLabel}) for employee #${userId}`,
    );
    return { id: created.id };
  });
}

export async function transitionReview(
  token: string | undefined,
  input: {
    reviewId: unknown;
    action: unknown;
    note?: unknown;
    expectedVersion: unknown;
  },
) {
  const reviewId = positiveId(input.reviewId, 'review');
  const action = parseEnum(input.action, ['share', 'acknowledge', 'close'] as const, 'review action');
  const version = expectedVersion(input.expectedVersion);
  const note = optionalParagraph(input.note, 'note', 500);
  const requiredPerm = action === 'close' ? 'people.approve' : 'people.manage';

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, requiredPerm);
    const [review] = await tx.query(
      tx.raw.sql`
        SELECT id, "userId", status, version
        FROM "HrReview"
        WHERE id = ${reviewId}::int4
        FOR UPDATE
      `
        .returnsRow({
          id: 'pg/int4@1',
          userId: 'pg/int4@1',
          status: 'pg/text@1',
          version: 'pg/int4@1',
        })
        .build(),
    );
    if (!review) throw new InputError('Performance review not found.');
    if (review.version !== version) {
      throw new InputError('This review was modified by someone else. Reload and try again.');
    }

    if (action === 'share') {
      if (review.status !== 'draft') throw new InputError('Only draft reviews can be shared.');
      await tx.execute(
        tx.raw.sql`
          UPDATE "HrReview"
          SET status = 'shared', "sharedAt" = now(), "updatedAt" = now(), version = version + 1
          WHERE id = ${reviewId}::int4
        `
          .affectedCount()
          .build(),
      );
      await audit(tx, actor.id, 'people.review_shared', `hr_review:${reviewId}`, `Shared ${hrReviewNumber(reviewId)}`);
      return { id: reviewId, status: 'shared' as const };
    }

    if (action === 'acknowledge') {
      if (review.status !== 'shared') throw new InputError('Only a shared review can be acknowledged.');
      await tx.execute(
        tx.raw.sql`
          UPDATE "HrReview"
          SET status = 'acknowledged', "acknowledgedAt" = now(),
            "acknowledgementNote" = NULLIF(${note ?? ''}, ''), "updatedAt" = now(), version = version + 1
          WHERE id = ${reviewId}::int4
        `
          .affectedCount()
          .build(),
      );
      await audit(tx, actor.id, 'people.review_acknowledged', `hr_review:${reviewId}`, `Acknowledged ${hrReviewNumber(reviewId)}`);
      return { id: reviewId, status: 'acknowledged' as const };
    }

    if (review.status === 'draft' || review.status === 'closed') {
      throw new InputError(`A ${review.status} review cannot be closed.`);
    }
    const [openAppeal] = await tx.query(
      tx.raw.sql`
        SELECT id FROM "HrAppeal" WHERE "reviewId" = ${reviewId}::int4 AND status = 'open' LIMIT 1
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    if (openAppeal) {
      throw new InputError(`Resolve open appeal ${hrAppealNumber(openAppeal.id)} before closing this review.`);
    }
    if (actor.id === review.userId) {
      throw new AccessError('Employees cannot close their own performance review.');
    }

    await tx.execute(
      tx.raw.sql`
        UPDATE "HrReview"
        SET status = 'closed', "closedAt" = now(), "closedById" = ${actor.id}::int4,
          "updatedAt" = now(), version = version + 1
        WHERE id = ${reviewId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(tx, actor.id, 'people.review_closed', `hr_review:${reviewId}`, `Closed ${hrReviewNumber(reviewId)}`);
    return { id: reviewId, status: 'closed' as const };
  });
}

export async function submitAppeal(
  token: string | undefined,
  input: { reviewId: unknown; reason: unknown },
) {
  const reviewId = positiveId(input.reviewId, 'review');
  const reason = requiredNote(input.reason, 'reason for appealing this review', 5, 800);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'people.manage');
    // Lock order: HrReview -> HrAppeal.
    const [review] = await tx.query(
      tx.raw.sql`
        SELECT id, status FROM "HrReview" WHERE id = ${reviewId}::int4 FOR UPDATE
      `
        .returnsRow({ id: 'pg/int4@1', status: 'pg/text@1' })
        .build(),
    );
    if (!review) throw new InputError('Performance review not found.');
    if (review.status !== 'shared' && review.status !== 'acknowledged') {
      throw new InputError('Only shared or acknowledged reviews can be appealed.');
    }

    const [created] = await tx.query(
      tx.raw.sql`
        INSERT INTO "HrAppeal" ("reviewId", "submittedById", reason)
        VALUES (${reviewId}::int4, ${actor.id}::int4, ${reason})
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    await tx.execute(
      tx.raw.sql`
        UPDATE "HrReview" SET status = 'appealed', "updatedAt" = now(), version = version + 1
        WHERE id = ${reviewId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'people.appeal_submitted',
      `hr_appeal:${created.id}`,
      `Submitted ${hrAppealNumber(created.id)} on ${hrReviewNumber(reviewId)}`,
    );
    return { id: created.id };
  });
}

export async function resolveAppeal(
  token: string | undefined,
  input: {
    appealId: unknown;
    decision: unknown;
    resolutionNote: unknown;
    expectedVersion: unknown;
  },
) {
  const appealId = positiveId(input.appealId, 'appeal');
  const decision = parseEnum(input.decision, ['upheld', 'dismissed'] as const, 'appeal decision');
  const resolutionNote = requiredNote(input.resolutionNote, 'appeal resolution note', 5, 800);
  const version = expectedVersion(input.expectedVersion);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'people.approve');
    // Peek reviewId first so we acquire HrReview -> HrAppeal lock in strict consistent order.
    const [peek] = await tx.query(
      tx.raw.sql`SELECT "reviewId" FROM "HrAppeal" WHERE id = ${appealId}::int4`
        .returnsRow({ reviewId: 'pg/int4@1' })
        .build(),
    );
    if (!peek) throw new InputError('Appeal not found.');

    const [review] = await tx.query(
      tx.raw.sql`
        SELECT id, "userId", "reviewerId", status
        FROM "HrReview"
        WHERE id = ${peek.reviewId}::int4
        FOR UPDATE
      `
        .returnsRow({
          id: 'pg/int4@1',
          userId: 'pg/int4@1',
          reviewerId: 'pg/int4@1',
          status: 'pg/text@1',
        })
        .build(),
    );
    if (!review) throw new InputError('Performance review not found.');

    const [appeal] = await tx.query(
      tx.raw.sql`
        SELECT id, "submittedById", status, version
        FROM "HrAppeal"
        WHERE id = ${appealId}::int4
        FOR UPDATE
      `
        .returnsRow({
          id: 'pg/int4@1',
          submittedById: 'pg/int4@1',
          status: 'pg/text@1',
          version: 'pg/int4@1',
        })
        .build(),
    );
    if (!appeal) throw new InputError('Appeal not found.');
    if (appeal.version !== version) {
      throw new InputError('This appeal was updated by someone else. Reload and try again.');
    }
    if (appeal.status !== 'open') {
      throw new InputError(`This appeal is already ${appeal.status}.`);
    }
    if (actor.id === appeal.submittedById || actor.id === review.userId) {
      throw new AccessError('You cannot resolve an appeal on your own behalf.');
    }
    if (actor.id === review.reviewerId) {
      throw new AccessError('The original reviewer cannot decide an appeal on their own review.');
    }

    await tx.execute(
      tx.raw.sql`
        UPDATE "HrAppeal"
        SET status = ${decision}, "resolvedById" = ${actor.id}::int4,
          "resolvedAt" = now(), "resolutionNote" = ${resolutionNote},
          "updatedAt" = now(), version = version + 1
        WHERE id = ${appealId}::int4
      `
        .affectedCount()
        .build(),
    );

    const [remaining] = await tx.query(
      tx.raw.sql`
        SELECT COUNT(*)::int AS cnt FROM "HrAppeal"
        WHERE "reviewId" = ${review.id}::int4 AND status = 'open'
      `
        .returnsRow({ cnt: 'pg/int4@1' })
        .build(),
    );
    if (remaining.cnt === 0 && review.status === 'appealed') {
      await tx.execute(
        tx.raw.sql`
          UPDATE "HrReview" SET status = 'acknowledged', "updatedAt" = now(), version = version + 1
          WHERE id = ${review.id}::int4
        `
          .affectedCount()
          .build(),
      );
    }

    await audit(
      tx,
      actor.id,
      `people.appeal_${decision}`,
      `hr_appeal:${appealId}`,
      `${decision === 'upheld' ? 'Upheld' : 'Dismissed'} ${hrAppealNumber(appealId)} on ${hrReviewNumber(review.id)}`,
    );
    return { id: appealId, status: decision };
  });
}

export async function proposeIncentive(
  token: string | undefined,
  input: {
    userId: unknown;
    periodLabel: unknown;
    title: unknown;
    basis: unknown;
    amount: unknown;
    currency?: unknown;
  },
) {
  const userId = positiveId(input.userId, 'employee');
  const periodLabel = field(input.periodLabel, 'incentive period', 60);
  const title = field(input.title, 'incentive title', 140);
  const basis = requiredNote(input.basis, 'transparent incentive basis', 5, 600);
  const amount = parsePositiveAmount(input.amount, 'Incentive amount');
  const currency = normalizeCurrency(input.currency ?? DEFAULT_CURRENCY);
  if (!isCurrencyCode(currency)) throw new InputError('Use a 3-letter ISO currency code.');

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'people.manage');
    await assertEmployeeExists(tx, userId, true);

    const [created] = await tx.query(
      tx.raw.sql`
        INSERT INTO "HrIncentive" (
          "userId", "periodLabel", title, basis, amount, currency, "proposedById"
        )
        VALUES (
          ${userId}::int4, ${periodLabel}, ${title}, ${basis},
          ${amount}::numeric(18,2), ${currency}::char(3), ${actor.id}::int4
        )
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'people.incentive_proposed',
      `hr_incentive:${created.id}`,
      `Proposed ${hrIncentiveNumber(created.id)} (${periodLabel}) for employee #${userId}`,
    );
    return { id: created.id };
  });
}

export async function decideIncentive(
  token: string | undefined,
  input: {
    incentiveId: unknown;
    action: unknown;
    note?: unknown;
    payoutReference?: unknown;
    expectedVersion: unknown;
  },
) {
  const incentiveId = positiveId(input.incentiveId, 'incentive');
  const action = parseEnum(
    input.action,
    ['approve', 'reject', 'cancel', 'mark_paid'] as const,
    'incentive action',
  );
  const version = expectedVersion(input.expectedVersion);
  const requiredPerm = action === 'cancel' ? 'people.manage' : 'people.approve';

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, requiredPerm);
    const [row] = await tx.query(
      tx.raw.sql`
        SELECT id, "userId", "proposedById", status, version
        FROM "HrIncentive"
        WHERE id = ${incentiveId}::int4
        FOR UPDATE
      `
        .returnsRow({
          id: 'pg/int4@1',
          userId: 'pg/int4@1',
          proposedById: 'pg/int4@1',
          status: 'pg/text@1',
          version: 'pg/int4@1',
        })
        .build(),
    );
    if (!row) throw new InputError('Incentive record not found.');
    if (row.version !== version) {
      throw new InputError('This incentive was updated by someone else. Reload and try again.');
    }

    if (action === 'mark_paid') {
      if (row.status !== 'approved') {
        throw new InputError('Only approved incentives can be marked paid.');
      }
      if (actor.id === row.userId) {
        throw new AccessError('Employees cannot mark their own incentive as paid.');
      }
      const payoutRef = field(input.payoutReference, 'payout reference', 100);
      await tx.execute(
        tx.raw.sql`
          UPDATE "HrIncentive"
          SET status = 'paid', "paidAt" = now(), "paidById" = ${actor.id}::int4,
            "payoutReference" = ${payoutRef}, version = version + 1
          WHERE id = ${incentiveId}::int4
        `
          .affectedCount()
          .build(),
      );
      await audit(
        tx,
        actor.id,
        'people.incentive_paid',
        `hr_incentive:${incentiveId}`,
        `Marked ${hrIncentiveNumber(incentiveId)} paid`,
      );
      return { id: incentiveId, status: 'paid' as HrIncentiveStatus };
    }

    if (row.status !== 'proposed') {
      throw new InputError(`A ${row.status} incentive cannot be modified.`);
    }

    if (action === 'approve') {
      if (actor.id === row.proposedById || actor.id === row.userId) {
        throw new AccessError(
          'An independent approver (different from proposer and recipient) is required to approve an incentive.',
        );
      }
      const note = optionalText(input.note, 'approval note', 400) ?? 'Approved by HR / management';
      await tx.execute(
        tx.raw.sql`
          UPDATE "HrIncentive"
          SET status = 'approved', "decidedById" = ${actor.id}::int4,
            "decidedAt" = now(), "decisionNote" = ${note}, version = version + 1
          WHERE id = ${incentiveId}::int4
        `
          .affectedCount()
          .build(),
      );
      await audit(
        tx,
        actor.id,
        'people.incentive_approved',
        `hr_incentive:${incentiveId}`,
        `Approved ${hrIncentiveNumber(incentiveId)}`,
      );
      return { id: incentiveId, status: 'approved' as HrIncentiveStatus };
    }

    if (action === 'reject' && actor.id === row.userId) {
      throw new AccessError('Employees cannot reject their own incentive.');
    }

    const nextStatus: HrIncentiveStatus = action === 'reject' ? 'rejected' : 'cancelled';
    const reason = requiredNote(
      input.note,
      action === 'reject' ? 'reason for rejecting incentive' : 'reason for cancelling incentive',
    );
    await tx.execute(
      tx.raw.sql`
        UPDATE "HrIncentive"
        SET status = ${nextStatus}, "decidedById" = ${actor.id}::int4,
          "decidedAt" = now(), "decisionNote" = ${reason}, version = version + 1
        WHERE id = ${incentiveId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      `people.incentive_${nextStatus}`,
      `hr_incentive:${incentiveId}`,
      `${action === 'reject' ? 'Rejected' : 'Cancelled'} ${hrIncentiveNumber(incentiveId)}`,
    );
    return { id: incentiveId, status: nextStatus };
  });
}
