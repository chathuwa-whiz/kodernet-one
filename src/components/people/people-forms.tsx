'use client';

import {
  Award,
  Building2,
  CalendarPlus,
  CheckCircle2,
  ClipboardEdit,
  ClipboardList,
  Clock,
  MessageSquareWarning,
  Pencil,
  Scale,
  Target,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  ActionDialog,
  Field,
  Hidden,
  selectClass,
  textareaClass,
} from '@/components/shared/action-dialog';
import {
  assignEmployeeDepartmentAction,
  createDepartmentAction,
  createGoalAction,
  createReviewAction,
  decideIncentiveAction,
  decideLeaveRequestAction,
  proposeIncentiveAction,
  recordWorkLogAction,
  resolveAppealAction,
  saveHrProfileAction,
  submitAppealAction,
  submitLeaveRequestAction,
  transitionReviewAction,
  updateGoalAction,
} from '@/modules/people/actions';
import {
  HR_EMPLOYMENT_TYPE_LABELS,
  HR_EMPLOYMENT_TYPES,
  HR_GOAL_STATUS_LABELS,
  HR_GOAL_STATUSES,
  HR_LEAVE_KIND_LABELS,
  HR_LEAVE_KINDS,
  HR_WORKLOG_CATEGORIES,
  HR_WORKLOG_CATEGORY_LABELS,
  hrAppealNumber,
  hrGoalNumber,
  hrIncentiveNumber,
  hrLeaveNumber,
  hrReviewNumber,
  type HrAppealRecord,
  type HrGoalRow,
  type HrIncentiveRow,
  type HrLeaveRequestRow,
  type HrProfileDetail,
  type HrReviewRow,
  type PeopleOption,
} from '@/modules/people/types';

export function NewDepartmentDialog() {
  return (
    <ActionDialog
      title="New department"
      description="Create an organizational department for staff profiles and goals."
      action={createDepartmentAction}
      submitLabel="Create department"
      pendingLabel="Creating…"
      resetOnSuccess
      trigger={
        <Button size="sm" variant="outline" data-ui="new-department">
          <Building2 className="size-4" />
          New department
        </Button>
      }
    >
      <Field label="Department name">
        <Input name="name" required maxLength={80} placeholder="Field Engineering" autoComplete="off" />
      </Field>
    </ActionDialog>
  );
}

export function AssignDepartmentDialog({
  userId,
  currentDepartmentId,
  departments,
}: {
  userId: number;
  currentDepartmentId: number | null;
  departments: PeopleOption[];
}) {
  return (
    <ActionDialog
      title="Assign department"
      description="Set or clear this employee's primary organizational department."
      action={assignEmployeeDepartmentAction}
      submitLabel="Save department"
      pendingLabel="Saving…"
      trigger={
        <Button size="sm" variant="outline">
          <Building2 className="size-3.5" />
          Department
        </Button>
      }
    >
      <Hidden values={{ userId }} />
      <Field label="Department">
        <select name="departmentId" defaultValue={currentDepartmentId ?? ''} className={selectClass}>
          <option value="">Unassigned</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
      </Field>
    </ActionDialog>
  );
}

export function SaveHrProfileDialog({
  userId,
  profile,
  managers,
  today,
}: {
  userId: number;
  profile: HrProfileDetail | null;
  managers: PeopleOption[];
  today: string;
}) {
  return (
    <ActionDialog
      wide
      title={profile ? `Edit HR profile · ${profile.employeeCode}` : 'Create HR profile'}
      description="Confidential employment profile stored separately from auth/identity accounts."
      action={saveHrProfileAction}
      submitLabel="Save HR profile"
      pendingLabel="Saving…"
      trigger={
        <Button size="sm" variant={profile ? 'outline' : 'default'} data-ui="save-hr-profile">
          <Pencil className="size-3.5" />
          {profile ? 'Edit HR profile' : 'Create HR profile'}
        </Button>
      }
    >
      <Hidden values={{ userId, expectedVersion: profile?.version ?? '' }} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Employee code" hint="e.g. EMP-00012">
          <Input
            name="employeeCode"
            required
            maxLength={30}
            defaultValue={profile?.employeeCode ?? `EMP-${String(userId).padStart(5, '0')}`}
            autoComplete="off"
          />
        </Field>
        <Field label="Job title">
          <Input name="jobTitle" required maxLength={120} defaultValue={profile?.jobTitle ?? ''} />
        </Field>
        <Field label="Employment type">
          <select
            name="employmentType"
            defaultValue={profile?.employmentType ?? 'full_time'}
            className={selectClass}
          >
            {HR_EMPLOYMENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {HR_EMPLOYMENT_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Work location (optional)">
          <Input name="workLocation" maxLength={120} defaultValue={profile?.workLocation ?? 'Colombo HQ'} />
        </Field>
        <Field label="Joined date">
          <Input name="joinedOn" type="date" required defaultValue={profile?.joinedOn ?? today} />
        </Field>
        <Field label="Annual + casual leave allowance (days)">
          <Input
            name="leaveAllowanceDays"
            type="number"
            min={0}
            max={90}
            required
            defaultValue={profile?.leaveAllowanceDays ?? 14}
          />
        </Field>
        <Field label="Reporting manager (optional)">
          <select name="managerId" defaultValue={profile?.managerId ?? ''} className={selectClass}>
            <option value="">None</option>
            {managers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="HR notes (optional)">
        <textarea name="notes" maxLength={1000} defaultValue={profile?.notes ?? ''} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function SubmitLeaveDialog({
  employees,
  presetUserId,
  today,
}: {
  employees?: PeopleOption[];
  presetUserId?: number;
  today: string;
}) {
  return (
    <ActionDialog
      wide
      title="Submit leave request"
      description="Dates cannot overlap existing pending or approved leave; approvals require an independent reviewer."
      action={submitLeaveRequestAction}
      submitLabel="Submit leave"
      pendingLabel="Submitting…"
      resetOnSuccess
      trigger={
        <Button size="sm" variant="outline" data-ui="submit-leave">
          <CalendarPlus className="size-4" />
          New leave request
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {presetUserId ? (
          <Hidden values={{ userId: presetUserId }} />
        ) : (
          <Field label="Staff member">
            <select name="userId" required defaultValue={employees?.[0]?.id ?? ''} className={selectClass}>
              {(employees ?? []).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.label}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Leave type">
          <select name="kind" defaultValue="annual" className={selectClass}>
            {HR_LEAVE_KINDS.map((k) => (
              <option key={k} value={k}>
                {HR_LEAVE_KIND_LABELS[k]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Start date">
          <Input name="startDate" type="date" required defaultValue={today} />
        </Field>
        <Field label="End date">
          <Input name="endDate" type="date" required defaultValue={today} />
        </Field>
      </div>
      <Field label="Reason">
        <textarea name="reason" required maxLength={400} className={textareaClass} placeholder="Planned family travel / medical visit…" />
      </Field>
    </ActionDialog>
  );
}

export function DecideLeaveDialog({
  leave,
  decision,
}: {
  leave: HrLeaveRequestRow;
  decision: 'approve' | 'reject' | 'cancel';
}) {
  const title =
    decision === 'approve'
      ? `Approve ${hrLeaveNumber(leave.id)}`
      : decision === 'reject'
        ? `Reject ${hrLeaveNumber(leave.id)}`
        : `Cancel ${hrLeaveNumber(leave.id)}`;
  return (
    <ActionDialog
      title={title}
      description={`${leave.employeeName} · ${leave.startDate} to ${leave.endDate} (${leave.daysCount} day(s))`}
      action={decideLeaveRequestAction}
      submitLabel={decision === 'approve' ? 'Approve' : decision === 'reject' ? 'Reject' : 'Cancel'}
      pendingLabel="Saving…"
      destructive={decision !== 'approve'}
      trigger={
        <Button size="xs" variant={decision === 'approve' ? 'default' : 'outline'}>
          {decision === 'approve' ? (
            <CheckCircle2 className="size-3.5" />
          ) : (
            <XCircle className="size-3.5" />
          )}
          {decision === 'approve' ? 'Approve' : decision === 'reject' ? 'Reject' : 'Cancel'}
        </Button>
      }
    >
      <Hidden values={{ leaveId: leave.id, decision, expectedVersion: leave.version }} />
      <Field label={decision === 'approve' ? 'Approval note (optional)' : 'Reason'}>
        <textarea
          name="note"
          required={decision !== 'approve'}
          maxLength={400}
          className={textareaClass}
        />
      </Field>
    </ActionDialog>
  );
}

export function NewGoalDialog({
  employees,
  departments,
  presetUserId,
  today,
}: {
  employees?: PeopleOption[];
  departments: PeopleOption[];
  presetUserId?: number;
  today: string;
}) {
  return (
    <ActionDialog
      wide
      title="New role goal"
      description="Define a transparent, quality-aware goal with clear completion criteria."
      action={createGoalAction}
      submitLabel="Create goal"
      pendingLabel="Creating…"
      resetOnSuccess
      trigger={
        <Button size="sm" variant="outline" data-ui="new-goal">
          <Target className="size-4" />
          Add goal
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {presetUserId ? (
          <Hidden values={{ userId: presetUserId }} />
        ) : (
          <Field label="Staff member">
            <select name="userId" required defaultValue={employees?.[0]?.id ?? ''} className={selectClass}>
              {(employees ?? []).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.label}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Department (optional)">
          <select name="departmentId" defaultValue="" className={selectClass}>
            <option value="">None</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Goal title">
          <Input name="title" required maxLength={160} placeholder="Onboard 15 POS sites with zero handover reopenings" />
        </Field>
        <Field label="Target date">
          <Input name="targetDate" type="date" required defaultValue={today} />
        </Field>
      </div>
      <Field label="Transparent success & quality criteria">
        <textarea
          name="metricCriteria"
          required
          maxLength={600}
          className={textareaClass}
          placeholder="Signed PosInstallation handovers, clean customer training checklists, and SLA compliance."
        />
      </Field>
    </ActionDialog>
  );
}

export function UpdateGoalDialog({ goal }: { goal: HrGoalRow }) {
  return (
    <ActionDialog
      title={`Update ${hrGoalNumber(goal.id)}`}
      description={goal.title}
      action={updateGoalAction}
      submitLabel="Save goal"
      pendingLabel="Saving…"
      trigger={
        <Button size="xs" variant="outline">
          Update
        </Button>
      }
    >
      <Hidden values={{ goalId: goal.id, expectedVersion: goal.version }} />
      <Field label="Status">
        <select name="status" defaultValue={goal.status} className={selectClass}>
          {HR_GOAL_STATUSES.map((st) => (
            <option key={st} value={st}>
              {HR_GOAL_STATUS_LABELS[st]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Progress note (optional)">
        <textarea
          name="progressNote"
          maxLength={600}
          defaultValue={goal.progressNote ?? ''}
          className={textareaClass}
        />
      </Field>
    </ActionDialog>
  );
}

export function RecordWorkLogDialog({
  userId,
  today,
}: {
  userId: number;
  today: string;
}) {
  return (
    <ActionDialog
      wide
      title="Record work log"
      description="Capture transparent human work contributions and outcomes (no automated activity tracking)."
      action={recordWorkLogAction}
      submitLabel="Save work log"
      pendingLabel="Saving…"
      resetOnSuccess
      trigger={
        <Button size="sm" variant="outline" data-ui="record-worklog">
          <Clock className="size-4" />
          Log work
        </Button>
      }
    >
      <Hidden values={{ userId }} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Work date">
          <Input name="workDate" type="date" required defaultValue={today} />
        </Field>
        <Field label="Category">
          <select name="category" defaultValue="delivery" className={selectClass}>
            {HR_WORKLOG_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {HR_WORKLOG_CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Hours (0.25–24.00)">
          <Input name="hoursWorked" required inputMode="decimal" defaultValue="4.00" />
        </Field>
      </div>
      <Field label="Summary of work">
        <textarea name="summary" required maxLength={500} className={textareaClass} />
      </Field>
      <Field label="Outcome / impact (optional)">
        <textarea name="outcomeNote" maxLength={500} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function NewReviewDialog({
  employees,
  presetUserId,
}: {
  employees?: PeopleOption[];
  presetUserId?: number;
}) {
  return (
    <ActionDialog
      wide
      title="New quality-aware review"
      description="Document human-reviewed role expectations, strengths and growth areas. Staff cannot author their own review."
      action={createReviewAction}
      submitLabel="Save draft review"
      pendingLabel="Saving…"
      resetOnSuccess
      trigger={
        <Button size="sm" variant="outline" data-ui="new-review">
          <ClipboardList className="size-4" />
          New review
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {presetUserId ? (
          <Hidden values={{ userId: presetUserId }} />
        ) : (
          <Field label="Staff member reviewed">
            <select name="userId" required defaultValue={employees?.[0]?.id ?? ''} className={selectClass}>
              {(employees ?? []).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.label}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Cycle label" hint="e.g. 2026-Q4">
          <Input name="cycleLabel" required maxLength={60} placeholder="2026-Q4" />
        </Field>
      </div>
      <Field label="Role expectations reviewed">
        <textarea name="roleExpectations" required maxLength={1000} className={textareaClass} />
      </Field>
      <Field label="Strengths observed">
        <textarea name="strengths" required maxLength={1000} className={textareaClass} />
      </Field>
      <Field label="Growth areas & support plan">
        <textarea name="growthAreas" required maxLength={1000} className={textareaClass} />
      </Field>
      <Field label="Quality & outcome summary">
        <textarea name="qualitySummary" required maxLength={1000} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function TransitionReviewDialog({
  review,
  action,
}: {
  review: HrReviewRow;
  action: 'share' | 'acknowledge' | 'close';
}) {
  const label =
    action === 'share' ? 'Share with staff' : action === 'acknowledge' ? 'Acknowledge' : 'Close review';
  return (
    <ActionDialog
      title={`${label} · ${hrReviewNumber(review.id)}`}
      description={`${review.employeeName} · ${review.cycleLabel}`}
      action={transitionReviewAction}
      submitLabel={label}
      pendingLabel="Saving…"
      trigger={
        <Button size="xs" variant={action === 'share' ? 'default' : 'outline'}>
          {action === 'close' ? <UserCheck className="size-3.5" /> : <ClipboardEdit className="size-3.5" />}
          {label}
        </Button>
      }
    >
      <Hidden values={{ reviewId: review.id, action, expectedVersion: review.version }} />
      {action === 'acknowledge' ? (
        <Field label="Staff acknowledgement note (optional)">
          <textarea name="note" maxLength={500} className={textareaClass} />
        </Field>
      ) : (
        <p className="text-sm text-muted-foreground">
          {action === 'share'
            ? 'Move this draft review to Shared so the staff member can review, acknowledge or file an appeal.'
            : 'Close this review once all appeals are resolved.'}
        </p>
      )}
    </ActionDialog>
  );
}

export function SubmitAppealDialog({ review }: { review: HrReviewRow }) {
  return (
    <ActionDialog
      title={`Appeal ${hrReviewNumber(review.id)}`}
      description="File a transparent review appeal so an independent reviewer examines the evidence."
      action={submitAppealAction}
      submitLabel="Submit appeal"
      pendingLabel="Submitting…"
      resetOnSuccess
      trigger={
        <Button size="xs" variant="outline">
          <MessageSquareWarning className="size-3.5" />
          Appeal
        </Button>
      }
    >
      <Hidden values={{ reviewId: review.id }} />
      <Field label="Appeal reason & context">
        <textarea name="reason" required maxLength={800} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function ResolveAppealDialog({
  appeal,
  decision,
}: {
  appeal: HrAppealRecord;
  decision: 'upheld' | 'dismissed';
}) {
  const label = decision === 'upheld' ? 'Uphold appeal' : 'Dismiss appeal';
  return (
    <ActionDialog
      title={`${label} · ${hrAppealNumber(appeal.id)}`}
      description="Only an independent approver (neither the employee nor the original reviewer) may decide an appeal."
      action={resolveAppealAction}
      submitLabel={label}
      pendingLabel="Saving…"
      destructive={decision === 'dismissed'}
      trigger={
        <Button size="xs" variant={decision === 'upheld' ? 'default' : 'outline'}>
          <Scale className="size-3.5" />
          {decision === 'upheld' ? 'Uphold' : 'Dismiss'}
        </Button>
      }
    >
      <Hidden values={{ appealId: appeal.id, decision, expectedVersion: appeal.version }} />
      <Field label="Resolution note">
        <textarea name="resolutionNote" required maxLength={800} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function ProposeIncentiveDialog({
  employees,
  presetUserId,
}: {
  employees?: PeopleOption[];
  presetUserId?: number;
}) {
  return (
    <ActionDialog
      wide
      title="Propose incentive"
      description="Propose a transparent role-specific incentive. Approval requires an independent approver (four-eyes)."
      action={proposeIncentiveAction}
      submitLabel="Propose incentive"
      pendingLabel="Submitting…"
      resetOnSuccess
      trigger={
        <Button size="sm" variant="outline" data-ui="propose-incentive">
          <Award className="size-4" />
          Propose incentive
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {presetUserId ? (
          <Hidden values={{ userId: presetUserId }} />
        ) : (
          <Field label="Recipient">
            <select name="userId" required defaultValue={employees?.[0]?.id ?? ''} className={selectClass}>
              {(employees ?? []).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.label}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Period label" hint="e.g. 2026-Q4">
          <Input name="periodLabel" required maxLength={60} placeholder="2026-Q4" />
        </Field>
        <Field label="Title">
          <Input name="title" required maxLength={140} placeholder="Zero-reopen POS handover bonus" />
        </Field>
        <div className="grid grid-cols-[1fr_90px] gap-2">
          <Field label="Amount">
            <Input name="amount" required inputMode="decimal" maxLength={20} placeholder="15000.00" />
          </Field>
          <Field label="Currency">
            <Input name="currency" required maxLength={3} defaultValue="LKR" />
          </Field>
        </div>
      </div>
      <Field label="Transparent basis & evidence">
        <textarea name="basis" required maxLength={600} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function DecideIncentiveDialog({
  incentive,
  action,
}: {
  incentive: HrIncentiveRow;
  action: 'approve' | 'reject' | 'cancel' | 'mark_paid';
}) {
  const label =
    action === 'approve'
      ? 'Approve'
      : action === 'reject'
        ? 'Reject'
        : action === 'cancel'
          ? 'Cancel'
          : 'Mark paid';
  return (
    <ActionDialog
      title={`${label} · ${hrIncentiveNumber(incentive.id)}`}
      description={`${incentive.employeeName} · ${incentive.title}`}
      action={decideIncentiveAction}
      submitLabel={label}
      pendingLabel="Saving…"
      destructive={action === 'reject' || action === 'cancel'}
      trigger={
        <Button size="xs" variant={action === 'approve' || action === 'mark_paid' ? 'default' : 'outline'}>
          {label}
        </Button>
      }
    >
      <Hidden values={{ incentiveId: incentive.id, action, expectedVersion: incentive.version }} />
      {action === 'mark_paid' ? (
        <Field label="Payout reference (e.g. payroll batch / bank ref)">
          <Input name="payoutReference" required maxLength={100} placeholder="PAYROLL-2026-11-44" />
        </Field>
      ) : (
        <Field label={action === 'approve' ? 'Approval note (optional)' : 'Reason'}>
          <textarea
            name="note"
            required={action !== 'approve'}
            maxLength={400}
            className={textareaClass}
          />
        </Field>
      )}
    </ActionDialog>
  );
}
