import Link from 'next/link';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PanelHeading } from '@/components/sales/sales-ui';
import {
  reservationNumber,
  type OrderInventorySummary,
} from '@/modules/inventory/types';
import { ReservationStatusBadge } from './inventory-ui';

export function OrderInventoryPanel({ inventory }: { inventory: OrderInventorySummary }) {
  return (
    <section aria-labelledby="order-inventory-heading" data-ui="order-inventory" className="space-y-3">
      <PanelHeading
        id="order-inventory-heading"
        aside={
          <Link href="/inventory?tab=reservations" className="text-xs font-medium text-brand-ink hover:underline">
            Manage in Inventory →
          </Link>
        }
      >
        Warehouse stock reservations ({inventory.reservations.length})
      </PanelHeading>
      <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
        {inventory.reservations.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Reservation</TableHead>
                <TableHead>SKU</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead>Serials</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {inventory.reservations.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="text-xs font-medium text-foreground">
                    {reservationNumber(r.id)}
                  </TableCell>
                  <TableCell className="text-xs text-foreground">
                    {r.sku} · {r.productName}
                  </TableCell>
                  <TableCell className="text-right text-xs tabular-nums">{r.quantity}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {r.assignedSerials.length > 0 ? r.assignedSerials.join(', ') : r.requiresSerial ? 'Pending' : 'Bulk'}
                  </TableCell>
                  <TableCell>
                    <ReservationStatusBadge status={r.status} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="p-3 text-sm text-muted-foreground">
            No warehouse stock reserved for this order yet.
          </p>
        )}
      </div>
    </section>
  );
}
