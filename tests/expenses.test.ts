import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { addCalendarDays, colomboToday } from '@/lib/format';
import {
  allocateExpenseToDebit,
  approveExpense,
  cancelExpense,
  createExpense,
  getExpenseDetail,
  getExpensesWorkspace,
  rejectExpense,
  reverseExpenseAllocation,
  withdrawExpense,
} from '@/modules/finance/expenses';
import { expenseNumber, expenseState } from '@/modules/finance/expenses-types';
import { createFinanceAccount, getFinanceWorkspace, recordStatement, reviewTransaction } from '@/modules/finance/service';
import { administer, bootstrap } from '@/modules/identity/admin';
import { AccessError, InputError } from '@/modules/identity/policy';
import { signIn } from '@/modules/identity/store';
import { db } from '@/prisma/db';

// All expense, vendor and bank data below is synthetic.
after(() => db.close());

const rejects = (promise: Promise<unknown>, pattern: RegExp) =>
  assert.rejects(promise, (e: unknown) => {
    assert.ok(e instanceof Error, `Expected Error, got ${String(e)}`);
    assert.match(e.message, pattern);
    return true;
  });

test('expenseState derives workflow and payment states accurately', () => {
  assert.equal(expenseNumber(7), 'EXP-00007');
  assert.equal(expenseState({ status: 'submitted', amount: '1000.00', paid: '0.00' }), 'submitted');
  assert.equal(expenseState({ status: 'rejected', amount: '1000.00', paid: '0.00' }), 'rejected');
  assert.equal(expenseState({ status: 'withdrawn', amount: '1000.00', paid: '0.00' }), 'withdrawn');
  assert.equal(expenseState({ status: 'cancelled', amount: '1000.00', paid: '0.00' }), 'cancelled');
  assert.equal(expenseState({ status: 'approved', amount: '1000.00', paid: '0.00' }), 'unpaid');
  assert.equal(expenseState({ status: 'approved', amount: '1000.00', paid: '400.00' }), 'partial');
  assert.equal(expenseState({ status: 'approved', amount: '1000.00', paid: '1000.00' }), 'paid');
});

test('Finance Expenses: submission, independent approval, bank debit matching and RBAC on PostgreSQL', async (t) => {
  await bootstrap(
    { name: 'Expenses Admin', email: 'exp-admin@kodernet.com', subject: 'sub-exp-admin', department: 'Management' },
    'expenses-fixture',
  );
  const admin = (await signIn('sub-exp-admin'))!;
  assert.ok(admin);

  async function staff(subject: string, email: string, roles: { key: string; grants: string[] }[]) {
    for (const role of roles) {
      if (!(await db.orm.public.Role.where({ key: role.key }).first())) {
        await administer(admin, { kind: 'role', role: role.key, name: role.key }, 'Fixture role');
      }
      for (const permission of role.grants) {
        await administer(admin, { kind: 'permission', role: role.key, permission, grant: true }, 'Fixture grant');
      }
    }
    await administer(
      admin,
      { kind: 'approve', input: { name: subject, email, subject, department: 'Finance' } },
      'Fixture employee',
    );
    const user = await db.orm.public.User.where({ email }).first();
    assert.ok(user);
    for (const role of roles) {
      await administer(admin, { kind: 'membership', id: user.id, role: role.key, grant: true }, 'Fixture membership');
    }
    const token = await signIn(subject);
    assert.ok(token);
    return { token, id: user.id };
  }

  const reader = await staff('sub-e-reader', 'e-reader@kodernet.com', [{ key: 'e-reader', grants: ['finance.read'] }]);
  const submitter = await staff('sub-e-sub1', 'e-sub1@kodernet.com', [
    { key: 'e-sub', grants: ['finance.read', 'finance.manage'] },
  ]);
  const submitter2 = await staff('sub-e-sub2', 'e-sub2@kodernet.com', [{ key: 'e-sub', grants: [] }]);
  const reviewer = await staff('sub-e-rev', 'e-rev@kodernet.com', [
    { key: 'e-rev', grants: ['finance.read', 'finance.review'] },
  ]);
  const both = await staff('sub-e-both', 'e-both@kodernet.com', [
    { key: 'e-both', grants: ['finance.read', 'finance.manage', 'finance.review'] },
  ]);
  const financeRoleOnly = await staff('sub-e-role', 'e-role@kodernet.com', [{ key: 'finance', grants: [] }]);
  const outsider = await staff('sub-e-out', 'e-out@kodernet.com', []);

  const today = colomboToday();
  const yesterday = addCalendarDays(today, -1);

  // Set up LKR & USD bank accounts with statement debits, credits, and an exception debit.
  const lkrAccount = await createFinanceAccount(admin, {
    code: 'SAMPATH-OPS',
    name: 'Sampath Operating Account',
    kind: 'bank',
    currency: 'LKR',
  });
  const usdAccount = await createFinanceAccount(admin, {
    code: 'SAMPATH-USD',
    name: 'Sampath USD Account',
    kind: 'bank',
    currency: 'USD',
  });
  await recordStatement(admin, {
    accountId: lkrAccount.id,
    statementLabel: 'Expenses fixture LKR statement',
    entries: [
      { bookingDate: yesterday, description: 'Synthetic hardware supplier settlement', reference: 'DEB-50K', direction: 'debit', amount: '50000.00' },
      { bookingDate: yesterday, description: 'Cloud hosting charge', reference: 'DEB-10K', direction: 'debit', amount: '10000.00' },
      { bookingDate: today, description: 'Card terminal dispute', reference: 'DEB-EXC', direction: 'debit', amount: '15000.00' },
      { bookingDate: yesterday, description: 'Customer deposit', reference: 'CRED-50K', direction: 'credit', amount: '50000.00' },
    ],
  });
  await recordStatement(admin, {
    accountId: usdAccount.id,
    statementLabel: 'Expenses fixture USD statement',
    entries: [
      { bookingDate: yesterday, description: 'SaaS billing USD', reference: 'USD-DEB', direction: 'debit', amount: '100.00' },
    ],
  });

  const finView = await getFinanceWorkspace(reviewer.token);
  const txnByRef = (ref: string) => {
    const row = finView.transactions.find((t) => t.reference === ref);
    assert.ok(row, `Expected transaction ${ref}`);
    return row;
  };
  await reviewTransaction(reviewer.token, {
    transactionId: txnByRef('DEB-EXC').id,
    status: 'exception',
    note: 'Awaiting bank clarification',
    expectedVersion: txnByRef('DEB-EXC').version,
  });

  let exp1Id = 0;
  let exp2Id = 0;
  let exp3Id = 0;
  let exp4Id = 0;
  let expRaceId = 0;

  await t.test('access is deny-by-default and submission validates dates, amounts and categories', async () => {
    await assert.rejects(getExpensesWorkspace(outsider.token), AccessError);
    await assert.rejects(getExpensesWorkspace(financeRoleOnly.token), AccessError);
    await assert.rejects(getExpensesWorkspace(undefined), AccessError);
    await assert.rejects(
      createExpense(reader.token, {
        vendorName: 'Lanka Cloud Ltd',
        category: 'software_cloud',
        description: 'Monthly DB hosting',
        expenseDate: yesterday,
        amount: '30000.00',
      }),
      AccessError,
    );

    const rejectCreate = (over: Record<string, unknown>, pattern: RegExp) =>
      assert.rejects(
        createExpense(submitter.token, {
          vendorName: 'Lanka Cloud Ltd',
          category: 'software_cloud',
          description: 'Monthly hosting',
          expenseDate: yesterday,
          amount: '30000.00',
          ...over,
        }),
        (e: unknown) => e instanceof InputError && pattern.test(e.message),
      );

    await rejectCreate({ vendorName: '   ' }, /vendor or payee/);
    await rejectCreate({ category: 'yacht' }, /category/);
    await rejectCreate({ description: '' }, /description/);
    await rejectCreate({ expenseDate: '2026-02-30' }, /valid expense date/);
    await rejectCreate({ expenseDate: addCalendarDays(today, 31) }, /more than 30 days/);
    await rejectCreate({ currency: 'RUPEE' }, /ISO currency/);
    await rejectCreate({ amount: '0.00' }, /greater than zero/);
    await rejectCreate({ amount: '-50' }, /greater than zero/);
    await rejectCreate({ amount: '12.345' }, /never rounded/);

    exp1Id = (
      await createExpense(submitter.token, {
        vendorName: 'Ceylon Hardware Imports',
        category: 'hardware_stock',
        description: 'Thermal receipt printers batch',
        expenseDate: yesterday,
        amount: '30000.00',
        reference: 'BILL-101',
      })
    ).id;
    exp2Id = (
      await createExpense(submitter.token, {
        vendorName: 'Cloud Infra Corp',
        category: 'software_cloud',
        description: 'Production cluster invoice',
        expenseDate: today,
        amount: '25000.00',
        reference: 'BILL-102',
      })
    ).id;
    exp3Id = (
      await createExpense(submitter.token, {
        vendorName: 'City Courier Services',
        category: 'travel_field',
        description: 'Delivery run to Kandy',
        expenseDate: today,
        amount: '4000.00',
      })
    ).id;
    exp4Id = (
      await createExpense(both.token, {
        vendorName: 'Metro Stationery',
        category: 'office_utilities',
        description: 'Paper rolls and cables',
        expenseDate: today,
        amount: '6000.00',
      })
    ).id;

    const detail = await getExpenseDetail(reader.token, exp1Id);
    assert.equal(detail.expense.status, 'submitted');
    assert.equal(detail.expense.state, 'submitted');
    assert.equal(detail.expense.paid, '0.00');
    assert.equal(detail.expense.remaining, '30000.00');
    assert.equal(detail.candidates.length, 0, 'submitted expenses cannot be matched yet');
  });

  await t.test('independent approval enforced by service and DB check, plus withdraw/reject/cancel', async () => {
    // Submitter / self cannot approve their own expense.
    let exp4 = await getExpenseDetail(both.token, exp4Id);
    await rejects(
      approveExpense(both.token, { expenseId: exp4Id, expectedVersion: exp4.expense.version }),
      /Someone other than/,
    );
    await assert.rejects(
      approveExpense(submitter.token, { expenseId: exp1Id, expectedVersion: 1 }),
      AccessError,
    );
    await assert.rejects(
      approveExpense(reader.token, { expenseId: exp1Id, expectedVersion: 1 }),
      AccessError,
    );

    // Direct SQL attempt to self-approve is blocked by CHECK finance_expense_independent.
    await assert.rejects(
      db.execute(
        db.raw.sql`
          UPDATE "FinanceExpense"
          SET status = 'approved', "decidedById" = "submittedById", "decidedAt" = now(), "decisionNote" = 'self'
          WHERE id = ${exp4Id}::int4
        `
          .affectedCount()
          .build(),
      ),
    );

    // Concurrent approval race on exp1 -> exactly one wins.
    const exp1Version = (await getExpenseDetail(reviewer.token, exp1Id)).expense.version;
    const race = await Promise.allSettled([
      approveExpense(reviewer.token, { expenseId: exp1Id, note: 'PO matched', expectedVersion: exp1Version }),
      approveExpense(admin, { expenseId: exp1Id, note: 'Duplicate click', expectedVersion: exp1Version }),
    ]);
    assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);

    // Approve exp2 and exp4 independently.
    await approveExpense(reviewer.token, {
      expenseId: exp2Id,
      expectedVersion: (await getExpenseDetail(reviewer.token, exp2Id)).expense.version,
    });
    await approveExpense(reviewer.token, {
      expenseId: exp4Id,
      expectedVersion: (await getExpenseDetail(reviewer.token, exp4Id)).expense.version,
    });

    // Only original submitter can withdraw; withdrawal blocks later approval.
    const exp3Version = (await getExpenseDetail(submitter.token, exp3Id)).expense.version;
    await rejects(
      withdrawExpense(submitter2.token, { expenseId: exp3Id, reason: 'Not mine', expectedVersion: exp3Version }),
      /person who submitted/,
    );
    await rejects(
      withdrawExpense(submitter.token, { expenseId: exp3Id, reason: '', expectedVersion: exp3Version }),
      /reason/,
    );
    await withdrawExpense(submitter.token, { expenseId: exp3Id, reason: 'Duplicate entry', expectedVersion: exp3Version });
    const afterWithdraw = await getExpenseDetail(reviewer.token, exp3Id);
    assert.equal(afterWithdraw.expense.state, 'withdrawn');
    await rejects(
      approveExpense(reviewer.token, { expenseId: exp3Id, expectedVersion: afterWithdraw.expense.version }),
      /awaiting approval/,
    );

    // Rejection requires reason on submitted expense.
    const exp5Id = (
      await createExpense(submitter.token, {
        vendorName: 'Questionable Ad Spend',
        category: 'marketing',
        description: 'Unapproved boost',
        expenseDate: today,
        amount: '5000.00',
      })
    ).id;
    const exp5Version = (await getExpenseDetail(reviewer.token, exp5Id)).expense.version;
    await rejects(rejectExpense(reviewer.token, { expenseId: exp5Id, reason: '', expectedVersion: exp5Version }), /reason/);
    await rejectExpense(reviewer.token, { expenseId: exp5Id, reason: 'No campaign approval', expectedVersion: exp5Version });
    assert.equal((await getExpenseDetail(reader.token, exp5Id)).expense.state, 'rejected');

    // Cancel an approved unpaid expense (`exp4Id`), and leave submitted `exp6Id` cleanly awaiting approval.
    exp4 = await getExpenseDetail(submitter.token, exp4Id);
    await rejects(
      cancelExpense(submitter.token, { expenseId: exp4Id, reason: '', expectedVersion: exp4.expense.version }),
      /reason/,
    );
    await cancelExpense(submitter.token, {
      expenseId: exp4Id,
      reason: 'Order cancelled by vendor',
      expectedVersion: exp4.expense.version,
    });
    assert.equal((await getExpenseDetail(reader.token, exp4Id)).expense.state, 'cancelled');
  });

  await t.test('matching approved expenses to debits supports partial, split, concurrent guard and reversal', async () => {
    const exp1 = await getExpenseDetail(reviewer.token, exp1Id);
    // Candidates only include LKR non-exception debits (not CRED-50K, not USD-DEB, not DEB-EXC).
    const candidateRefs = exp1.candidates.map((c) => c.reference);
    assert.ok(candidateRefs.includes('DEB-50K'));
    assert.ok(candidateRefs.includes('DEB-10K'));
    assert.ok(!candidateRefs.includes('CRED-50K'));
    assert.ok(!candidateRefs.includes('USD-DEB'));
    assert.ok(!candidateRefs.includes('DEB-EXC'));

    await assert.rejects(
      allocateExpenseToDebit(submitter.token, {
        expenseId: exp1Id,
        transactionId: txnByRef('DEB-50K').id,
        amount: '30000.00',
        expectedVersion: exp1.expense.version,
      }),
      AccessError,
    );
    await rejects(
      allocateExpenseToDebit(reviewer.token, {
        expenseId: exp1Id,
        transactionId: txnByRef('CRED-50K').id,
        amount: '30000.00',
        expectedVersion: exp1.expense.version,
      }),
      /debit \(money out\)/,
    );
    await rejects(
      allocateExpenseToDebit(reviewer.token, {
        expenseId: exp1Id,
        transactionId: txnByRef('USD-DEB').id,
        amount: '100.00',
        expectedVersion: exp1.expense.version,
      }),
      /not LKR/,
    );
    await rejects(
      allocateExpenseToDebit(reviewer.token, {
        expenseId: exp1Id,
        transactionId: txnByRef('DEB-EXC').id,
        amount: '15000.00',
        expectedVersion: exp1.expense.version,
      }),
      /exception queue/,
    );

    // Match exp1 (30,000.00) fully to DEB-50K (leaving 20,000.00 unallocated on DEB-50K).
    await allocateExpenseToDebit(reviewer.token, {
      expenseId: exp1Id,
      transactionId: txnByRef('DEB-50K').id,
      amount: '30000.00',
      expectedVersion: exp1.expense.version,
    });
    const exp1After = await getExpenseDetail(reader.token, exp1Id);
    assert.equal(exp1After.expense.state, 'paid');
    assert.equal(exp1After.expense.paid, '30000.00');
    assert.equal(exp1After.expense.remaining, '0.00');

    // Cannot cancel an expense while active bank debit allocations exist.
    await rejects(
      cancelExpense(submitter.token, {
        expenseId: exp1Id,
        reason: 'Mistake',
        expectedVersion: exp1After.expense.version,
      }),
      /Reverse existing bank debit allocations/,
    );

    // Match remaining 20,000.00 on DEB-50K toward exp2 (25,000.00 -> partial with 5,000.00 remaining).
    const exp2Before = await getExpenseDetail(reviewer.token, exp2Id);
    const alloc2a = await allocateExpenseToDebit(reviewer.token, {
      expenseId: exp2Id,
      transactionId: txnByRef('DEB-50K').id,
      amount: '20000.00',
      expectedVersion: exp2Before.expense.version,
    });
    const exp2Partial = await getExpenseDetail(reader.token, exp2Id);
    assert.equal(exp2Partial.expense.state, 'partial');
    assert.equal(exp2Partial.expense.paid, '20000.00');
    assert.equal(exp2Partial.expense.remaining, '5000.00');

    // Overspending DEB-50K fails.
    await rejects(
      allocateExpenseToDebit(reviewer.token, {
        expenseId: exp2Id,
        transactionId: txnByRef('DEB-50K').id,
        amount: '5000.00',
        expectedVersion: exp2Partial.expense.version,
      }),
      /only LKR 0.00 unallocated/,
    );

    // Concurrent over-allocation race on DEB-10K (10,000.00 debit): exp2 wants 5,000 and another approved exp wants 8,000!
    expRaceId = (
      await createExpense(submitter.token, {
        vendorName: 'ISP Fiber Link',
        category: 'office_utilities',
        description: 'Monthly fiber line',
        expenseDate: today,
        amount: '8000.00',
      })
    ).id;
    await approveExpense(reviewer.token, {
      expenseId: expRaceId,
      expectedVersion: (await getExpenseDetail(reviewer.token, expRaceId)).expense.version,
    });
    const expRace = await getExpenseDetail(reviewer.token, expRaceId);
    const race = await Promise.allSettled([
      allocateExpenseToDebit(reviewer.token, {
        expenseId: exp2Id,
        transactionId: txnByRef('DEB-10K').id,
        amount: '5000.00',
        expectedVersion: exp2Partial.expense.version,
      }),
      allocateExpenseToDebit(admin, {
        expenseId: expRaceId,
        transactionId: txnByRef('DEB-10K').id,
        amount: '8000.00',
        expectedVersion: expRace.expense.version,
      }),
    ]);
    assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1, 'DEB-10K lock prevents >10,000 total');
    assert.equal(race.filter((r) => r.status === 'rejected').length, 1);

    // Reverse alloc2a (20,000.00 on exp2), preserving audit trail & freeing funds cleanly.
    const exp2Latest = await getExpenseDetail(reviewer.token, exp2Id);
    await assert.rejects(
      reverseExpenseAllocation(submitter.token, {
        allocationId: alloc2a.allocationId,
        reason: 'Wrong debit',
        expectedVersion: exp2Latest.expense.version,
      }),
      AccessError,
    );
    await reverseExpenseAllocation(reviewer.token, {
      allocationId: alloc2a.allocationId,
      reason: 'Allocated to wrong bank batch',
      expectedVersion: exp2Latest.expense.version,
    });
    const afterReverse = await getExpenseDetail(reader.token, exp2Id);
    const reversedAlloc = afterReverse.allocations.find((a) => a.id === alloc2a.allocationId);
    assert.ok(reversedAlloc?.reversedAt);
    assert.equal(reversedAlloc?.reverseReason, 'Allocated to wrong bank batch');
  });

  await t.test('workspace totals, category/state filters and audit hygiene work properly', async () => {
    // Also add one submitted expense so pendingApproval is non-zero in totals.
    await createExpense(submitter.token, {
      vendorName: 'Domain Registrar',
      category: 'software_cloud',
      description: 'Annual domain renewal',
      expenseDate: today,
      amount: '7500.00',
    });

    const expRaceFinal = await getExpenseDetail(reader.token, expRaceId);
    const exp2Final = await getExpenseDetail(reader.token, exp2Id);
    const winnerIsRace = expRaceFinal.expense.state === 'paid';
    if (winnerIsRace) {
      assert.equal(exp2Final.expense.state, 'unpaid');
    } else {
      assert.equal(expRaceFinal.expense.state, 'unpaid');
      assert.equal(exp2Final.expense.state, 'partial');
    }

    const view = await getExpensesWorkspace(reader.token);
    assert.equal(view.stateCounts.paid, winnerIsRace ? 2 : 1);
    assert.equal(view.stateCounts.partial, winnerIsRace ? 0 : 1);
    assert.equal(view.stateCounts.unpaid, winnerIsRace ? 1 : 1);
    assert.equal(view.stateCounts.submitted, 1);
    assert.equal(view.stateCounts.withdrawn, 1);
    assert.equal(view.stateCounts.rejected, 1);
    assert.equal(view.stateCounts.cancelled, 1);
    assert.equal(view.queue.length, 1);

    const lkr = view.totals.find((row) => row.currency === 'LKR');
    assert.ok(lkr);
    assert.equal(lkr.pendingApproval, '7500.00');

    const paidOnly = await getExpensesWorkspace(reader.token, { state: 'paid', category: 'hardware_stock' });
    assert.deepEqual(paidOnly.expenses.map((e) => e.id), [exp1Id]);

    const clamped = await getExpensesWorkspace(reader.token, { state: 'bogus', category: 'bogus', page: '-9' });
    assert.equal(clamped.filter.state, 'all');
    assert.equal(clamped.filter.category, 'all');
    assert.equal(clamped.filter.page, 1);

    const logs = await db.orm.public.AuditLog.where({ action: 'finance.expense_submitted' }).all();
    assert.ok(logs.length >= 5);
    assert.ok(logs.every((l) => /EXP-\d{5}/.test(l.reason)));
  });
});
