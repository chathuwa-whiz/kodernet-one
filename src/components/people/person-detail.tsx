import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCalendarDate, formatMoney } from '@/lib/format';
import {
  HR_EMPLOYMENT_TYPE_LABELS,
  HR_LEAVE_KIND_LABELS,
  HR_WORKLOG_CATEGORY_LABELS,
  hrAppealNumber,
  hrGoalNumber,
  hrIncentiveNumber,
  hrLeaveNumber,
  hrReviewNumber,
  type PersonDetailView,
} from '@/modules/people/types';
import {
  AssignDepartmentDialog,
  DecideIncentiveDialog,
  DecideLeaveDialog,
  NewGoalDialog,
  NewReviewDialog,
  ProposeIncentiveDialog,
  RecordWorkLogDialog,
  ResolveAppealDialog,
  SaveHrProfileDialog,
  SubmitAppealDialog,
  SubmitLeaveDialog,
  TransitionReviewDialog,
  UpdateGoalDialog,
} from './people-forms';
import {
  AppealStatusBadge,
  Fact,
  GoalStatusBadge,
  IncentiveStatusBadge,
  LeaveStatusBadge,
  ReviewStatusBadge,
} from './people-ui';

export function PersonDetailPage({ view }: { view: PersonDetailView }) {
  const { person, profile, leaveBalance } = view;
  const canManage = view.actorPermissions.includes('people.manage');
  const canApprove = view.actorPermissions.includes('people.approve');

  return (
    <div className="space-y-6 sm:space-y-8">
      <Link
        href="/people"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        People &amp; HR
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {profile ? profile.employeeCode : `Staff #${person.userId}`}
          </p>
          <h1 className="text-2xl font-medium tracking-tight text-foreground">{person.name}</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant={person.employeeActive ? 'default' : 'outline'}>
              {person.employeeActive ? 'Active' : 'Inactive'}
            </Badge>
            <span>{person.departmentName ?? 'No department'}</span>
            <span>{person.email}</span>
          </div>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2" data-ui="person-actions">
            <AssignDepartmentDialog
              userId={person.userId}
              currentDepartmentId={person.departmentId}
              departments={view.departments}
            />
            <SaveHrProfileDialog
              userId={person.userId}
              profile={profile}
              managers={view.managers}
              today={view.today}
            />
            {person.employeeActive && (
              <>
                <SubmitLeaveDialog presetUserId={person.userId} today={view.today} />
                <NewGoalDialog
                  presetUserId={person.userId}
                  departments={view.departments}
                  today={view.today}
                />
                <RecordWorkLogDialog userId={person.userId} today={view.today} />
                {person.userId !== view.actorId && <NewReviewDialog presetUserId={person.userId} />}
                <ProposeIncentiveDialog presetUserId={person.userId} />
              </>
            )}
          </div>
        )}
      </header>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section className="space-y-4 rounded-2xl bg-muted/45 p-4 sm:p-5">
          <h2 className="text-sm font-medium text-foreground">Confidential HR Profile</h2>
          {profile ? (
            <>
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Fact label="Job title">{profile.jobTitle}</Fact>
                <Fact label="Employment type">{HR_EMPLOYMENT_TYPE_LABELS[profile.employmentType]}</Fact>
                <Fact label="Joined">{formatCalendarDate(profile.joinedOn)}</Fact>
                <Fact label="Work location">{profile.workLocation ?? '—'}</Fact>
                <Fact label="Reporting manager">{profile.managerName ?? '—'}</Fact>
                <Fact label="Department">{person.departmentName ?? 'Unassigned'}</Fact>
              </dl>
              {profile.notes ? (
                <p className="border-t border-border/60 pt-3 text-sm whitespace-pre-wrap text-foreground">
                  {profile.notes}
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              No HR profile created yet. Identity account fields remain separate from employment profile records.
            </p>
          )}
        </section>

        <section className="space-y-4 rounded-2xl border border-border/60 bg-card p-4 sm:p-5">
          <h2 className="text-sm font-medium text-foreground">Leave Allowance Balance</h2>
          <dl className="grid grid-cols-3 gap-4">
            <Fact label="Allowance">
              <span className="text-lg font-medium tabular-nums">{leaveBalance.allowanceDays} d</span>
            </Fact>
            <Fact label="Used (annual + casual)">
              <span className="text-lg font-medium tabular-nums">{leaveBalance.usedDays} d</span>
            </Fact>
            <Fact label="Remaining">
              <span className="text-lg font-medium tabular-nums">{leaveBalance.remainingDays} d</span>
              {leaveBalance.exceededByDays > 0 ? (
                <span className="block text-xs text-destructive">
                  Exceeded by {leaveBalance.exceededByDays} d
                </span>
              ) : null}
            </Fact>
          </dl>
        </section>
      </div>

      <section className="space-y-3">
        <h2 className="text-base font-medium text-foreground">Leave Requests</h2>
        {view.leaveRequests.length === 0 ? (
          <p className="rounded-2xl border border-border/60 bg-muted/30 p-4 text-sm text-muted-foreground">
            No leave records.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border/60 bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Request</TableHead>
                  <TableHead>Dates</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.leaveRequests.map((lr) => (
                  <TableRow key={lr.id}>
                    <TableCell className="text-xs">
                      <p className="font-medium">{hrLeaveNumber(lr.id)}</p>
                      <p className="text-muted-foreground">{HR_LEAVE_KIND_LABELS[lr.kind]}</p>
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">
                      {formatCalendarDate(lr.startDate)} – {formatCalendarDate(lr.endDate)} ({lr.daysCount} d)
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{lr.reason}</TableCell>
                    <TableCell>
                      <LeaveStatusBadge status={lr.status} />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-wrap justify-end gap-1">
                        {lr.status === 'submitted' && canApprove && lr.userId !== view.actorId && (
                          <>
                            <DecideLeaveDialog leave={lr} decision="approve" />
                            <DecideLeaveDialog leave={lr} decision="reject" />
                          </>
                        )}
                        {(lr.status === 'submitted' || lr.status === 'approved') && canManage && (
                          <DecideLeaveDialog leave={lr} decision="cancel" />
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-medium text-foreground">Role Goals &amp; Work Logs</h2>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-2">
            <h3 className="text-sm font-medium text-muted-foreground">Transparent Goals</h3>
            {view.goals.length === 0 ? (
              <p className="rounded-2xl border border-border/60 bg-muted/30 p-4 text-sm text-muted-foreground">
                No goals assigned.
              </p>
            ) : (
              <div className="space-y-2">
                {view.goals.map((g) => (
                  <div key={g.id} className="space-y-1 rounded-2xl border border-border/60 bg-card p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-foreground">
                        {hrGoalNumber(g.id)} · {g.title}
                      </span>
                      <div className="flex items-center gap-2">
                        <GoalStatusBadge status={g.status} />
                        {canManage && <UpdateGoalDialog goal={g} />}
                      </div>
                    </div>
                    <p className="text-muted-foreground">{g.metricCriteria}</p>
                    <p className="text-muted-foreground">Target: {formatCalendarDate(g.targetDate)}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-medium text-muted-foreground">Human Work Logs</h3>
            {view.workLogs.length === 0 ? (
              <p className="rounded-2xl border border-border/60 bg-muted/30 p-4 text-sm text-muted-foreground">
                No work log entries recorded.
              </p>
            ) : (
              <div className="space-y-2">
                {view.workLogs.map((wl) => (
                  <div key={wl.id} className="space-y-1 rounded-2xl border border-border/60 bg-card p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-foreground">
                        {formatCalendarDate(wl.workDate)} · {HR_WORKLOG_CATEGORY_LABELS[wl.category]}
                      </span>
                      <span className="tabular-nums font-medium">{wl.hoursWorked} h</span>
                    </div>
                    <p className="text-foreground">{wl.summary}</p>
                    {wl.outcomeNote ? <p className="text-muted-foreground">{wl.outcomeNote}</p> : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-medium text-foreground">Performance Reviews &amp; Appeals</h2>
        {view.reviews.length === 0 ? (
          <p className="rounded-2xl border border-border/60 bg-muted/30 p-4 text-sm text-muted-foreground">
            No performance reviews recorded.
          </p>
        ) : (
          <div className="space-y-3">
            {view.reviews.map((rv) => {
              const openAppeals = rv.appeals.filter((a) => a.status === 'open');
              return (
                <article key={rv.id} className="space-y-3 rounded-2xl border border-border/60 bg-card p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs">
                      <span className="font-medium text-foreground">
                        {hrReviewNumber(rv.id)} · {rv.cycleLabel}
                      </span>
                      <span className="ml-2 text-muted-foreground">Reviewer: {rv.reviewerName ?? '—'}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <ReviewStatusBadge status={rv.status} />
                      {canManage && rv.status === 'draft' && (
                        <TransitionReviewDialog review={rv} action="share" />
                      )}
                      {canManage && rv.status === 'shared' && (
                        <TransitionReviewDialog review={rv} action="acknowledge" />
                      )}
                      {canManage && (rv.status === 'shared' || rv.status === 'acknowledged') && (
                        <SubmitAppealDialog review={rv} />
                      )}
                      {canApprove &&
                        openAppeals.length === 0 &&
                        rv.status !== 'draft' &&
                        rv.status !== 'closed' &&
                        rv.userId !== view.actorId && (
                          <TransitionReviewDialog review={rv} action="close" />
                        )}
                    </div>
                  </div>
                  <p className="text-xs text-foreground">{rv.qualitySummary}</p>
                  {rv.appeals.map((ap) => (
                    <div
                      key={ap.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/45 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-medium">{hrAppealNumber(ap.id)}</span>{' '}
                        <AppealStatusBadge status={ap.status} />
                        <p className="mt-0.5 text-foreground">{ap.reason}</p>
                      </div>
                      {ap.status === 'open' &&
                        canApprove &&
                        ap.submittedById !== view.actorId &&
                        rv.userId !== view.actorId &&
                        rv.reviewerId !== view.actorId && (
                          <div className="flex gap-1">
                            <ResolveAppealDialog appeal={ap} decision="upheld" />
                            <ResolveAppealDialog appeal={ap} decision="dismissed" />
                          </div>
                        )}
                    </div>
                  ))}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-medium text-foreground">Incentives</h2>
        {view.incentives.length === 0 ? (
          <p className="rounded-2xl border border-border/60 bg-muted/30 p-4 text-sm text-muted-foreground">
            No incentives recorded.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border/60 bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Incentive</TableHead>
                  <TableHead>Basis</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.incentives.map((inc) => (
                  <TableRow key={inc.id}>
                    <TableCell className="text-xs">
                      <p className="font-medium">
                        {hrIncentiveNumber(inc.id)} · {inc.title}
                      </p>
                      <p className="text-muted-foreground">{inc.periodLabel}</p>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{inc.basis}</TableCell>
                    <TableCell className="text-right text-xs font-medium tabular-nums">
                      {formatMoney(inc.amount, inc.currency)}
                    </TableCell>
                    <TableCell>
                      <IncentiveStatusBadge status={inc.status} />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-wrap justify-end gap-1">
                        {inc.status === 'proposed' &&
                          canApprove &&
                          inc.proposedById !== view.actorId &&
                          inc.userId !== view.actorId && (
                            <>
                              <DecideIncentiveDialog incentive={inc} action="approve" />
                              <DecideIncentiveDialog incentive={inc} action="reject" />
                            </>
                          )}
                        {inc.status === 'proposed' && canManage && (
                          <DecideIncentiveDialog incentive={inc} action="cancel" />
                        )}
                        {inc.status === 'approved' && canApprove && inc.userId !== view.actorId && (
                          <DecideIncentiveDialog incentive={inc} action="mark_paid" />
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
