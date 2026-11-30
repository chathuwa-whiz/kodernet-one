import 'server-only';
import 'dotenv/config';
import { Pool } from 'pg';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from './contract.d.js';
import contractJson from './contract.json' with { type: 'json' };

export const contract = contractFromJson<Contract>(contractJson);

export function normalizeCaPem(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.includes('-----BEGIN ')) {
    return trimmed.replace(/\\n/g, '\n');
  }
  const decoded = Buffer.from(trimmed, 'base64').toString('utf8').trim();
  if (decoded.includes('-----BEGIN ')) {
    return decoded;
  }
  throw new Error('Invalid DATABASE_SSL_CA format; provide PEM text or base64-encoded PEM.');
}

export function stripSslQueryParams(urlText: string): {
  connectionString: string;
  sslDisabled: boolean;
} {
  const parsed = new URL(urlText);
  const sslDisabled = parsed.searchParams.get('sslmode') === 'disable';
  for (const key of ['ssl', 'sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'uselibpqcompat']) {
    parsed.searchParams.delete(key);
  }
  return { connectionString: parsed.href, sslDisabled };
}

function createDatabase() {
  const url = process.env.DATABASE_URL?.trim() || undefined;
  const caRaw = process.env.DATABASE_SSL_CA?.trim();
  if (url && caRaw) {
    const { connectionString, sslDisabled } = stripSslQueryParams(url);
    if (!sslDisabled) {
      const pool = new Pool({
        connectionString,
        ssl: { ca: normalizeCaPem(caRaw), rejectUnauthorized: true },
        connectionTimeoutMillis: 20_000,
        idleTimeoutMillis: 30_000,
      });
      pool.on('error', () => {});
      return postgres({ contract, pg: pool });
    }
  }
  return postgres({ contract, url });
}

const shared = globalThis as typeof globalThis & {
  kodernetDb?: ReturnType<typeof createDatabase>;
};
export const db = shared.kodernetDb ?? createDatabase();
if (process.env.NODE_ENV !== 'production') shared.kodernetDb = db;
