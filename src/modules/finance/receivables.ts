import 'server-only';
import { addCalendarDays, colomboToday } from '@/lib/format';
import { centsToDecimal, decimalToCents, parseMoney } from '@/lib/money';
import { AccessError, InputError, type Permission } from '@/modules/identity/policy';
import { audit, authorize, principal, type Tx } from '@/modules/identity/store';
import {
  calendarDate,
  expectedVersion,
  isUniqueViolation,
  optionalParagraph,
  optionalText,
  positiveId,
  requiredNote,
} from '@/modules/sales/shared';
import { orderNumber } from '@/modules/sales/types';
import { db } from '@/prisma/db';
import {
  CLAIM_METHODS,
  DEFAULT_DUE_DAYS,
  MAX_DUE_DAYS,
  MAX_RECEIVABLES_PAGE,
  PAYMENT_STATES,
  RECEIVABLES_PAGE_SIZE,
  claimNumber,
  invoiceNumber,
  type CandidateTransaction,
  type ClaimMethod,
  type ClaimRecord,
  type ClaimStatus,
  type InvoiceDetailView,
  type InvoiceRow,
  type InvoiceStatus,
  type OrderInvoiceSummary,
  type PaymentState,
  type ReceivablesWorkspaceView,
} from './receivables-types';

// Lock order for every command that touches several rows: order, claim, invoice, bank
// transaction. Using one order everywhere means concurrent commands wait for each other
// instead of deadlocking.

type Reader = Pick<Tx, 'query' | 'raw'>;

async function authorizeAny(tx: Reader, token: string | undefined, allowed: Permission[]) {
  const actor = await principal(tx, token);
  if (!actor || !allowed.some((permission) => actor.permissions.includes(permission))) {
    throw new AccessError('Access denied.');
  }
  return actor;
}

function parseState(value: unknown): PaymentState | 'all' {
  return typeof value === 'string' && (PAYMENT_STATES as readonly string[]).includes(value)
    ? (value as PaymentState)
    : 'all';
}

function parseMethod(value: unknown): ClaimMethod {
  if (typeof value === 'string' && (CLAIM_METHODS as readonly string[]).includes(value)) {
    return value as ClaimMethod;
  }
  throw new InputError('Choose how the customer paid.');
}

const invoiceMoneyColumns = {
  currency: 'pg/text@1',
  total: 'pg/text@1',
  verified: 'pg/text@1',
  pending: 'pg/text@1',
  balance: 'pg/text@1',
} as const;

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function orderInvoiceSummary(
  tx: Reader,
  orderId: number,
  today = colomboToday(),
): Promise<OrderInvoiceSummary | null> {
  const [row] = await tx.query(
    tx.raw.sql`
      SELECT i.id, i.status, i."dueDate"::text AS "dueDate", i.currency::text AS currency,
        i.total::text AS total,
        COALESCE(v.verified, 0)::numeric(18,2)::text AS verified,
        COALESCE(p.pending, 0)::numeric(18,2)::text AS pending,
        (i.total - COALESCE(v.verified, 0))::numeric(18,2)::text AS balance
      FROM "FinanceInvoice" i
      LEFT JOIN LATERAL (
        SELECT SUM(a.amount) AS verified FROM "FinanceAllocation" a
        JOIN "FinancePaymentClaim" c ON c.id = a."claimId"
        WHERE c."invoiceId" = i.id AND a."reversedAt" IS NULL
      ) v ON true
      LEFT JOIN LATERAL (
        SELECT SUM(amount) AS pending FROM "FinancePaymentClaim"
        WHERE "invoiceId" = i.id AND status = 'submitted'
      ) p ON true
      WHERE i."orderId" = ${orderId}::int4 AND i.status = 'issued'
    `
      .returnsRow({ id: 'pg/int4@1', status: 'pg/text@1', dueDate: 'pg/text@1', ...invoiceMoneyColumns })
      .build(),
  );
  if (!row) return null;
  const status = row.status as InvoiceStatus;
  const state = stateOf(status, row.total, row.verified, row.dueDate, today);
  return { ...row, status, state };
}

function stateOf(status: InvoiceStatus, total: string, verified: string, dueDate: string, today: string): PaymentState {
  if (status === 'void') return 'void';
  const paid = decimalToCents(verified);
  if (paid >= decimalToCents(total)) return 'paid';
  if (dueDate < today) return 'overdue';
  return paid > BigInt(0) ? 'partial' : 'unpaid';
}

export async function getReceivablesWorkspace(
  token: string | undefined,
  filters: { state?: unknown; page?: unknown } = {},
): Promise<ReceivablesWorkspaceView> {
  const state = parseState(filters.state);
  const pageNumber = Number(filters.page);
  const requestedPage =
    Number.isSafeInteger(pageNumber) && pageNumber >= 1 ? Math.min(pageNumber, MAX_RECEIVABLES_PAGE) : 1;
  const today = colomboToday();

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'finance.read');

    const countRows = await tx.query(
      tx.raw.sql`
        WITH st AS (
          SELECT CASE
              WHEN i.status = 'void' THEN 'void'
              WHEN COALESCE(v.verified, 0) >= i.total THEN 'paid'
              WHEN i."dueDate" < ${today}::date THEN 'overdue'
              WHEN COALESCE(v.verified, 0) > 0 THEN 'partial'
              ELSE 'unpaid'
            END AS state
          FROM "FinanceInvoice" i
          LEFT JOIN LATERAL (
            SELECT SUM(a.amount) AS verified FROM "FinanceAllocation" a
            JOIN "FinancePaymentClaim" c ON c.id = a."claimId"
            WHERE c."invoiceId" = i.id AND a."reversedAt" IS NULL
          ) v ON true
        )
        SELECT state, COUNT(*)::int AS cnt FROM st GROUP BY state
      `
        .returnsRow({ state: 'pg/text@1', cnt: 'pg/int4@1' })
        .build(),
    );
    const stateCounts: Record<PaymentState, number> = { unpaid: 0, partial: 0, paid: 0, overdue: 0, void: 0 };
    for (const row of countRows) {
      if ((PAYMENT_STATES as readonly string[]).includes(row.state)) stateCounts[row.state as PaymentState] = row.cnt;
    }
    const matching = state === 'all' ? Object.values(stateCounts).reduce((a, b) => a + b, 0) : stateCounts[state];
    const pageCount = Math.max(1, Math.min(MAX_RECEIVABLES_PAGE, Math.ceil(matching / RECEIVABLES_PAGE_SIZE)));
    const page = Math.min(requestedPage, pageCount);
    const offset = (page - 1) * RECEIVABLES_PAGE_SIZE;
    const hasState = state !== 'all';

    const invoiceRows = await tx.query(
      tx.raw.sql`
        WITH st AS (
          SELECT i.id, i."orderId", i.status, i.currency::text AS currency, i.total, i."businessName",
            i."issueDate", i."dueDate", COALESCE(v.verified, 0) AS verified, COALESCE(p.pending, 0) AS pending,
            CASE
              WHEN i.status = 'void' THEN 'void'
              WHEN COALESCE(v.verified, 0) >= i.total THEN 'paid'
              WHEN i."dueDate" < ${today}::date THEN 'overdue'
              WHEN COALESCE(v.verified, 0) > 0 THEN 'partial'
              ELSE 'unpaid'
            END AS state
          FROM "FinanceInvoice" i
          LEFT JOIN LATERAL (
            SELECT SUM(a.amount) AS verified FROM "FinanceAllocation" a
            JOIN "FinancePaymentClaim" c ON c.id = a."claimId"
            WHERE c."invoiceId" = i.id AND a."reversedAt" IS NULL
          ) v ON true
          LEFT JOIN LATERAL (
            SELECT SUM(amount) AS pending FROM "FinancePaymentClaim"
            WHERE "invoiceId" = i.id AND status = 'submitted'
          ) p ON true
        )
        SELECT id, "orderId", status, state, currency, total::text AS total,
          verified::numeric(18,2)::text AS verified, pending::numeric(18,2)::text AS pending,
          (total - verified)::numeric(18,2)::text AS balance, "businessName",
          "issueDate"::text AS "issueDate", "dueDate"::text AS "dueDate"
        FROM st
        WHERE (NOT ${hasState}::boolean OR state = ${hasState ? state : ''})
        ORDER BY "issueDate" DESC, id DESC
        LIMIT ${RECEIVABLES_PAGE_SIZE}::int4 OFFSET ${offset}::int4
      `
        .returnsRow({
          id: 'pg/int4@1',
          orderId: 'pg/int4@1',
          status: 'pg/text@1',
          state: 'pg/text@1',
          ...invoiceMoneyColumns,
          businessName: 'pg/text@1',
          issueDate: 'pg/text@1',
          dueDate: 'pg/text@1',
        })
        .build(),
    );

    const totals = await tx.query(
      tx.raw.sql`
        WITH st AS (
          SELECT i.currency::text AS currency, i.total, i."dueDate", COALESCE(v.verified, 0) AS verified,
            COALESCE(p.pending, 0) AS pending
          FROM "FinanceInvoice" i
          LEFT JOIN LATERAL (
            SELECT SUM(a.amount) AS verified FROM "FinanceAllocation" a
            JOIN "FinancePaymentClaim" c ON c.id = a."claimId"
            WHERE c."invoiceId" = i.id AND a."reversedAt" IS NULL
          ) v ON true
          LEFT JOIN LATERAL (
            SELECT SUM(amount) AS pending FROM "FinancePaymentClaim"
            WHERE "invoiceId" = i.id AND status = 'submitted'
          ) p ON true
          WHERE i.status = 'issued'
        )
        SELECT currency,
          COALESCE(SUM(total - verified), 0)::numeric(18,2)::text AS outstanding,
          COALESCE(SUM(total - verified) FILTER (WHERE "dueDate" < ${today}::date AND verified < total), 0)::numeric(18,2)::text AS overdue,
          COALESCE(SUM(pending), 0)::numeric(18,2)::text AS "pendingClaims",
          COALESCE(SUM(verified), 0)::numeric(18,2)::text AS verified
        FROM st GROUP BY currency ORDER BY currency
      `
        .returnsRow({
          currency: 'pg/text@1',
          outstanding: 'pg/text@1',
          overdue: 'pg/text@1',
          pendingClaims: 'pg/text@1',
          verified: 'pg/text@1',
        })
        .build(),
    );

    const queue = await tx.query(
      tx.raw.sql`
        SELECT c.id, c."invoiceId", i."businessName", i.currency::text AS currency, c.amount::text AS amount,
          c.method, c."paidOn"::text AS "paidOn", COALESCE(u.name, u.email) AS "claimedByName", c."createdAt"
        FROM "FinancePaymentClaim" c
        JOIN "FinanceInvoice" i ON i.id = c."invoiceId"
        LEFT JOIN "User" u ON u.id = c."claimedById"
        WHERE c.status = 'submitted'
        ORDER BY c."createdAt" ASC, c.id ASC
        LIMIT 50
      `
        .returnsRow({
          id: 'pg/int4@1',
          invoiceId: 'pg/int4@1',
          businessName: 'pg/text@1',
          currency: 'pg/text@1',
          amount: 'pg/text@1',
          method: 'pg/text@1',
          paidOn: 'pg/text@1',
          claimedByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );

    return {
      actorPermissions: actor.permissions,
      today,
      totals,
      stateCounts,
      invoices: invoiceRows.map(
        (row): InvoiceRow => ({
          ...row,
          status: row.status as InvoiceStatus,
          state: row.state as PaymentState,
        }),
      ),
      queue: queue.map((row) => ({ ...row, method: row.method as ClaimMethod, createdAt: row.createdAt.toISOString() })),
      filter: { state, page, pageCount, matching },
    };
  });
}

export async function getInvoiceDetail(token: string | undefined, idInput: unknown): Promise<InvoiceDetailView> {
  const id = positiveId(idInput, 'invoice');
  const today = colomboToday();
  return db.transaction(async (tx) => {
    const actor = await authorizeAny(tx, token, ['finance.read', 'sales.read']);
    const [row] = await tx.query(
      tx.raw.sql`
        SELECT i.id, i."orderId", i.status, i.currency::text AS currency, i.subtotal::text AS subtotal,
          i."discountTotal"::text AS "discountTotal", i.total::text AS total,
          COALESCE(v.verified, 0)::numeric(18,2)::text AS verified,
          COALESCE(p.pending, 0)::numeric(18,2)::text AS pending,
          (i.total - COALESCE(v.verified, 0))::numeric(18,2)::text AS balance,
          i."businessName", i."contactName", i.phone, i.email, i.terms, i.notes,
          i."issueDate"::text AS "issueDate", i."dueDate"::text AS "dueDate",
          COALESCE(c.name, c.email) AS "issuedByName", i."createdAt",
          COALESCE(x.name, x.email) AS "voidedByName", i."voidedAt", i."voidReason", i.version
        FROM "FinanceInvoice" i
        LEFT JOIN "User" c ON c.id = i."issuedById"
        LEFT JOIN "User" x ON x.id = i."voidedById"
        LEFT JOIN LATERAL (
          SELECT SUM(a.amount) AS verified FROM "FinanceAllocation" a
          JOIN "FinancePaymentClaim" pc ON pc.id = a."claimId"
          WHERE pc."invoiceId" = i.id AND a."reversedAt" IS NULL
        ) v ON true
        LEFT JOIN LATERAL (
          SELECT SUM(amount) AS pending FROM "FinancePaymentClaim"
          WHERE "invoiceId" = i.id AND status = 'submitted'
        ) p ON true
        WHERE i.id = ${id}::int4
      `
        .returnsRow({
          id: 'pg/int4@1',
          orderId: 'pg/int4@1',
          status: 'pg/text@1',
          currency: 'pg/text@1',
          subtotal: 'pg/text@1',
          discountTotal: 'pg/text@1',
          total: 'pg/text@1',
          verified: 'pg/text@1',
          pending: 'pg/text@1',
          balance: 'pg/text@1',
          businessName: 'pg/text@1',
          contactName: 'pg/text@1',
          phone: 'pg/text@1',
          email: 'pg/text@1',
          terms: 'pg/text@1',
          notes: 'pg/text@1',
          issueDate: 'pg/text@1',
          dueDate: 'pg/text@1',
          issuedByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
          voidedByName: 'pg/text@1',
          voidedAt: 'pg/timestamptz-date@1',
          voidReason: 'pg/text@1',
          version: 'pg/int4@1',
        })
        .build(),
    );
    if (!row) throw new InputError('Invoice not found.');

    const lines = await tx.query(
      tx.raw.sql`
        SELECT position, kind, description, quantity, "unitPrice"::text AS "unitPrice",
          discount::text AS discount, "lineTotal"::text AS "lineTotal", sku::text AS sku
        FROM "FinanceInvoiceLine" WHERE "invoiceId" = ${id}::int4 ORDER BY position ASC
      `
        .returnsRow({
          position: 'pg/int4@1',
          kind: 'pg/text@1',
          description: 'pg/text@1',
          quantity: 'pg/int4@1',
          unitPrice: 'pg/text@1',
          discount: 'pg/text@1',
          lineTotal: 'pg/text@1',
          sku: 'pg/text@1',
        })
        .build(),
    );

    const claimRows = await tx.query(
      tx.raw.sql`
        SELECT c.id, c.amount::text AS amount, c.method, c."paidOn"::text AS "paidOn", c."payerReference",
          c.note, c.status, c."claimedById", COALESCE(u.name, u.email) AS "claimedByName", c."createdAt",
          COALESCE(d.name, d.email) AS "decidedByName", c."decidedAt", c."decisionNote", c.version,
          a."transactionId" AS "allocTransactionId", fa.code::text AS "allocAccountCode",
          t."bookingDate"::text AS "allocBookingDate", t.reference::text AS "allocReference",
          t.description AS "allocDescription", a.amount::text AS "allocAmount",
          COALESCE(au.name, au.email) AS "allocByName", a."createdAt" AS "allocCreatedAt",
          a."reversedAt" AS "allocReversedAt"
        FROM "FinancePaymentClaim" c
        LEFT JOIN "User" u ON u.id = c."claimedById"
        LEFT JOIN "User" d ON d.id = c."decidedById"
        LEFT JOIN "FinanceAllocation" a ON a."claimId" = c.id
        LEFT JOIN "FinanceBankTransaction" t ON t.id = a."transactionId"
        LEFT JOIN "FinanceAccount" fa ON fa.id = t."accountId"
        LEFT JOIN "User" au ON au.id = a."allocatedById"
        WHERE c."invoiceId" = ${id}::int4
        ORDER BY c."createdAt" DESC, c.id DESC
        LIMIT 200
      `
        .returnsRow({
          id: 'pg/int4@1',
          amount: 'pg/text@1',
          method: 'pg/text@1',
          paidOn: 'pg/text@1',
          payerReference: 'pg/text@1',
          note: 'pg/text@1',
          status: 'pg/text@1',
          claimedById: 'pg/int4@1',
          claimedByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
          decidedByName: 'pg/text@1',
          decidedAt: 'pg/timestamptz-date@1',
          decisionNote: 'pg/text@1',
          version: 'pg/int4@1',
          allocTransactionId: 'pg/int4@1',
          allocAccountCode: 'pg/text@1',
          allocBookingDate: 'pg/text@1',
          allocReference: 'pg/text@1',
          allocDescription: 'pg/text@1',
          allocAmount: 'pg/text@1',
          allocByName: 'pg/text@1',
          allocCreatedAt: 'pg/timestamptz-date@1',
          allocReversedAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );
    const claims = claimRows.map(
      (c): ClaimRecord => ({
        id: c.id,
        amount: c.amount,
        method: c.method as ClaimMethod,
        paidOn: c.paidOn,
        payerReference: c.payerReference,
        note: c.note,
        status: c.status as ClaimStatus,
        claimedById: c.claimedById,
        claimedByName: c.claimedByName,
        createdAt: c.createdAt.toISOString(),
        decidedByName: c.decidedByName,
        decidedAt: c.decidedAt ? c.decidedAt.toISOString() : null,
        decisionNote: c.decisionNote,
        version: c.version,
        allocation:
          c.allocTransactionId !== null && c.allocAmount !== null
            ? {
                transactionId: c.allocTransactionId,
                accountCode: c.allocAccountCode ?? '',
                bookingDate: c.allocBookingDate ?? '',
                reference: c.allocReference,
                description: c.allocDescription ?? '',
                amount: c.allocAmount,
                allocatedByName: c.allocByName,
                createdAt: c.allocCreatedAt ? c.allocCreatedAt.toISOString() : '',
                reversedAt: c.allocReversedAt ? c.allocReversedAt.toISOString() : null,
              }
            : null,
      }),
    );

    // Bank credits that could back a pending claim: same currency, not an exception, with
    // unallocated money left. Exact-amount matches sort first.
    let candidates: CandidateTransaction[] = [];
    const hasSubmitted = claims.some((c) => c.status === 'submitted');
    if (hasSubmitted && row.status === 'issued' && actor.permissions.includes('finance.review')) {
      candidates = await tx.query(
        tx.raw.sql`
          SELECT t.id, a.code::text AS "accountCode", t."bookingDate"::text AS "bookingDate", t.description,
            t.reference::text AS reference, t.amount::text AS amount,
            (t.amount - COALESCE(x.allocated, 0))::numeric(18,2)::text AS remaining,
            t.currency::text AS currency, t."reviewStatus" AS "reviewStatus"
          FROM "FinanceBankTransaction" t
          JOIN "FinanceAccount" a ON a.id = t."accountId"
          LEFT JOIN LATERAL (
            SELECT SUM(amount) AS allocated FROM "FinanceAllocation"
            WHERE "transactionId" = t.id AND "reversedAt" IS NULL
          ) x ON true
          WHERE t.direction = 'credit' AND t.currency = ${row.currency}::char(3)
            AND t."reviewStatus" <> 'exception' AND t.amount - COALESCE(x.allocated, 0) > 0
          ORDER BY (t.amount - COALESCE(x.allocated, 0) IN (
              SELECT amount FROM "FinancePaymentClaim" WHERE "invoiceId" = ${id}::int4 AND status = 'submitted'
            )) DESC, t."bookingDate" DESC, t.id DESC
          LIMIT 60
        `
          .returnsRow({
            id: 'pg/int4@1',
            accountCode: 'pg/text@1',
            bookingDate: 'pg/text@1',
            description: 'pg/text@1',
            reference: 'pg/text@1',
            amount: 'pg/text@1',
            remaining: 'pg/text@1',
            currency: 'pg/text@1',
            reviewStatus: 'pg/text@1',
          })
          .build(),
      );
    }

    const status = row.status as InvoiceStatus;
    return {
      actorId: actor.id,
      actorPermissions: actor.permissions,
      today,
      invoice: {
        ...row,
        status,
        state: stateOf(status, row.total, row.verified, row.dueDate, today),
        createdAt: row.createdAt.toISOString(),
        voidedAt: row.voidedAt ? row.voidedAt.toISOString() : null,
      },
      lines,
      claims,
      candidates,
    };
  });
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

/**
 * Issues an invoice for a confirmed order. The order row is locked, so repeating the
 * request (or two people clicking at once) returns the live invoice instead of creating a
 * second one; a partial unique index backs this up. Customer details, lines, prices and
 * terms are copied, so later changes upstream never alter an issued invoice.
 */
export async function issueInvoice(
  token: string | undefined,
  input: { orderId: unknown; dueDate?: unknown; notes?: unknown },
): Promise<{ id: number; created: boolean }> {
  const orderId = positiveId(input.orderId, 'order');
  const today = colomboToday();
  const dueDate =
    typeof input.dueDate === 'string' && input.dueDate.trim()
      ? calendarDate(input.dueDate, 'due date')
      : addCalendarDays(today, DEFAULT_DUE_DAYS);
  if (dueDate < today) throw new InputError('The due date cannot be in the past.');
  if (dueDate > addCalendarDays(today, MAX_DUE_DAYS)) {
    throw new InputError(`The due date can be at most ${MAX_DUE_DAYS} days away.`);
  }
  const notes = optionalParagraph(input.notes, 'invoice note', 1000);

  try {
    return await db.transaction(async (tx) => {
      const actor = await authorize(tx, token, 'sales.manage');
      const [order] = await tx.query(
        tx.raw.sql`SELECT status, total::text AS total FROM "SalesOrder" WHERE id = ${orderId}::int4 FOR UPDATE`
          .returnsRow({ status: 'pg/text@1', total: 'pg/text@1' })
          .build(),
      );
      if (!order) throw new InputError('Order not found.');
      const [existing] = await tx.query(
        tx.raw.sql`SELECT id FROM "FinanceInvoice" WHERE "orderId" = ${orderId}::int4 AND status <> 'void'`
          .returnsRow({ id: 'pg/int4@1' })
          .build(),
      );
      if (existing) return { id: existing.id, created: false };
      if (order.status !== 'confirmed') throw new InputError('Only a confirmed order can be invoiced.');
      if (decimalToCents(order.total) <= BigInt(0)) throw new InputError('An order with no value cannot be invoiced.');

      const [invoice] = await tx.query(
        tx.raw.sql`
          INSERT INTO "FinanceInvoice" ("orderId", currency, subtotal, "discountTotal", total, "businessName",
            "contactName", phone, email, terms, notes, "issueDate", "dueDate", "issuedById")
          SELECT o.id, o.currency, o.subtotal, o."discountTotal", o.total, o."businessName", o."contactName",
            o.phone, o.email, o.terms, NULLIF(${notes ?? ''}, ''), ${today}::date, ${dueDate}::date, ${actor.id}::int4
          FROM "SalesOrder" o WHERE o.id = ${orderId}::int4
          RETURNING id
        `
          .returnsRow({ id: 'pg/int4@1' })
          .build(),
      );
      await tx.execute(
        tx.raw.sql`
          INSERT INTO "FinanceInvoiceLine" ("invoiceId", position, kind, description, quantity, "unitPrice", discount, "lineTotal",
            "productId", sku)
          SELECT ${invoice.id}::int4, position, kind, description, quantity, "unitPrice", discount, "lineTotal", "productId", sku
          FROM "SalesOrderLine" WHERE "orderId" = ${orderId}::int4
        `
          .affectedCount()
          .build(),
      );
      await audit(
        tx,
        actor.id,
        'finance.invoice_issued',
        `finance_invoice:${invoice.id}/sales_order:${orderId}`,
        `Issued ${invoiceNumber(invoice.id)} for ${orderNumber(orderId)}, due ${dueDate}`,
      );
      return { id: invoice.id, created: true };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new InputError('This order was invoiced a moment ago. Reload to see the invoice.');
    }
    throw error;
  }
}

export async function voidInvoice(
  token: string | undefined,
  input: { invoiceId: unknown; reason: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const id = positiveId(input.invoiceId, 'invoice');
  const version = expectedVersion(input.expectedVersion);
  const reason = requiredNote(input.reason, 'void reason');
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'finance.manage');
    const [invoice] = await tx.query(
      tx.raw.sql`SELECT status, version FROM "FinanceInvoice" WHERE id = ${id}::int4 FOR UPDATE`
        .returnsRow({ status: 'pg/text@1', version: 'pg/int4@1' })
        .build(),
    );
    if (!invoice) throw new InputError('Invoice not found.');
    if (invoice.version !== version) throw new InputError('This invoice was changed by someone else. Reload and try again.');
    if (invoice.status !== 'issued') throw new InputError('This invoice is already void.');
    const [open] = await tx.query(
      tx.raw.sql`
        SELECT COUNT(*)::int AS cnt FROM "FinancePaymentClaim"
        WHERE "invoiceId" = ${id}::int4 AND status IN ('submitted', 'verified')
      `
        .returnsRow({ cnt: 'pg/int4@1' })
        .build(),
    );
    if (open.cnt > 0) {
      throw new InputError('Withdraw or reject pending claims and reverse verified payments before voiding this invoice.');
    }
    await tx.execute(
      tx.raw.sql`
        UPDATE "FinanceInvoice" SET status = 'void', "voidedById" = ${actor.id}::int4, "voidedAt" = now(),
          "voidReason" = ${reason}, version = version + 1
        WHERE id = ${id}::int4
      `
        .affectedCount()
        .build(),
    );
    await audit(tx, actor.id, 'finance.invoice_voided', `finance_invoice:${id}`, `${invoiceNumber(id)} voided: ${reason}`.slice(0, 400));
    return { id };
  });
}

export async function createPaymentClaim(
  token: string | undefined,
  input: {
    invoiceId: unknown;
    amount: unknown;
    method: unknown;
    paidOn: unknown;
    payerReference?: unknown;
    note?: unknown;
  },
): Promise<{ id: number }> {
  const invoiceId = positiveId(input.invoiceId, 'invoice');
  const method = parseMethod(input.method);
  const amount = parseMoney(typeof input.amount === 'string' ? input.amount : '');
  if (!amount.ok) throw new InputError(`The amount ${amount.reason}.`);
  if (amount.cents <= BigInt(0)) throw new InputError('The amount must be greater than zero.');
  const paidOn = calendarDate(input.paidOn, 'payment date');
  if (paidOn > colomboToday()) throw new InputError('The payment date cannot be in the future.');
  const payerReference = optionalText(input.payerReference, 'payment reference', 128);
  const note = optionalParagraph(input.note, 'note', 500);
  const amountText = centsToDecimal(amount.cents);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'sales.manage');
    const [invoice] = await tx.query(
      tx.raw.sql`SELECT status, total::text AS total, currency::text AS currency FROM "FinanceInvoice" WHERE id = ${invoiceId}::int4 FOR UPDATE`
        .returnsRow({ status: 'pg/text@1', total: 'pg/text@1', currency: 'pg/text@1' })
        .build(),
    );
    if (!invoice) throw new InputError('Invoice not found.');
    if (invoice.status !== 'issued') throw new InputError('Payments cannot be claimed against a void invoice.');
    const [committed] = await tx.query(
      tx.raw.sql`
        SELECT COALESCE(SUM(amount), 0)::numeric(18,2)::text AS committed FROM "FinancePaymentClaim"
        WHERE "invoiceId" = ${invoiceId}::int4 AND status IN ('submitted', 'verified')
      `
        .returnsRow({ committed: 'pg/text@1' })
        .build(),
    );
    const room = decimalToCents(invoice.total) - decimalToCents(committed.committed);
    if (amount.cents > room) {
      throw new InputError(
        room <= BigInt(0)
          ? 'Claims already cover the full invoice total.'
          : `Only ${invoice.currency} ${centsToDecimal(room)} is left to claim on this invoice.`,
      );
    }
    if (payerReference) {
      const [duplicate] = await tx.query(
        tx.raw.sql`
          SELECT id FROM "FinancePaymentClaim"
          WHERE "invoiceId" = ${invoiceId}::int4 AND "payerReference" = ${payerReference}
            AND status IN ('submitted', 'verified')
        `
          .returnsRow({ id: 'pg/int4@1' })
          .build(),
      );
      if (duplicate) {
        throw new InputError(`${claimNumber(duplicate.id)} already uses this payment reference on this invoice.`);
      }
    }
    const [claim] = await tx.query(
      tx.raw.sql`
        INSERT INTO "FinancePaymentClaim" ("invoiceId", amount, method, "paidOn", "payerReference", note, "claimedById")
        VALUES (${invoiceId}::int4, ${amountText}::numeric(18,2), ${method}, ${paidOn}::date,
          NULLIF(${payerReference ?? ''}, ''), NULLIF(${note ?? ''}, ''), ${actor.id}::int4)
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    await audit(
      tx,
      actor.id,
      'finance.claim_submitted',
      `finance_claim:${claim.id}/finance_invoice:${invoiceId}`,
      `Claimed ${invoice.currency} ${amountText} by ${method} on ${invoiceNumber(invoiceId)}`,
    );
    return { id: claim.id };
  });
}

interface LockedClaim {
  status: ClaimStatus;
  version: number;
  invoiceId: number;
  amount: string;
  claimedById: number;
}

async function lockClaim(tx: Tx, claimId: number, version: number): Promise<LockedClaim> {
  const [claim] = await tx.query(
    tx.raw.sql`
      SELECT status, version, "invoiceId", amount::text AS amount, "claimedById"
      FROM "FinancePaymentClaim" WHERE id = ${claimId}::int4 FOR UPDATE
    `
      .returnsRow({
        status: 'pg/text@1',
        version: 'pg/int4@1',
        invoiceId: 'pg/int4@1',
        amount: 'pg/text@1',
        claimedById: 'pg/int4@1',
      })
      .build(),
  );
  if (!claim) throw new InputError('Payment claim not found.');
  if (claim.version !== version) throw new InputError('This claim was changed by someone else. Reload and try again.');
  return { ...claim, status: claim.status as ClaimStatus };
}

async function closeClaim(
  tx: Tx,
  claimId: number,
  status: ClaimStatus,
  actorId: number,
  note: string,
) {
  await tx.execute(
    tx.raw.sql`
      UPDATE "FinancePaymentClaim"
      SET status = ${status}, "decidedById" = ${actorId}::int4, "decidedAt" = now(),
        "decisionNote" = ${note}, version = version + 1
      WHERE id = ${claimId}::int4
    `
      .affectedCount()
      .build(),
  );
}

export async function withdrawPaymentClaim(
  token: string | undefined,
  input: { claimId: unknown; reason: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const id = positiveId(input.claimId, 'claim');
  const version = expectedVersion(input.expectedVersion);
  const reason = requiredNote(input.reason, 'withdrawal reason');
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'sales.manage');
    const claim = await lockClaim(tx, id, version);
    if (claim.status !== 'submitted') throw new InputError('Only a claim awaiting verification can be withdrawn.');
    if (claim.claimedById !== actor.id) throw new AccessError('Access denied.');
    await closeClaim(tx, id, 'withdrawn', actor.id, reason);
    await audit(tx, actor.id, 'finance.claim_withdrawn', `finance_claim:${id}/finance_invoice:${claim.invoiceId}`, reason);
    return { id };
  });
}

export async function rejectPaymentClaim(
  token: string | undefined,
  input: { claimId: unknown; reason: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const id = positiveId(input.claimId, 'claim');
  const version = expectedVersion(input.expectedVersion);
  const reason = requiredNote(input.reason, 'rejection reason');
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'finance.review');
    const claim = await lockClaim(tx, id, version);
    if (claim.status !== 'submitted') throw new InputError('Only a claim awaiting verification can be rejected.');
    await closeClaim(tx, id, 'rejected', actor.id, reason);
    await audit(tx, actor.id, 'finance.claim_rejected', `finance_claim:${id}/finance_invoice:${claim.invoiceId}`, reason);
    return { id };
  });
}

/**
 * Verifies a claim by allocating it to one observed bank credit. Checked under row locks
 * (claim, then invoice, then bank transaction): the verifier is not the person who raised
 * the claim, the invoice stays within its total, the transaction is a same-currency credit
 * that is not an exception, and the transaction's unallocated balance covers the claim.
 */
export async function verifyPaymentClaim(
  token: string | undefined,
  input: { claimId: unknown; transactionId: unknown; note?: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const id = positiveId(input.claimId, 'claim');
  const transactionId = positiveId(input.transactionId, 'bank transaction');
  const version = expectedVersion(input.expectedVersion);
  const note = optionalText(input.note, 'verification note', 400);
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'finance.review');
    const claim = await lockClaim(tx, id, version);
    if (claim.status !== 'submitted') throw new InputError('Only a claim awaiting verification can be verified.');
    if (claim.claimedById === actor.id) {
      throw new InputError('Someone other than the person who recorded this claim must verify it.');
    }
    const [invoice] = await tx.query(
      tx.raw.sql`SELECT status, total::text AS total, currency::text AS currency FROM "FinanceInvoice" WHERE id = ${claim.invoiceId}::int4 FOR UPDATE`
        .returnsRow({ status: 'pg/text@1', total: 'pg/text@1', currency: 'pg/text@1' })
        .build(),
    );
    if (!invoice || invoice.status !== 'issued') throw new InputError('This invoice is void.');
    const [paid] = await tx.query(
      tx.raw.sql`
        SELECT COALESCE(SUM(a.amount), 0)::numeric(18,2)::text AS verified FROM "FinanceAllocation" a
        JOIN "FinancePaymentClaim" c ON c.id = a."claimId"
        WHERE c."invoiceId" = ${claim.invoiceId}::int4 AND a."reversedAt" IS NULL
      `
        .returnsRow({ verified: 'pg/text@1' })
        .build(),
    );
    const amount = decimalToCents(claim.amount);
    if (decimalToCents(paid.verified) + amount > decimalToCents(invoice.total)) {
      throw new InputError('Verifying this claim would collect more than the invoice total.');
    }
    const [txn] = await tx.query(
      tx.raw.sql`
        SELECT direction, currency::text AS currency, "reviewStatus", amount::text AS amount,
          reference::text AS reference
        FROM "FinanceBankTransaction" WHERE id = ${transactionId}::int4 FOR UPDATE
      `
        .returnsRow({
          direction: 'pg/text@1',
          currency: 'pg/text@1',
          reviewStatus: 'pg/text@1',
          amount: 'pg/text@1',
          reference: 'pg/text@1',
        })
        .build(),
    );
    if (!txn) throw new InputError('Bank transaction not found.');
    if (txn.direction !== 'credit') throw new InputError('Only a bank credit can back a payment claim.');
    if (txn.currency !== invoice.currency) throw new InputError('The bank credit is in a different currency.');
    if (txn.reviewStatus === 'exception') {
      throw new InputError('That bank row is in the exception queue. Resolve the exception first.');
    }
    const [used] = await tx.query(
      tx.raw.sql`
        SELECT COALESCE(SUM(amount), 0)::numeric(18,2)::text AS allocated FROM "FinanceAllocation"
        WHERE "transactionId" = ${transactionId}::int4 AND "reversedAt" IS NULL
      `
        .returnsRow({ allocated: 'pg/text@1' })
        .build(),
    );
    if (decimalToCents(txn.amount) - decimalToCents(used.allocated) < amount) {
      throw new InputError('That bank credit does not have enough unallocated money left for this claim.');
    }
    await tx.execute(
      tx.raw.sql`
        INSERT INTO "FinanceAllocation" ("claimId", "transactionId", amount, "allocatedById")
        VALUES (${id}::int4, ${transactionId}::int4, ${claim.amount}::numeric(18,2), ${actor.id}::int4)
      `
        .affectedCount()
        .build(),
    );
    await closeClaim(tx, id, 'verified', actor.id, note ?? `Matched to bank transaction #${transactionId}`);
    await audit(
      tx,
      actor.id,
      'finance.claim_verified',
      `finance_claim:${id}/finance_invoice:${claim.invoiceId}/finance_txn:${transactionId}`,
      `${claimNumber(id)} verified against bank transaction #${transactionId}${note ? `: ${note}` : ''}`.slice(0, 400),
    );
    return { id };
  });
}

/** A verified claim is never edited or deleted: reversing it appends the reason and frees the bank credit. */
export async function reversePaymentClaim(
  token: string | undefined,
  input: { claimId: unknown; reason: unknown; expectedVersion: unknown },
): Promise<{ id: number }> {
  const id = positiveId(input.claimId, 'claim');
  const version = expectedVersion(input.expectedVersion);
  const reason = requiredNote(input.reason, 'reversal reason');
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'finance.review');
    const claim = await lockClaim(tx, id, version);
    if (claim.status !== 'verified') throw new InputError('Only a verified payment can be reversed.');
    await tx.query(
      tx.raw.sql`SELECT id FROM "FinanceInvoice" WHERE id = ${claim.invoiceId}::int4 FOR UPDATE`
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    const reversed = await tx.execute(
      tx.raw.sql`
        UPDATE "FinanceAllocation"
        SET "reversedById" = ${actor.id}::int4, "reversedAt" = now(), "reverseReason" = ${reason}
        WHERE "claimId" = ${id}::int4 AND "reversedAt" IS NULL
      `
        .affectedCount()
        .build(),
    );
    if (reversed.affectedRows < 1) throw new InputError('This payment has no active allocation to reverse.');
    await closeClaim(tx, id, 'reversed', actor.id, reason);
    await audit(tx, actor.id, 'finance.claim_reversed', `finance_claim:${id}/finance_invoice:${claim.invoiceId}`, reason);
    return { id };
  });
}
