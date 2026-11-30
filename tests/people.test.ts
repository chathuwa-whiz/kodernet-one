import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { addCalendarDays, colomboToday } from '@/lib/format';
import { administer, bootstrap, usersWorkspaceView } from '@/modules/identity/admin';
import { AccessError } from '@/modules/identity/policy';
import { signIn } from '@/modules/identity/store';
import {
  assignEmployeeDepartment,
  createDepartment,
  createGoal,
  createReview,
  decideIncentive,
  decideLeaveRequest,
  getPeopleWorkspace,
  getPersonDetail,
  proposeIncentive,
  recordWorkLog,
  resolveAppeal,
  saveHrProfile,
  submitAppeal,
  submitLeaveRequest,
  transitionReview,
  updateGoal,
} from '@/modules/people/service';
import {
  calendarDaysInclusive,
  computeLeaveBalance,
  hrAppealNumber,
  hrGoalNumber,
  hrIncentiveNumber,
  hrLeaveNumber,
  hrReviewNumber,
  parseHoursWorked,
} from '@/modules/people/types';
import { db } from '@/prisma/db';

// All staff names, employee codes, leave requests, reviews and incentives below are synthetic.
after(() => db.close());

const rejects = (promise: Promise<unknown>, pattern: RegExp) =>
  assert.rejects(promise, (e: unknown) => {
    assert.ok(e instanceof Error, `Expected Error, got ${String(e)}`);
    assert.match(e.message, pattern);
    return true;
  });

test('People & HR pure helpers: references, inclusive leave days, hours worked and leave balance', () => {
  assert.equal(hrLeaveNumber(3), 'HR-LV-00003');
  assert.equal(hrGoalNumber(12), 'HR-GL-00012');
  assert.equal(hrReviewNumber(8), 'HR-RV-00008');
  assert.equal(hrAppealNumber(2), 'HR-AP-00002');
  assert.equal(hrIncentiveNumber(5), 'HR-IN-00005');

  assert.equal(calendarDaysInclusive('2026-11-30', '2026-11-30'), 1);
  assert.equal(calendarDaysInclusive('2026-11-29', '2026-12-02'), 4);
  assert.throws(() => calendarDaysInclusive('2026-12-05', '2026-12-01'), /earlier than start date/);
  assert.throws(() => calendarDaysInclusive('2026-01-01', '2026-09-01'), /cannot exceed 180/);

  assert.equal(parseHoursWorked('4'), '4.00');
  assert.equal(parseHoursWorked('3.75'), '3.75');
  assert.equal(parseHoursWorked('0.25'), '0.25');
  assert.throws(() => parseHoursWorked('0'), /between 0\.25 and 24\.00/);
  assert.throws(() => parseHoursWorked('24.01'), /between 0\.25 and 24\.00/);
  assert.throws(() => parseHoursWorked('1.234'), /2 decimal places/);

  assert.deepEqual(computeLeaveBalance(14, 5), {
    allowanceDays: 14,
    usedDays: 5,
    remainingDays: 9,
    exceededByDays: 0,
  });
  assert.deepEqual(computeLeaveBalance(10, 12), {
    allowanceDays: 10,
    usedDays: 12,
    remainingDays: 0,
    exceededByDays: 2,
  });
});

test('People & HR isolation, DB independence constraints, review appeals, incentives and PII-free audits', async () => {
  await bootstrap(
    { name: 'Admin HR', email: 'admin.hr@kodernet.com', subject: 'sub-admin-hr', department: 'Management' },
    'test',
  );
  const adminToken = (await signIn('sub-admin-hr'))!;
  assert.ok(adminToken);

  async function staff(
    subject: string,
    email: string,
    displayName: string,
    roleKey: string,
    grants: string[],
  ) {
    if (roleKey) {
      if (!(await db.orm.public.Role.where({ key: roleKey }).first())) {
        await administer(adminToken, { kind: 'role', role: roleKey, name: roleKey }, 'Fixture role');
      }
      for (const permission of grants) {
        await administer(
          adminToken,
          { kind: 'permission', role: roleKey, permission, grant: true },
          'Fixture grant',
        );
      }
    }
    await administer(
      adminToken,
      { kind: 'approve', input: { name: displayName, email, subject, department: 'Operations' } },
      'Fixture employee',
    );
    const user = await db.orm.public.User.where({ email }).first();
    assert.ok(user);
    if (roleKey) {
      await administer(
        adminToken,
        { kind: 'membership', id: user.id, role: roleKey, grant: true },
        'Fixture membership',
      );
    }
    const token = await signIn(subject);
    assert.ok(token);
    return { token, id: user.id };
  }

  const today = colomboToday();
  const nextMonth = addCalendarDays(today, 30);

  const hrViewer = await staff('sub-hr-viewer', 'hr.viewer@kodernet.com', 'HR Auditor', 'hr_viewer', [
    'people.read',
  ]);
  const hrMgr = await staff('sub-hr-officer', 'hr.officer@kodernet.com', 'HR Officer', 'hr', [
    'people.read',
    'people.manage',
  ]);
  const hrDir = await staff('sub-hr-director', 'hr.director@kodernet.com', 'People Director', 'hr_director', [
    'people.read',
    'people.manage',
    'people.approve',
  ]);
  const fieldStaff = await staff('sub-staff-field', 'staff.field@kodernet.com', 'Field Specialist', 'support', [
    'support.read',
  ]);

  // 1. Strict HR data isolation & RBAC checks.
  await assert.rejects(() => getPeopleWorkspace(undefined), AccessError);
  await assert.rejects(() => getPeopleWorkspace(fieldStaff.token), AccessError);
  await assert.rejects(() => getPersonDetail(fieldStaff.token, fieldStaff.id), AccessError);

  await assert.rejects(
    () => createDepartment(hrViewer.token, { name: 'Field Engineering' }),
    AccessError,
  );

  // 2. Department + HR profile separation + self-manager DB check.
  const dept = await createDepartment(hrMgr.token, { name: 'Field Engineering' });
  await assignEmployeeDepartment(hrMgr.token, { userId: fieldStaff.id, departmentId: dept.id });

  await rejects(
    saveHrProfile(hrMgr.token, {
      userId: fieldStaff.id,
      employeeCode: 'EMP-00010',
      jobTitle: 'Implementation Lead',
      employmentType: 'full_time',
      joinedOn: today,
      managerId: fieldStaff.id,
    }),
    /own manager/i,
  );

  await saveHrProfile(hrMgr.token, {
    userId: fieldStaff.id,
    employeeCode: 'emp-00010',
    jobTitle: 'Implementation Lead',
    employmentType: 'full_time',
    workLocation: 'Kandy Hub',
    joinedOn: today,
    managerId: hrMgr.id,
    leaveAllowanceDays: 14,
  });

  // Identity Users directory view remains strictly free of HR profile data.
  const usersDir = await usersWorkspaceView(adminToken, 1);
  assert.ok(usersDir.users.some((u) => u.id === fieldStaff.id));
  const staffUserRecord = usersDir.users.find((u) => u.id === fieldStaff.id) as unknown as Record<string, unknown>;
  assert.equal('jobTitle' in staffUserRecord, false);
  assert.equal('leaveAllowanceDays' in staffUserRecord, false);

  // 3. Leave overlap + independent approver enforcement (including DB CHECK constraint!).
  const leave1 = await submitLeaveRequest(hrMgr.token, {
    userId: fieldStaff.id,
    kind: 'annual',
    startDate: today,
    endDate: addCalendarDays(today, 2),
    reason: 'Planned annual family leave',
  });
  await rejects(
    submitLeaveRequest(hrMgr.token, {
      userId: fieldStaff.id,
      kind: 'casual',
      startDate: addCalendarDays(today, 1),
      endDate: addCalendarDays(today, 3),
      reason: 'Overlapping dates should fail',
    }),
    /overlap/i,
  );
  // Manager without people.approve cannot approve.
  await assert.rejects(
    () =>
      decideLeaveRequest(hrMgr.token, {
        leaveId: leave1.id,
        decision: 'approve',
        expectedVersion: 0,
      }),
    AccessError,
  );
  // Self-approval blocked even when actor holds people.approve!
  const selfLeave = await submitLeaveRequest(hrDir.token, {
    userId: hrDir.id,
    kind: 'casual',
    startDate: addCalendarDays(today, 10),
    endDate: addCalendarDays(today, 10),
    reason: 'Personal errand leave',
  });
  await assert.rejects(
    () =>
      decideLeaveRequest(hrDir.token, {
        leaveId: selfLeave.id,
        decision: 'approve',
        expectedVersion: 0,
      }),
    AccessError,
  );
  await decideLeaveRequest(hrDir.token, {
    leaveId: leave1.id,
    decision: 'approve',
    note: 'Handover coverage confirmed',
    expectedVersion: 0,
  });

  // Direct DB CHECK guard on hr_leave_independent.
  await db.transaction(async (tx) => {
    await rejects(
      tx.execute(
        tx.raw.sql`
          INSERT INTO "HrLeaveRequest" ("userId", kind, "startDate", "endDate", "daysCount", reason, status, "submittedById", "decidedById", "decidedAt", "decisionNote")
          VALUES (${fieldStaff.id}::int4, 'annual', ${nextMonth}::date, ${nextMonth}::date, 1, 'Bypass test', 'approved', ${fieldStaff.id}::int4, ${fieldStaff.id}::int4, now(), 'Self approved')
        `
          .affectedCount()
          .build(),
      ),
      /hr_leave_independent/i,
    );
  });

  // 4. Transparent goals & human work logs.
  const goal = await createGoal(hrMgr.token, {
    userId: fieldStaff.id,
    departmentId: dept.id,
    title: 'Zero-reopen POS handovers',
    metricCriteria: 'Complete 10 site installations with signed handover checklists.',
    targetDate: nextMonth,
  });
  await updateGoal(hrMgr.token, {
    goalId: goal.id,
    status: 'completed',
    progressNote: 'All 10 installations handed over cleanly',
    expectedVersion: 0,
  });
  await recordWorkLog(hrMgr.token, {
    userId: fieldStaff.id,
    workDate: today,
    category: 'delivery',
    hoursWorked: '3.75',
    summary: 'Conducted terminal cashier training and printer setup at client site.',
    outcomeNote: 'Site live on v2.4',
  });

  // 5. Quality-aware Performance Review, Appeal & Independent Appeal Resolution.
  await rejects(
    createReview(hrMgr.token, {
      userId: hrMgr.id, // cannot author self-review!
      cycleLabel: '2026-Q4',
      roleExpectations: 'Lead onboarding cleanly',
      strengths: 'Strong client rapport',
      growthAreas: 'Documentation',
      qualitySummary: 'Consistent high quality delivery',
    }),
    /independent reviewer/i,
  );

  const review = await createReview(hrMgr.token, {
    userId: fieldStaff.id,
    reviewerId: hrMgr.id,
    cycleLabel: '2026-Q4',
    roleExpectations: 'Own retail terminal installation quality and merchant training',
    strengths: 'Patient merchant onboarding and thorough hardware checks',
    growthAreas: 'Earlier pre-visit cabling checklist verification',
    qualitySummary: 'Zero reopened handovers across assigned rollout sites.',
  });
  await transitionReview(hrMgr.token, { reviewId: review.id, action: 'share', expectedVersion: 0 });
  const appeal = await submitAppeal(hrMgr.token, {
    reviewId: review.id,
    reason: 'Pre-visit cabling checklist was completed in CRM notes prior to site travel.',
  });
  // Cannot close review with open appeal.
  await rejects(
    transitionReview(hrDir.token, { reviewId: review.id, action: 'close', expectedVersion: 2 }),
    /Resolve open appeal/i,
  );
  await resolveAppeal(hrDir.token, {
    appealId: appeal.id,
    decision: 'upheld',
    resolutionNote: 'Confirmed checklist timestamps were recorded ahead of visit; growth area noted as resolved.',
    expectedVersion: 0,
  });
  await db.transaction(async (tx) => {
    await rejects(
      tx.execute(
        tx.raw.sql`
          INSERT INTO "HrReview" ("userId", "reviewerId", "cycleLabel", "roleExpectations", strengths, "growthAreas", "qualitySummary")
          VALUES (${fieldStaff.id}::int4, ${fieldStaff.id}::int4, '2026-BAD', 'x', 'x', 'x', 'x')
        `
          .affectedCount()
          .build(),
      ),
      /hr_review_independent/i,
    );
  });
  await transitionReview(hrDir.token, { reviewId: review.id, action: 'close', expectedVersion: 3 });

  // 6. Four-eyes Financial Incentive: Proposer cannot approve their own proposal!
  const inc = await proposeIncentive(hrMgr.token, {
    userId: fieldStaff.id,
    periodLabel: '2026-Q4',
    title: 'Zero-defect handover recognition',
    basis: 'Completed 10/10 installations cleanly within SLA targets',
    amount: '15000.00',
    currency: 'LKR',
  });
  const selfProposed = await proposeIncentive(hrDir.token, {
    userId: fieldStaff.id,
    periodLabel: '2026-Q4',
    title: 'Proposer conflict check',
    basis: 'Testing four-eyes separation when proposer holds people.approve',
    amount: '5000.00',
  });
  await assert.rejects(
    () =>
      decideIncentive(hrDir.token, {
        incentiveId: selfProposed.id,
        action: 'approve',
        expectedVersion: 0,
      }),
    AccessError,
  );
  await decideIncentive(hrDir.token, {
    incentiveId: inc.id,
    action: 'approve',
    note: 'Verified against closed goal and review',
    expectedVersion: 0,
  });
  await decideIncentive(hrDir.token, {
    incentiveId: inc.id,
    action: 'mark_paid',
    payoutReference: 'PAYROLL-2026-11-12',
    expectedVersion: 1,
  });

  // 7. Read back PersonDetail & verify leave balance + PII-free audit logs.
  const detail = await getPersonDetail(hrViewer.token, fieldStaff.id);
  assert.equal(detail.profile?.employeeCode, 'EMP-00010');
  assert.equal(detail.person.departmentName, 'Field Engineering');
  assert.equal(detail.leaveBalance.allowanceDays, 14);
  assert.equal(detail.leaveBalance.usedDays, 3);
  assert.equal(detail.leaveBalance.remainingDays, 11);
  assert.equal(detail.workLogs.length, 1);
  assert.equal(detail.workLogs[0].hoursWorked, '3.75');
  assert.equal(detail.reviews[0].status, 'closed');
  assert.equal(detail.reviews[0].appeals[0].status, 'upheld');
  assert.equal(detail.incentives.find((i) => i.id === inc.id)?.status, 'paid');
  assert.equal(detail.incentives.find((i) => i.id === selfProposed.id)?.status, 'proposed');

  const logs = await db.query(
    db.raw.sql`
      SELECT action, target, reason FROM "AuditLog" WHERE action LIKE 'people.%'
    `
      .returnsRow({ action: 'pg/text@1', target: 'pg/text@1', reason: 'pg/text@1' })
      .build(),
  );
  assert.ok(logs.length >= 10);
  for (const log of logs) {
    assert.doesNotMatch(
      log.reason,
      /15000\.00|Implementation Lead|family leave|Zero-defect|cabling checklist|staff\.field@/,
    );
    assert.doesNotMatch(log.target, /staff\.field@|Implementation Lead/);
  }
});
