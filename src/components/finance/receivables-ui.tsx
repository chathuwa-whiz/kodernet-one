import { cn } from 'cn';
import { Badge } from '@/components/ui/badge';
import {
  CLAIM_STATUS_LABELS,
  PAYMENT_STATE_LABELS,
  type ClaimStatus,
  type PaymentState,
} from '@/modules/finance/receivables-types';

export function PaymentStateBadge({ state }: { state: PaymentState }) {
  const variant = state === 'overdue' || state === 'void' ? 'destructive' : state === 'unpaid' ? 'outline' : 'secondary';
  return (
    <Badge variant={variant} className={cn(state === 'paid' && 'bg-brand text-brand-foreground')}>
      {PAYMENT_STATE_LABELS[state]}
    </Badge>
  );
}

export function ClaimStatusBadge({ status }: { status: ClaimStatus }) {
  const variant =
    status === 'rejected' || status === 'reversed' ? 'destructive' : status === 'withdrawn' ? 'outline' : 'secondary';
  return (
    <Badge
      variant={variant}
      className={cn(status === 'verified' && 'bg-brand text-brand-foreground', status === 'submitted' && 'ring-1 ring-brand-ink/40')}
    >
      {CLAIM_STATUS_LABELS[status]}
    </Badge>
  );
}
