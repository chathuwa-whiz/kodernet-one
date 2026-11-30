'use server';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { origin } from '@/modules/identity/google';
import { AccessError, InputError } from '@/modules/identity/policy';
import { sessionToken } from '@/modules/identity/request';
import {
  assignEmployeeDepartment,
  createDepartment,
  createGoal,
  createReview,
  decideIncentive,
  decideLeaveRequest,
  proposeIncentive,
  recordWorkLog,
  resolveAppeal,
  saveHrProfile,
  submitAppeal,
  submitLeaveRequest,
  transitionReview,
  updateGoal,
} from './service';

export interface PeopleActionResult {
  ok: boolean;
  message: string;
}

function failureMessage(error: unknown): string {
  if (error instanceof AccessError || error instanceof InputError) return error.message;
  return 'Request could not be completed. Verify the input and try again.';
}

async function verifySameOrigin() {
  return (await headers()).get('origin') === origin();
}

function readText(form: FormData, key: string): string {
  const value = form.get(key);
  if (value !== null && typeof value !== 'string') throw new InputError('Invalid form input.');
  return value ?? '';
}

function done(message: string): PeopleActionResult {
  revalidatePath('/people', 'layout');
  return { ok: true, message };
}

const denied: PeopleActionResult = { ok: false, message: 'Access denied.' };

type Action = (
  previous: PeopleActionResult | null,
  form: FormData,
) => Promise<PeopleActionResult>;

function guarded(work: (form: FormData, token: string | undefined) => Promise<string>): Action {
  return async (_previous, form) => {
    if (!(await verifySameOrigin())) return denied;
    try {
      return done(await work(form, await sessionToken()));
    } catch (error) {
      return { ok: false, message: failureMessage(error) };
    }
  };
}

export const createDepartmentAction = guarded(async (form, token) => {
  await createDepartment(token, { name: readText(form, 'name') });
  return 'Department added.';
});

export const assignEmployeeDepartmentAction = guarded(async (form, token) => {
  const res = await assignEmployeeDepartment(token, {
    userId: readText(form, 'userId'),
    departmentId: readText(form, 'departmentId'),
  });
  revalidatePath('/users');
  revalidatePath('/dashboard');
  return res.departmentId ? 'Employee department updated.' : 'Employee department cleared.';
});

export const saveHrProfileAction = guarded(async (form, token) => {
  await saveHrProfile(token, {
    userId: readText(form, 'userId'),
    employeeCode: readText(form, 'employeeCode'),
    jobTitle: readText(form, 'jobTitle'),
    employmentType: readText(form, 'employmentType'),
    workLocation: readText(form, 'workLocation'),
    joinedOn: readText(form, 'joinedOn'),
    managerId: readText(form, 'managerId'),
    leaveAllowanceDays: readText(form, 'leaveAllowanceDays'),
    notes: readText(form, 'notes'),
    expectedVersion: readText(form, 'expectedVersion'),
  });
  return 'HR profile saved.';
});

export const submitLeaveRequestAction = guarded(async (form, token) => {
  await submitLeaveRequest(token, {
    userId: readText(form, 'userId'),
    kind: readText(form, 'kind'),
    startDate: readText(form, 'startDate'),
    endDate: readText(form, 'endDate'),
    reason: readText(form, 'reason'),
  });
  return 'Leave request submitted.';
});

export const decideLeaveRequestAction = guarded(async (form, token) => {
  const res = await decideLeaveRequest(token, {
    leaveId: readText(form, 'leaveId'),
    decision: readText(form, 'decision'),
    note: readText(form, 'note'),
    expectedVersion: readText(form, 'expectedVersion'),
  });
  return `Leave request ${res.status}.`;
});

export const createGoalAction = guarded(async (form, token) => {
  await createGoal(token, {
    userId: readText(form, 'userId'),
    departmentId: readText(form, 'departmentId'),
    title: readText(form, 'title'),
    metricCriteria: readText(form, 'metricCriteria'),
    targetDate: readText(form, 'targetDate'),
  });
  return 'Goal recorded.';
});

export const updateGoalAction = guarded(async (form, token) => {
  const res = await updateGoal(token, {
    goalId: readText(form, 'goalId'),
    status: readText(form, 'status'),
    progressNote: readText(form, 'progressNote'),
    expectedVersion: readText(form, 'expectedVersion'),
  });
  return `Goal marked ${res.status}.`;
});

export const recordWorkLogAction = guarded(async (form, token) => {
  await recordWorkLog(token, {
    userId: readText(form, 'userId'),
    workDate: readText(form, 'workDate'),
    category: readText(form, 'category'),
    hoursWorked: readText(form, 'hoursWorked'),
    summary: readText(form, 'summary'),
    outcomeNote: readText(form, 'outcomeNote'),
  });
  return 'Work log entry saved.';
});

export const createReviewAction = guarded(async (form, token) => {
  await createReview(token, {
    userId: readText(form, 'userId'),
    reviewerId: readText(form, 'reviewerId'),
    cycleLabel: readText(form, 'cycleLabel'),
    roleExpectations: readText(form, 'roleExpectations'),
    strengths: readText(form, 'strengths'),
    growthAreas: readText(form, 'growthAreas'),
    qualitySummary: readText(form, 'qualitySummary'),
  });
  return 'Performance review draft saved.';
});

export const transitionReviewAction = guarded(async (form, token) => {
  const res = await transitionReview(token, {
    reviewId: readText(form, 'reviewId'),
    action: readText(form, 'action'),
    note: readText(form, 'note'),
    expectedVersion: readText(form, 'expectedVersion'),
  });
  return `Review moved to ${res.status}.`;
});

export const submitAppealAction = guarded(async (form, token) => {
  await submitAppeal(token, {
    reviewId: readText(form, 'reviewId'),
    reason: readText(form, 'reason'),
  });
  return 'Review appeal submitted.';
});

export const resolveAppealAction = guarded(async (form, token) => {
  const res = await resolveAppeal(token, {
    appealId: readText(form, 'appealId'),
    decision: readText(form, 'decision'),
    resolutionNote: readText(form, 'resolutionNote'),
    expectedVersion: readText(form, 'expectedVersion'),
  });
  return `Appeal ${res.status}.`;
});

export const proposeIncentiveAction = guarded(async (form, token) => {
  await proposeIncentive(token, {
    userId: readText(form, 'userId'),
    periodLabel: readText(form, 'periodLabel'),
    title: readText(form, 'title'),
    basis: readText(form, 'basis'),
    amount: readText(form, 'amount'),
    currency: readText(form, 'currency'),
  });
  return 'Incentive proposed.';
});

export const decideIncentiveAction = guarded(async (form, token) => {
  const res = await decideIncentive(token, {
    incentiveId: readText(form, 'incentiveId'),
    action: readText(form, 'action'),
    note: readText(form, 'note'),
    payoutReference: readText(form, 'payoutReference'),
    expectedVersion: readText(form, 'expectedVersion'),
  });
  return `Incentive ${res.status.replaceAll('_', ' ')}.`;
});
