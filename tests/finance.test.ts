import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { administer, bootstrap } from '@/modules/identity/admin';
import { AccessError, InputError } from '@/modules/identity/policy';
import { signIn } from '@/modules/identity/store';
import { centsToDecimal, formatMoney, parseMoney } from '@/modules/finance/money';
import {
  createFinanceAccount,
  getFinanceWorkspace,
  recordStatement,
  reviewTransaction,
  setFinanceAccountActive,
} from '@/modules/finance/service';
import {
  MAX_STATEMENT_ENTRIES,
  validateStatementEntries,
  type StatementEntryInput,
} from '@/modules/finance/statement';
import { db } from '@/prisma/db';
import { formatCalendarDate, formatColomboInstant } from '@/components/finance/format';

// All statement data below is synthetic.
after(() => db.close());

function cents(value: string) {
  const parsed = parseMoney(value);
  assert.ok(parsed.ok, value);
  return parsed.cents;
}

test('money parsing is exact and never rounds', () => {
  assert.equal(cents('1,250.50'), BigInt(125050));
  assert.equal(cents('0.1'), BigInt(10));
  assert.equal(cents('-75'), BigInt(-7500));
  assert.equal(cents('999999999999.99'), BigInt('99999999999999'));
  assert.equal(centsToDecimal(cents('0.10') + cents('0.20')), '0.30');
  assert.equal(centsToDecimal(BigInt(-5)), '-0.05');
  assert.equal(formatMoney('1250.5', 'LKR'), 'LKR 1,250.50');
  assert.equal(formatMoney('-1234567.89', 'LKR'), '-LKR 1,234,567.89');
  for (const bad of ['10.005', '1,25.00', '1e3', '12.', 'LKR 10', '1000000000000.00', '']) {
    assert.equal(parseMoney(bad).ok, false, bad);
  }
  const rounding = parseMoney('10.005');
  assert.ok(!rounding.ok && /never rounded/.test(rounding.reason));
});

test('calendar dates stay as dates; instants render in Asia/Colombo', () => {
  assert.equal(formatCalendarDate('2026-11-01'), '1 Nov 2026');
  assert.equal(formatCalendarDate('2026-12-31'), '31 Dec 2026');
  // 18:45 UTC is 00:15 the next day in Sri Lanka (UTC+05:30).
  assert.match(formatColomboInstant('2026-11-29T18:45:00.000Z'), /^30 Nov 2026, 00:15 SLST$/);
});

test('statement entry validation rejects ambiguous or unsafe entries', () => {
  const valid = validateStatementEntries(
    [
      {
        bookingDate: '2026-11-05',
        description: 'Cash deposit',
        reference: 'DEP-1',
        direction: 'credit',
        amount: '1,000.00',
        balanceAfter: '1000.00',
      },
      {
        bookingDate: '2026-11-06',
        description: 'Bank charge',
        direction: 'debit',
        amount: '25.50',
        balanceAfter: '974.50',
      },
    ],
    'LKR',
  );
  assert.ok(valid.ok);
  assert.equal(valid.value.rows.length, 2);
  assert.equal(valid.value.rows[0].bookingDate, '2026-11-05');
  assert.equal(valid.value.rows[0].direction, 'credit');
  assert.equal(valid.value.rows[1].amount, '25.50');
  assert.equal(valid.value.periodStart, '2026-11-05');
  assert.equal(valid.value.periodEnd, '2026-11-06');
  assert.equal(centsToDecimal(valid.value.creditCents), '1000.00');
  assert.equal(centsToDecimal(valid.value.debitCents), '25.50');

  const reject = (entries: unknown, pattern: RegExp) => {
    const result = validateStatementEntries(entries, 'LKR');
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.error, pattern);
  };

  reject([], /at least one/);
  reject(
    Array.from({ length: MAX_STATEMENT_ENTRIES + 1 }, () => ({
      bookingDate: '2026-11-01',
      description: 'x',
      direction: 'credit',
      amount: '10',
    })),
    /limited to 100/,
  );
  reject([{ bookingDate: '2026-02-31', description: 'Bad date', direction: 'credit', amount: '10' }], /date must be/);
  reject([{ bookingDate: '05/11/2026', description: 'Bad date', direction: 'credit', amount: '10' }], /date must be/);
  reject([{ bookingDate: '2026-11-01', description: 'x', direction: 'other', amount: '10' }], /Money in/);
  reject([{ bookingDate: '2026-11-01', description: 'x', direction: 'credit', amount: '10', currency: 'USD' }], /no FX policy/);
  reject(
    [
      { bookingDate: '2026-11-01', description: 'x', reference: 'R1', direction: 'credit', amount: '10' },
      { bookingDate: '2026-11-02', description: 'y', reference: 'R1', direction: 'credit', amount: '11' },
    ],
    /already appears on entry 1/,
  );
  reject([{ bookingDate: '2026-11-01', description: 'x', direction: 'credit', amount: '0' }], /greater than zero/);
  reject([{ bookingDate: '2026-11-01', description: 'x', direction: 'debit', amount: '-5' }], /greater than zero/);
  reject([{ bookingDate: '2026-11-01', description: 'x', direction: 'credit', amount: '10.005' }], /never rounded/);
});

test('finance statement form entry, duplicates, review workflow and RBAC on PostgreSQL', async (t) => {
  await bootstrap(
    { name: 'Finance Admin', email: 'fin-admin@kodernet.com', subject: 'sub-fin-admin', department: 'Management' },
    'finance-fixture',
  );
  const adminToken = await signIn('sub-fin-admin');
  assert.ok(adminToken);

  async function staff(subject: string, email: string, roles: { key: string; grants: string[] }[]) {
    for (const role of roles) {
      if (!(await db.orm.public.Role.where({ key: role.key }).first())) {
        await administer(adminToken!, { kind: 'role', role: role.key, name: role.key }, 'Fixture role');
      }
      for (const permission of role.grants) {
        await administer(adminToken!, { kind: 'permission', role: role.key, permission, grant: true }, 'Fixture grant');
      }
    }
    await administer(
      adminToken!,
      { kind: 'approve', input: { name: subject, email, subject, department: 'Finance' } },
      'Fixture employee',
    );
    const user = await db.orm.public.User.where({ email }).first();
    assert.ok(user);
    for (const role of roles) {
      await administer(adminToken!, { kind: 'membership', id: user.id, role: role.key, grant: true }, 'Fixture membership');
    }
    const token = await signIn(subject);
    assert.ok(token);
    return token;
  }

  const viewer = await staff('sub-fin-viewer', 'fin-viewer@kodernet.com', [{ key: 'fin-viewer', grants: ['finance.read'] }]);
  const recorder = await staff('sub-fin-recorder', 'fin-recorder@kodernet.com', [
    { key: 'fin-recorder', grants: ['finance.read', 'finance.import'] },
  ]);
  const reviewer = await staff('sub-fin-reviewer', 'fin-reviewer@kodernet.com', [
    { key: 'fin-reviewer', grants: ['finance.read', 'finance.review'] },
  ]);
  // The seeded "finance" role carries no implicit grants.
  const financeRoleOnly = await staff('sub-fin-role', 'fin-role@kodernet.com', [{ key: 'finance', grants: [] }]);
  const outsider = await staff('sub-fin-outsider', 'fin-outsider@kodernet.com', []);

  let accountId = 0;
  await t.test('accounts require finance.manage and validate sensitive fields', async () => {
    await assert.rejects(getFinanceWorkspace(outsider), AccessError);
    await assert.rejects(getFinanceWorkspace(financeRoleOnly), AccessError);
    await assert.rejects(getFinanceWorkspace(undefined), AccessError);
    await assert.rejects(
      createFinanceAccount(recorder, { code: 'BOC-CURRENT', name: 'BOC current', kind: 'bank' }),
      AccessError,
    );
    await assert.rejects(
      createFinanceAccount(adminToken, { code: 'BOC-X', name: 'BOC', kind: 'bank', accountMask: '1234567890' }),
      InputError,
    );
    await assert.rejects(createFinanceAccount(adminToken, { code: 'BOC-X', name: 'BOC', kind: 'loan' }), InputError);
    const created = await createFinanceAccount(adminToken, {
      code: 'boc-current',
      name: 'BOC current account',
      kind: 'bank',
      institution: 'Bank of Ceylon',
      accountMask: '1234',
    });
    accountId = created.id;
    assert.equal(created.code, 'BOC-CURRENT');
    await assert.rejects(
      createFinanceAccount(adminToken, { code: 'BOC-CURRENT', name: 'Again', kind: 'bank' }),
      /already exists/,
    );
    const view = await getFinanceWorkspace(viewer);
    assert.equal(view.accounts.length, 1);
    assert.equal(view.accounts[0].currency, 'LKR');
    assert.equal(view.accounts[0].accountMask, '1234');
    assert.equal(view.accounts[0].creditTotal, '0.00');
  });

  const statementA: StatementEntryInput[] = [
    { bookingDate: '2026-11-01', description: 'Customer transfer INV-1001', reference: 'FT-0001', direction: 'credit', amount: '1,250.50', balanceAfter: '1250.50' },
    { bookingDate: '2026-11-02', description: 'Card terminal settlement', direction: 'credit', amount: '0.10', balanceAfter: '1250.60' },
    { bookingDate: '2026-11-02', description: 'Card terminal settlement', direction: 'credit', amount: '0.20', balanceAfter: '1250.80' },
    { bookingDate: '2026-11-03', description: 'Bank charges', direction: 'debit', amount: '25.00', balanceAfter: '1225.80' },
    { bookingDate: '2026-11-04', description: 'Cash deposit', direction: 'credit', amount: '5,000.00', balanceAfter: '6225.80' },
    { bookingDate: '2026-11-04', description: 'Cash deposit', direction: 'credit', amount: '5,000.00', balanceAfter: '11225.80' },
  ];

  await t.test('records exact amounts and preserves original entries', async () => {
    await assert.rejects(
      recordStatement(viewer, { accountId, statementLabel: 'Nov statement', entries: statementA }),
      AccessError,
    );
    await assert.rejects(
      recordStatement(reviewer, { accountId, statementLabel: 'Nov statement', entries: statementA }),
      AccessError,
    );

    const result = await recordStatement(recorder, {
      accountId,
      statementLabel: 'November 2026 statement',
      entries: statementA,
      submissionId: 'sub-a',
    });
    assert.deepEqual(
      { rows: result.rowCount, imported: result.importedCount, dup: result.duplicateCount, flagged: result.flaggedCount },
      { rows: 6, imported: 6, dup: 0, flagged: 0 },
    );
    const view = await getFinanceWorkspace(viewer);
    assert.equal(view.accounts[0].creditTotal, '11250.80');
    assert.equal(view.accounts[0].debitTotal, '25.00');
    assert.deepEqual(view.totals, [
      { currency: 'LKR', creditTotal: '11250.80', debitTotal: '25.00', transactionCount: 6 },
    ]);
    assert.equal(view.statusCounts.pending, 6);
    assert.equal(view.imports[0].fileName, 'November 2026 statement');
    assert.equal(view.imports[0].format, 'manual-form-v1');
    assert.equal(view.imports[0].creditTotal, '11250.80');
    assert.equal(view.imports[0].periodStart, '2026-11-01');
    assert.equal(view.imports[0].fileSha256.length, 64);
    // Two identical same-day deposits are distinct funds and both are kept.
    assert.equal(view.transactions.filter((tx) => tx.description === 'Cash deposit').length, 2);

    const [line] = await db.query(
      db.raw.sql`SELECT "rawText", outcome FROM "FinanceStatementLine" WHERE "lineNumber" = 1`
        .returnsRow({ rawText: 'pg/text@1', outcome: 'pg/text@1' })
        .build(),
    );
    assert.deepEqual(JSON.parse(line.rawText), {
      bookingDate: '2026-11-01',
      direction: 'credit',
      amount: '1250.50',
      description: 'Customer transfer INV-1001',
      reference: 'FT-0001',
      balanceAfter: '1250.50',
    });
    assert.equal(line.outcome, 'imported');
  });

  await t.test('rejects a repeated submission, including concurrent retries', async () => {
    await assert.rejects(
      recordStatement(recorder, {
        accountId,
        statementLabel: 'November 2026 statement',
        entries: statementA,
        submissionId: 'sub-a',
      }),
      /already recorded/,
    );
    const batchB: StatementEntryInput[] = [
      { bookingDate: '2026-11-09', description: 'Concurrent retry', direction: 'credit', amount: '10.00' },
    ];
    const results = await Promise.allSettled([
      recordStatement(recorder, { accountId, entries: batchB, submissionId: 'sub-b' }),
      recordStatement(recorder, { accountId, entries: batchB, submissionId: 'sub-b' }),
    ]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    const failure = results.find((r) => r.status === 'rejected');
    assert.ok(failure && failure.reason instanceof InputError);
    const [{ imports }] = await db.query(
      db.raw.sql`SELECT COUNT(*)::int AS imports FROM "FinanceStatementImport"`.returnsRow({ imports: 'pg/int4@1' }).build(),
    );
    assert.equal(imports, 2);
  });

  await t.test('overlapping statements link duplicates and flag possible duplicates', async () => {
    const overlap: StatementEntryInput[] = [
      { bookingDate: '2026-11-01', description: 'Customer transfer INV-1001', reference: 'FT-0001', direction: 'credit', amount: '1250.50', balanceAfter: '1250.50' },
      { bookingDate: '2026-11-03', description: 'Bank charges', direction: 'debit', amount: '25.00', balanceAfter: '1225.80' },
      { bookingDate: '2026-11-05', description: 'Customer transfer INV-1002', reference: 'FT-0002', direction: 'credit', amount: '800.00', balanceAfter: '12025.80' },
    ];
    const result = await recordStatement(recorder, {
      accountId,
      entries: overlap,
      submissionId: 'sub-overlap',
    });
    assert.equal(result.duplicateCount, 1);
    assert.equal(result.importedCount, 2);
    assert.equal(result.flaggedCount, 1);
    const view = await getFinanceWorkspace(viewer, { status: 'exception' });
    assert.equal(view.transactions.length, 1);
    assert.equal(view.transactions[0].description, 'Bank charges');
    assert.match(view.transactions[0].exceptionReason ?? '', /Possible duplicate/);
    assert.match(view.imports[0].fileName, /^Manual statement/);
    const [dup] = await db.query(
      db.raw.sql`
        SELECT l."transactionId", t."importId" FROM "FinanceStatementLine" l
        JOIN "FinanceBankTransaction" t ON t.id = l."transactionId"
        WHERE l.outcome = 'duplicate'
      `
        .returnsRow({ transactionId: 'pg/int4@1', importId: 'pg/int4@1' })
        .build(),
    );
    assert.ok(dup);
    assert.equal(dup.importId, view.imports.at(-1)?.id);
  });

  await t.test('conflicting references, rounding and FX mismatches write nothing', async () => {
    const before = await getFinanceWorkspace(viewer);
    await assert.rejects(
      recordStatement(recorder, {
        accountId,
        entries: [{ bookingDate: '2026-11-01', description: 'Customer transfer INV-1001', reference: 'FT-0001', direction: 'credit', amount: '1250.00' }],
      }),
      /different details/,
    );
    await assert.rejects(
      recordStatement(recorder, {
        accountId,
        entries: [{ bookingDate: '2026-11-10', description: 'Fractional', direction: 'credit', amount: '10.005' }],
      }),
      /never rounded/,
    );
    await assert.rejects(
      recordStatement(recorder, {
        accountId,
        entries: [{ bookingDate: '2026-11-10', description: 'Foreign', direction: 'credit', amount: '10.00', currency: 'USD' }],
      }),
      /FX/,
    );
    const afterView = await getFinanceWorkspace(viewer);
    assert.deepEqual(afterView.totals, before.totals);
    assert.equal(afterView.imports.length, before.imports.length);
  });

  await t.test('review transitions are permissioned, versioned and recorded', async () => {
    const view = await getFinanceWorkspace(viewer, { status: 'pending' });
    const target = view.transactions[0];
    await assert.rejects(
      reviewTransaction(recorder, { transactionId: target.id, status: 'reviewed', note: '', expectedVersion: target.version }),
      AccessError,
    );
    await assert.rejects(
      reviewTransaction(reviewer, { transactionId: target.id, status: 'exception', note: '', expectedVersion: target.version }),
      /Describe the exception/,
    );
    const reviewed = await reviewTransaction(reviewer, {
      transactionId: target.id,
      status: 'reviewed',
      note: '',
      expectedVersion: target.version,
    });
    assert.equal(reviewed.version, target.version + 1);
    await assert.rejects(
      reviewTransaction(reviewer, { transactionId: target.id, status: 'exception', note: 'Stale', expectedVersion: target.version }),
      /someone else/,
    );
    await reviewTransaction(reviewer, {
      transactionId: target.id,
      status: 'exception',
      note: 'Customer disputes this transfer',
      expectedVersion: reviewed.version,
    });
    const history = await db.orm.public.FinanceTransactionReview.where({ transactionId: target.id }).all().toArray();
    assert.deepEqual(
      history.map((h) => [h.fromStatus, h.toStatus]),
      [
        ['pending', 'reviewed'],
        ['reviewed', 'exception'],
      ],
    );
    const updated = await getFinanceWorkspace(viewer, { status: 'exception' });
    const row = updated.transactions.find((tx) => tx.id === target.id);
    assert.equal(row?.exceptionReason, 'Customer disputes this transfer');
    assert.equal(row?.lastReviewNote, 'Customer disputes this transfer');
  });

  await t.test('inactive accounts refuse entries and every mutation is audited', async () => {
    await assert.rejects(
      setFinanceAccountActive(recorder, { accountId, active: false, reason: 'Closing' }),
      AccessError,
    );
    await setFinanceAccountActive(adminToken, { accountId, active: false, reason: 'Account closed at bank' });
    await assert.rejects(
      recordStatement(recorder, {
        accountId,
        entries: [{ bookingDate: '2026-11-20', description: 'Late', direction: 'credit', amount: '1.00' }],
      }),
      /inactive account/,
    );
    const audits = await db.query(
      db.raw.sql`SELECT action FROM "AuditLog" WHERE action LIKE 'finance.%' ORDER BY id`
        .returnsRow({ action: 'pg/text@1' })
        .build(),
    );
    assert.deepEqual(
      audits.map((a) => a.action),
      [
        'finance.account_created',
        'finance.statement_recorded',
        'finance.statement_recorded',
        'finance.statement_recorded',
        'finance.transaction_reviewed',
        'finance.transaction_exception',
        'finance.account_deactivated',
      ],
    );
  });
});
