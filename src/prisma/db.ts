import 'server-only';
import 'dotenv/config';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from './contract.d.js';
import contractJson from './contract.json' with { type: 'json' };

export const contract = contractFromJson<Contract>(contractJson);
function createDatabase() {
  return postgres({ contract, url: process.env.DATABASE_URL });
}
const shared = globalThis as typeof globalThis & {
  kodernetDb?: ReturnType<typeof createDatabase>;
};
export const db = shared.kodernetDb ?? createDatabase();
if (process.env.NODE_ENV !== 'production') shared.kodernetDb = db;
