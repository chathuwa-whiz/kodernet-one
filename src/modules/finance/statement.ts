import { createHash } from 'node:crypto';
import { InputError } from '@/modules/identity/policy';
import { centsToDecimal, parseMoney, MAX_AMOUNT_INTEGER_DIGITS } from './money';

// Kodernet statement CSV, format "kodernet-csv-v1" (reversible default until a
// bank-specific format is confirmed):
// - UTF-8 (BOM allowed), comma separated, RFC 4180 quoting, a header row first.
// - Required columns: date, description, and either a signed `amount`
//   (positive = money in / credit, negative = money out / debit) or separate
//   `credit` and `debit` columns with exactly one filled per row.
// - Optional columns: reference, value_date, balance, currency.
// - Dates: YYYY-MM-DD or DD/MM/YYYY (Sri Lankan day-first order).
// - Unknown columns are ignored for normalization but kept in the preserved raw row.

export const STATEMENT_FORMAT = 'kodernet-csv-v1';
export const MAX_STATEMENT_BYTES = 512 * 1024;
export const MAX_STATEMENT_ROWS = 5000;
const MAX_RECORD_CHARS = 4000;
const MAX_DESCRIPTION = 500;
const MAX_REFERENCE = 128;
const MAX_REPORTED_ERRORS = 8;

const headerAliases: Record<string, ColumnKey> = {
  date: 'date',
  transaction_date: 'date',
  txn_date: 'date',
  booking_date: 'date',
  posting_date: 'date',
  value_date: 'valueDate',
  description: 'description',
  narration: 'description',
  particulars: 'description',
  details: 'description',
  reference: 'reference',
  ref: 'reference',
  reference_no: 'reference',
  transaction_id: 'reference',
  amount: 'amount',
  credit: 'credit',
  deposit: 'credit',
  debit: 'debit',
  withdrawal: 'debit',
  balance: 'balance',
  running_balance: 'balance',
  currency: 'currency',
};
type ColumnKey =
  | 'date'
  | 'valueDate'
  | 'description'
  | 'reference'
  | 'amount'
  | 'credit'
  | 'debit'
  | 'balance'
  | 'currency';

export interface CsvRecord {
  lineNumber: number;
  rawText: string;
  fields: string[];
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

export function sha256Hex(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function decodeStatementBytes(bytes: Uint8Array): string {
  if (bytes.byteLength === 0) throw new InputError('The statement file is empty.');
  if (bytes.byteLength > MAX_STATEMENT_BYTES) {
    throw new InputError(
      `Statement files are limited to ${MAX_STATEMENT_BYTES / 1024} KB.`,
    );
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new InputError('The statement must be a UTF-8 encoded CSV file.');
  }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  if (text.includes('\u0000')) {
    throw new InputError('The statement contains binary data; upload a CSV file.');
  }
  return text;
}

/** RFC 4180 CSV reader that keeps each record's original text and first line number. */
export function readCsv(text: string): CsvRecord[] {
  const records: CsvRecord[] = [];
  let fields: string[] = [];
  let field = '';
  let quoted = false;
  let fieldStarted = false;
  let line = 1;
  let recordLine = 1;
  let recordStart = 0;

  const endRecord = (end: number) => {
    fields.push(field);
    const rawText = text.slice(recordStart, end);
    if (rawText.length > MAX_RECORD_CHARS) {
      throw new InputError(`Line ${recordLine} is longer than ${MAX_RECORD_CHARS} characters.`);
    }
    if (rawText.trim() !== '') records.push({ lineNumber: recordLine, rawText, fields });
    fields = [];
    field = '';
    fieldStarted = false;
  };

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        if (ch === '\n') line += 1;
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      if (fieldStarted && field.trim() !== '') {
        throw new InputError(`Line ${line} has a misplaced quote character.`);
      }
      field = '';
      quoted = true;
      fieldStarted = true;
    } else if (ch === ',') {
      fields.push(field);
      field = '';
      fieldStarted = false;
    } else if (ch === '\r' || ch === '\n') {
      const end = i;
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      endRecord(end);
      line += 1;
      recordLine = line;
      recordStart = i + 1;
    } else {
      field += ch;
      fieldStarted = true;
    }
  }
  if (quoted) throw new InputError(`Line ${recordLine} has an unterminated quoted field.`);
  if (recordStart < text.length) endRecord(text.length);
  return records;
}

function parseCalendarDate(value: string): string | null {
  const text = value.trim();
  let year: number, month: number, day: number;
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (m) {
    [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  } else {
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
    if (!m) return null;
    [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1) return null;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > daysInMonth) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function cleanCell(value: string | undefined) {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

// Tabs and line breaks inside quoted cells are tolerated (collapsed to spaces);
// any other control character rejects the row.
function hasControlCharacters(value: string) {
  return /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
}

/** Normalized description used for duplicate fingerprints (case/whitespace-insensitive). */
export function fingerprintFor(accountId: number, row: StatementRow) {
  return createHash('sha256')
    .update(
      [
        accountId,
        row.bookingDate,
        row.direction,
        row.amount,
        row.description.toUpperCase(),
        row.reference ?? '',
        row.balanceAfter ?? '',
      ].join('\u001f'),
    )
    .digest('hex');
}

export function parseStatement(text: string, accountCurrency: string): ParsedStatement {
  const records = readCsv(text);
  if (records.length === 0) throw new InputError('The statement file is empty.');
  const [header, ...body] = records;
  if (body.length === 0) throw new InputError('The statement has a header but no rows.');
  if (body.length > MAX_STATEMENT_ROWS) {
    throw new InputError(`Statements are limited to ${MAX_STATEMENT_ROWS} rows per file.`);
  }

  const columns = new Map<ColumnKey, number>();
  header.fields.forEach((name, index) => {
    const key =
      headerAliases[
        name
          .trim()
          .toLowerCase()
          .replace(/[\s-]+/g, '_')
      ];
    if (!key) return;
    if (columns.has(key)) {
      throw new InputError(`The header maps more than one column to "${key}".`);
    }
    columns.set(key, index);
  });
  if (!columns.has('date') || !columns.has('description')) {
    throw new InputError('The header must include "date" and "description" columns.');
  }
  const signed = columns.has('amount');
  const split = columns.has('credit') || columns.has('debit');
  if (signed === split) {
    throw new InputError(
      'Provide either a signed "amount" column or "credit"/"debit" columns, not both.',
    );
  }

  const errors: string[] = [];
  const rows: StatementRow[] = [];
  const references = new Map<string, number>();
  const cell = (record: CsvRecord, key: ColumnKey) => {
    const index = columns.get(key);
    return index === undefined ? '' : cleanCell(record.fields[index]);
  };

  for (const record of body) {
    if (errors.length >= MAX_REPORTED_ERRORS) break;
    const fail = (message: string) => errors.push(`Line ${record.lineNumber}: ${message}`);
    if (record.fields.length !== header.fields.length) {
      fail(`expected ${header.fields.length} columns, found ${record.fields.length}.`);
      continue;
    }
    if (record.fields.some(hasControlCharacters)) {
      fail('contains control characters.');
      continue;
    }
    const bookingDate = parseCalendarDate(cell(record, 'date'));
    if (!bookingDate) {
      fail('date must be YYYY-MM-DD or DD/MM/YYYY.');
      continue;
    }
    const valueDateText = cell(record, 'valueDate');
    const valueDate = valueDateText ? parseCalendarDate(valueDateText) : null;
    if (valueDateText && !valueDate) {
      fail('value_date must be YYYY-MM-DD or DD/MM/YYYY.');
      continue;
    }
    const description = cell(record, 'description');
    if (!description || description.length > MAX_DESCRIPTION) {
      fail(`description is required (max ${MAX_DESCRIPTION} characters).`);
      continue;
    }
    const referenceText = cell(record, 'reference');
    if (referenceText.length > MAX_REFERENCE) {
      fail(`reference is longer than ${MAX_REFERENCE} characters.`);
      continue;
    }
    const reference = referenceText || null;
    if (reference) {
      const previous = references.get(reference);
      if (previous !== undefined) {
        fail(`reference "${reference}" already appears on line ${previous}.`);
        continue;
      }
      references.set(reference, record.lineNumber);
    }
    const currency = cell(record, 'currency').toUpperCase();
    if (currency && currency !== accountCurrency) {
      fail(
        `currency ${currency} does not match the account currency ${accountCurrency}; no FX policy is configured.`,
      );
      continue;
    }

    let direction: 'credit' | 'debit';
    let amountCents: bigint;
    if (signed) {
      const parsed = parseMoney(cell(record, 'amount'));
      if (!parsed.ok) {
        fail(`amount ${parsed.reason}.`);
        continue;
      }
      if (parsed.cents === BigInt(0)) {
        fail('amount must not be zero.');
        continue;
      }
      direction = parsed.cents > BigInt(0) ? 'credit' : 'debit';
      amountCents = parsed.cents > BigInt(0) ? parsed.cents : -parsed.cents;
    } else {
      const creditText = cell(record, 'credit');
      const debitText = cell(record, 'debit');
      if (Boolean(creditText) === Boolean(debitText)) {
        fail('fill exactly one of credit or debit.');
        continue;
      }
      const parsed = parseMoney(creditText || debitText);
      if (!parsed.ok) {
        fail(`${creditText ? 'credit' : 'debit'} ${parsed.reason}.`);
        continue;
      }
      if (parsed.cents <= BigInt(0)) {
        fail(`${creditText ? 'credit' : 'debit'} must be a positive amount.`);
        continue;
      }
      direction = creditText ? 'credit' : 'debit';
      amountCents = parsed.cents;
    }

    const balanceText = cell(record, 'balance');
    let balanceAfter: string | null = null;
    if (balanceText) {
      const parsed = parseMoney(balanceText);
      if (!parsed.ok) {
        fail(`balance ${parsed.reason}.`);
        continue;
      }
      balanceAfter = centsToDecimal(parsed.cents);
    }

    rows.push({
      lineNumber: record.lineNumber,
      rawText: record.rawText,
      bookingDate,
      valueDate,
      description,
      reference,
      direction,
      amountCents,
      amount: centsToDecimal(amountCents),
      balanceAfter,
    });
  }

  if (errors.length) {
    throw new InputError(
      `Statement rejected; nothing was imported. ${errors.join(' ')}${
        errors.length >= MAX_REPORTED_ERRORS ? ' (further errors not shown)' : ''
      }`,
    );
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
  return { format: STATEMENT_FORMAT, rows, periodStart, periodEnd, creditCents, debitCents };
}

export const STATEMENT_LIMITS = {
  maxBytes: MAX_STATEMENT_BYTES,
  maxRows: MAX_STATEMENT_ROWS,
  maxAmountIntegerDigits: MAX_AMOUNT_INTEGER_DIGITS,
};
