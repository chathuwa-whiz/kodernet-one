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
import { formatBps } from '@/modules/sales/pricing';
import {
  LINE_KIND_LABELS,
  leadNumber,
  orderNumber,
  quotationNumber,
  type OrderDetailView,
} from '@/modules/sales/types';
import { decimalToCents } from '@/lib/money';
import { addCalendarDays, formatCalendarDate, formatColomboInstant, formatMoney } from '@/lib/format';
import { IssueInvoiceDialog } from '@/components/finance/receivables-forms';
import { PaymentStateBadge } from '@/components/finance/receivables-ui';
import { OrderInventoryPanel } from '@/components/inventory/order-inventory-panel';
import { DEFAULT_DUE_DAYS, MAX_DUE_DAYS, invoiceNumber } from '@/modules/finance/receivables-types';
import { CancelOrderDialog } from './sales-forms';
import { Fact, OrderStatusBadge, PanelHeading } from './sales-ui';

export function OrderDetailPage({ view }: { view: OrderDetailView }) {
  const { order: o, lines, invoice } = view;
  const canManage = view.actorPermissions.includes('sales.manage');
  const subtotalCents = decimalToCents(o.subtotal);
  const discountBps =
    subtotalCents > BigInt(0)
      ? Number((decimalToCents(o.discountTotal) * BigInt(10_000) + subtotalCents - BigInt(1)) / subtotalCents)
      : 0;

  return (
    <div className="space-y-6 sm:space-y-8">
      <Link
        href={`/sales/leads/${o.leadId}`}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        {leadNumber(o.leadId)} · {o.businessName}
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <p className="text-xs text-muted-foreground">Sales order</p>
          <h1 className="text-2xl font-medium tracking-tight text-foreground">{orderNumber(o.id)}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <OrderStatusBadge status={o.status} />
            <span>
              From{' '}
              <Link href={`/sales/quotations/${o.quotationId}`} className="text-foreground hover:underline">
                {quotationNumber(o.quotationId)}
              </Link>
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManage && o.status === 'confirmed' && !invoice && (
            <IssueInvoiceDialog
              orderId={o.id}
              total={o.total}
              currency={o.currency}
              defaultDue={addCalendarDays(view.today, DEFAULT_DUE_DAYS)}
              minDue={view.today}
              maxDue={addCalendarDays(view.today, MAX_DUE_DAYS)}
            />
          )}
          {canManage && o.status === 'confirmed' && !invoice && <CancelOrderDialog orderId={o.id} version={o.version} />}
        </div>
      </header>

      {invoice && (
        <section aria-labelledby="order-invoice" data-ui="order-invoice" className="space-y-3">
          <PanelHeading
            id="order-invoice"
            aside={
              <Link href={`/finance/invoices/${invoice.id}`} className="text-xs font-medium text-foreground hover:underline">
                Open {invoiceNumber(invoice.id)}
              </Link>
            }
          >
            Invoice
          </PanelHeading>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-border/60 lg:grid-cols-4">
            <div className="flex flex-col gap-1 bg-muted/45 px-4 py-3">
              <span className="text-xs text-muted-foreground">Status</span>
              <span>
                <PaymentStateBadge state={invoice.state} />
              </span>
              <span className="text-xs text-muted-foreground">Due {formatCalendarDate(invoice.dueDate)}</span>
            </div>
            <div className="flex flex-col gap-1 bg-muted/45 px-4 py-3">
              <span className="text-xs text-muted-foreground">Invoiced</span>
              <span className="text-sm font-medium tabular-nums">{formatMoney(invoice.total, invoice.currency)}</span>
            </div>
            <div className="flex flex-col gap-1 bg-muted/45 px-4 py-3">
              <span className="text-xs text-muted-foreground">Verified collections</span>
              <span className="text-sm font-medium tabular-nums">{formatMoney(invoice.verified, invoice.currency)}</span>
              {invoice.pending !== '0.00' && (
                <span className="text-xs text-muted-foreground">+{formatMoney(invoice.pending, invoice.currency)} claimed</span>
              )}
            </div>
            <div className="flex flex-col gap-1 bg-muted/45 px-4 py-3">
              <span className="text-xs text-muted-foreground">Balance due</span>
              <span className="text-sm font-medium tabular-nums">{formatMoney(invoice.balance, invoice.currency)}</span>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Void the invoice to cancel this order.</p>
        </section>
      )}

      {o.status === 'cancelled' && (
        <p className="rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive" role="status">
          Cancelled by {o.cancelledByName ?? 'unknown staff'} on {formatColomboInstant(o.cancelledAt)}: {o.cancelReason}
        </p>
      )}

      <p className="max-w-3xl text-xs leading-relaxed text-muted-foreground">
        Prices, discounts, terms and customer details below were copied from the accepted quotation when this order was
        confirmed and do not change. This is an agreed order, not an invoice, and it does not record any payment; invoicing and collections are tracked on the invoice.
      </p>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section aria-labelledby="order-items" className="space-y-3">
          <PanelHeading id="order-items">Order lines</PanelHeading>
          <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
            <Table data-ui="order-lines">
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Unit price</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Discount</TableHead>
                  <TableHead className="text-right">Line total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((line) => (
                  <TableRow key={line.position}>
                    <TableCell className="text-xs whitespace-normal">
                      <p className="text-foreground">{line.description}</p>
                      <p className="text-muted-foreground">{LINE_KIND_LABELS[line.kind]}{line.sku ? ` · ${line.sku}` : ''}</p>
                    </TableCell>
                    <TableCell className="text-right align-top text-xs tabular-nums">{line.quantity}</TableCell>
                    <TableCell className="hidden text-right align-top text-xs whitespace-nowrap tabular-nums sm:table-cell">
                      {formatMoney(line.unitPrice, o.currency)}
                    </TableCell>
                    <TableCell className="hidden text-right align-top text-xs whitespace-nowrap tabular-nums md:table-cell">
                      {line.discount === '0.00' ? '—' : `−${formatMoney(line.discount, o.currency)}`}
                    </TableCell>
                    <TableCell className="text-right align-top text-xs whitespace-nowrap tabular-nums">
                      {formatMoney(line.lineTotal, o.currency)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <dl className="ml-auto mt-3 w-full max-w-xs space-y-1.5 border-t border-border/60 px-2 pt-3 text-sm" data-ui="order-totals">
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums">{formatMoney(o.subtotal, o.currency)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Discount ({formatBps(discountBps)})</dt>
                <dd className="tabular-nums">−{formatMoney(o.discountTotal, o.currency)}</dd>
              </div>
              <div className="flex justify-between gap-4 border-t border-border/60 pt-1.5 text-base font-medium">
                <dt>Total</dt>
                <dd className="tabular-nums">{formatMoney(o.total, o.currency)}</dd>
              </div>
              <p className="text-xs text-muted-foreground">Before tax.</p>
            </dl>
          </div>
        </section>

        <section aria-labelledby="order-customer" className="h-fit space-y-4 rounded-2xl bg-muted/45 p-4 sm:p-5">
          <PanelHeading id="order-customer">Customer and terms</PanelHeading>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-1">
            <Fact label="Business">{o.businessName}</Fact>
            <Fact label="Contact">{o.contactName}</Fact>
            {o.phone ? <Fact label="Phone">{o.phone}</Fact> : null}
            {o.email ? <Fact label="Email">{o.email}</Fact> : null}
            <Fact label="Confirmed">
              {formatColomboInstant(o.createdAt)}
              <span className="block text-xs text-muted-foreground">by {o.createdByName ?? 'unknown staff'}</span>
            </Fact>
          </dl>
          {o.terms ? (
            <div className="rounded-xl bg-background p-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground">{o.terms}</div>
          ) : null}
        </section>
      </div>

      {view.inventory && <OrderInventoryPanel inventory={view.inventory} />}
    </div>
  );
}
