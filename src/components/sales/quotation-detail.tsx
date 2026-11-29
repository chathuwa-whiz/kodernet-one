import Link from 'next/link';
import { ArrowLeft, Pencil } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { DISCOUNT_APPROVAL_THRESHOLD_BPS, formatBps } from '@/modules/sales/pricing';
import {
  LINE_KIND_LABELS,
  QUOTATION_STATUS_LABELS,
  leadNumber,
  orderNumber,
  quotationNumber,
  type QuotationAction,
  type QuotationDetailView,
} from '@/modules/sales/types';
import { formatCalendarDate, formatColomboInstant, formatMoney } from '@/lib/format';
import { CopyQuotationButton, CreateOrderButton, QuotationActionButton } from './sales-forms';
import { Fact, PanelHeading, QuotationStatusBadge } from './sales-ui';

export function QuotationDetailPage({ view }: { view: QuotationDetailView }) {
  const { quotation: q, lines, events } = view;
  const can = (permission: string) => view.actorPermissions.includes(permission);
  const isCreator = view.actorId === q.createdById;
  const passedValidity = q.validUntil < view.today;

  const actions: QuotationAction[] = [];
  if (can('sales.manage')) {
    if (q.status === 'draft') actions.push('submit');
    if (q.status === 'sent') {
      actions.push('accept', 'reject');
      if (passedValidity) actions.push('expire');
    }
  }
  if (q.status === 'pending_approval') {
    if (can('sales.approve') && !isCreator) actions.push('approve');
    if (can('sales.approve') || (isCreator && can('sales.manage'))) actions.push('return');
  }
  if (can('sales.manage') && (q.status === 'draft' || q.status === 'pending_approval' || q.status === 'sent')) {
    actions.push('cancel');
  }
  const canEdit = q.status === 'draft' && isCreator && can('sales.manage');
  const canCopy = can('sales.manage') && q.status !== 'draft' && q.leadStage !== 'lost';
  const canOrder = can('sales.manage') && q.status === 'accepted' && q.orderId === null;

  return (
    <div className="space-y-6 sm:space-y-8">
      <Link
        href={`/sales/leads/${q.leadId}`}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        {leadNumber(q.leadId)} · {q.businessName}
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <p className="text-xs text-muted-foreground">Quotation</p>
          <h1 className="text-2xl font-medium tracking-tight text-foreground">{quotationNumber(q.id)}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <QuotationStatusBadge status={q.status} />
            <span>For {q.businessName}</span>
            <span>Valid until {formatCalendarDate(q.validUntil)}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2" data-ui="quotation-actions">
          {canEdit && (
            <Link href={`/sales/quotations/${q.id}/edit`} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
              <Pencil className="size-4" />
              Edit draft
            </Link>
          )}
          {actions.map((action) => (
            <QuotationActionButton key={action} quotationId={q.id} version={q.version} action={action} />
          ))}
          {canOrder && <CreateOrderButton quotationId={q.id} total={formatMoney(q.total, q.currency)} />}
          {canCopy && <CopyQuotationButton quotationId={q.id} />}
          {q.orderId !== null && (
            <Link href={`/sales/orders/${q.orderId}`} className={buttonVariants({ size: 'sm' })}>
              View {orderNumber(q.orderId)}
            </Link>
          )}
        </div>
      </header>

      {q.status === 'pending_approval' && (
        <p className="rounded-2xl bg-muted px-4 py-3 text-sm text-foreground" role="status">
          This quotation discounts {formatBps(q.discountBps)} of its subtotal, above the {formatBps(DISCOUNT_APPROVAL_THRESHOLD_BPS)} limit.
          {isCreator
            ? ' Someone else with approval rights must review it; you cannot approve your own quotation.'
            : can('sales.approve')
              ? ' You can approve it or return it to the creator.'
              : ' An approver has been asked to review it.'}
        </p>
      )}
      {q.status === 'sent' && passedValidity && (
        <p className="rounded-2xl bg-muted px-4 py-3 text-sm text-foreground" role="status">
          The valid-until date has passed. It can no longer be accepted; mark it expired and copy it to quote again.
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <section aria-labelledby="quote-items" className="space-y-3">
            <PanelHeading id="quote-items">Line items</PanelHeading>
            <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
              <Table data-ui="quotation-lines">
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
                        {formatMoney(line.unitPrice, q.currency)}
                      </TableCell>
                      <TableCell className="hidden text-right align-top text-xs whitespace-nowrap tabular-nums md:table-cell">
                        {line.discount === '0.00' ? '—' : `−${formatMoney(line.discount, q.currency)}`}
                      </TableCell>
                      <TableCell className="text-right align-top text-xs whitespace-nowrap tabular-nums">
                        {formatMoney(line.lineTotal, q.currency)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <dl className="ml-auto mt-3 w-full max-w-xs space-y-1.5 border-t border-border/60 px-2 pt-3 text-sm" data-ui="quotation-totals">
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Subtotal</dt>
                  <dd className="tabular-nums">{formatMoney(q.subtotal, q.currency)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Discount ({formatBps(q.discountBps)})</dt>
                  <dd className="tabular-nums">−{formatMoney(q.discountTotal, q.currency)}</dd>
                </div>
                <div className="flex justify-between gap-4 border-t border-border/60 pt-1.5 text-base font-medium">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{formatMoney(q.total, q.currency)}</dd>
                </div>
                <p className="text-xs text-muted-foreground">Before tax.</p>
              </dl>
            </div>
          </section>

          <section aria-labelledby="quote-info" className="space-y-4 rounded-2xl bg-muted/45 p-4 sm:p-5">
            <PanelHeading id="quote-info">Terms and record</PanelHeading>
            {q.terms ? (
              <div className="rounded-xl bg-background p-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground">{q.terms}</div>
            ) : (
              <p className="text-sm text-muted-foreground">No terms were recorded.</p>
            )}
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <Fact label="Prepared by">{q.createdByName ?? 'Unknown staff'}</Fact>
              <Fact label="Contact">{q.contactName}</Fact>
              {q.approvedByName ? (
                <Fact label="Discount approved by">
                  {q.approvedByName}
                  <span className="block text-xs text-muted-foreground">{formatColomboInstant(q.approvedAt)}</span>
                </Fact>
              ) : null}
              {q.sentAt ? <Fact label="Issued">{formatColomboInstant(q.sentAt)}</Fact> : null}
              {q.decidedAt ? (
                <Fact label={QUOTATION_STATUS_LABELS[q.status]}>{formatColomboInstant(q.decidedAt)}</Fact>
              ) : null}
            </dl>
          </section>
        </div>

        <section aria-labelledby="quote-timeline" className="h-fit space-y-4 rounded-2xl bg-muted/45 p-4 sm:p-5">
          <PanelHeading id="quote-timeline">History</PanelHeading>
          <ol className="space-y-4" data-ui="quotation-timeline">
            {events.map((event) => (
              <li key={event.id} className="relative border-l border-border pl-4">
                <span aria-hidden="true" className="absolute -left-[3px] top-1.5 size-1.5 rounded-full bg-brand-ink/70" />
                <p className="text-sm leading-snug break-words whitespace-pre-wrap text-foreground">
                  <span className="text-muted-foreground">
                    {event.fromStatus ? `${QUOTATION_STATUS_LABELS[event.fromStatus]} → ` : ''}
                    {QUOTATION_STATUS_LABELS[event.toStatus]}.{' '}
                  </span>
                  {event.note}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {event.actorName ?? 'Unknown staff'} · {formatColomboInstant(event.createdAt)}
                </p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
