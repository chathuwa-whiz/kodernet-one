import assert from 'node:assert/strict';
import { db } from '../../src/prisma/db';
import { bootstrap } from '../../src/modules/identity/admin';
async function seed() {
  const dbName = new URL(process.env.DATABASE_URL!).pathname.slice(1);
  assert.match(dbName, /^kodernet_test_[a-f0-9]{16}$/);
  assert.equal(dbName, process.env.TEST_DATABASE_NAME);
  await bootstrap(
    {
      name: 'Browser Admin',
      department: 'Operations',
      email: 'admin@kodernet.com',
      subject: 'browser-admin',
    },
    'Browser test',
  );
}
seed()
  .finally(() => db.close())
  .catch(() => {
    console.error('Browser fixture setup failed');
    process.exitCode = 1;
  });
