import { cn } from 'cn';
import { Badge } from '@/components/ui/badge';
import {
  LEAD_STAGE_LABELS,
  ORDER_STATUS_LABELS,
  QUOTATION_STATUS_LABELS,
  type LeadStage,
  type MoneyByCurrency,
  type OrderStatus,
  type QuotationStatus,
} from '@/modules/sales/types';
import { formatMoney } from '@/lib/format';

export function StageBadge({ stage }: { stage: LeadStage }) {
  return (
    <Badge
      variant={stage === 'lost' ? 'destructive' : stage === 'won' ? 'default' : 'secondary'}
      className={cn(stage === 'won' && 'bg-brand text-brand-foreground')}
    >
      {LEAD_STAGE_LABELS[stage]}
    </Badge>
  );
}

export function QuotationStatusBadge({ status }: { status: QuotationStatus }) {
  const variant =
    status === 'rejected' || status === 'cancelled' || status === 'expired'
      ? 'destructive'
      : status === 'draft'
        ? 'outline'
        : 'secondary';
  return (
    <Badge
      variant={variant}
      className={cn(status === 'accepted' && 'bg-brand text-brand-foreground', status === 'pending_approval' && 'ring-1 ring-brand-ink/40')}
    >
      {QUOTATION_STATUS_LABELS[status]}
    </Badge>
  );
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <Badge variant={status === 'cancelled' ? 'destructive' : 'default'} className={cn(status === 'confirmed' && 'bg-brand text-brand-foreground')}>
      {ORDER_STATUS_LABELS[status]}
    </Badge>
  );
}

/** One line per currency; "—" when nothing is recorded. Amounts stay exact decimal strings. */
export function MoneyLines({ items, empty = '—' }: { items: MoneyByCurrency[]; empty?: string }) {
  const visible = items.filter((i) => i.total !== '0.00' || i.count > 0);
  if (!visible.length) return <span className="text-muted-foreground">{empty}</span>;
  return (
    <>
      {visible.map((item) => (
        <span key={item.currency} className="block tabular-nums">
          {formatMoney(item.total, item.currency)}
        </span>
      ))}
    </>
  );
}

export function PanelHeading({ id, children, aside }: { id: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-1">
      <h2 id={id} className="text-sm font-medium text-foreground">
        {children}
      </h2>
      {aside}
    </div>
  );
}

export function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-foreground">{children}</dd>
    </div>
  );
}
