import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Fact, PanelHeading } from '@/components/sales/sales-ui';
import { formatCalendarDate, formatColomboInstant, formatMoney } from '@/lib/format';
import {
  poNumber,
  type PurchaseOrderDetailView,
} from '@/modules/inventory/types';
import {
  AddPoLineDialog,
  CancelPoDialog,
  ReceivePoLineDialog,
  RemovePoLineDialog,
  SubmitPoDialog,
} from './inventory-forms';
import {
  MovementKindBadge,
  PurchaseOrderStatusBadge,
  SerialStatusBadge,
} from './inventory-ui';

export function PurchaseOrderDetailPage({ view }: { view: PurchaseOrderDetailView }) {
  const { po, lines, movements, serials } = view;
  const canManage = view.actorPermissions.includes('inventory.manage');
  const totalReceived = lines.reduce((sum, l) => sum + l.quantityReceived, 0);
  const canCancel =
    po.status === 'draft' || (po.status === 'ordered' && totalReceived === 0);

  return (
    <div className="space-y-6 sm:space-y-8">
      <Link
        href="/inventory?tab=purchase_orders"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        Purchase orders
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <p className="text-xs text-muted-foreground">Purchase order</p>
          <h1 className="text-2xl font-medium tracking-tight text-foreground">{poNumber(po.id)}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <PurchaseOrderStatusBadge status={po.status} />
            <span>
              {po.supplierCode} · {po.supplierName}
            </span>
            <span className="font-medium tabular-nums text-foreground">
              {formatMoney(po.subtotal, po.currency)}
            </span>
          </div>
        </div>

        {canManage && (
          <div className="flex flex-wrap gap-2">
            {po.status === 'draft' && (
              <>
                <AddPoLineDialog
                  poId={po.id}
                  expectedVersion={po.version}
                  currency={po.currency}
                  products={view.addableProducts}
                />
                <SubmitPoDialog
                  poId={po.id}
                  expectedVersion={po.version}
                  disabled={!lines.length}
                />
              </>
            )}
            {canCancel && <CancelPoDialog poId={po.id} expectedVersion={po.version} />}
          </div>
        )}
      </header>

      {po.status === 'cancelled' && (
        <p className="rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive" role="status">
          Cancelled by {po.cancelledByName ?? 'staff'} on {formatColomboInstant(po.cancelledAt)}: {po.cancelReason}
        </p>
      )}

      <dl className="grid grid-cols-1 gap-4 rounded-2xl bg-muted/35 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Fact label="Supplier">
          {po.supplierCode} · {po.supplierName}
        </Fact>
        <Fact label="Expected date">{po.expectedOn ? formatCalendarDate(po.expectedOn) : '—'}</Fact>
        <Fact label="Reference">{po.reference ?? '—'}</Fact>
        <Fact label="Ordered">
          {po.orderedAt ? `${formatColomboInstant(po.orderedAt)} by ${po.orderedByName ?? 'staff'}` : 'Not placed yet'}
        </Fact>
        {po.notes && (
          <div className="sm:col-span-2 lg:col-span-4">
            <Fact label="Notes">{po.notes}</Fact>
          </div>
        )}
      </dl>

      <section aria-labelledby="po-lines-heading" className="space-y-3">
        <PanelHeading id="po-lines-heading">PO lines ({lines.length})</PanelHeading>
        <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
          {lines.length ? (
            <Table data-ui="po-lines">
              <TableHeader>
                <TableRow>
                  <TableHead>SKU · Description</TableHead>
                  <TableHead className="text-right">Ordered</TableHead>
                  <TableHead className="text-right">Received</TableHead>
                  <TableHead className="text-right">Unit cost</TableHead>
                  <TableHead className="text-right">Line total</TableHead>
                  {canManage && <TableHead className="text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="align-top text-xs whitespace-normal">
                      <p className="font-medium text-foreground">{l.sku}</p>
                      <p className="text-muted-foreground">
                        {l.description}
                        {l.requiresSerial ? ' · Serialized' : ''}
                      </p>
                    </TableCell>
                    <TableCell className="text-right align-top text-xs tabular-nums">{l.quantityOrdered}</TableCell>
                    <TableCell className="text-right align-top text-xs tabular-nums">
                      {l.quantityReceived} / {l.quantityOrdered}
                    </TableCell>
                    <TableCell className="text-right align-top text-xs tabular-nums">
                      {formatMoney(l.unitCost, po.currency)}
                    </TableCell>
                    <TableCell className="text-right align-top text-xs font-medium tabular-nums">
                      {formatMoney(l.lineTotal, po.currency)}
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right align-top">
                        {po.status === 'draft' && (
                          <RemovePoLineDialog
                            poId={po.id}
                            lineId={l.id}
                            sku={l.sku}
                            expectedVersion={po.version}
                          />
                        )}
                        {(po.status === 'ordered' || po.status === 'partially_received') &&
                          l.remainingQty > 0 && <ReceivePoLineDialog poId={po.id} line={l} />}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="p-3 text-sm text-muted-foreground">Add at least one SKU line before placing this order.</p>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section aria-labelledby="po-serials-heading" className="space-y-3">
          <PanelHeading id="po-serials-heading">Received serial units ({serials.length})</PanelHeading>
          <div className="rounded-2xl bg-muted/35 p-3">
            {serials.length ? (
              <Table data-ui="po-serials">
                <TableHeader>
                  <TableRow>
                    <TableHead>Serial</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {serials.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="font-mono text-xs">{s.serialNumber}</TableCell>
                      <TableCell className="text-xs">{s.sku}</TableCell>
                      <TableCell>
                        <SerialStatusBadge status={s.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="text-xs text-muted-foreground">No serialized units received on this PO yet.</p>
            )}
          </div>
        </section>

        <section aria-labelledby="po-movements-heading" className="space-y-3">
          <PanelHeading id="po-movements-heading">Receipt movements ({movements.length})</PanelHeading>
          <div className="space-y-2 rounded-2xl bg-muted/35 p-3">
            {movements.length ? (
              movements.map((m) => (
                <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-2 text-xs last:border-none last:pb-0">
                  <div>
                    <MovementKindBadge kind={m.kind} />{' '}
                    <span className="font-medium text-foreground">
                      {m.sku} +{m.onHandDelta}
                    </span>
                    <p className="mt-1 text-muted-foreground">{m.note}</p>
                  </div>
                  <span className="text-muted-foreground">
                    {m.actorName ?? 'Staff'} · {formatColomboInstant(m.createdAt)}
                  </span>
                </div>
              ))
            ) : (
              <p className="text-xs text-muted-foreground">No stock receipts recorded yet.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
