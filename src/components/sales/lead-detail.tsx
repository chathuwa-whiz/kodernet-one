import Link from 'next/link';
import { ArrowLeft, FilePlus2, Mail, Phone } from 'lucide-react';
import { cn } from 'cn';
import { buttonVariants } from '@/components/ui/button';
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
  LEAD_SOURCE_LABELS,
  LEAD_STAGE_LABELS,
  leadNumber,
  orderNumber,
  quotationNumber,
  type LeadDetailView,
} from '@/modules/sales/types';
import { formatCalendarDate, formatColomboInstant, formatMoney } from '@/lib/format';
import { ConvertLeadDialog, LinkCustomerForLeadDialog } from '@/components/customers/customers-forms';
import { customerNumber } from '@/modules/crm/types';
import {
  AssignDialog,
  EditLeadDialog,
  FollowUpDialog,
  LeadNoteForm,
  StageDialog,
} from './sales-forms';
import { Fact, OrderStatusBadge, PanelHeading, QuotationStatusBadge, StageBadge } from './sales-ui';

export function LeadDetailPage({ view }: { view: LeadDetailView }) {
  const { lead } = view;
  const canManage = view.actorPermissions.includes('sales.manage');
  const canManageCustomers = view.actorPermissions.includes('customers.manage');
  const canReadCustomers = view.actorPermissions.includes('customers.read');
  const canReadMarketing = view.actorPermissions.includes('marketing.read');
  const open = lead.stage !== 'won' && lead.stage !== 'lost';
  const followUpDue = open && lead.nextFollowUpOn !== null && lead.nextFollowUpOn <= view.today;
  const canQuote = canManage && lead.stage !== 'lost';

  return (
    <div className="space-y-6 sm:space-y-8">
      <Link href="/sales" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-3.5" />
        Sales Pipeline
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <p className="text-xs text-muted-foreground">{leadNumber(lead.id)}</p>
          <h1 className="text-2xl font-medium tracking-tight text-foreground">{lead.businessName}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <StageBadge stage={lead.stage} />
            <span>{LEAD_SOURCE_LABELS[lead.source]}</span>
            <span>Owner: {lead.ownerName ?? 'Unassigned'}</span>
          </div>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2" data-ui="lead-actions">
            {canQuote && (
              <Link href={`/sales/quotations/new?lead=${lead.id}`} className={buttonVariants({ size: 'sm' })}>
                <FilePlus2 className="size-4" />
                New quotation
              </Link>
            )}
            <StageDialog lead={lead} />
            {open && <FollowUpDialog lead={lead} today={view.today} />}
            <AssignDialog lead={lead} owners={view.owners} />
          </div>
        )}
      </header>

      {lead.stage === 'lost' && lead.lostReason && (
        <p className="rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive" role="status">
          Closed as lost: {lead.lostReason}
        </p>
      )}
      {followUpDue && (
        <p className="rounded-2xl bg-muted px-4 py-3 text-sm text-foreground" role="status">
          Follow-up was due {formatCalendarDate(lead.nextFollowUpOn)}.
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <section aria-labelledby="lead-details" className="space-y-4 rounded-2xl bg-muted/45 p-4 sm:p-5">
            <PanelHeading id="lead-details" aside={canManage && lead.stage !== 'won' ? <EditLeadDialog lead={lead} /> : null}>
              Details
            </PanelHeading>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <Fact label="Contact">{lead.contactName}</Fact>
              <Fact label="Reach them">
                <span className="flex flex-col gap-1">
                  {lead.phone ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Phone className="size-3.5 text-muted-foreground" />
                      {lead.phone}
                    </span>
                  ) : null}
                  {lead.email ? (
                    <span className="inline-flex items-center gap-1.5 break-all">
                      <Mail className="size-3.5 shrink-0 text-muted-foreground" />
                      {lead.email}
                    </span>
                  ) : null}
                </span>
              </Fact>
              <Fact label="Pipeline estimate">
                {lead.estimatedValue ? (
                  <>
                    <span className="tabular-nums">{formatMoney(lead.estimatedValue, lead.currency)}</span>
                    <span className="block text-xs text-muted-foreground">An estimate, not revenue</span>
                  </>
                ) : (
                  <span className="text-muted-foreground">Not set</span>
                )}
              </Fact>
              <Fact label="Next follow-up">
                {lead.nextFollowUpOn ? (
                  <span className={cn('tabular-nums', followUpDue && 'font-medium text-destructive')}>
                    {formatCalendarDate(lead.nextFollowUpOn)}
                  </span>
                ) : (
                  <span className="text-muted-foreground">None scheduled</span>
                )}
              </Fact>
              {lead.sourceDetail ? <Fact label="Source detail">{lead.sourceDetail}</Fact> : null}
              {lead.campaignId ? (
                <Fact label="Campaign attribution">
                  {canReadMarketing ? (
                    <Link
                      href={`/marketing/campaigns/${lead.campaignId}`}
                      className="font-medium text-foreground hover:underline"
                    >
                      {lead.campaignCode} · {lead.campaignName}
                    </Link>
                  ) : (
                    <span>
                      {lead.campaignCode} · {lead.campaignName}
                    </span>
                  )}
                  {lead.attributionNote ? (
                    <span className="block text-xs text-muted-foreground">{lead.attributionNote}</span>
                  ) : null}
                </Fact>
              ) : null}
              <Fact label="Customer account">
                {lead.customerId ? (
                  canReadCustomers ? (
                    <Link href={`/customers/${lead.customerId}`} className="font-medium text-foreground hover:underline">
                      {customerNumber(lead.customerId)} · {lead.customerBusinessName}
                    </Link>
                  ) : (
                    <span>
                      {customerNumber(lead.customerId)} · {lead.customerBusinessName}
                    </span>
                  )
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-muted-foreground">Not converted yet</span>
                    {canManageCustomers && lead.stage !== 'lost' && (
                      <>
                        <ConvertLeadDialog leadId={lead.id} businessName={lead.businessName} />
                        {view.customers.length > 0 && (
                          <LinkCustomerForLeadDialog leadId={lead.id} customers={view.customers} />
                        )}
                      </>
                    )}
                  </div>
                )}
              </Fact>
              <Fact label="Created">
                {formatColomboInstant(lead.createdAt)}
                <span className="block text-xs text-muted-foreground">by {lead.createdByName ?? 'unknown staff'}</span>
              </Fact>
            </dl>
            {lead.notes ? (
              <div className="rounded-xl bg-background p-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground">{lead.notes}</div>
            ) : null}
          </section>

          <section aria-labelledby="lead-quotations" className="space-y-3">
            <PanelHeading id="lead-quotations">Quotations and orders</PanelHeading>
            <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
              {view.quotations.length === 0 ? (
                <p className="p-3 text-sm text-muted-foreground">
                  {canQuote ? 'No quotation yet. Start one when the lead is ready for a price.' : 'No quotations for this lead.'}
                </p>
              ) : (
                <Table data-ui="lead-quotations-table">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Quotation</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead className="hidden sm:table-cell">Valid until</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {view.quotations.map((q) => (
                      <TableRow key={q.id}>
                        <TableCell className="text-xs">
                          <Link href={`/sales/quotations/${q.id}`} className="font-medium text-foreground hover:underline">
                            {quotationNumber(q.id)}
                          </Link>
                          {q.discountBps ? <p className="text-muted-foreground">{formatBps(q.discountBps)} discount</p> : null}
                        </TableCell>
                        <TableCell>
                          <QuotationStatusBadge status={q.status} />
                        </TableCell>
                        <TableCell className="text-right text-xs whitespace-nowrap tabular-nums">{formatMoney(q.total, q.currency)}</TableCell>
                        <TableCell className="hidden text-xs tabular-nums sm:table-cell">{formatCalendarDate(q.validUntil)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              {view.orders.length > 0 && (
                <ul className="mt-2 space-y-1 border-t border-border/60 px-2 pt-2 text-xs">
                  {view.orders.map((o) => (
                    <li key={o.id} className="flex flex-wrap items-center justify-between gap-2">
                      <Link href={`/sales/orders/${o.id}`} className="font-medium text-foreground hover:underline">
                        {orderNumber(o.id)}
                      </Link>
                      <OrderStatusBadge status={o.status} />
                      <span className="tabular-nums">{formatMoney(o.total, o.currency)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>

        <section aria-labelledby="lead-timeline" className="h-fit space-y-4 rounded-2xl bg-muted/45 p-4 sm:p-5">
          <PanelHeading id="lead-timeline">Timeline</PanelHeading>
          {canManage && <LeadNoteForm leadId={lead.id} />}
          <ol className="space-y-4" data-ui="lead-timeline">
            {view.events.map((event) => (
              <li key={event.id} className="relative border-l border-border pl-4">
                <span aria-hidden="true" className="absolute -left-[3px] top-1.5 size-1.5 rounded-full bg-brand-ink/70" />
                <p className="text-sm leading-snug break-words whitespace-pre-wrap text-foreground">
                  {event.kind === 'stage_changed' && event.fromStage && event.toStage ? (
                    <span className="text-muted-foreground">
                      {LEAD_STAGE_LABELS[event.fromStage]} → {LEAD_STAGE_LABELS[event.toStage]}.{' '}
                    </span>
                  ) : null}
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
