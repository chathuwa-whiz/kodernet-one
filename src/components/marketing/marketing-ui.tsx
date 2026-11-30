import type { ReactNode } from 'react';
import { cn } from 'cn';
import { Badge } from '@/components/ui/badge';
import {
  MARKETING_CAMPAIGN_STATUS_LABELS,
  MARKETING_TASK_STATUS_LABELS,
  type MarketingCampaignStatus,
  type MarketingTaskStatus,
} from '@/modules/marketing/types';

export function CampaignStatusBadge({ status }: { status: MarketingCampaignStatus }) {
  const variant =
    status === 'cancelled'
      ? 'destructive'
      : status === 'active'
        ? 'default'
        : status === 'completed'
          ? 'secondary'
          : 'outline';
  return (
    <Badge
      variant={variant}
      className={cn(status === 'active' && 'bg-brand text-brand-foreground')}
    >
      {MARKETING_CAMPAIGN_STATUS_LABELS[status]}
    </Badge>
  );
}

export function MarketingTaskStatusBadge({ status }: { status: MarketingTaskStatus }) {
  const variant =
    status === 'cancelled'
      ? 'destructive'
      : status === 'done'
        ? 'default'
        : status === 'in_progress'
          ? 'secondary'
          : 'outline';
  return (
    <Badge
      variant={variant}
      className={cn(
        status === 'done' && 'bg-brand text-brand-foreground',
        status === 'blocked' && 'ring-1 ring-destructive/50 text-destructive',
      )}
    >
      {MARKETING_TASK_STATUS_LABELS[status]}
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
