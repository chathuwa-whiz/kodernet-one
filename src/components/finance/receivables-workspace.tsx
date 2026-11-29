import Link from 'next/link';
import { cn } from 'cn';
import { ArrowLeft, BadgeCheck, CalendarX2, FileText, Landmark } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  CLAIM_METHOD_LABELS,
  PAYMENT_STATES,
  PAYMENT_STATE_LABELS,
  claimNumber,
  invoiceNumber,
  type PaymentState,
  type ReceivablesWorkspaceView,
} from '@/modules/finance/receivables-types';
import { formatCalendarDate, formatColomboInstant, formatMoney } from '@/lib/format';
import { PaymentStateBadge } from './receivables-ui';

function href(params: { state?: string; page?: number }) {
  const query = new URLSearchParams();
  if (params.state && params.state !== 'all') query.set('state', params.state);
  if (params.page && params.page > 1) query.set('page', String(params.page));
  const text = query.toString();
  return text ? `/finance/receivables?${text}` : '/finance/receivables';
}

function MoneyStack({ items, pick, empty = '—' }: { items: ReceivablesWorkspaceView['totals']; pick: 'outstanding' | 'overdue' | 'pendingClaims' | 'verified'; empty?: string }) {
  const visible = items.filter((row) => row[pick] !== '0.00');
  if (!visible.length) return <span className="text-muted-foreground">{empty}</span>;
  return (
    <>
      {visible.map((row) => (
        <span key={row.currency} className="block tabular-nums">
          {formatMoney(row[pick], row.currency)}
        </span>
      ))}
    </>
  );
}

export function ReceivablesWorkspace({ view }: { view: ReceivablesWorkspaceView }) {
  const canReview = view.actorPermissions.includes('finance.review');
  const total = Object.values(view.stateCounts).reduce((a, b) => a + b, 0);
  const tiles = [
    {
      key: 'outstanding',
      icon: FileText,
      label: 'Outstanding',
      value: <MoneyStack items={view.totals} pick="outstanding" empty="Nothing due" />,
      note: 'Invoiced less verified collections',
      to: href({}),
    },
    {
      key: 'overdue',
      icon: CalendarX2,
      label: 'Overdue',
      value: <MoneyStack items={view.totals} pick="overdue" empty="None" />,
      note: 'Past the due date and not fully collected',
      to: href({ state: 'overdue' }),
    },
    {
      key: 'claimed',
      icon: BadgeCheck,
      label: 'Claimed, not verified',
      value: <MoneyStack items={view.totals} pick="pendingClaims" empty="None" />,
      note: 'What staff report; not yet money',
      to: '#claims-queue',
    },
    {
      key: 'verified',
      icon: Landmark,
      label: 'Verified collections',
      value: <MoneyStack items={view.totals} pick="verified" empty="None yet" />,
      note: 'Matched to imported bank credits',
      to: href({ state: 'paid' }),
    },
  ];
  const tabs: { key: PaymentState | 'all'; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: total },
    ...PAYMENT_STATES.map((state) => ({ key: state, label: PAYMENT_STATE_LABELS[state], count: view.stateCounts[state] })),
  ];
  const { filter } = view;

  return (
    <div className="space-y-6 sm:space-y-8">
      <h1 className="sr-only">Receivables</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/finance" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
          <ArrowLeft className="size-3.5" />
          Observed funds
        </Link>
        <p className="max-w-xl text-xs leading-relaxed text-muted-foreground">
          Invoices are raised from confirmed Sales orders. A payment claim is not money: only claims matched to an imported bank credit reduce the balance.
        </p>
      </div>

      <section aria-label="Receivables summary" data-ui="receivables-summary" className="grid grid-cols-1 divide-y divide-border/60 rounded-2xl bg-muted/35 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        {tiles.map(({ key, icon: Icon, label, value, note, to }) => (
          <Link key={key} href={to} className="flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-muted/60 sm:[&:nth-child(n+3)]:border-t sm:[&:nth-child(n+3)]:border-border/60 lg:[&:nth-child(n+3)]:border-t-0">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Icon className="size-3.5" />
              {label}
            </span>
            <span className="text-base font-medium text-foreground">{value}</span>
            <span className="text-xs text-muted-foreground">{note}</span>
          </Link>
        ))}
      </section>

      <section id="claims-queue" aria-labelledby="claims-heading" className="scroll-mt-20 space-y-3" data-ui="claims-queue">
        <div className="flex items-baseline justify-between gap-2 px-1">
          <h2 id="claims-heading" className="text-sm font-medium text-foreground">
            Claims awaiting verification
          </h2>
          <span className="text-xs text-muted-foreground tabular-nums">{view.queue.length}</span>
        </div>
        <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
          {view.queue.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Claim</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="hidden sm:table-cell">Paid</TableHead>
                  <TableHead className="hidden md:table-cell">Recorded by</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.queue.map((claim) => (
                  <TableRow key={claim.id}>
                    <TableCell className="align-top text-xs">
                      <Link href={`/finance/invoices/${claim.invoiceId}`} className="font-medium text-foreground hover:underline">
                        {claimNumber(claim.id)} · {invoiceNumber(claim.invoiceId)}
                      </Link>
                      <p className="text-muted-foreground">{claim.businessName}</p>
                    </TableCell>
                    <TableCell className="text-right align-top text-xs whitespace-nowrap tabular-nums">
                      {formatMoney(claim.amount, claim.currency)}
                    </TableCell>
                    <TableCell className="hidden align-top text-xs sm:table-cell">
                      {CLAIM_METHOD_LABELS[claim.method]}
                      <p className="text-muted-foreground">{formatCalendarDate(claim.paidOn)}</p>
                    </TableCell>
                    <TableCell className="hidden align-top text-xs text-muted-foreground md:table-cell">
                      {claim.claimedByName ?? 'Unknown'}
                      <p>{formatColomboInstant(claim.createdAt)}</p>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="p-3 text-sm text-muted-foreground">No claims are waiting. {canReview ? 'Claims recorded by sales staff appear here for verification.' : ''}</p>
          )}
        </div>
      </section>

      <section aria-labelledby="invoices-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="invoices-heading" className="sr-only">
            Invoices
          </h2>
          <nav aria-label="Invoice state" className="flex flex-wrap gap-1 rounded-full bg-muted p-1">
            {tabs.map((tab) => (
              <Link
                key={tab.key}
                href={href({ state: tab.key })}
                aria-current={filter.state === tab.key ? 'page' : undefined}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                  filter.state === tab.key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {tab.label}
                <span className="ml-1 tabular-nums">{tab.count}</span>
              </Link>
            ))}
          </nav>
        </div>
        <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
          {view.invoices.length ? (
            <Table data-ui="invoices-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Total</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Verified</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                  <TableHead className="hidden sm:table-cell">Due</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.invoices.map((invoice) => (
                  <TableRow key={invoice.id}>
                    <TableCell className="align-top text-xs">
                      <Link href={`/finance/invoices/${invoice.id}`} className="font-medium text-foreground hover:underline">
                        {invoiceNumber(invoice.id)}
                      </Link>
                      <p className="text-muted-foreground">{invoice.businessName}</p>
                    </TableCell>
                    <TableCell className="align-top">
                      <PaymentStateBadge state={invoice.state} />
                    </TableCell>
                    <TableCell className="hidden text-right align-top text-xs whitespace-nowrap tabular-nums sm:table-cell">
                      {formatMoney(invoice.total, invoice.currency)}
                    </TableCell>
                    <TableCell className="hidden text-right align-top text-xs whitespace-nowrap tabular-nums md:table-cell">
                      {formatMoney(invoice.verified, invoice.currency)}
                      {invoice.pending !== '0.00' && (
                        <p className="text-muted-foreground">+{formatMoney(invoice.pending, invoice.currency)} claimed</p>
                      )}
                    </TableCell>
                    <TableCell className="text-right align-top text-xs whitespace-nowrap tabular-nums">
                      {invoice.state === 'void' ? '—' : formatMoney(invoice.balance, invoice.currency)}
                    </TableCell>
                    <TableCell className={cn('hidden align-top text-xs whitespace-nowrap sm:table-cell', invoice.state === 'overdue' && 'font-medium text-destructive')}>
                      {formatCalendarDate(invoice.dueDate)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="p-3 text-sm text-muted-foreground">
              {total === 0 ? 'No invoices yet. Issue one from a confirmed order in Sales.' : 'No invoices in this state.'}
            </p>
          )}
          <div className="flex items-center justify-between gap-3 px-2 pt-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {filter.matching} matching · page {filter.page} of {filter.pageCount}
            </span>
            <span className="flex gap-3">
              {filter.page > 1 && (
                <Link href={href({ state: filter.state, page: filter.page - 1 })} className="hover:text-foreground">
                  Newer
                </Link>
              )}
              {filter.page < filter.pageCount && (
                <Link href={href({ state: filter.state, page: filter.page + 1 })} className="hover:text-foreground">
                  Older
                </Link>
              )}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
