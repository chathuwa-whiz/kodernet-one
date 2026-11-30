import type { ReactNode } from 'react';
import { cn } from 'cn';
import { Badge } from '@/components/ui/badge';
import {
  HR_APPEAL_STATUS_LABELS,
  HR_GOAL_STATUS_LABELS,
  HR_INCENTIVE_STATUS_LABELS,
  HR_LEAVE_STATUS_LABELS,
  HR_REVIEW_STATUS_LABELS,
  type HrAppealStatus,
  type HrGoalStatus,
  type HrIncentiveStatus,
  type HrLeaveStatus,
  type HrReviewStatus,
} from '@/modules/people/types';

export function LeaveStatusBadge({ status }: { status: HrLeaveStatus }) {
  const variant =
    status === 'rejected' || status === 'cancelled'
      ? 'destructive'
      : status === 'approved'
        ? 'default'
        : 'outline';
  return (
    <Badge
      variant={variant}
      className={cn(status === 'approved' && 'bg-brand text-brand-foreground')}
    >
      {HR_LEAVE_STATUS_LABELS[status]}
    </Badge>
  );
}

export function GoalStatusBadge({ status }: { status: HrGoalStatus }) {
  const variant =
    status === 'cancelled'
      ? 'destructive'
      : status === 'completed'
        ? 'default'
        : status === 'active'
          ? 'secondary'
          : 'outline';
  return (
    <Badge
      variant={variant}
      className={cn(status === 'completed' && 'bg-brand text-brand-foreground')}
    >
      {HR_GOAL_STATUS_LABELS[status]}
    </Badge>
  );
}

export function ReviewStatusBadge({ status }: { status: HrReviewStatus }) {
  const variant =
    status === 'appealed'
      ? 'destructive'
      : status === 'closed' || status === 'acknowledged'
        ? 'default'
        : status === 'shared'
          ? 'secondary'
          : 'outline';
  return (
    <Badge
      variant={variant}
      className={cn(status === 'acknowledged' && 'bg-brand text-brand-foreground')}
    >
      {HR_REVIEW_STATUS_LABELS[status]}
    </Badge>
  );
}

export function AppealStatusBadge({ status }: { status: HrAppealStatus }) {
  const variant =
    status === 'open'
      ? 'destructive'
      : status === 'upheld'
        ? 'default'
        : 'outline';
  return (
    <Badge
      variant={variant}
      className={cn(status === 'upheld' && 'bg-brand text-brand-foreground')}
    >
      {HR_APPEAL_STATUS_LABELS[status]}
    </Badge>
  );
}

export function IncentiveStatusBadge({ status }: { status: HrIncentiveStatus }) {
  const variant =
    status === 'rejected' || status === 'cancelled'
      ? 'destructive'
      : status === 'paid' || status === 'approved'
        ? 'default'
        : 'outline';
  return (
    <Badge
      variant={variant}
      className={cn(
        status === 'paid' && 'bg-brand text-brand-foreground',
        status === 'approved' && 'ring-1 ring-brand-ink/40',
      )}
    >
      {HR_INCENTIVE_STATUS_LABELS[status]}
    </Badge>
  );
}

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm text-foreground">{children}</dd>
    </div>
  );
}
