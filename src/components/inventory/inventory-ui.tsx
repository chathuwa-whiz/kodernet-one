import { cn } from 'cn';
import { Badge } from '@/components/ui/badge';
import {
  MOVEMENT_KIND_LABELS,
  PO_STATUS_LABELS,
  RESERVATION_STATUS_LABELS,
  SERIAL_STATUS_LABELS,
  SUPPLIER_STATUS_LABELS,
  type MovementKind,
  type PurchaseOrderStatus,
  type ReservationStatus,
  type SerialStatus,
  type SupplierStatus,
} from '@/modules/inventory/types';

export function SupplierStatusBadge({ status }: { status: SupplierStatus }) {
  return (
    <Badge
      variant={status === 'inactive' ? 'outline' : 'default'}
      className={cn(status === 'active' && 'bg-brand text-brand-foreground')}
    >
      {SUPPLIER_STATUS_LABELS[status]}
    </Badge>
  );
}

export function PurchaseOrderStatusBadge({ status }: { status: PurchaseOrderStatus }) {
  const variant =
    status === 'cancelled'
      ? 'destructive'
      : status === 'received'
        ? 'default'
        : status === 'draft'
          ? 'outline'
          : 'secondary';
  return (
    <Badge
      variant={variant}
      className={cn(
        status === 'received' && 'bg-brand text-brand-foreground',
        status === 'partially_received' && 'ring-1 ring-brand-ink/40',
      )}
    >
      {PO_STATUS_LABELS[status]}
    </Badge>
  );
}

export function SerialStatusBadge({ status }: { status: SerialStatus }) {
  const variant =
    status === 'retired'
      ? 'destructive'
      : status === 'in_stock' || status === 'dispatched'
        ? 'default'
        : status === 'reserved'
          ? 'secondary'
          : 'outline';
  return (
    <Badge
      variant={variant}
      className={cn(
        status === 'in_stock' && 'bg-brand text-brand-foreground',
        status === 'reserved' && 'ring-1 ring-brand-ink/40',
      )}
    >
      {SERIAL_STATUS_LABELS[status]}
    </Badge>
  );
}

export function ReservationStatusBadge({ status }: { status: ReservationStatus }) {
  const variant =
    status === 'fulfilled'
      ? 'default'
      : status === 'reserved'
        ? 'secondary'
        : 'outline';
  return (
    <Badge
      variant={variant}
      className={cn(
        status === 'fulfilled' && 'bg-brand text-brand-foreground',
        status === 'reserved' && 'ring-1 ring-brand-ink/40',
      )}
    >
      {RESERVATION_STATUS_LABELS[status]}
    </Badge>
  );
}

export function MovementKindBadge({ kind }: { kind: MovementKind }) {
  const variant =
    kind === 'adjustment_out' || kind === 'dispatched'
      ? 'outline'
      : kind === 'po_receipt' || kind === 'returned'
        ? 'default'
        : 'secondary';
  return (
    <Badge
      variant={variant}
      className={cn((kind === 'po_receipt' || kind === 'returned') && 'bg-brand text-brand-foreground')}
    >
      {MOVEMENT_KIND_LABELS[kind]}
    </Badge>
  );
}
