import { cn } from 'cn';
import { Badge } from '@/components/ui/badge';
import { EXPENSE_STATE_LABELS, type ExpensePaymentState } from '@/modules/finance/expenses-types';

export function ExpenseStateBadge({ state }: { state: ExpensePaymentState }) {
  const variant =
    state === 'rejected' || state === 'cancelled'
      ? 'destructive'
      : state === 'paid'
        ? 'default'
        : state === 'partial' || state === 'unpaid'
          ? 'secondary'
          : 'outline';
  return (
    <Badge
      variant={variant}
      className={cn(state === 'paid' && 'bg-brand text-brand-foreground')}
    >
      {EXPENSE_STATE_LABELS[state]}
    </Badge>
  );
}
