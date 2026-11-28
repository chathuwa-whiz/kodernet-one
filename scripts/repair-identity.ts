import { userInfo } from 'node:os';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { repairAdministratorSubject } from '../src/modules/identity/admin';
import { AccessError, InputError } from '../src/modules/identity/policy';
import { db } from '../src/prisma/db';

async function main() {
  const { values } = parseArgs({
    options: {
      id: { type: 'string' },
      email: { type: 'string' },
      subject: { type: 'string' },
      reason: { type: 'string' },
      yes: { type: 'boolean', default: false },
    },
  });
  const terminal = createInterface({ input: stdin, output: stdout });
  try {
    const target = new URL(process.env.DATABASE_URL!);
    console.log(
      'Repair administrator identity in database',
      target.hostname,
      target.pathname,
    );
    const ask = async (label: string, preset?: string) => {
      if (preset !== undefined) return preset;
      if (!stdin.isTTY)
        throw new InputError(`Missing required ${label.toLowerCase()}.`);
      return terminal.question(`${label}: `);
    };
    const id = await ask('Existing administrator user ID', values.id);
    const email = await ask('Approved company email', values.email);
    const subject = await ask(
      'Independently verified Google subject',
      values.subject,
    );
    const reason = await ask('Reason for identity repair', values.reason);
    if (!values.yes) {
      if (!stdin.isTTY) {
        throw new InputError(
          'Pass --yes to confirm non-interactive administrator identity repair.',
        );
      }
      const answer = (
        await terminal.question(
          `Confirm repairing Google subject for administrator user ID ${id.trim()} (${email.trim()})? [y/N]: `,
        )
      )
        .trim()
        .toLowerCase();
      if (answer !== 'y' && answer !== 'yes') {
        throw new InputError('Administrator identity repair cancelled.');
      }
    }
    const repairedId = await repairAdministratorSubject(
      { id, email, subject, reason },
      userInfo().username,
    );
    console.log('Administrator identity repaired for user ID', repairedId);
  } finally {
    terminal.close();
    await db.close();
  }
}

main().catch((error) => {
  console.error(
    error instanceof InputError || error instanceof AccessError
      ? error.message
      : 'Administrator identity repair failed. Verify the database and migration status.',
  );
  process.exitCode = 1;
});
