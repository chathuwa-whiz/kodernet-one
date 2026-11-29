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
import { PanelHeading, Fact } from '@/components/sales/sales-ui';
import { centsToDecimal, decimalToCents } from '@/lib/money';
import { formatCalendarDate, formatColomboInstant, formatMoney } from '@/lib/format';
import {
  CLAIM_METHOD_LABELS,
  claimNumber,
  invoiceNumber,
  type InvoiceDetailView,
} from '@/modules/finance/receivables-types';
import { LINE_KIND_LABELS, orderNumber, type LineKind } from '@/modules/sales/types';
import {
  RecordClaimDialog,
  RejectClaimDialog,
  ReverseClaimDialog,
  VerifyClaimDialog,
  VoidInvoiceDialog,
  WithdrawClaimDialog,
} from './receivables-forms';
import { ClaimStatusBadge, PaymentStateBadge } from './receivables-ui';

export function InvoiceDetailPage({ view }: { view: InvoiceDetailView }) {
  const { invoice: i, lines, claims } = view;
  const can = (permission: string) => view.actorPermissions.includes(permission);
  const live = i.status === 'issued';
  const claimable = decimalToCents(i.total) - decimalToCents(i.verified) - decimalToCents(i.pending);
  const back = can('finance.read')
    ? { href: '/finance/receivables', label: 'Receivables' }
    : { href: `/sales/orders/${i.orderId}`, label: orderNumber(i.orderId) };

  const amounts = [
    { key: 'invoiced', label: 'Invoiced', value: i.total, note: 'Before tax' },
    { key: 'claimed', label: 'Claimed, awaiting verification', value: i.pending, note: 'Reported, not yet money' },
    { key: 'verified', label: 'Verified collections', value: i.verified, note: 'Matched to a bank credit' },
    { key: 'balance', label: 'Balance due', value: i.balance, note: i.state === 'overdue' ? `Overdue since ${formatCalendarDate(i.dueDate)}` : `Due ${formatCalendarDate(i.dueDate)}` },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <Link href={back.href} className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-3.5" />
        {back.label}
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <p className="text-xs text-muted-foreground">Invoice</p>
          <h1 className="text-2xl font-medium tracking-tight text-foreground">{invoiceNumber(i.id)}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <PaymentStateBadge state={i.state} />
            <span>
              For{' '}
              <Link href={`/sales/orders/${i.orderId}`} className="text-foreground hover:underline">
                {orderNumber(i.orderId)}
              </Link>
            </span>
            <span>
              Issued {formatCalendarDate(i.issueDate)} · due {formatCalendarDate(i.dueDate)}
            </span>
          </div>
        </div>
        {live && (
          <div className="flex flex-wrap items-center gap-2">
            {can('sales.manage') && claimable > BigInt(0) && (
              <RecordClaimDialog invoiceId={i.id} currency={i.currency} today={view.today} remaining={centsToDecimal(claimable)} />
            )}
            {can('finance.manage') && <VoidInvoiceDialog invoiceId={i.id} version={i.version} />}
          </div>
        )}
      </header>

      {i.status === 'void' && (
        <p className="rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive" role="status">
          Voided by {i.voidedByName ?? 'unknown staff'} on {formatColomboInstant(i.voidedAt)}: {i.voidReason}
        </p>
      )}

      <section aria-label="Invoice amounts" data-ui="invoice-amounts" className="grid grid-cols-1 divide-y divide-border/60 rounded-2xl bg-muted/35 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        {amounts.map((amount) => (
          <div key={amount.key} className="flex flex-col gap-1 px-4 py-3 sm:[&:nth-child(n+3)]:border-t sm:[&:nth-child(n+3)]:border-border/60 lg:[&:nth-child(n+3)]:border-t-0">
            <span className="text-xs text-muted-foreground">{amount.label}</span>
            <span className="text-base font-medium tabular-nums text-foreground" data-amount={amount.key}>
              {formatMoney(amount.value, i.currency)}
            </span>
            <span className="text-xs text-muted-foreground">{amount.note}</span>
          </div>
        ))}
      </section>

      <p className="max-w-3xl text-xs leading-relaxed text-muted-foreground">
        This invoice was copied from {orderNumber(i.orderId)} and cannot be edited; void it to correct a mistake. A payment claim is what the customer says they
        paid. Only a claim that finance matches to a credit on an imported bank statement counts as collected.
      </p>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section aria-labelledby="invoice-items" className="space-y-3">
          <PanelHeading id="invoice-items">Invoice lines</PanelHeading>
          <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
            <Table data-ui="invoice-lines">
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
                      <p className="text-muted-foreground">{LINE_KIND_LABELS[line.kind as LineKind] ?? line.kind}{line.sku ? ` · ${line.sku}` : ''}</p>
                    </TableCell>
                    <TableCell className="text-right align-top text-xs tabular-nums">{line.quantity}</TableCell>
                    <TableCell className="hidden text-right align-top text-xs whitespace-nowrap tabular-nums sm:table-cell">{formatMoney(line.unitPrice, i.currency)}</TableCell>
                    <TableCell className="hidden text-right align-top text-xs whitespace-nowrap tabular-nums md:table-cell">
                      {line.discount === '0.00' ? '—' : `−${formatMoney(line.discount, i.currency)}`}
                    </TableCell>
                    <TableCell className="text-right align-top text-xs whitespace-nowrap tabular-nums">{formatMoney(line.lineTotal, i.currency)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <dl className="ml-auto mt-3 w-full max-w-xs space-y-1.5 border-t border-border/60 px-2 pt-3 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums">{formatMoney(i.subtotal, i.currency)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Discount</dt>
                <dd className="tabular-nums">−{formatMoney(i.discountTotal, i.currency)}</dd>
              </div>
              <div className="flex justify-between gap-4 border-t border-border/60 pt-1.5 text-base font-medium">
                <dt>Total</dt>
                <dd className="tabular-nums">{formatMoney(i.total, i.currency)}</dd>
              </div>
              <p className="text-xs text-muted-foreground">Before tax.</p>
            </dl>
          </div>
        </section>

        <section aria-labelledby="invoice-customer" className="h-fit space-y-4 rounded-2xl bg-muted/45 p-4 sm:p-5">
          <PanelHeading id="invoice-customer">Customer and terms</PanelHeading>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-1">
            <Fact label="Business">{i.businessName}</Fact>
            <Fact label="Contact">{i.contactName}</Fact>
            {i.phone ? <Fact label="Phone">{i.phone}</Fact> : null}
            {i.email ? <Fact label="Email">{i.email}</Fact> : null}
            <Fact label="Issued">
              {formatColomboInstant(i.createdAt)}
              <span className="block text-xs text-muted-foreground">by {i.issuedByName ?? 'unknown staff'}</span>
            </Fact>
          </dl>
          {i.terms ? <div className="rounded-xl bg-background p-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground">{i.terms}</div> : null}
          {i.notes ? (
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Invoice note</p>
              <div className="rounded-xl bg-background p-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground">{i.notes}</div>
            </div>
          ) : null}
        </section>
      </div>

      <section aria-labelledby="invoice-claims" className="space-y-3" data-ui="invoice-claims">
        <PanelHeading id="invoice-claims" aside={<span className="text-xs text-muted-foreground tabular-nums">{claims.length}</span>}>
          Payment claims
        </PanelHeading>
        <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
          {claims.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Claim</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden md:table-cell">Evidence</TableHead>
                  <TableHead className="text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {claims.map((claim) => {
                  const ownClaim = claim.claimedById === view.actorId;
                  return (
                    <TableRow key={claim.id} data-claim={claim.id}>
                      <TableCell className="align-top text-xs whitespace-normal">
                        <p className="font-medium text-foreground">{claimNumber(claim.id)}</p>
                        <p className="text-muted-foreground">
                          {CLAIM_METHOD_LABELS[claim.method]} · paid {formatCalendarDate(claim.paidOn)}
                        </p>
                        <p className="text-muted-foreground">
                          Recorded by {claim.claimedByName ?? 'unknown'} · {formatColomboInstant(claim.createdAt)}
                        </p>
                        {claim.payerReference ? <p className="text-muted-foreground">Ref {claim.payerReference}</p> : null}
                        {claim.note ? <p className="text-muted-foreground">{claim.note}</p> : null}
                      </TableCell>
                      <TableCell className="text-right align-top text-xs whitespace-nowrap tabular-nums">{formatMoney(claim.amount, i.currency)}</TableCell>
                      <TableCell className="align-top">
                        <ClaimStatusBadge status={claim.status} />
                      </TableCell>
                      <TableCell className="hidden align-top text-xs whitespace-normal md:table-cell">
                        {claim.allocation ? (
                          <>
                            <p className="text-foreground">{claim.allocation.description}</p>
                            <p className="text-muted-foreground">
                              {claim.allocation.accountCode} · {formatCalendarDate(claim.allocation.bookingDate)}
                              {claim.allocation.reference ? ` · ${claim.allocation.reference}` : ''}
                            </p>
                          </>
                        ) : null}
                        {claim.decisionNote ? (
                          <p className="text-muted-foreground">
                            {claim.decidedByName ?? 'Unknown'}: {claim.decisionNote}
                          </p>
                        ) : (
                          !claim.allocation && <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="align-top">
                        <div className="flex flex-wrap justify-end gap-1">
                          {live && claim.status === 'submitted' && can('finance.review') && (
                            <VerifyClaimDialog claim={claim} candidates={view.candidates} currency={i.currency} ownClaim={ownClaim} />
                          )}
                          {live && claim.status === 'submitted' && can('finance.review') && <RejectClaimDialog claim={claim} />}
                          {live && claim.status === 'submitted' && ownClaim && can('sales.manage') && <WithdrawClaimDialog claim={claim} />}
                          {live && claim.status === 'verified' && can('finance.review') && <ReverseClaimDialog claim={claim} />}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : (
            <p className="p-3 text-sm text-muted-foreground">
              No payments have been claimed. {live && can('sales.manage') ? 'Use “Record payment claim” when the customer reports a payment.' : ''}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
