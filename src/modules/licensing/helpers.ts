import { InputError } from '@/modules/identity/policy';
import {
  LICENSE_PLAN_TYPES,
  type LicensePlanType,
} from './types';

export type PlainJsonValue =
  | string
  | number
  | boolean
  | null
  | PlainJsonValue[]
  | { [key: string]: PlainJsonValue };

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function cleanText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.replace(CONTROL_CHARS, '').trim();
  if (!normalized) return null;
  return normalized.slice(0, maxLength);
}

export function requiredText(
  value: unknown,
  label: string,
  maxLength: number,
): string {
  const cleaned = cleanText(value, maxLength);
  if (!cleaned) throw new InputError(`Missing or invalid ${label}.`);
  return cleaned;
}

export function parseLicensePlanType(value: unknown): LicensePlanType {
  if (typeof value !== 'string') {
    throw new InputError('Invalid license plan type.');
  }
  const normalized = value.trim().toLowerCase();
  if ((LICENSE_PLAN_TYPES as readonly string[]).includes(normalized)) {
    return normalized as LicensePlanType;
  }
  throw new InputError(`Unsupported license plan type "${value}".`);
}

export function normalizePlanTypeOrFallback(value: string): LicensePlanType {
  const normalized = value.trim().toLowerCase();
  if ((LICENSE_PLAN_TYPES as readonly string[]).includes(normalized)) {
    return normalized as LicensePlanType;
  }
  return '1year';
}

export function safeDecimal(
  value: unknown,
  scale = 2,
  maxAbs = 999_999_999_999,
): string | null {
  if (value === null || value === undefined || value === '') return null;
  const num =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
        ? Number(value.trim())
        : Number.NaN;
  if (!Number.isFinite(num) || Math.abs(num) > maxAbs) return null;
  return num.toFixed(scale);
}

export function safeNonNegInt(value: unknown): number {
  if (value === null || value === undefined || value === '') return 0;
  const num =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
        ? Number(value.trim())
        : Number.NaN;
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(2_147_483_647, Math.floor(num));
}

export function safeBigIntNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
        ? Number(value.trim())
        : Number.NaN;
  if (!Number.isFinite(num) || num < 0) return null;
  const rounded = Math.floor(num);
  return rounded <= Number.MAX_SAFE_INTEGER ? rounded : null;
}

export function parseIsoDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function parseIsoDayString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const [y, m, d] = trimmed.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() + 1 !== m ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  return trimmed;
}

export function addDaysUtc(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

export function isLicenseExpired(
  license: { type: string; expiresAt: Date | null },
  now = new Date(),
): boolean {
  if (license.type === 'lifetime' || !license.expiresAt) return false;
  return license.expiresAt.getTime() < now.getTime();
}

export function extractClientIp(request: Request): string | null {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = cleanText(forwarded.split(',')[0], 64);
    if (first) return first;
  }
  const realIp = cleanText(request.headers.get('x-real-ip'), 64);
  if (realIp) return realIp;
  return null;
}

export function sanitizeJsonValue(
  value: unknown,
  depth = 0,
): PlainJsonValue | null {
  if (value === null || value === undefined || depth > 5) return null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    return value.replace(CONTROL_CHARS, '').slice(0, 2000);
  }
  if (Array.isArray(value)) {
    return value
      .slice(0, 50)
      .map((entry) => sanitizeJsonValue(entry, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, PlainJsonValue> = {};
    const entries = Object.entries(value as Record<string, unknown>).slice(
      0,
      40,
    );
    for (const [k, v] of entries) {
      const cleanKey = cleanText(k, 80);
      if (!cleanKey || v === undefined) continue;
      out[cleanKey] = sanitizeJsonValue(v, depth + 1);
    }
    return out;
  }
  return null;
}

export function stringifyJsonCompact(value: unknown, maxLength = 2000): string | null {
  if (value === null || value === undefined) return null;
  try {
    const str = typeof value === 'string' ? value : JSON.stringify(value);
    return str.slice(0, maxLength);
  } catch {
    return null;
  }
}

export function clampPositiveInt(
  value: unknown,
  min: number,
  max: number,
  label: string,
): number {
  const num =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
        ? Number(value.trim())
        : Number.NaN;
  if (!Number.isInteger(num) || num < min || num > max) {
    throw new InputError(`${label} must be an integer between ${min} and ${max}.`);
  }
  return num;
}
