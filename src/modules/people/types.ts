// Client-safe People & HR DTOs, labels, calendar utilities and leave balance math.

export const PEOPLE_TABS = ['directory', 'leave', 'goals', 'reviews', 'incentives'] as const;
export type PeopleTab = (typeof PEOPLE_TABS)[number];

export const HR_EMPLOYMENT_TYPES = ['full_time', 'part_time', 'contract', 'intern'] as const;
export type HrEmploymentType = (typeof HR_EMPLOYMENT_TYPES)[number];

export const HR_EMPLOYMENT_TYPE_LABELS: Record<HrEmploymentType, string> = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  contract: 'Contract',
  intern: 'Intern',
};

export const HR_LEAVE_KINDS = ['annual', 'casual', 'sick', 'parental', 'unpaid', 'other'] as const;
export type HrLeaveKind = (typeof HR_LEAVE_KINDS)[number];

export const HR_LEAVE_KIND_LABELS: Record<HrLeaveKind, string> = {
  annual: 'Annual leave',
  casual: 'Casual leave',
  sick: 'Sick / medical leave',
  parental: 'Parental leave',
  unpaid: 'Unpaid leave',
  other: 'Other leave',
};

export const HR_LEAVE_STATUSES = ['submitted', 'approved', 'rejected', 'cancelled'] as const;
export type HrLeaveStatus = (typeof HR_LEAVE_STATUSES)[number];

export const HR_LEAVE_STATUS_LABELS: Record<HrLeaveStatus, string> = {
  submitted: 'Awaiting approval',
  approved: 'Approved',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

export const HR_GOAL_STATUSES = ['active', 'completed', 'paused', 'cancelled'] as const;
export type HrGoalStatus = (typeof HR_GOAL_STATUSES)[number];

export const HR_GOAL_STATUS_LABELS: Record<HrGoalStatus, string> = {
  active: 'Active',
  completed: 'Completed',
  paused: 'Paused',
  cancelled: 'Cancelled',
};

export const HR_WORKLOG_CATEGORIES = [
  'delivery',
  'support',
  'sales',
  'engineering',
  'operations',
  'training',
  'other',
] as const;
export type HrWorkLogCategory = (typeof HR_WORKLOG_CATEGORIES)[number];

export const HR_WORKLOG_CATEGORY_LABELS: Record<HrWorkLogCategory, string> = {
  delivery: 'Customer Delivery / Onboarding',
  support: 'Support & Maintenance',
  sales: 'Sales & Demos',
  engineering: 'Engineering & Product',
  operations: 'Operations & Admin',
  training: 'Training & Mentoring',
  other: 'Other',
};

export const HR_REVIEW_STATUSES = [
  'draft',
  'shared',
  'acknowledged',
  'appealed',
  'closed',
] as const;
export type HrReviewStatus = (typeof HR_REVIEW_STATUSES)[number];

export const HR_REVIEW_STATUS_LABELS: Record<HrReviewStatus, string> = {
  draft: 'Draft',
  shared: 'Shared with staff',
  acknowledged: 'Acknowledged',
  appealed: 'Under appeal',
  closed: 'Closed',
};

export const HR_APPEAL_STATUSES = ['open', 'upheld', 'dismissed'] as const;
export type HrAppealStatus = (typeof HR_APPEAL_STATUSES)[number];

export const HR_APPEAL_STATUS_LABELS: Record<HrAppealStatus, string> = {
  open: 'Open appeal',
  upheld: 'Upheld',
  dismissed: 'Dismissed',
};

export const HR_INCENTIVE_STATUSES = [
  'proposed',
  'approved',
  'rejected',
  'paid',
  'cancelled',
] as const;
export type HrIncentiveStatus = (typeof HR_INCENTIVE_STATUSES)[number];

export const HR_INCENTIVE_STATUS_LABELS: Record<HrIncentiveStatus, string> = {
  proposed: 'Proposed',
  approved: 'Approved',
  rejected: 'Rejected',
  paid: 'Paid',
  cancelled: 'Cancelled',
};

export const PEOPLE_PAGE_SIZE = 30;
export const MAX_PEOPLE_PAGE = 200;
export const EMPLOYEE_CODE_PATTERN = /^[A-Z0-9][A-Z0-9._-]{1,29}$/;

export function hrLeaveNumber(id: number) {
  return `HR-LV-${String(id).padStart(5, '0')}`;
}

export function hrGoalNumber(id: number) {
  return `HR-GL-${String(id).padStart(5, '0')}`;
}

export function hrReviewNumber(id: number) {
  return `HR-RV-${String(id).padStart(5, '0')}`;
}

export function hrAppealNumber(id: number) {
  return `HR-AP-${String(id).padStart(5, '0')}`;
}

export function hrIncentiveNumber(id: number) {
  return `HR-IN-${String(id).padStart(5, '0')}`;
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseUtcDate(value: string, label: string): Date {
  const m = DATE_PATTERN.exec(value.trim());
  if (!m) throw new Error(`Enter a valid ${label} (YYYY-MM-DD).`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() + 1 !== month ||
    d.getUTCDate() !== day
  ) {
    throw new Error(`Enter a valid ${label} (YYYY-MM-DD).`);
  }
  return d;
}

/**
 * Computes inclusive calendar days between two YYYY-MM-DD dates (1 to 180 days).
 * Throws an Error with a clean validation message on bad inputs or inverted ranges.
 */
export function calendarDaysInclusive(startDate: string, endDate: string): number {
  const start = parseUtcDate(startDate, 'start date');
  const end = parseUtcDate(endDate, 'end date');
  const diffDays = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  if (diffDays < 1) throw new Error('Leave end date cannot be earlier than start date.');
  if (diffDays > 180) throw new Error('A single leave request cannot exceed 180 calendar days.');
  return diffDays;
}

/**
 * Validates human work-log hours (0.25 to 24.00, up to 2 decimal places) without floating-point drift.
 */
export function parseHoursWorked(value: unknown): string {
  const raw = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  const match = /^(\d{1,2})(?:\.(\d{1,2}))?$/.exec(raw);
  if (!match) {
    throw new Error('Enter hours worked between 0.25 and 24.00 (up to 2 decimal places).');
  }
  const whole = Number(match[1]);
  const frac = Number((match[2] ?? '').padEnd(2, '0'));
  const hundredths = whole * 100 + frac;
  if (hundredths < 25 || hundredths > 2400) {
    throw new Error('Hours worked must be between 0.25 and 24.00.');
  }
  return `${Math.floor(hundredths / 100)}.${String(hundredths % 100).padStart(2, '0')}`;
}

export interface LeaveBalanceSummary {
  allowanceDays: number;
  usedDays: number;
  remainingDays: number;
  exceededByDays: number;
}

export function computeLeaveBalance(
  allowanceDays: number,
  approvedAnnualAndCasualDays: number,
): LeaveBalanceSummary {
  const allowance = Math.max(0, Math.trunc(allowanceDays));
  const used = Math.max(0, Math.trunc(approvedAnnualAndCasualDays));
  return {
    allowanceDays: allowance,
    usedDays: used,
    remainingDays: Math.max(0, allowance - used),
    exceededByDays: Math.max(0, used - allowance),
  };
}

export interface PeopleOption {
  id: number;
  label: string;
}

export interface HrDepartmentRow {
  id: number;
  name: string;
  activeMemberCount: number;
}

export interface HrStaffDirectoryRow {
  userId: number;
  name: string;
  email: string;
  departmentId: number | null;
  departmentName: string | null;
  employeeActive: boolean;
  profileId: number | null;
  employeeCode: string | null;
  jobTitle: string | null;
  employmentType: HrEmploymentType | null;
  workLocation: string | null;
  joinedOn: string | null;
  managerName: string | null;
  leaveAllowanceDays: number;
  usedLeaveDays: number;
  activeGoalCount: number;
}

export interface HrLeaveRequestRow {
  id: number;
  userId: number;
  employeeName: string;
  departmentName: string | null;
  kind: HrLeaveKind;
  startDate: string;
  endDate: string;
  daysCount: number;
  reason: string;
  status: HrLeaveStatus;
  submittedById: number;
  submittedByName: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
  version: number;
}

export interface HrGoalRow {
  id: number;
  userId: number;
  employeeName: string;
  departmentId: number | null;
  departmentName: string | null;
  title: string;
  metricCriteria: string;
  targetDate: string;
  status: HrGoalStatus;
  progressNote: string | null;
  createdByName: string | null;
  updatedAt: string;
  version: number;
}

export interface HrWorkLogRow {
  id: number;
  userId: number;
  employeeName: string;
  workDate: string;
  category: HrWorkLogCategory;
  hoursWorked: string;
  summary: string;
  outcomeNote: string | null;
  recordedByName: string | null;
  createdAt: string;
}

export interface HrAppealRecord {
  id: number;
  reviewId: number;
  submittedById: number;
  submittedByName: string | null;
  reason: string;
  status: HrAppealStatus;
  resolvedByName: string | null;
  resolvedAt: string | null;
  resolutionNote: string | null;
  createdAt: string;
  version: number;
}

export interface HrReviewRow {
  id: number;
  userId: number;
  employeeName: string;
  reviewerId: number;
  reviewerName: string | null;
  cycleLabel: string;
  roleExpectations: string;
  strengths: string;
  growthAreas: string;
  qualitySummary: string;
  status: HrReviewStatus;
  sharedAt: string | null;
  acknowledgedAt: string | null;
  acknowledgementNote: string | null;
  closedAt: string | null;
  closedByName: string | null;
  updatedAt: string;
  version: number;
  appeals: HrAppealRecord[];
}

export interface HrIncentiveRow {
  id: number;
  userId: number;
  employeeName: string;
  periodLabel: string;
  title: string;
  basis: string;
  amount: string;
  currency: string;
  status: HrIncentiveStatus;
  proposedById: number;
  proposedByName: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  paidByName: string | null;
  paidAt: string | null;
  payoutReference: string | null;
  createdAt: string;
  version: number;
}

export interface PeopleWorkspaceView {
  actorId: number;
  actorPermissions: string[];
  today: string;
  tab: PeopleTab;
  departmentFilter: number;
  searchQuery: string;
  counts: {
    activeStaff: number;
    departments: number;
    pendingLeave: number;
    activeGoals: number;
    openAppeals: number;
    proposedIncentives: number;
  };
  departments: HrDepartmentRow[];
  directory: HrStaffDirectoryRow[];
  leaveRequests: HrLeaveRequestRow[];
  goals: HrGoalRow[];
  reviews: HrReviewRow[];
  incentives: HrIncentiveRow[];
  employeeOptions: PeopleOption[];
}

export interface HrProfileDetail {
  id: number;
  employeeCode: string;
  jobTitle: string;
  employmentType: HrEmploymentType;
  workLocation: string | null;
  joinedOn: string;
  managerId: number | null;
  managerName: string | null;
  leaveAllowanceDays: number;
  notes: string | null;
  version: number;
}

export interface PersonDetailView {
  actorId: number;
  actorPermissions: string[];
  today: string;
  person: {
    userId: number;
    name: string;
    email: string;
    approved: boolean;
    employeeActive: boolean;
    departmentId: number | null;
    departmentName: string | null;
  };
  profile: HrProfileDetail | null;
  leaveBalance: LeaveBalanceSummary;
  leaveRequests: HrLeaveRequestRow[];
  goals: HrGoalRow[];
  workLogs: HrWorkLogRow[];
  reviews: HrReviewRow[];
  incentives: HrIncentiveRow[];
  departments: PeopleOption[];
  managers: PeopleOption[];
}
