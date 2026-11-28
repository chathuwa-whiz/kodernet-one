import { userInfo } from 'node:os';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { bootstrap } from '../src/modules/identity/admin';
import { InputError } from '../src/modules/identity/policy';
import { db } from '../src/prisma/db';

async function main() {
  const terminal = createInterface({ input: stdin, output: stdout });
  try {
    const target = new URL(process.env.DATABASE_URL!);
    console.log('Bootstrap database', target.hostname, target.pathname);
    const email = await terminal.question('Approved company email: ');
    const name = await terminal.question('Employee name: ');
    const subject = await terminal.question(
      'Independently verified Google subject: ',
    );
    const legacyId = await terminal.question(
      'Existing local user ID, if applicable: ',
    );
    const id = await bootstrap(
      { email, name, subject, legacyId },
      userInfo().username,
    );
    console.log('Administrator approved with user ID', id);
  } finally {
    terminal.close();
    await db.close();
  }
}
main().catch((error) => {
  console.error(
    error instanceof InputError
      ? error.message
      : 'Bootstrap failed. Verify the database and migration status.',
  );
  process.exitCode = 1;
});
