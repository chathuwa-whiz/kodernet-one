// Exact money handling for Finance Management.
//
// Policy (reversible default, see AGENTS.md section 8):
// - Amounts are stored as PostgreSQL numeric(18,2) and moved through the app as
//   decimal strings ("1250.50"). Arithmetic uses integer minor units (bigint cents).
// - Input with more than two fractional digits is rejected, never rounded. Bank
//   statements state exact cent values; silently rounding them would hide errors.
// - A single statement amount is capped at 12 integer digits so that a file of the
//   maximum row count can never overflow the numeric(18,2) import totals.

export const DEFAULT_CURRENCY = 'LKR';
export const MAX_AMOUNT_INTEGER_DIGITS = 12;

const plainAmount = /^(-)?(\d+)(?:\.(\d{1,2}))?$/;
const groupedAmount = /^(-)?(\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/;

export type MoneyParseResult =
  | { ok: true; cents: bigint }
  | { ok: false; reason: string };

/** Parses a statement amount such as "1,250.50", "-75" or "0.30" into cents. */
export function parseMoney(value: string): MoneyParseResult {
  const text = value.trim();
  if (!text) return { ok: false, reason: 'is empty' };
  const match = plainAmount.exec(text) ?? groupedAmount.exec(text);
  if (!match) {
    if (/^-?[\d,]*\.\d{3,}$/.test(text)) {
      return {
        ok: false,
        reason: 'has more than 2 decimal places (amounts are never rounded)',
      };
    }
    return { ok: false, reason: 'is not a valid amount' };
  }
  const [, sign, rawInteger, rawFraction = ''] = match;
  const integer = rawInteger.replaceAll(',', '').replace(/^0+(?=\d)/, '');
  if (integer.length > MAX_AMOUNT_INTEGER_DIGITS) {
    return { ok: false, reason: 'exceeds the supported amount size' };
  }
  const cents = BigInt(integer) * BigInt(100) + BigInt(rawFraction.padEnd(2, '0'));
  return { ok: true, cents: sign ? -cents : cents };
}

/** Renders cents as a numeric(18,2)-compatible decimal string, e.g. "-1250.50". */
export function centsToDecimal(cents: bigint): string {
  const negative = cents < BigInt(0);
  const abs = negative ? -cents : cents;
  const integer = abs / BigInt(100);
  const fraction = (abs % BigInt(100)).toString().padStart(2, '0');
  return (negative ? '-' : '') + integer.toString() + '.' + fraction;
}

/** Parses a decimal string returned by PostgreSQL numeric(…,2) into cents. */
export function decimalToCents(value: string): bigint {
  const parsed = parseMoney(value);
  if (!parsed.ok) throw new Error('Invalid stored decimal amount.');
  return parsed.cents;
}

/**
 * Formats an exact decimal string for display without floating point conversion:
 * formatMoney("1250.5", "LKR") -> "LKR 1,250.50".
 */
export function formatMoney(value: string | null, currency: string): string {
  if (value === null) return '—';
  const cents = decimalToCents(value);
  const negative = cents < BigInt(0);
  const [integer, fraction] = centsToDecimal(negative ? -cents : cents).split('.');
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}${currency} ${grouped}.${fraction}`;
}

export function normalizeCurrency(value: unknown): string {
  const text = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return text || DEFAULT_CURRENCY;
}

export function isCurrencyCode(value: string) {
  return /^[A-Z]{3}$/.test(value);
}
