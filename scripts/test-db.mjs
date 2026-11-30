import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import pg from 'pg';

const source = new URL(process.env.DATABASE_URL);
if (!['localhost', '127.0.0.1', '[::1]'].includes(source.hostname)) {
  throw new Error('Database tests require a loopback PostgreSQL server.');
}
const mode = process.argv[2] ?? 'integration';
if (!['migration', 'integration', 'licensing', 'finance', 'sales', 'receivables', 'catalog', 'crm', 'expenses', 'support', 'inventory', 'marketing', 'people', 'browser'].includes(mode))
  throw new Error('Unknown test suite.');
const name = 'kodernet_test_' + randomBytes(8).toString('hex');
const control = new pg.Client({ connectionString: source.href });
await control.connect();
try {
  await control.query('CREATE DATABASE "' + name + '"');
} finally {
  await control.end();
}
source.pathname = '/' + name;
const env = {
  ...process.env,
  DATABASE_URL: source.href,
  TEST_DATABASE_NAME: name,
};
function run(args, extra = {}) {
  execFileSync(process.execPath, args, {
    env: { ...env, ...extra },
    stdio: 'inherit',
  });
}
function migrate(...options) {
  run([
    'node_modules/prisma/dist/prisma.js',
    'db',
    'migrate',
    '--no-advance-ref',
    ...options,
  ]);
}
if (mode === 'migration') {
  migrate('--to', 'ff182ac');
  const fixture = new pg.Client({ connectionString: source.href });
  await fixture.connect();
  try {
    const {
      rows: [legacy],
    } = await fixture.query(
      'INSERT INTO "User" (email,name,phone) VALUES ($1,$2,$3) RETURNING *',
      ['legacy@example.invalid', 'Legacy', 'synthetic'],
    );
    migrate();
    const {
      rows: [after],
    } = await fixture.query('SELECT * FROM "User" WHERE id=$1', [legacy.id]);
    assert.deepEqual(after, { ...legacy, approved: false });
  } finally {
    await fixture.end();
  }
} else {
  migrate();
}
run(['node_modules/prisma/dist/prisma.js', 'db', 'verify']);
if (mode === 'integration') {
  run([
    '--conditions=react-server',
    '--import',
    'tsx',
    '--test',
    'tests/identity.test.ts',
  ]);
  run(['scripts/test-db.mjs', 'licensing']);
  run(['scripts/test-db.mjs', 'finance']);
  run(['scripts/test-db.mjs', 'sales']);
  run(['scripts/test-db.mjs', 'receivables']);
  run(['scripts/test-db.mjs', 'catalog']);
  run(['scripts/test-db.mjs', 'crm']);
  run(['scripts/test-db.mjs', 'expenses']);
  run(['scripts/test-db.mjs', 'support']);
  run(['scripts/test-db.mjs', 'inventory']);
  run(['scripts/test-db.mjs', 'marketing']);
  run(['scripts/test-db.mjs', 'people']);
}
if (mode === 'licensing')
  run([
    '--conditions=react-server',
    '--import',
    'tsx',
    '--test',
    'tests/licensing.test.ts',
  ]);
if (mode === 'finance')
  run([
    '--conditions=react-server',
    '--import',
    'tsx',
    '--test',
    'tests/finance.test.ts',
  ]);
if (mode === 'sales')
  run([
    '--conditions=react-server',
    '--import',
    'tsx',
    '--test',
    'tests/sales.test.ts',
  ]);
if (mode === 'receivables')
  run([
    '--conditions=react-server',
    '--import',
    'tsx',
    '--test',
    'tests/receivables.test.ts',
  ]);
if (mode === 'catalog')
  run([
    '--conditions=react-server',
    '--import',
    'tsx',
    '--test',
    'tests/catalog.test.ts',
  ]);
if (mode === 'crm')
  run([
    '--conditions=react-server',
    '--import',
    'tsx',
    '--test',
    'tests/crm.test.ts',
  ]);
if (mode === 'expenses')
  run([
    '--conditions=react-server',
    '--import',
    'tsx',
    '--test',
    'tests/expenses.test.ts',
  ]);
if (mode === 'support')
  run([
    '--conditions=react-server',
    '--import',
    'tsx',
    '--test',
    'tests/support.test.ts',
  ]);
if (mode === 'inventory')
  run([
    '--conditions=react-server',
    '--import',
    'tsx',
    '--test',
    'tests/inventory.test.ts',
  ]);
if (mode === 'marketing')
  run([
    '--conditions=react-server',
    '--import',
    'tsx',
    '--test',
    'tests/marketing.test.ts',
  ]);
if (mode === 'people')
  run([
    '--conditions=react-server',
    '--import',
    'tsx',
    '--test',
    'tests/people.test.ts',
  ]);
if (mode === 'browser') {
  const browserEnv = {
    APP_ORIGIN: 'http://127.0.0.1:3187',
    GOOGLE_CLIENT_ID: 'browser-fixture',
    GOOGLE_CLIENT_SECRET: 'fixture-secret',
  };
  run(
    ['--conditions=react-server', '--import', 'tsx', 'tests/browser/seed.ts'],
    browserEnv,
  );
  run(['node_modules/@playwright/test/cli.js', 'test'], browserEnv);
}
console.log('Verified isolated database', name);
