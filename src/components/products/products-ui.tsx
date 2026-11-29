import { cn } from 'cn';
import { Badge } from '@/components/ui/badge';
import {
  PRODUCT_KIND_LABELS,
  PRODUCT_STATUS_LABELS,
  type ProductKind,
  type ProductStatus,
} from '@/modules/catalog/types';

export function ProductStatusBadge({ status }: { status: ProductStatus }) {
  return (
    <Badge
      variant={status === 'discontinued' ? 'destructive' : 'default'}
      className={cn(status === 'active' && 'bg-brand text-brand-foreground')}
    >
      {PRODUCT_STATUS_LABELS[status]}
    </Badge>
  );
}

export function KindLabel({ kind, isBundle }: { kind: ProductKind; isBundle: boolean }) {
  return (
    <span className="text-muted-foreground">
      {PRODUCT_KIND_LABELS[kind]}
      {isBundle ? ' · Bundle' : ''}
    </span>
  );
}

/** Margin of a list price over cost, as a percentage with one decimal; null when it cannot be computed. */
export function marginPercent(listPrice: string, cost: string | null): string | null {
  if (cost === null) return null;
  const list = Number(listPrice);
  if (!(list > 0)) return null;
  return `${(((list - Number(cost)) / list) * 100).toFixed(1)}%`;
}
