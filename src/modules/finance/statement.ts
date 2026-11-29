// Pure statement entry validation shared by the Finance form preview and the server.
//
// Policy (reversible defaults, see AGENTS.md section 8):
// - Entries are submitted directly through the Finance statement form (no CSV upload).
// - Dates are calendar dates ("YYYY-MM-DD") with no time-zone conversion.
// - Amounts are exact to 2 decimal places (never rounded) and capped at 12 integer digits.
// - Currency, if supplied on a row, must equal the target account's currency (no FX).

import { formatCalendarDate } from '@/lib/format';
import { centsToDecimal, MAX_AMOUNT_INTEGER_DIGITS, parseMoney } from '@/lib/money';

export const STATEMENT_FORMAT = 'manual-form-v1';
export const MAX_STATEMENT_ENTRIES = 100;
export const MAX_STATEMENT_LABEL = 120;
export const MAX_DESCRIPTION = 500;
export const MAX_REFERENCE = 128;
const MAX_REPORTED_ERRORS = 8;

export interface StatementEntryInput {
  bookingDate: unknown;
  valueDate?: unknown;
  description: unknown;
  reference?: unknown;
  direction: unknown;
  amount: unknown;
  balanceAfter?: unknown;
  currency?: unknown;
}

export interface StatementRow {
  lineNumber: number;
  rawText: string;
  bookingDate: string;
  valueDate: string | null;
  description: string;
  reference: string | null;
  direction: 'credit' | 'debit';
  amountCents: bigint;
  amount: string;
  balanceAfter: string | null;
}

export interface ParsedStatement {
  format: typeof STATEMENT_FORMAT;
  rows: StatementRow[];
  periodStart: string;
  periodEnd: string;
  creditCents: bigint;
  debitCents: bigint;
}

export type StatementValidationResult =
  | { ok: true; value: ParsedStatement }
  | { ok: false; error: string; errors: string[] };

export function parseStatementDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1) return null;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > daysInMonth) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function cleanText(value: unknown) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function hasControlCharacters(value: unknown) {
  return typeof value === 'string' && /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
}

export function defaultStatementLabel(periodStart: string, periodEnd: string) {
  return periodStart === periodEnd
    ? `Manual statement · ${formatCalendarDate(periodStart)}`
    : `Manual statement · ${formatCalendarDate(periodStart)} – ${formatCalendarDate(periodEnd)}`;
}

export function validateStatementEntries(
  input: unknown,
  accountCurrency: string,
): StatementValidationResult {
  if (!Array.isArray(input) || input.length === 0) {
    return {
      ok: false,
      error: 'Add at least one statement entry.',
      errors: ['Add at least one statement entry.'],
    };
  }
  if (input.length > MAX_STATEMENT_ENTRIES) {
    const message = `Statements are limited to ${MAX_STATEMENT_ENTRIES} entries at a time.`;
    return { ok: false, error: message, errors: [message] };
  }

  const errors: string[] = [];
  const rows: StatementRow[] = [];
  const references = new Map<string, number>();

  for (let i = 0; i < input.length; i += 1) {
    if (errors.length >= MAX_REPORTED_ERRORS) break;
    const entryNumber = i + 1;
    const fail = (message: string) => errors.push(`Entry ${entryNumber}: ${message}`);
    const raw = input[i] as Partial<StatementEntryInput> | null;
    if (!raw || typeof raw !== 'object') {
      fail('entry is invalid.');
      continue;
    }

    if (
      [raw.bookingDate, raw.valueDate, raw.description, raw.reference, raw.amount, raw.balanceAfter, raw.currency].some(
        hasControlCharacters,
      )
    ) {
      fail('contains invalid control characters.');
      continue;
    }

    const bookingDate = parseStatementDate(raw.bookingDate);
    if (!bookingDate) {
      fail('date must be YYYY-MM-DD.');
      continue;
    }

    const valueDateRaw = cleanText(raw.valueDate);
    const valueDate = valueDateRaw ? parseStatementDate(valueDateRaw) : null;
    if (valueDateRaw && !valueDate) {
      fail('value date must be YYYY-MM-DD.');
      continue;
    }

    const description = cleanText(raw.description);
    if (!description || description.length > MAX_DESCRIPTION) {
      fail(`description is required (max ${MAX_DESCRIPTION} characters).`);
      continue;
    }

    const referenceText = cleanText(raw.reference);
    if (referenceText.length > MAX_REFERENCE) {
      fail(`reference is longer than ${MAX_REFERENCE} characters.`);
      continue;
    }
    const reference = referenceText || null;
    if (reference) {
      const previous = references.get(reference);
      if (previous !== undefined) {
        fail(`reference "${reference}" already appears on entry ${previous}.`);
        continue;
      }
      references.set(reference, entryNumber);
    }

    const currency = cleanText(raw.currency).toUpperCase();
    if (currency && currency !== accountCurrency) {
      fail(
        `currency ${currency} does not match the account currency ${accountCurrency}; no FX policy is configured.`,
      );
      continue;
    }

    if (raw.direction !== 'credit' && raw.direction !== 'debit') {
      fail('choose Money in (credit) or Money out (debit).');
      continue;
    }
    const direction = raw.direction;

    const amountText = typeof raw.amount === 'number' ? String(raw.amount) : cleanText(raw.amount);
    const parsedAmount = parseMoney(amountText);
    if (!parsedAmount.ok) {
      fail(`amount ${parsedAmount.reason}.`);
      continue;
    }
    if (parsedAmount.cents <= BigInt(0)) {
      fail('amount must be greater than zero.');
      continue;
    }

    const balanceRaw = typeof raw.balanceAfter === 'number' ? String(raw.balanceAfter) : cleanText(raw.balanceAfter);
    let balanceAfter: string | null = null;
    if (balanceRaw) {
      const parsedBalance = parseMoney(balanceRaw);
      if (!parsedBalance.ok) {
        fail(`balance ${parsedBalance.reason}.`);
        continue;
      }
      balanceAfter = centsToDecimal(parsedBalance.cents);
    }

    const amount = centsToDecimal(parsedAmount.cents);
    const rawText = JSON.stringify({
      bookingDate,
      ...(valueDate ? { valueDate } : {}),
      direction,
      amount,
      description,
      ...(reference ? { reference } : {}),
      ...(balanceAfter !== null ? { balanceAfter } : {}),
    });

    rows.push({
      lineNumber: entryNumber,
      rawText,
      bookingDate,
      valueDate,
      description,
      reference,
      direction,
      amountCents: parsedAmount.cents,
      amount,
      balanceAfter,
    });
  }

  if (errors.length) {
    const suffix = errors.length >= MAX_REPORTED_ERRORS ? ' (further errors not shown)' : '';
    return {
      ok: false,
      error: `Statement not saved. ${errors.join(' ')}${suffix}`,
      errors,
    };
  }

  let creditCents = BigInt(0);
  let debitCents = BigInt(0);
  let periodStart = rows[0].bookingDate;
  let periodEnd = rows[0].bookingDate;
  for (const row of rows) {
    if (row.direction === 'credit') creditCents += row.amountCents;
    else debitCents += row.amountCents;
    if (row.bookingDate < periodStart) periodStart = row.bookingDate;
    if (row.bookingDate > periodEnd) periodEnd = row.bookingDate;
  }

  return {
    ok: true,
    value: {
      format: STATEMENT_FORMAT,
      rows,
      periodStart,
      periodEnd,
      creditCents,
      debitCents,
    },
  };
}

export const STATEMENT_LIMITS = {
  maxEntries: MAX_STATEMENT_ENTRIES,
  maxLabelLength: MAX_STATEMENT_LABEL,
  maxAmountIntegerDigits: MAX_AMOUNT_INTEGER_DIGITS,
};
