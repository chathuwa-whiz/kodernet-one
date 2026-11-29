// Pure quotation pricing. Shared by the server (authoritative) and the editor (preview).
//
// Policy (reversible defaults, see AGENTS.md section 12):
// - All arithmetic uses integer cents (bigint); inputs with more than 2 decimals are
//   rejected, never rounded. The server always recomputes totals from the lines.
// - Amounts are pre-tax. No tax is calculated until tax rules are confirmed.
// - A quotation whose total discount is more than DISCOUNT_APPROVAL_THRESHOLD_BPS of its
//   gross subtotal needs approval from a different person holding sales.approve.

import { centsToDecimal, parseMoney } from '@/lib/money';
import { LINE_KINDS, type LineKind } from './types';

export const DISCOUNT_APPROVAL_THRESHOLD_BPS = 1000; // 10.00%
export const MAX_QUOTE_LINES = 50;
export const MAX_LINE_QUANTITY = 100_000;
export const MAX_DESCRIPTION_LENGTH = 200;
/** Gross value of one line (quantity x unit price), capped so totals always fit numeric(18,2). */
const MAX_LINE_GROSS_CENTS = BigInt('100000000000000'); // 1,000,000,000,000.00

export interface QuoteLineInput {
  kind: unknown;
  description: unknown;
  quantity: unknown;
  unitPrice: unknown;
  discount?: unknown;
  /** Optional catalogue link. The server replaces type and price with the catalogue's. */
  productId?: unknown;
  sku?: unknown;
}

export interface PricedLine {
  position: number;
  kind: LineKind;
  description: string;
  quantity: number;
  unitPrice: string;
  discount: string;
  lineTotal: string;
  productId: number | null;
  sku: string | null;
}

export interface PricedQuotation {
  lines: PricedLine[];
  subtotal: string;
  discountTotal: string;
  total: string;
  discountBps: number;
  requiresApproval: boolean;
}

export type PricingResult = { ok: true; value: PricedQuotation } | { ok: false; error: string };

function nonNegativeCents(value: unknown, label: string, row: number) {
  const text = typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';
  if (!text.trim()) return { ok: false as const, error: `Line ${row}: enter ${label}.` };
  const parsed = parseMoney(text);
  if (!parsed.ok) return { ok: false as const, error: `Line ${row}: ${label} ${parsed.reason}.` };
  if (parsed.cents < BigInt(0)) {
    return { ok: false as const, error: `Line ${row}: ${label} cannot be negative.` };
  }
  return { ok: true as const, cents: parsed.cents };
}

export function priceQuotation(input: unknown): PricingResult {
  if (!Array.isArray(input) || input.length === 0) {
    return { ok: false, error: 'Add at least one line item.' };
  }
  if (input.length > MAX_QUOTE_LINES) {
    return { ok: false, error: `A quotation can have at most ${MAX_QUOTE_LINES} lines.` };
  }

  const lines: PricedLine[] = [];
  let subtotalCents = BigInt(0);
  let discountCents = BigInt(0);

  for (let i = 0; i < input.length; i += 1) {
    const row = i + 1;
    const raw = input[i] as Partial<QuoteLineInput> | null;
    if (!raw || typeof raw !== 'object') return { ok: false, error: `Line ${row} is invalid.` };

    const kind = raw.kind;
    if (typeof kind !== 'string' || !(LINE_KINDS as readonly string[]).includes(kind)) {
      return { ok: false, error: `Line ${row}: choose a line type.` };
    }
    const description = typeof raw.description === 'string' ? raw.description.trim() : '';
    if (!description || description.length > MAX_DESCRIPTION_LENGTH || /[\u0000-\u001f\u007f]/.test(description)) {
      return {
        ok: false,
        error: `Line ${row}: describe the item in up to ${MAX_DESCRIPTION_LENGTH} characters.`,
      };
    }
    const quantityText = typeof raw.quantity === 'number' ? String(raw.quantity) : raw.quantity;
    if (typeof quantityText !== 'string' || !/^\d{1,6}$/.test(quantityText.trim())) {
      return { ok: false, error: `Line ${row}: quantity must be a whole number.` };
    }
    const quantity = Number(quantityText.trim());
    if (quantity < 1 || quantity > MAX_LINE_QUANTITY) {
      return { ok: false, error: `Line ${row}: quantity must be between 1 and ${MAX_LINE_QUANTITY}.` };
    }

    let productId: number | null = null;
    if (raw.productId !== undefined && raw.productId !== null && raw.productId !== '') {
      const id = Number(raw.productId);
      if (!Number.isSafeInteger(id) || id < 1 || id > 2_147_483_647) {
        return { ok: false, error: `Line ${row}: the catalogue product is invalid.` };
      }
      productId = id;
    }
    const sku =
      productId !== null && typeof raw.sku === 'string' && raw.sku.trim() && raw.sku.trim().length <= 40
        ? raw.sku.trim()
        : null;

    const unit = nonNegativeCents(raw.unitPrice, 'unit price', row);
    if (!unit.ok) return unit;
    const discountText = raw.discount === undefined || raw.discount === '' ? '0' : raw.discount;
    const discount = nonNegativeCents(discountText, 'discount', row);
    if (!discount.ok) return discount;

    const gross = unit.cents * BigInt(quantity);
    if (gross > MAX_LINE_GROSS_CENTS) {
      return { ok: false, error: `Line ${row}: the line value is too large.` };
    }
    if (discount.cents > gross) {
      return { ok: false, error: `Line ${row}: the discount cannot exceed the line value.` };
    }

    subtotalCents += gross;
    discountCents += discount.cents;
    lines.push({
      position: row,
      kind: kind as LineKind,
      description,
      quantity,
      unitPrice: centsToDecimal(unit.cents),
      discount: centsToDecimal(discount.cents),
      lineTotal: centsToDecimal(gross - discount.cents),
      productId,
      sku,
    });
  }

  if (subtotalCents - discountCents <= BigInt(0)) {
    return { ok: false, error: 'The quotation total must be greater than zero.' };
  }

  // Rounded up so the stored percentage never understates the discount.
  const discountBps =
    subtotalCents === BigInt(0)
      ? 0
      : Number((discountCents * BigInt(10_000) + subtotalCents - BigInt(1)) / subtotalCents);
  const requiresApproval =
    discountCents * BigInt(10_000) > subtotalCents * BigInt(DISCOUNT_APPROVAL_THRESHOLD_BPS);

  return {
    ok: true,
    value: {
      lines,
      subtotal: centsToDecimal(subtotalCents),
      discountTotal: centsToDecimal(discountCents),
      total: centsToDecimal(subtotalCents - discountCents),
      discountBps,
      requiresApproval,
    },
  };
}

/** True for a real "YYYY-MM-DD" calendar date. */
export function isCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function formatBps(bps: number): string {
  return `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`;
}
