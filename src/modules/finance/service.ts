import 'server-only';
import { createHash } from 'node:crypto';
import { colomboToday } from '@/lib/format';
import { field, InputError } from '@/modules/identity/policy';
import { audit, authorize, type Tx } from '@/modules/identity/store';
import { db } from '@/prisma/db';
import { centsToDecimal, DEFAULT_CURRENCY, isCurrencyCode, normalizeCurrency } from './money';
import {
  defaultStatementLabel,
  MAX_STATEMENT_LABEL,
  validateStatementEntries,
  type StatementRow,
} from './statement';
import {
  FINANCE_ACCOUNT_KINDS,
  MAX_TRANSACTION_PAGE,
  REVIEW_STATUSES,
  TRANSACTION_PAGE_SIZE,
  type FinanceAccountKind,
  type FinanceWorkspaceView,
  type ReviewStatus,
  type StatementRecordResult,
} from './types';

function sha256Hex(value: string) {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function fingerprintFor(accountId: number, row: StatementRow) {
  return sha256Hex(
    [
      accountId,
      row.bookingDate,
      row.direction,
      row.amount,
      row.description.toUpperCase(),
      row.reference ?? '',
      row.balanceAfter ?? '',
    ].join('\u001f'),
  );
}

const POSSIBLE_DUPLICATE_REASON =
  'Possible duplicate: an earlier import has a row with the same date, amount, direction, description and balance but no bank reference. Confirm whether these are separate funds.';

function positiveId(value: unknown, label: string) {
  const id = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  if (!Number.isSafeInteger(id) || id < 1 || id > 2_147_483_647) {
    throw new InputError(`Invalid ${label}.`);
  }
  return id;
}

function optionalText(value: unknown, label: string, max: number) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new InputError(`Enter a valid ${label}.`);
  const text = value.trim();
  if (!text) return null;
  return field(text, label, max);
}

function isUniqueViolation(error: unknown): boolean {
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

export function parseReviewStatus(value: unknown): ReviewStatus {
  if (typeof value === 'string' && (REVIEW_STATUSES as readonly string[]).includes(value)) {
    return value as ReviewStatus;
  }
  throw new InputError('Unknown review status.');
}

export async function getFinanceWorkspace(
  token: string | undefined,
  filters: { status?: unknown; accountId?: unknown; page?: unknown } = {},
): Promise<FinanceWorkspaceView> {
  const status =
    typeof filters.status === 'string' &&
    (REVIEW_STATUSES as readonly string[]).includes(filters.status)
      ? (filters.status as ReviewStatus)
      : 'all';
  const accountIdNumber = Number(filters.accountId);
  const accountId =
    Number.isSafeInteger(accountIdNumber) && accountIdNumber > 0 && accountIdNumber <= 2_147_483_647
      ? accountIdNumber
      : null;
  const pageNumber = Number(filters.page);
  const requestedPage =
    Number.isSafeInteger(pageNumber) && pageNumber >= 1
      ? Math.min(pageNumber, MAX_TRANSACTION_PAGE)
      : 1;

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'finance.read');

    const accountRows = await tx.query(
      tx.raw.sql`
        SELECT a.id, a.code::text AS code, a.name, a.kind, a.institution,
          a."accountMask"::text AS "accountMask", a.currency::text AS currency, a.active,
          COALESCE(t.cnt, 0)::int AS "transactionCount",
          COALESCE(t.pending, 0)::int AS "pendingCount",
          COALESCE(t.exceptions, 0)::int AS "exceptionCount",
          COALESCE(t.credits, 0)::numeric(18,2)::text AS "creditTotal",
          COALESCE(t.debits, 0)::numeric(18,2)::text AS "debitTotal",
          li."lastImportAt"
        FROM "FinanceAccount" a
        LEFT JOIN LATERAL (
          SELECT COUNT(*) AS cnt,
            COUNT(*) FILTER (WHERE "reviewStatus" = 'pending') AS pending,
            COUNT(*) FILTER (WHERE "reviewStatus" = 'exception') AS exceptions,
            SUM(amount) FILTER (WHERE direction = 'credit') AS credits,
            SUM(amount) FILTER (WHERE direction = 'debit') AS debits
          FROM "FinanceBankTransaction" WHERE "accountId" = a.id
        ) t ON true
        LEFT JOIN LATERAL (
          SELECT MAX("createdAt") AS "lastImportAt"
          FROM "FinanceStatementImport" WHERE "accountId" = a.id
        ) li ON true
        ORDER BY a.active DESC, a.code ASC
        LIMIT 100
      `
        .returnsRow({
          id: 'pg/int4@1',
          code: 'pg/text@1',
          name: 'pg/text@1',
          kind: 'pg/text@1',
          institution: 'pg/text@1',
          accountMask: 'pg/text@1',
          currency: 'pg/text@1',
          active: 'pg/bool@1',
          transactionCount: 'pg/int4@1',
          pendingCount: 'pg/int4@1',
          exceptionCount: 'pg/int4@1',
          creditTotal: 'pg/text@1',
          debitTotal: 'pg/text@1',
          lastImportAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );

    const totalRows = await tx.query(
      tx.raw.sql`
        SELECT currency::text AS currency,
          COALESCE(SUM(amount) FILTER (WHERE direction = 'credit'), 0)::numeric(18,2)::text AS "creditTotal",
          COALESCE(SUM(amount) FILTER (WHERE direction = 'debit'), 0)::numeric(18,2)::text AS "debitTotal",
          COUNT(*)::int AS "transactionCount"
        FROM "FinanceBankTransaction"
        GROUP BY currency
        ORDER BY currency
      `
        .returnsRow({
          currency: 'pg/text@1',
          creditTotal: 'pg/text@1',
          debitTotal: 'pg/text@1',
          transactionCount: 'pg/int4@1',
        })
        .build(),
    );

    const statusRows = await tx.query(
      tx.raw.sql`
        SELECT "reviewStatus" AS status, COUNT(*)::int AS cnt
        FROM "FinanceBankTransaction"
        GROUP BY "reviewStatus"
      `
        .returnsRow({ status: 'pg/text@1', cnt: 'pg/int4@1' })
        .build(),
    );
    const statusCounts: Record<ReviewStatus, number> = { pending: 0, reviewed: 0, exception: 0 };
    for (const row of statusRows) {
      if ((REVIEW_STATUSES as readonly string[]).includes(row.status)) {
        statusCounts[row.status as ReviewStatus] = row.cnt;
      }
    }

    const importRows = await tx.query(
      tx.raw.sql`
        SELECT i.id, a.code::text AS "accountCode", i."fileName", i."fileSha256"::text AS "fileSha256",
          i."fileBytes", i.format::text AS format, i.currency::text AS currency, i."rowCount",
          i."importedCount", i."duplicateCount", i."flaggedCount",
          i."creditTotal"::text AS "creditTotal", i."debitTotal"::text AS "debitTotal",
          i."periodStart"::text AS "periodStart", i."periodEnd"::text AS "periodEnd",
          COALESCE(u.name, u.email) AS "importedByName", i."createdAt"
        FROM "FinanceStatementImport" i
        JOIN "FinanceAccount" a ON a.id = i."accountId"
        LEFT JOIN "User" u ON u.id = i."importedById"
        WHERE (NOT ${accountId !== null}::boolean OR i."accountId" = ${accountId ?? 0}::int4)
        ORDER BY i."createdAt" DESC, i.id DESC
        LIMIT 20
      `
        .returnsRow({
          id: 'pg/int4@1',
          accountCode: 'pg/text@1',
          fileName: 'pg/text@1',
          fileSha256: 'pg/text@1',
          fileBytes: 'pg/int4@1',
          format: 'pg/text@1',
          currency: 'pg/text@1',
          rowCount: 'pg/int4@1',
          importedCount: 'pg/int4@1',
          duplicateCount: 'pg/int4@1',
          flaggedCount: 'pg/int4@1',
          creditTotal: 'pg/text@1',
          debitTotal: 'pg/text@1',
          periodStart: 'pg/text@1',
          periodEnd: 'pg/text@1',
          importedByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );

    const hasStatus = status !== 'all';
    const [{ matching }] = await tx.query(
      tx.raw.sql`
        SELECT COUNT(*)::int AS matching FROM "FinanceBankTransaction"
        WHERE (NOT ${hasStatus}::boolean OR "reviewStatus" = ${hasStatus ? status : ''})
          AND (NOT ${accountId !== null}::boolean OR "accountId" = ${accountId ?? 0}::int4)
      `
        .returnsRow({ matching: 'pg/int4@1' })
        .build(),
    );
    const pageCount = Math.max(
      1,
      Math.min(MAX_TRANSACTION_PAGE, Math.ceil(matching / TRANSACTION_PAGE_SIZE)),
    );
    const page = Math.min(requestedPage, pageCount);
    const offset = (page - 1) * TRANSACTION_PAGE_SIZE;

    const transactionRows = await tx.query(
      tx.raw.sql`
        SELECT t.id, a.code::text AS "accountCode", t."importId", t."sourceLine",
          t."bookingDate"::text AS "bookingDate", t."valueDate"::text AS "valueDate",
          t.description, t.reference::text AS reference, t.direction,
          t.amount::text AS amount, t.currency::text AS currency,
          t."balanceAfter"::text AS "balanceAfter", t."reviewStatus", t."exceptionReason",
          t.version, r.note AS "lastReviewNote", r."actorName" AS "lastReviewedByName",
          r."createdAt" AS "lastReviewedAt"
        FROM "FinanceBankTransaction" t
        JOIN "FinanceAccount" a ON a.id = t."accountId"
        LEFT JOIN LATERAL (
          SELECT v.note, COALESCE(u.name, u.email) AS "actorName", v."createdAt"
          FROM "FinanceTransactionReview" v
          LEFT JOIN "User" u ON u.id = v."actorId"
          WHERE v."transactionId" = t.id
          ORDER BY v."createdAt" DESC, v.id DESC
          LIMIT 1
        ) r ON true
        WHERE (NOT ${hasStatus}::boolean OR t."reviewStatus" = ${hasStatus ? status : ''})
          AND (NOT ${accountId !== null}::boolean OR t."accountId" = ${accountId ?? 0}::int4)
        ORDER BY t."bookingDate" DESC, t.id DESC
        LIMIT ${TRANSACTION_PAGE_SIZE}::int4 OFFSET ${offset}::int4
      `
        .returnsRow({
          id: 'pg/int4@1',
          accountCode: 'pg/text@1',
          importId: 'pg/int4@1',
          sourceLine: 'pg/int4@1',
          bookingDate: 'pg/text@1',
          valueDate: 'pg/text@1',
          description: 'pg/text@1',
          reference: 'pg/text@1',
          direction: 'pg/text@1',
          amount: 'pg/text@1',
          currency: 'pg/text@1',
          balanceAfter: 'pg/text@1',
          reviewStatus: 'pg/text@1',
          exceptionReason: 'pg/text@1',
          version: 'pg/int4@1',
          lastReviewNote: 'pg/text@1',
          lastReviewedByName: 'pg/text@1',
          lastReviewedAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );

    return {
      actorPermissions: actor.permissions,
      today: colomboToday(),
      accounts: accountRows.map((a) => ({
        ...a,
        kind: a.kind as FinanceAccountKind,
        lastImportAt: a.lastImportAt ? a.lastImportAt.toISOString() : null,
      })),
      imports: importRows.map((i) => ({ ...i, createdAt: i.createdAt.toISOString() })),
      transactions: transactionRows.map((t) => ({
        ...t,
        direction: t.direction === 'debit' ? 'debit' : 'credit',
        reviewStatus: t.reviewStatus as ReviewStatus,
        lastReviewedAt: t.lastReviewedAt ? t.lastReviewedAt.toISOString() : null,
      })),
      totals: totalRows,
      statusCounts,
      filter: { status, accountId, page, pageCount, matching },
    };
  });
}

export async function createFinanceAccount(
  token: string | undefined,
  input: {
    code: unknown;
    name: unknown;
    kind: unknown;
    institution?: unknown;
    accountMask?: unknown;
    currency?: unknown;
  },
): Promise<{ id: number; code: string }> {
  const code = field(input.code, 'account code', 32).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{1,31}$/.test(code)) {
    throw new InputError('Account codes use 2-32 letters, digits or hyphens, e.g. BOC-CURRENT.');
  }
  const name = field(input.name, 'account name', 120);
  const kind = input.kind;
  if (typeof kind !== 'string' || !(FINANCE_ACCOUNT_KINDS as readonly string[]).includes(kind)) {
    throw new InputError('Choose an account type.');
  }
  const institution = optionalText(input.institution, 'institution name', 120);
  const accountMask = optionalText(input.accountMask, 'account number ending', 4);
  if (accountMask !== null && !/^\d{4}$/.test(accountMask)) {
    throw new InputError('Enter only the last 4 digits of the account number.');
  }
  const currency = normalizeCurrency(input.currency ?? DEFAULT_CURRENCY);
  if (!isCurrencyCode(currency)) throw new InputError('Use a 3-letter ISO currency code.');

  try {
    return await db.transaction(async (tx) => {
      const actor = await authorize(tx, token, 'finance.manage');
      const [existing] = await tx.query(
        tx.raw.sql`SELECT id FROM "FinanceAccount" WHERE code = ${code}`
          .returnsRow({ id: 'pg/int4@1' })
          .build(),
      );
      if (existing) throw new InputError('An account with this code already exists.');
      const [created] = await tx.query(
        tx.raw.sql`
          INSERT INTO "FinanceAccount" (code, name, kind, institution, "accountMask", currency, "createdById")
          VALUES (${code}, ${name}, ${kind}, NULLIF(${institution ?? ''}, ''), NULLIF(${accountMask ?? ''}, ''),
            ${currency}::char(3), ${actor.id}::int4)
          RETURNING id
        `
          .returnsRow({ id: 'pg/int4@1' })
          .build(),
      );
      await audit(
        tx,
        actor.id,
        'finance.account_created',
        `finance_account:${created.id}`,
        `Created ${kind} source account ${code} (${currency})`,
      );
      return { id: created.id, code };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new InputError('An account with this code already exists.');
    }
    throw error;
  }
}

export async function setFinanceAccountActive(
  token: string | undefined,
  input: { accountId: unknown; active: boolean; reason: unknown },
) {
  const accountId = positiveId(input.accountId, 'account');
  const reason = field(input.reason, 'reason', 400);
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'finance.manage');
    const [account] = await tx.query(
      tx.raw.sql`SELECT id, code::text AS code, active FROM "FinanceAccount" WHERE id = ${accountId}::int4 FOR UPDATE`
        .returnsRow({ id: 'pg/int4@1', code: 'pg/text@1', active: 'pg/bool@1' })
        .build(),
    );
    if (!account) throw new InputError('Account not found.');
    if (account.active === input.active) {
      throw new InputError(input.active ? 'Account is already active.' : 'Account is already inactive.');
    }
    await tx.execute(
      tx.raw.sql`UPDATE "FinanceAccount" SET active = ${input.active}::boolean WHERE id = ${accountId}::int4`
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      input.active ? 'finance.account_activated' : 'finance.account_deactivated',
      `finance_account:${accountId}`,
      `${account.code}: ${reason}`,
    );
    return { id: accountId, active: input.active };
  });
}

interface ClassifiedRow {
  row: StatementRow;
  fingerprint: string;
  outcome: 'imported' | 'duplicate';
  existingId: number | null;
  flagged: boolean;
}

/**
 * Records one form-submitted statement atomically. The whole statement is rejected on
 * any invalid entry, on a repeated submission (same SHA-256 for the account), or on a
 * bank reference that already exists with different details. Entries whose reference was
 * already recorded with identical details are kept as duplicate lines linked to the
 * existing transaction. Entries without a reference that look identical to an earlier
 * record are saved and routed to the exception queue, never discarded.
 */
export async function recordStatement(
  token: string | undefined,
  input: {
    accountId: unknown;
    statementLabel?: unknown;
    entries: unknown;
    submissionId?: unknown;
  },
): Promise<StatementRecordResult> {
  const accountId = positiveId(input.accountId, 'account');
  const customLabel = optionalText(input.statementLabel, 'statement label', MAX_STATEMENT_LABEL);
  const submissionId = optionalText(input.submissionId, 'submission ID', 64);

  try {
    return await db.transaction(async (tx) => {
      const actor = await authorize(tx, token, 'finance.import');
      // Serializes statement writes per account so duplicate checks below are race-free.
      const [account] = await tx.query(
        tx.raw.sql`
          SELECT id, code::text AS code, currency::text AS currency, active
          FROM "FinanceAccount" WHERE id = ${accountId}::int4 FOR UPDATE
        `
          .returnsRow({
            id: 'pg/int4@1',
            code: 'pg/text@1',
            currency: 'pg/text@1',
            active: 'pg/bool@1',
          })
          .build(),
      );
      if (!account) throw new InputError('Account not found.');
      if (!account.active) throw new InputError('Statements cannot be added to an inactive account.');

      const validation = validateStatementEntries(input.entries, account.currency);
      if (!validation.ok) throw new InputError(validation.error);
      const statement = validation.value;
      const label = customLabel ?? defaultStatementLabel(statement.periodStart, statement.periodEnd);

      const canonicalPayload = JSON.stringify({
        accountId,
        format: statement.format,
        label,
        ...(submissionId ? { submissionId } : {}),
        entries: statement.rows.map((r) => ({
          bookingDate: r.bookingDate,
          valueDate: r.valueDate,
          direction: r.direction,
          amount: r.amount,
          description: r.description,
          reference: r.reference,
          balanceAfter: r.balanceAfter,
        })),
      });
      const payloadBytes = Buffer.byteLength(canonicalPayload, 'utf8');
      const payloadSha256 = sha256Hex(canonicalPayload);

      const [previous] = await tx.query(
        tx.raw.sql`
          SELECT id FROM "FinanceStatementImport"
          WHERE "accountId" = ${accountId}::int4 AND "fileSha256" = ${payloadSha256}::char(64)
        `
          .returnsRow({ id: 'pg/int4@1' })
          .build(),
      );
      if (previous) {
        throw new InputError(
          `This exact statement was already recorded into ${account.code} (statement #${previous.id}). Nothing was changed.`,
        );
      }

      const classified = await classifyRows(tx, accountId, statement.rows);
      const conflicts = classified.filter((c) => c.existingId === -1);
      if (conflicts.length) {
        throw new InputError(
          `Statement rejected; nothing was saved. ${conflicts
            .slice(0, 5)
            .map(
              (c) =>
                `Entry ${c.row.lineNumber}: reference "${c.row.reference}" was already recorded with different details.`,
            )
            .join(' ')}`,
        );
      }

      const fresh = classified.filter((c) => c.outcome === 'imported');
      const duplicates = classified.length - fresh.length;
      const flagged = fresh.filter((c) => c.flagged).length;

      const [created] = await tx.query(
        tx.raw.sql`
          INSERT INTO "FinanceStatementImport" ("accountId", "fileName", "fileSha256", "fileBytes", format,
            currency, "rowCount", "importedCount", "duplicateCount", "flaggedCount", "creditTotal",
            "debitTotal", "periodStart", "periodEnd", "importedById")
          VALUES (${accountId}::int4, ${label}, ${payloadSha256}::char(64), ${payloadBytes}::int4,
            ${statement.format}, ${account.currency}::char(3), ${classified.length}::int4,
            ${fresh.length}::int4, ${duplicates}::int4, ${flagged}::int4,
            ${centsToDecimal(statement.creditCents)}::numeric(18,2),
            ${centsToDecimal(statement.debitCents)}::numeric(18,2),
            ${statement.periodStart}::date, ${statement.periodEnd}::date, ${actor.id}::int4)
          RETURNING id
        `
          .returnsRow({ id: 'pg/int4@1' })
          .build(),
      );
      const importId = created.id;

      const transactionIds = new Map<number, number>();
      if (fresh.length) {
        const payload = JSON.stringify(
          fresh.map((c) => ({
            sourceLine: c.row.lineNumber,
            bookingDate: c.row.bookingDate,
            valueDate: c.row.valueDate,
            description: c.row.description,
            reference: c.row.reference,
            direction: c.row.direction,
            amount: c.row.amount,
            balanceAfter: c.row.balanceAfter,
            fingerprint: c.fingerprint,
            reviewStatus: c.flagged ? 'exception' : 'pending',
            exceptionReason: c.flagged ? POSSIBLE_DUPLICATE_REASON : null,
          })),
        );
        const inserted = await tx.query(
          tx.raw.sql`
            INSERT INTO "FinanceBankTransaction" ("accountId", "importId", "sourceLine", "bookingDate",
              "valueDate", description, reference, direction, amount, currency, "balanceAfter",
              fingerprint, "reviewStatus", "exceptionReason")
            SELECT ${accountId}::int4, ${importId}::int4, r."sourceLine", r."bookingDate", r."valueDate",
              r.description, r.reference, r.direction, r.amount, ${account.currency}::char(3),
              r."balanceAfter", r.fingerprint, r."reviewStatus", r."exceptionReason"
            FROM jsonb_to_recordset(${payload}::jsonb) AS r(
              "sourceLine" int4, "bookingDate" date, "valueDate" date, description text,
              reference varchar(128), direction text, amount numeric(18,2), "balanceAfter" numeric(18,2),
              fingerprint char(64), "reviewStatus" text, "exceptionReason" text)
            RETURNING id, "sourceLine"
          `
            .returnsRow({ id: 'pg/int4@1', sourceLine: 'pg/int4@1' })
            .build(),
        );
        for (const row of inserted) transactionIds.set(row.sourceLine, row.id);
      }

      const linePayload = JSON.stringify(
        classified.map((c) => {
          const transactionId =
            c.outcome === 'duplicate' ? c.existingId : transactionIds.get(c.row.lineNumber);
          if (!transactionId) throw new Error('Statement line lost its transaction.');
          return {
            lineNumber: c.row.lineNumber,
            rawText: c.row.rawText,
            outcome: c.outcome,
            transactionId,
          };
        }),
      );
      await tx.execute(
        tx.raw.sql`
          INSERT INTO "FinanceStatementLine" ("importId", "lineNumber", "rawText", outcome, "transactionId")
          SELECT ${importId}::int4, r."lineNumber", r."rawText", r.outcome, r."transactionId"
          FROM jsonb_to_recordset(${linePayload}::jsonb) AS r(
            "lineNumber" int4, "rawText" text, outcome text, "transactionId" int4)
        `
          .affectedCount()
          .build(),
      );

      await audit(
        tx,
        actor.id,
        'finance.statement_recorded',
        `finance_statement:${importId}/account:${account.code}`,
        `${label} (${classified.length} entries, ${fresh.length} new, ${duplicates} duplicate, ${flagged} flagged)`.slice(
          0,
          400,
        ),
      );

      return {
        importId,
        rowCount: classified.length,
        importedCount: fresh.length,
        duplicateCount: duplicates,
        flaggedCount: flagged,
      };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new InputError(
        'This statement matches an entry saved at the same moment. Reload and try again.',
      );
    }
    throw error;
  }
}

async function classifyRows(
  tx: Tx,
  accountId: number,
  rows: StatementRow[],
): Promise<ClassifiedRow[]> {
  const prints = rows.map((row) => fingerprintFor(accountId, row));
  const references = rows.flatMap((row) => (row.reference ? [row.reference] : []));
  const byReference = new Map<string, { id: number; fingerprint: string }>();
  if (references.length) {
    const existing = await tx.query(
      tx.raw.sql`
        SELECT id, reference::text AS reference, fingerprint::text AS fingerprint
        FROM "FinanceBankTransaction"
        WHERE "accountId" = ${accountId}::int4
          AND reference IN (SELECT value::varchar(128) FROM jsonb_array_elements_text(${JSON.stringify(references)}::jsonb) AS value)
      `
        .returnsRow({ id: 'pg/int4@1', reference: 'pg/text@1', fingerprint: 'pg/text@1' })
        .build(),
    );
    for (const row of existing) byReference.set(row.reference, row);
  }
  const unreferencedPrints = rows.flatMap((row, i) => (row.reference ? [] : [prints[i]]));
  const seenPrints = new Set<string>();
  if (unreferencedPrints.length) {
    const existing = await tx.query(
      tx.raw.sql`
        SELECT DISTINCT fingerprint::text AS fingerprint
        FROM "FinanceBankTransaction"
        WHERE "accountId" = ${accountId}::int4 AND reference IS NULL
          AND fingerprint IN (SELECT value::char(64) FROM jsonb_array_elements_text(${JSON.stringify(unreferencedPrints)}::jsonb) AS value)
      `
        .returnsRow({ fingerprint: 'pg/text@1' })
        .build(),
    );
    for (const row of existing) seenPrints.add(row.fingerprint);
  }

  return rows.map((row, i): ClassifiedRow => {
    const fingerprint = prints[i];
    const match = row.reference ? byReference.get(row.reference) : undefined;
    if (match) {
      // existingId -1 marks a conflicting reference; the caller rejects the file.
      return match.fingerprint === fingerprint
        ? { row, fingerprint, outcome: 'duplicate', existingId: match.id, flagged: false }
        : { row, fingerprint, outcome: 'duplicate', existingId: -1, flagged: false };
    }
    return {
      row,
      fingerprint,
      outcome: 'imported',
      existingId: null,
      flagged: !row.reference && seenPrints.has(fingerprint),
    };
  });
}

/**
 * Moves a statement transaction between review states with optimistic concurrency
 * (expectedVersion) and a row lock. Every transition is appended to
 * FinanceTransactionReview and AuditLog; nothing is overwritten silently.
 */
export async function reviewTransaction(
  token: string | undefined,
  input: { transactionId: unknown; status: unknown; note: unknown; expectedVersion: unknown },
): Promise<{ id: number; status: ReviewStatus; version: number }> {
  const transactionId = positiveId(input.transactionId, 'transaction');
  const nextStatus = parseReviewStatus(input.status);
  const expectedVersion = Number(input.expectedVersion);
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0) {
    throw new InputError('Reload the transaction before reviewing it.');
  }
  const rawNote = typeof input.note === 'string' ? input.note.trim() : '';

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'finance.review');
    const [current] = await tx.query(
      tx.raw.sql`
        SELECT id, "reviewStatus", version, "accountId"
        FROM "FinanceBankTransaction" WHERE id = ${transactionId}::int4 FOR UPDATE
      `
        .returnsRow({
          id: 'pg/int4@1',
          reviewStatus: 'pg/text@1',
          version: 'pg/int4@1',
          accountId: 'pg/int4@1',
        })
        .build(),
    );
    if (!current) throw new InputError('Transaction not found.');
    if (current.version !== expectedVersion) {
      throw new InputError('This transaction was reviewed by someone else. Reload and try again.');
    }
    const fromStatus = current.reviewStatus as ReviewStatus;
    if (fromStatus === nextStatus) {
      throw new InputError('The transaction already has this review status.');
    }
    // A note is optional only for the routine pending -> reviewed step.
    const noteRequired = !(fromStatus === 'pending' && nextStatus === 'reviewed');
    if (noteRequired && rawNote.length < 3) {
      throw new InputError(
        nextStatus === 'exception'
          ? 'Describe the exception (at least 3 characters).'
          : 'Explain this review change (at least 3 characters).',
      );
    }
    const note = rawNote ? field(rawNote, 'review note', 400) : 'Reviewed against statement';
    const nextVersion = current.version + 1;

    await tx.execute(
      tx.raw.sql`
        UPDATE "FinanceBankTransaction"
        SET "reviewStatus" = ${nextStatus}, "exceptionReason" = CASE WHEN ${nextStatus === 'exception'}::boolean THEN ${note} ELSE NULL END,
          version = ${nextVersion}::int4
        WHERE id = ${transactionId}::int4 AND version = ${expectedVersion}::int4
      `
        .affectedCount()
        .build(),
    );
    await tx.execute(
      tx.raw.sql`
        INSERT INTO "FinanceTransactionReview" ("transactionId", "fromStatus", "toStatus", note, "actorId")
        VALUES (${transactionId}::int4, ${fromStatus}, ${nextStatus}, ${note}, ${actor.id}::int4)
      `
        .affectedCount()
        .build(),
    );
    await audit(
      tx,
      actor.id,
      `finance.transaction_${nextStatus}`,
      `finance_txn:${transactionId}/account:${current.accountId}`,
      `${fromStatus} -> ${nextStatus}: ${note}`.slice(0, 400),
    );
    return { id: transactionId, status: nextStatus, version: nextVersion };
  });
}
