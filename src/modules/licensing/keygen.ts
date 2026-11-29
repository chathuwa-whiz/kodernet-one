import { randomBytes } from 'node:crypto';

/** Unambiguous uppercase alphanumeric set matching legacy POS key format. */
const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const KEY_PREFIX = 'BAKE';
const GROUP_COUNT = 4;
const GROUP_LENGTH = 4;

export function generateLicenseKey(): string {
  const bytes = randomBytes(GROUP_COUNT * GROUP_LENGTH);
  const groups: string[] = [];
  for (let g = 0; g < GROUP_COUNT; g += 1) {
    let chunk = '';
    for (let i = 0; i < GROUP_LENGTH; i += 1) {
      const byte = bytes[g * GROUP_LENGTH + i];
      chunk += KEY_ALPHABET[byte % KEY_ALPHABET.length];
    }
    groups.push(chunk);
  }
  return `${KEY_PREFIX}-${groups.join('-')}`;
}

export function normalizeLicenseKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().slice(0, 64);
}

export function maskLicenseKey(key: string): {
  masked: string;
  last4: string;
} {
  const clean = normalizeLicenseKey(key);
  if (!clean) return { masked: 'Unassigned', last4: '' };
  const parts = clean.split('-');
  if (parts.length >= 3) {
    const first = parts[0];
    const last = parts[parts.length - 1];
    const last4 = last.slice(-4);
    const middle = parts.slice(1, -1).map((p) => '••••'.slice(0, Math.max(4, p.length)));
    return {
      masked: [first, ...middle, last.length > 4 ? `••••${last4}` : last4].join('-'),
      last4,
    };
  }
  const last4 = clean.slice(-4);
  return {
    masked: clean.length > 4 ? `${'•'.repeat(clean.length - 4)}${last4}` : clean,
    last4,
  };
}
