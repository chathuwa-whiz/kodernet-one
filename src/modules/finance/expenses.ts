import 'server-only';
import { addCalendarDays, colomboToday } from '@/lib/format';
import { centsToDecimal, decimalToCents, isCurrencyCode, normalizeCurrency, parseMoney } from '@/lib/money';
import { field, InputError } from '@/modules/identity/policy';
import { audit, authorize, type Tx } from '@/modules/identity/store';
import {
  calendarDate,
  expectedVersion,
  optionalParagraph,
  optionalText,
  positiveId,
  requiredNote,
} from '@/modules/sales/shared';
import { db } from '@/prisma/db';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_PAGE_SIZE,
  EXPENSE_PAYMENT_STATES,
  MAX_EXPENSE_PAGE,
  expenseNumber,
  expenseState,
  type CandidateDebitTransaction,
  type ExpenseAllocationRecord,
  type ExpenseCategory,
  type ExpenseDetailView,
  type ExpensePaymentState,
  type ExpenseRow,
  type ExpenseStatus,
  type ExpensesWorkspaceView,
} from './expenses-types';

// Lock order for every command that touches both tables: expense -> bank transaction.

function parseStateFilter(value: unknown): ExpensePaymentState | 'all' {
  return typeof value === 'string' && (EXPENSE_PAYMENT_STATES as readonly string[]).includes(value)
    ? (value as ExpensePaymentState)
    : 'all';
}

function parseCategoryFilter(value: unknown): ExpenseCategory | 'all' {
  return typeof value === 'string' && (EXPENSE_CATEGORIES as readonly string[]).includes(value)
    ? (value as ExpenseCategory)
    : 'all';
}

function parseCategory(value: unknown): ExpenseCategory {
  if (typeof value === 'string' && (EXPENSE_CATEGORIES as readonly string[]).includes(value)) {
    return value as ExpenseCategory;
  }
  throw new InputError('Choose an expense category.');
}

function parsePositiveAmount(value: unknown, label: string): { cents: bigint; text: string } {
  const raw = typeof value === 'number' ? String(value) : typeof value === 'string' ? value : '';
  const parsed = parseMoney(raw);
  if (!parsed.ok) throw new InputError(`${label} ${parsed.reason}.`);
  if (parsed.cents <= BigInt(0)) throw new InputError(`${label} must be greater than zero.`);
  return { cents: parsed.cents, text: centsToDecimal(parsed.cents) };
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function getExpensesWorkspace(
  token: string | undefined,
  filters: { state?: unknown; category?: unknown; page?: unknown } = {},
): Promise<ExpensesWorkspaceView> {
  const state = parseStateFilter(filters.state);
  const category = parseCategoryFilter(filters.category);
  const pageNumber = Number(filters.page);
  const requestedPage =
    Number.isSafeInteger(pageNumber) && pageNumber >= 1 ? Math.min(pageNumber, MAX_EXPENSE_PAGE) : 1;
  const today = colomboToday();
  const hasState = state !== 'all';
  const hasCategory = category !== 'all';

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'finance.read');

    const countRows = await tx.query(
      tx.raw.sql`
        WITH st AS (
          SELECT CASE
              WHEN e.status <> 'approved' THEN e.status
              WHEN COALESCE(p.paid, 0) <= 0 THEN 'unpaid'
              WHEN COALESCE(p.paid, 0) >= e.amount THEN 'paid'
              ELSE 'partial'
            END AS state
          FROM "FinanceExpense" e
          LEFT JOIN LATERAL (
            SELECT SUM(a.amount) AS paid FROM "FinanceExpenseAllocation" a
            WHERE a."expenseId" = e.id AND a."reversedAt" IS NULL
          ) p ON true
        )
        SELECT state, COUNT(*)::int AS cnt FROM st GROUP BY state
      `
        .returnsRow({ state: 'pg/text@1', cnt: 'pg/int4@1' })
        .build(),
    );
    const stateCounts = Object.fromEntries(
      EXPENSE_PAYMENT_STATES.map((s) => [s, 0]),
    ) as Record<ExpensePaymentState, number>;
    for (const row of countRows) {
      if (row.state in stateCounts) stateCounts[row.state as ExpensePaymentState] = row.cnt;
    }

    const totals = await tx.query(
      tx.raw.sql`
        SELECT e.currency::text AS currency,
          COALESCE(SUM(CASE WHEN e.status = 'submitted' THEN e.amount ELSE 0 END), 0)::numeric(18,2)::text AS "pendingApproval",
          COALESCE(SUM(CASE WHEN e.status = 'approved' THEN GREATEST(e.amount - COALESCE(p.paid, 0), 0) ELSE 0 END), 0)::numeric(18,2)::text AS "approvedUnpaid",
          COALESCE(SUM(CASE WHEN e.status = 'approved' THEN COALESCE(p.paid, 0) ELSE 0 END), 0)::numeric(18,2)::text AS paid
        FROM "FinanceExpense" e
        LEFT JOIN LATERAL (
          SELECT SUM(a.amount) AS paid FROM "FinanceExpenseAllocation" a
          WHERE a."expenseId" = e.id AND a."reversedAt" IS NULL
        ) p ON true
        GROUP BY e.currency
        ORDER BY e.currency
      `
        .returnsRow({
          currency: 'pg/text@1',
          pendingApproval: 'pg/text@1',
          approvedUnpaid: 'pg/text@1',
          paid: 'pg/text@1',
        })
        .build(),
    );

    const [{ matching }] = await tx.query(
      tx.raw.sql`
        WITH st AS (
          SELECT e.category,
            CASE
              WHEN e.status <> 'approved' THEN e.status
              WHEN COALESCE(p.paid, 0) <= 0 THEN 'unpaid'
              WHEN COALESCE(p.paid, 0) >= e.amount THEN 'paid'
              ELSE 'partial'
            END AS state
          FROM "FinanceExpense" e
          LEFT JOIN LATERAL (
            SELECT SUM(a.amount) AS paid FROM "FinanceExpenseAllocation" a
            WHERE a."expenseId" = e.id AND a."reversedAt" IS NULL
          ) p ON true
        )
        SELECT COUNT(*)::int AS matching FROM st
        WHERE (NOT ${hasState}::boolean OR state = ${hasState ? state : ''})
          AND (NOT ${hasCategory}::boolean OR category = ${hasCategory ? category : ''})
      `
        .returnsRow({ matching: 'pg/int4@1' })
        .build(),
    );
    const pageCount = Math.max(1, Math.min(MAX_EXPENSE_PAGE, Math.ceil(matching / EXPENSE_PAGE_SIZE)));
    const page = Math.min(requestedPage, pageCount);
    const offset = (page - 1) * EXPENSE_PAGE_SIZE;

    const expenseRows = await tx.query(
      tx.raw.sql`
        WITH enriched AS (
          SELECT e.id, e."vendorName", e.category, e.description, e."expenseDate"::text AS "expenseDate",
            e.currency::text AS currency, e.amount::text AS amount,
            COALESCE(p.paid, 0)::numeric(18,2)::text AS paid,
            GREATEST(e.amount - COALESCE(p.paid, 0), 0)::numeric(18,2)::text AS remaining,
            e.status, e.reference::text AS reference,
            COALESCE(u.name, u.email) AS "submittedByName", e."createdAt",
            CASE
              WHEN e.status <> 'approved' THEN e.status
              WHEN COALESCE(p.paid, 0) <= 0 THEN 'unpaid'
              WHEN COALESCE(p.paid, 0) >= e.amount THEN 'paid'
              ELSE 'partial'
            END AS state
          FROM "FinanceExpense" e
          LEFT JOIN "User" u ON u.id = e."submittedById"
          LEFT JOIN LATERAL (
            SELECT SUM(a.amount) AS paid FROM "FinanceExpenseAllocation" a
            WHERE a."expenseId" = e.id AND a."reversedAt" IS NULL
          ) p ON true
        )
        SELECT id, "vendorName", category, description, "expenseDate", currency, amount, paid, remaining,
          status, state, reference, "submittedByName", "createdAt"
        FROM enriched
        WHERE (NOT ${hasState}::boolean OR state = ${hasState ? state : ''})
          AND (NOT ${hasCategory}::boolean OR category = ${hasCategory ? category : ''})
        ORDER BY "expenseDate" DESC, id DESC
        LIMIT ${EXPENSE_PAGE_SIZE}::int4 OFFSET ${offset}::int4
      `
        .returnsRow({
          id: 'pg/int4@1',
          vendorName: 'pg/text@1',
          category: 'pg/text@1',
          description: 'pg/text@1',
          expenseDate: 'pg/text@1',
          currency: 'pg/text@1',
          amount: 'pg/text@1',
          paid: 'pg/text@1',
          remaining: 'pg/text@1',
          status: 'pg/text@1',
          state: 'pg/text@1',
          reference: 'pg/text@1',
          submittedByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );

    const queueRows = await tx.query(
      tx.raw.sql`
        SELECT e.id, e."vendorName", e.category, e.description, e."expenseDate"::text AS "expenseDate",
          e.currency::text AS currency, e.amount::text AS amount,
          '0.00'::text AS paid, e.amount::text AS remaining,
          e.status, 'submitted'::text AS state, e.reference::text AS reference,
          COALESCE(u.name, u.email) AS "submittedByName", e."createdAt"
        FROM "FinanceExpense" e
        LEFT JOIN "User" u ON u.id = e."submittedById"
        WHERE e.status = 'submitted'
        ORDER BY e."createdAt" ASC, e.id ASC
        LIMIT 50
      `
        .returnsRow({
          id: 'pg/int4@1',
          vendorName: 'pg/text@1',
          category: 'pg/text@1',
          description: 'pg/text@1',
          expenseDate: 'pg/text@1',
          currency: 'pg/text@1',
          amount: 'pg/text@1',
          paid: 'pg/text@1',
          remaining: 'pg/text@1',
          status: 'pg/text@1',
          state: 'pg/text@1',
          reference: 'pg/text@1',
          submittedByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );

    const mapRow = (row: (typeof expenseRows)[number]): ExpenseRow => ({
      ...row,
      category: row.category as ExpenseCategory,
      status: row.status as ExpenseStatus,
      state: row.state as ExpensePaymentState,
      createdAt: row.createdAt.toISOString(),
    });

    return {
      actorPermissions: actor.permissions,
      today,
      totals,
      stateCounts,
      expenses: expenseRows.map(mapRow),
      queue: queueRows.map(mapRow),
      filter: { state, category, page, pageCount, matching },
    };
  });
}

export async function getExpenseDetail(
  token: string | undefined,
  idInput: unknown,
): Promise<ExpenseDetailView> {
  const id = positiveId(idInput, 'expense');
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'finance.read');

    const [row] = await tx.query(
      tx.raw.sql`
        SELECT e.id, e."vendorName", e.category, e.description, e."expenseDate"::text AS "expenseDate",
          e.currency::text AS currency, e.amount::text AS amount,
          COALESCE(p.paid, 0)::numeric(18,2)::text AS paid,
          GREATEST(e.amount - COALESCE(p.paid, 0), 0)::numeric(18,2)::text AS remaining,
          e.status, e.reference::text AS reference, e.notes,
          e."submittedById", COALESCE(s.name, s.email) AS "submittedByName", e."createdAt",
          COALESCE(d.name, d.email) AS "decidedByName", e."decidedAt", e."decisionNote", e.version
        FROM "FinanceExpense" e
        LEFT JOIN "User" s ON s.id = e."submittedById"
        LEFT JOIN "User" d ON d.id = e."decidedById"
        LEFT JOIN LATERAL (
          SELECT SUM(a.amount) AS paid FROM "FinanceExpenseAllocation" a
          WHERE a."expenseId" = e.id AND a."reversedAt" IS NULL
        ) p ON true
        WHERE e.id = ${id}::int4
      `
        .returnsRow({
          id: 'pg/int4@1',
          vendorName: 'pg/text@1',
          category: 'pg/text@1',
          description: 'pg/text@1',
          expenseDate: 'pg/text@1',
          currency: 'pg/text@1',
          amount: 'pg/text@1',
          paid: 'pg/text@1',
          remaining: 'pg/text@1',
          status: 'pg/text@1',
          reference: 'pg/text@1',
          notes: 'pg/text@1',
          submittedById: 'pg/int4@1',
          submittedByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
          decidedByName: 'pg/text@1',
          decidedAt: 'pg/timestamptz-date@1',
          decisionNote: 'pg/text@1',
          version: 'pg/int4@1',
        })
        .build(),
    );
    if (!row) throw new InputError('Expense not found.');

    const allocationRows = await tx.query(
      tx.raw.sql`
        SELECT a.id, a."transactionId", fa.code::text AS "accountCode",
          t."bookingDate"::text AS "bookingDate", t.reference::text AS reference, t.description,
          a.amount::text AS amount, COALESCE(au.name, au.email) AS "allocatedByName", a."createdAt",
          a."reversedAt", COALESCE(ru.name, ru.email) AS "reversedByName", a."reverseReason"
        FROM "FinanceExpenseAllocation" a
        JOIN "FinanceBankTransaction" t ON t.id = a."transactionId"
        JOIN "FinanceAccount" fa ON fa.id = t."accountId"
        LEFT JOIN "User" au ON au.id = a."allocatedById"
        LEFT JOIN "User" ru ON ru.id = a."reversedById"
        WHERE a."expenseId" = ${id}::int4
        ORDER BY a."createdAt" DESC, a.id DESC
        LIMIT 100
      `
        .returnsRow({
          id: 'pg/int4@1',
          transactionId: 'pg/int4@1',
          accountCode: 'pg/text@1',
          bookingDate: 'pg/text@1',
          reference: 'pg/text@1',
          description: 'pg/text@1',
          amount: 'pg/text@1',
          allocatedByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
          reversedAt: 'pg/timestamptz-date@1',
          reversedByName: 'pg/text@1',
          reverseReason: 'pg/text@1',
        })
        .build(),
    );
    const allocations: ExpenseAllocationRecord[] = allocationRows.map((a) => ({
      ...a,
      createdAt: a.createdAt.toISOString(),
      reversedAt: a.reversedAt ? a.reversedAt.toISOString() : null,
    }));

    const status = row.status as ExpenseStatus;
    const state = expenseState({ status, amount: row.amount, paid: row.paid });
    let candidates: CandidateDebitTransaction[] = [];
    if (
      status === 'approved' &&
      decimalToCents(row.remaining) > BigInt(0) &&
      actor.permissions.includes('finance.review')
    ) {
      candidates = await tx.query(
        tx.raw.sql`
          SELECT t.id, fa.code::text AS "accountCode", t."bookingDate"::text AS "bookingDate",
            t.description, t.reference::text AS reference, t.currency::text AS currency,
            t.amount::text AS amount,
            (t.amount - COALESCE(used.total, 0))::numeric(18,2)::text AS remaining
          FROM "FinanceBankTransaction" t
          JOIN "FinanceAccount" fa ON fa.id = t."accountId"
          LEFT JOIN LATERAL (
            SELECT SUM(a.amount) AS total FROM "FinanceExpenseAllocation" a
            WHERE a."transactionId" = t.id AND a."reversedAt" IS NULL
          ) used ON true
          WHERE t.direction = 'debit'
            AND t.currency = ${row.currency}::char(3)
            AND t."reviewStatus" <> 'exception'
            AND (t.amount - COALESCE(used.total, 0)) > 0
          ORDER BY
            CASE WHEN (t.amount - COALESCE(used.total, 0)) = ${row.remaining}::numeric(18,2) THEN 0 ELSE 1 END,
            t."bookingDate" DESC, t.id DESC
          LIMIT 60
        `
          .returnsRow({
            id: 'pg/int4@1',
            accountCode: 'pg/text@1',
            bookingDate: 'pg/text@1',
            description: 'pg/text@1',
            reference: 'pg/text@1',
            currency: 'pg/text@1',
            amount: 'pg/text@1',
            remaining: 'pg/text@1',
          })
          .build(),
      );
    }

    return {
      actorId: actor.id,
      actorPermissions: actor.permissions,
      expense: {
        ...row,
        category: row.category as ExpenseCategory,
        status,
        state,
        createdAt: row.createdAt.toISOString(),
        decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
      },
      allocations,
      candidates,
    };
  });
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

export interface CreateExpenseInput {
  vendorName: unknown;
  category: unknown;
  description: unknown;
  expenseDate: unknown;
  currency?: unknown;
  amount: unknown;
  reference?: unknown;
  notes?: unknown;
}

export async function createExpense(
  token: string | undefined,
  input: CreateExpenseInput,
): Promise<{ id: number }> {
  const vendorName = field(input.vendorName, 'vendor or payee', 120);
  const category = parseCategory(input.category);
  const description = field(input.description, 'description', 300);
  const expenseDate = calendarDate(input.expenseDate, 'expense date');
  const today = colomboToday();
  if (expenseDate > addCalendarDays(today, 30)) {
    throw new InputError('The expense date cannot be more than 30 days in the future.');
  }
  const currency = normalizeCurrency(input.currency);
  if (!isCurrencyCode(currency)) throw new InputError('Use a 3-letter ISO currency code.');
  const { text: amount } = parsePositiveAmount(input.amount, 'Amount');
  const reference = optionalText(input.reference, 'invoice or receipt reference', 128);
  const notes = optionalParagraph(input.notes, 'notes', 1000);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'finance.manage');
    const [created] = await tx.query(
      tx.raw.sql`
        INSERT INTO "FinanceExpense" ("vendorName", category, description, "expenseDate", currency,
          amount, reference, notes, "submittedById")
        VALUES (${vendorName}, ${category}, ${description}, ${expenseDate}::date, ${currency}::char(3),
          ${amount}::numeric(18,2), NULLIF(${reference ?? ''}, ''), NULLIF(${notes ?? ''}, ''), ${actor.id}::int4)
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'finance.expense_submitted',
      `finance_expense:${created.id}`,
      `Submitted ${expenseNumber(created.id)} (${category}, ${currency} ${amount})`,
    );
    return { id: created.id };
  });
}

async function lockExpense(tx: Tx, expenseId: number) {
  const [expense] = await tx.query(
    tx.raw.sql`
      SELECT id, status, version, "submittedById", currency::text AS currency, amount::text AS amount
      FROM "FinanceExpense" WHERE id = ${expenseId}::int4 FOR UPDATE
    `
      .returnsRow({
        id: 'pg/int4@1',
        status: 'pg/text@1',
        version: 'pg/int4@1',
        submittedById: 'pg/int4@1',
        currency: 'pg/text@1',
        amount: 'pg/text@1',
      })
      .build(),
  );
  if (!expense) throw new InputError('Expense not found.');
  return { ...expense, status: expense.status as ExpenseStatus };
}

export async function approveExpense(
  token: string | undefined,
  input: { expenseId: unknown; note?: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const expenseId = positiveId(input.expenseId, 'expense');
  const version = expectedVersion(input.expectedVersion);
  const note = optionalText(input.note, 'approval note', 400) ?? 'Approved';

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'finance.review');
    const current = await lockExpense(tx, expenseId);
    if (current.version !== version) {
      throw new InputError('This expense was changed by someone else. Reload and try again.');
    }
    if (current.status !== 'submitted') {
      throw new InputError('Only expenses awaiting approval can be approved.');
    }
    if (current.submittedById === actor.id) {
      throw new InputError('Someone other than the person who submitted this expense must approve it.');
    }
    await tx.execute(
      tx.raw.sql`
        UPDATE "FinanceExpense"
        SET status = 'approved', "decidedById" = ${actor.id}::int4, "decidedAt" = now(),
          "decisionNote" = ${note}, version = version + 1
        WHERE id = ${expenseId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'finance.expense_approved',
      `finance_expense:${expenseId}`,
      `${expenseNumber(expenseId)}: ${note}`.slice(0, 400),
    );
    return { id: expenseId };
  });
}

export async function rejectExpense(
  token: string | undefined,
  input: { expenseId: unknown; reason: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const expenseId = positiveId(input.expenseId, 'expense');
  const version = expectedVersion(input.expectedVersion);
  const reason = requiredNote(input.reason, 'rejection reason');

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'finance.review');
    const current = await lockExpense(tx, expenseId);
    if (current.version !== version) {
      throw new InputError('This expense was changed by someone else. Reload and try again.');
    }
    if (current.status !== 'submitted') {
      throw new InputError('Only expenses awaiting approval can be rejected.');
    }
    await tx.execute(
      tx.raw.sql`
        UPDATE "FinanceExpense"
        SET status = 'rejected', "decidedById" = ${actor.id}::int4, "decidedAt" = now(),
          "decisionNote" = ${reason}, version = version + 1
        WHERE id = ${expenseId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'finance.expense_rejected',
      `finance_expense:${expenseId}`,
      `${expenseNumber(expenseId)}: ${reason}`.slice(0, 400),
    );
    return { id: expenseId };
  });
}

export async function withdrawExpense(
  token: string | undefined,
  input: { expenseId: unknown; reason: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const expenseId = positiveId(input.expenseId, 'expense');
  const version = expectedVersion(input.expectedVersion);
  const reason = requiredNote(input.reason, 'withdrawal reason');

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'finance.manage');
    const current = await lockExpense(tx, expenseId);
    if (current.version !== version) {
      throw new InputError('This expense was changed by someone else. Reload and try again.');
    }
    if (current.submittedById !== actor.id) {
      throw new InputError('Only the person who submitted this expense can withdraw it.');
    }
    if (current.status !== 'submitted') {
      throw new InputError('Only expenses awaiting approval can be withdrawn.');
    }
    await tx.execute(
      tx.raw.sql`
        UPDATE "FinanceExpense"
        SET status = 'withdrawn', "decidedById" = ${actor.id}::int4, "decidedAt" = now(),
          "decisionNote" = ${reason}, version = version + 1
        WHERE id = ${expenseId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'finance.expense_withdrawn',
      `finance_expense:${expenseId}`,
      `${expenseNumber(expenseId)}: ${reason}`.slice(0, 400),
    );
    return { id: expenseId };
  });
}

export async function cancelExpense(
  token: string | undefined,
  input: { expenseId: unknown; reason: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const expenseId = positiveId(input.expenseId, 'expense');
  const version = expectedVersion(input.expectedVersion);
  const reason = requiredNote(input.reason, 'cancellation reason');

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'finance.manage');
    const current = await lockExpense(tx, expenseId);
    if (current.version !== version) {
      throw new InputError('This expense was changed by someone else. Reload and try again.');
    }
    if (current.status !== 'approved') {
      throw new InputError('Only approved unpaid expenses can be cancelled.');
    }
    const [activeAlloc] = await tx.query(
      tx.raw.sql`
        SELECT id FROM "FinanceExpenseAllocation"
        WHERE "expenseId" = ${expenseId}::int4 AND "reversedAt" IS NULL
        LIMIT 1
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    if (activeAlloc) {
      throw new InputError('Reverse existing bank debit allocations before cancelling this expense.');
    }
    await tx.execute(
      tx.raw.sql`
        UPDATE "FinanceExpense"
        SET status = 'cancelled', "decidedById" = ${actor.id}::int4, "decidedAt" = now(),
          "decisionNote" = ${reason}, version = version + 1
        WHERE id = ${expenseId}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'finance.expense_cancelled',
      `finance_expense:${expenseId}`,
      `${expenseNumber(expenseId)}: ${reason}`.slice(0, 400),
    );
    return { id: expenseId };
  });
}

export async function allocateExpenseToDebit(
  token: string | undefined,
  input: { expenseId: unknown; transactionId: unknown; amount: unknown; expectedVersion: unknown },
): Promise<{ allocationId: number }> {
  const expenseId = positiveId(input.expenseId, 'expense');
  const transactionId = positiveId(input.transactionId, 'bank transaction');
  const version = expectedVersion(input.expectedVersion);
  const { cents: amountCents, text: amountText } = parsePositiveAmount(input.amount, 'Allocation amount');

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'finance.review');
    const current = await lockExpense(tx, expenseId);
    if (current.version !== version) {
      throw new InputError('This expense was changed by someone else. Reload and try again.');
    }
    if (current.status !== 'approved') {
      throw new InputError('Approve this expense before matching it to a bank debit.');
    }

    const [{ paid }] = await tx.query(
      tx.raw.sql`
        SELECT COALESCE(SUM(amount), 0)::numeric(18,2)::text AS paid
        FROM "FinanceExpenseAllocation"
        WHERE "expenseId" = ${expenseId}::int4 AND "reversedAt" IS NULL
      `
        .returnsRow({ paid: 'pg/text@1' })
        .build(),
    );
    const expenseRemainingCents = decimalToCents(current.amount) - decimalToCents(paid);
    if (amountCents > expenseRemainingCents) {
      throw new InputError(
        `Only ${current.currency} ${centsToDecimal(expenseRemainingCents)} remains unpaid on ${expenseNumber(expenseId)}.`,
      );
    }

    const [txn] = await tx.query(
      tx.raw.sql`
        SELECT id, direction, currency::text AS currency, amount::text AS amount, "reviewStatus"
        FROM "FinanceBankTransaction" WHERE id = ${transactionId}::int4 FOR UPDATE
      `
        .returnsRow({
          id: 'pg/int4@1',
          direction: 'pg/text@1',
          currency: 'pg/text@1',
          amount: 'pg/text@1',
          reviewStatus: 'pg/text@1',
        })
        .build(),
    );
    if (!txn) throw new InputError('Bank transaction not found.');
    if (txn.direction !== 'debit') {
      throw new InputError('Only a bank statement debit (money out) can back an expense payment.');
    }
    if (txn.currency !== current.currency) {
      throw new InputError(
        `This bank transaction is in ${txn.currency}, not ${current.currency}; no FX policy is configured.`,
      );
    }
    if (txn.reviewStatus === 'exception') {
      throw new InputError('Resolve this bank transaction in the exception queue before matching it.');
    }

    const [{ allocated }] = await tx.query(
      tx.raw.sql`
        SELECT COALESCE(SUM(amount), 0)::numeric(18,2)::text AS allocated
        FROM "FinanceExpenseAllocation"
        WHERE "transactionId" = ${transactionId}::int4 AND "reversedAt" IS NULL
      `
        .returnsRow({ allocated: 'pg/text@1' })
        .build(),
    );
    const txnRemainingCents = decimalToCents(txn.amount) - decimalToCents(allocated);
    if (amountCents > txnRemainingCents) {
      throw new InputError(
        `This bank debit has only ${txn.currency} ${centsToDecimal(txnRemainingCents)} unallocated.`,
      );
    }

    const [created] = await tx.query(
      tx.raw.sql`
        INSERT INTO "FinanceExpenseAllocation" ("expenseId", "transactionId", amount, "allocatedById")
        VALUES (${expenseId}::int4, ${transactionId}::int4, ${amountText}::numeric(18,2), ${actor.id}::int4)
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    await tx.execute(
      tx.raw.sql`UPDATE "FinanceExpense" SET version = version + 1 WHERE id = ${expenseId}::int4`
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'finance.expense_allocated',
      `finance_expense:${expenseId}/finance_txn:${transactionId}`,
      `Matched ${expenseNumber(expenseId)} (${current.currency} ${amountText}) to debit #${transactionId}`,
    );
    return { allocationId: created.id };
  });
}

export async function reverseExpenseAllocation(
  token: string | undefined,
  input: { allocationId: unknown; reason: unknown; expectedVersion: unknown },
): Promise<{ expenseId: number }> {
  const allocationId = positiveId(input.allocationId, 'allocation');
  const version = expectedVersion(input.expectedVersion);
  const reason = requiredNote(input.reason, 'reversal reason');

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'finance.review');
    const [peek] = await tx.query(
      tx.raw.sql`SELECT "expenseId" FROM "FinanceExpenseAllocation" WHERE id = ${allocationId}::int4`
        .returnsRow({ expenseId: 'pg/int4@1' })
        .build(),
    );
    if (!peek) throw new InputError('Allocation not found.');

    const current = await lockExpense(tx, peek.expenseId);
    if (current.version !== version) {
      throw new InputError('This expense was changed by someone else. Reload and try again.');
    }

    const [allocation] = await tx.query(
      tx.raw.sql`
        SELECT id, "transactionId", amount::text AS amount, "reversedAt"
        FROM "FinanceExpenseAllocation" WHERE id = ${allocationId}::int4 FOR UPDATE
      `
        .returnsRow({
          id: 'pg/int4@1',
          transactionId: 'pg/int4@1',
          amount: 'pg/text@1',
          reversedAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );
    if (!allocation) throw new InputError('Allocation not found.');
    if (allocation.reversedAt !== null) {
      throw new InputError('This allocation has already been reversed.');
    }

    await tx.execute(
      tx.raw.sql`
        UPDATE "FinanceExpenseAllocation"
        SET "reversedAt" = now(), "reversedById" = ${actor.id}::int4, "reverseReason" = ${reason}
        WHERE id = ${allocationId}::int4
      `
        .affectedCount()
        .build(),
    );
    await tx.execute(
      tx.raw.sql`UPDATE "FinanceExpense" SET version = version + 1 WHERE id = ${current.id}::int4`
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'finance.expense_allocation_reversed',
      `finance_expense:${current.id}/finance_txn:${allocation.transactionId}`,
      `Reversed ${current.currency} ${allocation.amount} on ${expenseNumber(current.id)}: ${reason}`.slice(0, 400),
    );
    return { expenseId: current.id };
  });
}
