import Link from 'next/link';
import { cn } from 'cn';
import { Award, CalendarClock, ShieldAlert, Target, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
  hrAppealNumber,
  hrGoalNumber,
  hrIncentiveNumber,
  hrLeaveNumber,
  hrReviewNumber,
  type PeopleTab,
  type PeopleWorkspaceView,
} from '@/modules/people/types';
import {
  DecideIncentiveDialog,
  DecideLeaveDialog,
  NewDepartmentDialog,
  NewGoalDialog,
  NewReviewDialog,
  ProposeIncentiveDialog,
  ResolveAppealDialog,
  SubmitAppealDialog,
  SubmitLeaveDialog,
  TransitionReviewDialog,
  UpdateGoalDialog,
} from './people-forms';
import {
  AppealStatusBadge,
  GoalStatusBadge,
  IncentiveStatusBadge,
  LeaveStatusBadge,
  ReviewStatusBadge,
} from './people-ui';

function href(params: { tab?: PeopleTab | string; dept?: number; q?: string }) {
  const query = new URLSearchParams();
  if (params.tab && params.tab !== 'directory') query.set('tab', params.tab);
  if (params.dept && params.dept > 0) query.set('dept', String(params.dept));
  if (params.q) query.set('q', params.q);
  const text = query.toString();
  return text ? `/people?${text}` : '/people';
}

export function PeopleWorkspace({ view }: { view: PeopleWorkspaceView }) {
  const canManage = view.actorPermissions.includes('people.manage');
  const canApprove = view.actorPermissions.includes('people.approve');
  const { counts, tab } = view;
  const deptOptions = view.departments.map((d) => ({ id: d.id, label: d.name }));

  const tiles = [
    {
      key: 'directory',
      icon: Users,
      label: 'Active workforce',
      value: String(counts.activeStaff),
      note: `${counts.departments} department(s)`,
      to: href({ tab: 'directory' }),
    },
    {
      key: 'leave',
      icon: CalendarClock,
      label: 'Pending leave',
      value: String(counts.pendingLeave),
      note: 'Requires independent approver',
      to: href({ tab: 'leave' }),
    },
    {
      key: 'goals',
      icon: Target,
      label: 'Active goals',
      value: String(counts.activeGoals),
      note: `${counts.openAppeals} open review appeal(s)`,
      to: href({ tab: 'goals' }),
    },
    {
      key: 'incentives',
      icon: Award,
      label: 'Proposed incentives',
      value: String(counts.proposedIncentives),
      note: 'Four-eyes human approval',
      to: href({ tab: 'incentives' }),
    },
  ];

  const tabs: { key: PeopleTab; label: string; badge?: number }[] = [
    { key: 'directory', label: 'Directory & Depts', badge: view.directory.length },
    { key: 'leave', label: 'Leave', badge: counts.pendingLeave },
    { key: 'goals', label: 'Goals', badge: counts.activeGoals },
    { key: 'reviews', label: 'Reviews & Appeals', badge: counts.openAppeals },
    { key: 'incentives', label: 'Incentives', badge: counts.proposedIncentives },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-medium tracking-tight text-foreground">People &amp; HR</h1>
          <p className="text-sm text-muted-foreground">
            Restricted staff HR profiles, departments, leave approvals, transparent goals, quality-aware reviews and four-eyes incentives.
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2" data-ui="people-actions">
            <NewDepartmentDialog />
            {view.employeeOptions.length > 0 && (
              <>
                <SubmitLeaveDialog employees={view.employeeOptions} today={view.today} />
                <NewGoalDialog
                  employees={view.employeeOptions}
                  departments={deptOptions}
                  today={view.today}
                />
                <NewReviewDialog employees={view.employeeOptions} />
                <ProposeIncentiveDialog employees={view.employeeOptions} />
              </>
            )}
          </div>
        )}
      </header>

      <p className="flex items-center gap-2 rounded-2xl bg-muted/45 px-4 py-2.5 text-xs text-muted-foreground">
        <ShieldAlert className="size-4 shrink-0 text-muted-foreground" />
        Confidential HR view. Access requires explicit HR permissions; self-approval is blocked on leave, reviews, appeals and incentives.
      </p>

      <section aria-label="People KPI summary" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <Link
              key={tile.key}
              href={tile.to}
              className="rounded-2xl border border-border/60 bg-card p-4 transition-colors hover:bg-muted/40"
            >
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>{tile.label}</span>
                <Icon className="size-4 text-muted-foreground" />
              </div>
              <p className="mt-2 text-xl font-medium tracking-tight text-foreground tabular-nums">
                {tile.value}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{tile.note}</p>
            </Link>
          );
        })}
      </section>

      <nav aria-label="People sections" className="flex flex-wrap gap-1 border-b border-border/60 pb-2">
        {tabs.map((item) => {
          const active = tab === item.key;
          return (
            <Link
              key={item.key}
              href={href({ tab: item.key, dept: view.departmentFilter })}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-colors',
                active
                  ? 'bg-foreground font-medium text-background'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <span>{item.label}</span>
              {typeof item.badge === 'number' && (
                <span className={cn('text-xs tabular-nums', active ? 'text-background/80' : 'text-muted-foreground')}>
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {tab === 'directory' && (
        <section className="space-y-4">
          <form method="get" action="/people" className="flex flex-wrap items-center gap-2">
            <Input
              name="q"
              defaultValue={view.searchQuery}
              placeholder="Search name, email, employee code or title…"
              className="max-w-xs"
            />
            <select
              name="dept"
              defaultValue={view.departmentFilter || ''}
              aria-label="Department filter"
              className="h-10 rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="">All departments</option>
              {view.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.activeMemberCount})
                </option>
              ))}
            </select>
            <Button type="submit" size="sm" variant="outline">
              Filter
            </Button>
          </form>

          {view.directory.length === 0 ? (
            <p className="rounded-2xl border border-border/60 bg-muted/30 p-6 text-sm text-muted-foreground">
              No employees match this filter.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-border/60 bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Code &amp; Role</TableHead>
                    <TableHead>Department</TableHead>
                    <TableHead>Manager</TableHead>
                    <TableHead className="text-right">Leave Used / Allowance</TableHead>
                    <TableHead className="text-right">Active Goals</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.directory.map((row) => (
                    <TableRow key={row.userId} className={!row.employeeActive ? 'opacity-65' : undefined}>
                      <TableCell>
                        <Link
                          href={`/people/${row.userId}`}
                          className="font-medium text-foreground hover:underline"
                        >
                          {row.name}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          {row.email} {!row.employeeActive ? '· Inactive' : ''}
                        </p>
                      </TableCell>
                      <TableCell className="text-xs">
                        {row.profileId ? (
                          <>
                            <p className="font-medium text-foreground">
                              {row.employeeCode} · {row.jobTitle}
                            </p>
                            <p className="text-muted-foreground">
                              {row.employmentType ? HR_EMPLOYMENT_TYPE_LABELS[row.employmentType] : ''}
                              {row.workLocation ? ` · ${row.workLocation}` : ''}
                            </p>
                          </>
                        ) : (
                          <span className="text-muted-foreground">HR profile not created</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">{row.departmentName ?? 'Unassigned'}</TableCell>
                      <TableCell className="text-xs">{row.managerName ?? '—'}</TableCell>
                      <TableCell className="text-right text-xs tabular-nums">
                        {row.usedLeaveDays} / {row.leaveAllowanceDays} d
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums">{row.activeGoalCount}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </section>
      )}

      {tab === 'leave' && (
        <section className="space-y-4">
          {view.leaveRequests.length === 0 ? (
            <p className="rounded-2xl border border-border/60 bg-muted/30 p-6 text-sm text-muted-foreground">
              No leave requests recorded.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-border/60 bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Request</TableHead>
                    <TableHead>Staff</TableHead>
                    <TableHead>Dates</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.leaveRequests.map((lr) => (
                    <TableRow key={lr.id}>
                      <TableCell className="text-xs">
                        <p className="font-medium">{hrLeaveNumber(lr.id)}</p>
                        <p className="text-muted-foreground">{HR_LEAVE_KIND_LABELS[lr.kind]}</p>
                      </TableCell>
                      <TableCell className="text-xs">
                        <Link href={`/people/${lr.userId}`} className="font-medium hover:underline">
                          {lr.employeeName}
                        </Link>
                        {lr.departmentName ? (
                          <p className="text-muted-foreground">{lr.departmentName}</p>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-xs tabular-nums">
                        {formatCalendarDate(lr.startDate)} – {formatCalendarDate(lr.endDate)}
                        <span className="block text-muted-foreground">{lr.daysCount} day(s)</span>
                      </TableCell>
                      <TableCell className="max-w-xs text-xs text-muted-foreground">
                        <p className="line-clamp-2">{lr.reason}</p>
                        {lr.decisionNote ? (
                          <p className="mt-0.5 text-foreground">Decision: {lr.decisionNote}</p>
                        ) : null}
                      </TableCell>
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
      )}

      {tab === 'goals' && (
        <section className="space-y-4">
          {view.goals.length === 0 ? (
            <p className="rounded-2xl border border-border/60 bg-muted/30 p-6 text-sm text-muted-foreground">
              No transparent goals defined yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-border/60 bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Goal</TableHead>
                    <TableHead>Staff</TableHead>
                    <TableHead>Success criteria</TableHead>
                    <TableHead>Target date</TableHead>
                    <TableHead>Status</TableHead>
                    {canManage && <TableHead className="text-right">Action</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.goals.map((g) => (
                    <TableRow key={g.id}>
                      <TableCell className="text-xs">
                        <p className="font-medium text-foreground">
                          {hrGoalNumber(g.id)} · {g.title}
                        </p>
                        {g.progressNote ? (
                          <p className="text-muted-foreground">Progress: {g.progressNote}</p>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-xs">
                        <Link href={`/people/${g.userId}`} className="font-medium hover:underline">
                          {g.employeeName}
                        </Link>
                        {g.departmentName ? <p className="text-muted-foreground">{g.departmentName}</p> : null}
                      </TableCell>
                      <TableCell className="max-w-xs text-xs text-muted-foreground">{g.metricCriteria}</TableCell>
                      <TableCell className="text-xs tabular-nums">{formatCalendarDate(g.targetDate)}</TableCell>
                      <TableCell>
                        <GoalStatusBadge status={g.status} />
                      </TableCell>
                      {canManage && (
                        <TableCell className="text-right">
                          <UpdateGoalDialog goal={g} />
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </section>
      )}

      {tab === 'reviews' && (
        <section className="space-y-4">
          {view.reviews.length === 0 ? (
            <p className="rounded-2xl border border-border/60 bg-muted/30 p-6 text-sm text-muted-foreground">
              No performance reviews created yet.
            </p>
          ) : (
            <div className="space-y-3">
              {view.reviews.map((rv) => {
                const openAppeals = rv.appeals.filter((a) => a.status === 'open');
                return (
                  <article key={rv.id} className="space-y-3 rounded-2xl border border-border/60 bg-card p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-xs text-muted-foreground">
                          {hrReviewNumber(rv.id)} · Cycle {rv.cycleLabel} · Reviewer: {rv.reviewerName ?? '—'}
                        </p>
                        <h3 className="text-base font-medium text-foreground">
                          <Link href={`/people/${rv.userId}`} className="hover:underline">
                            {rv.employeeName}
                          </Link>
                        </h3>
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
                    <dl className="grid gap-3 text-xs sm:grid-cols-2">
                      <div>
                        <dt className="font-medium text-muted-foreground">Role expectations</dt>
                        <dd className="mt-0.5 text-foreground">{rv.roleExpectations}</dd>
                      </div>
                      <div>
                        <dt className="font-medium text-muted-foreground">Quality summary</dt>
                        <dd className="mt-0.5 text-foreground">{rv.qualitySummary}</dd>
                      </div>
                      <div>
                        <dt className="font-medium text-muted-foreground">Strengths</dt>
                        <dd className="mt-0.5 text-foreground">{rv.strengths}</dd>
                      </div>
                      <div>
                        <dt className="font-medium text-muted-foreground">Growth areas</dt>
                        <dd className="mt-0.5 text-foreground">{rv.growthAreas}</dd>
                      </div>
                    </dl>
                    {rv.appeals.length > 0 && (
                      <div className="space-y-2 border-t border-border/60 pt-3">
                        <p className="text-xs font-medium text-foreground">Appeals</p>
                        {rv.appeals.map((ap) => (
                          <div
                            key={ap.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/45 px-3 py-2 text-xs"
                          >
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2">
                                <span className="font-medium">{hrAppealNumber(ap.id)}</span>
                                <AppealStatusBadge status={ap.status} />
                              </div>
                              <p className="text-foreground">{ap.reason}</p>
                              {ap.resolutionNote ? (
                                <p className="text-muted-foreground">
                                  Resolved by {ap.resolvedByName}: {ap.resolutionNote}
                                </p>
                              ) : null}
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
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === 'incentives' && (
        <section className="space-y-4">
          {view.incentives.length === 0 ? (
            <p className="rounded-2xl border border-border/60 bg-muted/30 p-6 text-sm text-muted-foreground">
              No incentives proposed yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-border/60 bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Incentive</TableHead>
                    <TableHead>Recipient</TableHead>
                    <TableHead>Basis</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.incentives.map((inc) => (
                    <TableRow key={inc.id}>
                      <TableCell className="text-xs">
                        <p className="font-medium text-foreground">
                          {hrIncentiveNumber(inc.id)} · {inc.title}
                        </p>
                        <p className="text-muted-foreground">Period: {inc.periodLabel}</p>
                      </TableCell>
                      <TableCell className="text-xs">
                        <Link href={`/people/${inc.userId}`} className="font-medium hover:underline">
                          {inc.employeeName}
                        </Link>
                        <p className="text-muted-foreground">Proposed by {inc.proposedByName ?? '—'}</p>
                      </TableCell>
                      <TableCell className="max-w-xs text-xs text-muted-foreground">
                        <p>{inc.basis}</p>
                        {inc.payoutReference ? (
                          <p className="mt-0.5 text-foreground">Payout ref: {inc.payoutReference}</p>
                        ) : null}
                      </TableCell>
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
      )}
    </div>
  );
}
