import Link from 'next/link';
import { AlertCircle, CalendarClock, FileCheck2, PackageCheck } from 'lucide-react';
import { cn } from 'cn';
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
  LEAD_STAGES,
  LEAD_STAGE_LABELS,
  QUOTATION_STATUSES,
  QUOTATION_STATUS_LABELS,
  leadNumber,
  orderNumber,
  quotationNumber,
  type LeadStage,
  type QuotationStatus,
  type SalesView,
  type SalesWorkspaceView,
} from '@/modules/sales/types';
import { formatCalendarDate, formatColomboInstant, formatMoney } from '@/lib/format';
import { AddLeadDialog } from './sales-forms';
import { MoneyLines, OrderStatusBadge, QuotationStatusBadge, StageBadge } from './sales-ui';

function salesHref(params: { view?: SalesView; stage?: string; status?: string; page?: number }) {
  const query = new URLSearchParams();
  if (params.view && params.view !== 'leads') query.set('view', params.view);
  if (params.stage && params.stage !== 'open') query.set('stage', params.stage);
  if (params.status && params.status !== 'all') query.set('status', params.status);
  if (params.page && params.page > 1) query.set('page', String(params.page));
  const text = query.toString();
  return text ? `/sales?${text}` : '/sales';
}

function Pagination({ view }: { view: SalesWorkspaceView }) {
  const common = { view: view.view, stage: view.stage, status: view.quotationStatus };
  return (
    <div className="flex items-center justify-between gap-3 px-2 pt-2 text-xs text-muted-foreground">
      <span className="tabular-nums">
        {view.matching} matching · page {view.page} of {view.pageCount}
      </span>
      <span className="flex gap-3">
        {view.page > 1 && (
          <Link href={salesHref({ ...common, page: view.page - 1 })} className="hover:text-foreground">
            Newer
          </Link>
        )}
        {view.page < view.pageCount && (
          <Link href={salesHref({ ...common, page: view.page + 1 })} className="hover:text-foreground">
            Older
          </Link>
        )}
      </span>
    </div>
  );
}

/** The pipeline as one strip: each stage links to its leads and its bar shows its share of all leads. */
function PipelineStrip({ view }: { view: SalesWorkspaceView }) {
  const total = Math.max(1, LEAD_STAGES.reduce((sum, stage) => sum + view.stageCounts[stage], 0));
  return (
    <nav aria-label="Pipeline stages" data-ui="sales-pipeline" className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-border/60 sm:grid-cols-3 lg:grid-cols-6">
      {LEAD_STAGES.map((stage) => {
        const active = view.view === 'leads' && view.stage === stage;
        const share = Math.round((view.stageCounts[stage] / total) * 100);
        return (
          <Link
            key={stage}
            href={salesHref({ view: 'leads', stage })}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'group relative flex flex-col gap-1 bg-muted/45 px-4 pb-4 pt-3 transition-colors hover:bg-muted/80',
              active && 'bg-background hover:bg-background',
            )}
          >
            <span className="text-xs text-muted-foreground">{LEAD_STAGE_LABELS[stage]}</span>
            <span className="text-2xl font-medium tabular-nums text-foreground">{view.stageCounts[stage]}</span>
            <span className="min-h-8 text-xs leading-4 text-muted-foreground">
              <MoneyLines items={view.stageEstimates[stage]} empty="No estimate" />
            </span>
            <span
              aria-hidden="true"
              className={cn(
                'absolute inset-x-0 bottom-0 h-0.5 origin-left bg-brand-ink/70 transition-[width]',
                stage === 'lost' && 'bg-muted-foreground/50',
              )}
              style={{ width: `${Math.max(share, view.stageCounts[stage] ? 4 : 0)}%` }}
            />
          </Link>
        );
      })}
    </nav>
  );
}

function AttentionRow({ view }: { view: SalesWorkspaceView }) {
  const items = [
    {
      key: 'follow-ups',
      icon: CalendarClock,
      label: 'Follow-ups due',
      value: <span className="tabular-nums">{view.followUpsDue}</span>,
      note: 'Open leads on or past their follow-up date',
      href: salesHref({ view: 'leads' }),
      urgent: view.followUpsDue > 0,
    },
    {
      key: 'approval',
      icon: AlertCircle,
      label: 'Awaiting approval',
      value: <span className="tabular-nums">{view.quotationCounts.pending_approval}</span>,
      note: 'Quotations with a discount above the threshold',
      href: salesHref({ view: 'quotations', status: 'pending_approval' }),
      urgent: view.quotationCounts.pending_approval > 0,
    },
    {
      key: 'open-quotes',
      icon: FileCheck2,
      label: 'Open quotations',
      value: <MoneyLines items={view.openQuoteValue} empty="None" />,
      note: 'Awaiting approval or issued; not yet accepted',
      href: salesHref({ view: 'quotations', status: 'sent' }),
      urgent: false,
    },
    {
      key: 'orders',
      icon: PackageCheck,
      label: 'Confirmed orders',
      value: <MoneyLines items={view.confirmedOrderValue} empty="None" />,
      note: 'Agreed order value, before invoicing and payment',
      href: salesHref({ view: 'orders' }),
      urgent: false,
    },
  ];
  return (
    <section aria-label="Needs attention" data-ui="sales-attention" className="grid grid-cols-1 divide-y divide-border/60 rounded-2xl bg-muted/35 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
      {items.map(({ key, icon: Icon, label, value, note, href, urgent }) => (
        <Link key={key} href={href} className="flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-muted/60 sm:[&:nth-child(n+3)]:border-t sm:[&:nth-child(n+3)]:border-border/60 lg:[&:nth-child(n+3)]:border-t-0">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Icon className={cn('size-3.5', urgent && 'text-brand-ink')} />
            {label}
          </span>
          <span className="text-base font-medium text-foreground">{value}</span>
          <span className="text-xs text-muted-foreground">{note}</span>
        </Link>
      ))}
    </section>
  );
}

export function SalesWorkspace({ view }: { view: SalesWorkspaceView }) {
  const canManage = view.actorPermissions.includes('sales.manage');
  const tabs: { key: SalesView; label: string; count: number }[] = [
    { key: 'leads', label: 'Leads', count: Object.values(view.stageCounts).reduce((a, b) => a + b, 0) },
    { key: 'quotations', label: 'Quotations', count: Object.values(view.quotationCounts).reduce((a, b) => a + b, 0) },
    { key: 'orders', label: 'Orders', count: Object.values(view.orderCounts).reduce((a, b) => a + b, 0) },
  ];
  const stageFilters: { key: LeadStage | 'open' | 'all'; label: string }[] = [
    { key: 'open', label: 'Open' },
    { key: 'all', label: 'All' },
  ];
  const statusFilters: (QuotationStatus | 'all')[] = ['all', ...QUOTATION_STATUSES];

  return (
    <div className="space-y-6 sm:space-y-8">
      <h1 className="sr-only">Sales Pipeline</h1>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
          Estimates on leads are not revenue. Quotations and orders are before tax. Invoices and payment claims start from a confirmed order; collections are verified in Finance.
        </p>
        {canManage && <AddLeadDialog owners={view.owners} today={view.today} />}
      </div>

      <PipelineStrip view={view} />
      <AttentionRow view={view} />

      <section aria-labelledby="sales-records" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="sales-records" className="sr-only">
            Sales records
          </h2>
          <nav aria-label="Sales records" className="flex flex-wrap gap-1 rounded-full bg-muted p-1">
            {tabs.map((tab) => (
              <Link
                key={tab.key}
                href={salesHref({ view: tab.key })}
                aria-current={view.view === tab.key ? 'page' : undefined}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                  view.view === tab.key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {tab.label}
                <span className="ml-1 tabular-nums">{tab.count}</span>
              </Link>
            ))}
          </nav>
          {view.view === 'leads' && (
            <nav aria-label="Lead filter" className="flex gap-3 text-xs">
              {stageFilters.map((filter) => (
                <Link
                  key={filter.key}
                  href={salesHref({ view: 'leads', stage: filter.key })}
                  aria-current={view.stage === filter.key ? 'page' : undefined}
                  className={cn('transition-colors', view.stage === filter.key ? 'font-medium text-foreground underline underline-offset-4' : 'text-muted-foreground hover:text-foreground')}
                >
                  {filter.label}
                </Link>
              ))}
            </nav>
          )}
          {view.view === 'quotations' && (
            <nav aria-label="Quotation status filter" className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
              {statusFilters.map((status) => (
                <Link
                  key={status}
                  href={salesHref({ view: 'quotations', status })}
                  aria-current={view.quotationStatus === status ? 'page' : undefined}
                  className={cn('transition-colors', view.quotationStatus === status ? 'font-medium text-foreground underline underline-offset-4' : 'text-muted-foreground hover:text-foreground')}
                >
                  {status === 'all' ? 'All' : QUOTATION_STATUS_LABELS[status]}
                  {status !== 'all' && <span className="ml-1 tabular-nums">{view.quotationCounts[status]}</span>}
                </Link>
              ))}
            </nav>
          )}
        </div>

        <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
          {view.view === 'leads' && <LeadsTable view={view} />}
          {view.view === 'quotations' && <QuotationsTable view={view} />}
          {view.view === 'orders' && <OrdersTable view={view} />}
          <Pagination view={view} />
        </div>
      </section>
    </div>
  );
}

function LeadsTable({ view }: { view: SalesWorkspaceView }) {
  if (!view.leads.length) {
    return (
      <p className="p-3 text-sm text-muted-foreground">
        {view.stage === 'open' || view.stage === 'all' ? 'No leads yet.' : `No ${LEAD_STAGE_LABELS[view.stage as LeadStage].toLowerCase()} leads.`}{' '}
        {view.actorPermissions.includes('sales.manage') ? 'Use “New lead” to record the first prospect.' : ''}
      </p>
    );
  }
  return (
    <Table data-ui="sales-leads-table">
      <TableHeader>
        <TableRow>
          <TableHead>Lead</TableHead>
          <TableHead className="hidden md:table-cell">Contact</TableHead>
          <TableHead>Stage</TableHead>
          <TableHead className="hidden lg:table-cell">Owner</TableHead>
          <TableHead className="hidden text-right sm:table-cell">Estimate</TableHead>
          <TableHead className="hidden sm:table-cell">Follow-up</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {view.leads.map((lead) => (
          <TableRow key={lead.id}>
            <TableCell className="align-top text-xs">
              <Link href={`/sales/leads/${lead.id}`} className="font-medium text-foreground hover:underline">
                {lead.businessName}
              </Link>
              <p className="text-muted-foreground">
                {leadNumber(lead.id)} · {LEAD_SOURCE_LABELS[lead.source]}
              </p>
            </TableCell>
            <TableCell className="hidden align-top text-xs md:table-cell">
              <p className="text-foreground">{lead.contactName}</p>
              <p className="text-muted-foreground">{lead.phone ?? lead.email ?? '—'}</p>
            </TableCell>
            <TableCell className="align-top">
              <StageBadge stage={lead.stage} />
            </TableCell>
            <TableCell className="hidden align-top text-xs text-muted-foreground lg:table-cell">{lead.ownerName ?? 'Unassigned'}</TableCell>
            <TableCell className="hidden text-right align-top text-xs tabular-nums sm:table-cell">
              {lead.estimatedValue ? formatMoney(lead.estimatedValue, lead.currency) : <span className="text-muted-foreground">—</span>}
            </TableCell>
            <TableCell className="hidden align-top text-xs whitespace-nowrap sm:table-cell">
              {lead.nextFollowUpOn ? (
                <span className={cn('tabular-nums', lead.followUpDue ? 'font-medium text-destructive' : 'text-foreground')}>
                  {formatCalendarDate(lead.nextFollowUpOn)}
                  {lead.followUpDue ? ' · due' : ''}
                </span>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function QuotationsTable({ view }: { view: SalesWorkspaceView }) {
  if (!view.quotations.length) {
    return <p className="p-3 text-sm text-muted-foreground">No quotations match this view. Start one from a lead.</p>;
  }
  return (
    <Table data-ui="sales-quotations-table">
      <TableHeader>
        <TableRow>
          <TableHead>Quotation</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="text-right">Total</TableHead>
          <TableHead className="hidden text-right md:table-cell">Discount</TableHead>
          <TableHead className="hidden sm:table-cell">Valid until</TableHead>
          <TableHead className="hidden lg:table-cell">Updated</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {view.quotations.map((q) => (
          <TableRow key={q.id}>
            <TableCell className="align-top text-xs">
              <Link href={`/sales/quotations/${q.id}`} className="font-medium text-foreground hover:underline">
                {quotationNumber(q.id)}
              </Link>
              <p className="text-muted-foreground">{q.businessName}</p>
            </TableCell>
            <TableCell className="align-top">
              <QuotationStatusBadge status={q.status} />
            </TableCell>
            <TableCell className="text-right align-top text-xs whitespace-nowrap tabular-nums">{formatMoney(q.total, q.currency)}</TableCell>
            <TableCell className="hidden text-right align-top text-xs tabular-nums md:table-cell">
              {q.discountBps ? formatBps(q.discountBps) : '—'}
              {q.requiresApproval ? <p className="text-muted-foreground">needs approval</p> : null}
            </TableCell>
            <TableCell className="hidden align-top text-xs tabular-nums sm:table-cell">{formatCalendarDate(q.validUntil)}</TableCell>
            <TableCell className="hidden align-top text-xs text-muted-foreground lg:table-cell">
              {formatColomboInstant(q.updatedAt)}
              <p>{q.createdByName ?? 'Unknown staff'}</p>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function OrdersTable({ view }: { view: SalesWorkspaceView }) {
  if (!view.orders.length) {
    return <p className="p-3 text-sm text-muted-foreground">No orders yet. An order is confirmed from an accepted quotation.</p>;
  }
  return (
    <Table data-ui="sales-orders-table">
      <TableHeader>
        <TableRow>
          <TableHead>Order</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="text-right">Total</TableHead>
          <TableHead className="hidden sm:table-cell">Confirmed</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {view.orders.map((o) => (
          <TableRow key={o.id}>
            <TableCell className="align-top text-xs">
              <Link href={`/sales/orders/${o.id}`} className="font-medium text-foreground hover:underline">
                {orderNumber(o.id)}
              </Link>
              <p className="text-muted-foreground">
                {o.businessName} · from {quotationNumber(o.quotationId)}
              </p>
            </TableCell>
            <TableCell className="align-top">
              <OrderStatusBadge status={o.status} />
            </TableCell>
            <TableCell className="text-right align-top text-xs whitespace-nowrap tabular-nums">{formatMoney(o.total, o.currency)}</TableCell>
            <TableCell className="hidden align-top text-xs text-muted-foreground sm:table-cell">
              {formatColomboInstant(o.createdAt)}
              <p>{o.createdByName ?? 'Unknown staff'}</p>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
