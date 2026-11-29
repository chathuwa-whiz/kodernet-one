import Link from 'next/link';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, FilePlus2, FileText, ListChecks, ReceiptText } from 'lucide-react';
import { cn } from 'cn';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  FINANCE_ACCOUNT_KIND_LABELS,
  REVIEW_STATUS_LABELS,
  type FinanceWorkspaceView,
  type ReviewStatus,
} from '@/modules/finance/types';
import {
  AccountStatusButton,
  AddAccountDialog,
  RecordStatementForm,
  ReviewTransactionButton,
} from './finance-forms';
import { formatCalendarDate, formatColomboInstant, formatMoney } from './format';

function financeHref(params: { status?: string; account?: number | null; page?: number }) {
  const query = new URLSearchParams();
  if (params.status && params.status !== 'all') query.set('status', params.status);
  if (params.account) query.set('account', String(params.account));
  if (params.page && params.page > 1) query.set('page', String(params.page));
  const text = query.toString();
  return text ? `/finance?${text}` : '/finance';
}

function StatusBadge({ status }: { status: ReviewStatus }) {
  return (
    <Badge
      variant={status === 'exception' ? 'destructive' : status === 'reviewed' ? 'secondary' : 'outline'}
    >
      {REVIEW_STATUS_LABELS[status]}
    </Badge>
  );
}

function Tile({
  label,
  icon: Icon,
  children,
  footnote,
  href,
}: {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  footnote: string;
  href?: string;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{label}</span>
        <Icon className="size-4 text-muted-foreground" />
      </div>
      <div className="mt-2 space-y-0.5 text-foreground">{children}</div>
      <p className="mt-1 text-xs text-muted-foreground">{footnote}</p>
    </>
  );
  return href ? (
    <Link href={href} className="block rounded-2xl bg-muted/45 p-4 transition-colors hover:bg-muted/70">
      {body}
    </Link>
  ) : (
    <div className="rounded-2xl bg-muted/45 p-4">{body}</div>
  );
}

export function FinanceWorkspace({
  view,
  initialSubmissionId,
}: {
  view: FinanceWorkspaceView;
  initialSubmissionId?: string;
}) {
  const can = (permission: string) => view.actorPermissions.includes(permission);
  const canManage = can('finance.manage');
  const canImport = can('finance.import');
  const canReview = can('finance.review');
  const { filter } = view;
  const activeAccounts = view.accounts.filter((a) => a.active);
  const filterTabs: { key: ReviewStatus | 'all'; label: string; count?: number }[] = [
    { key: 'all', label: 'All' },
    { key: 'pending', label: 'Pending review', count: view.statusCounts.pending },
    { key: 'exception', label: 'Exceptions', count: view.statusCounts.exception },
    { key: 'reviewed', label: 'Reviewed', count: view.statusCounts.reviewed },
  ];

  return (
    <div className="space-y-6">
      <h1 className="sr-only">Finance Management</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/finance/receivables"
            className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/70"
          >
            <FileText className="size-3.5" />
            Receivables: invoices and payment claims
          </Link>
          <Link
            href="/finance/expenses"
            className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/70"
          >
            <ReceiptText className="size-3.5" />
            Expenses: bills and outgoing payments
          </Link>
        </div>
        {canManage && <AddAccountDialog />}
      </div>

      <section aria-label="Observed funds summary" data-ui="finance-summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Observed money in" icon={ArrowDownLeft} footnote="Statement credits, all accounts">
          {view.totals.length ? (
            view.totals.map((t) => (
              <p key={t.currency} className="text-lg font-medium tabular-nums">
                {formatMoney(t.creditTotal, t.currency)}
              </p>
            ))
          ) : (
            <p className="text-lg font-medium text-muted-foreground">None recorded</p>
          )}
        </Tile>
        <Tile label="Observed money out" icon={ArrowUpRight} footnote="Statement debits, all accounts">
          {view.totals.length ? (
            view.totals.map((t) => (
              <p key={t.currency} className="text-lg font-medium tabular-nums">
                {formatMoney(t.debitTotal, t.currency)}
              </p>
            ))
          ) : (
            <p className="text-lg font-medium text-muted-foreground">None recorded</p>
          )}
        </Tile>
        <Tile
          label="Pending review"
          icon={ListChecks}
          footnote="Statement rows not yet reviewed"
          href={financeHref({ status: 'pending', account: filter.accountId })}
        >
          <p className="text-2xl font-medium tabular-nums">{view.statusCounts.pending}</p>
        </Tile>
        <Tile
          label="Exception queue"
          icon={AlertTriangle}
          footnote="Possible duplicates and flagged rows"
          href={financeHref({ status: 'exception', account: filter.accountId })}
        >
          <p className="text-2xl font-medium tabular-nums">{view.statusCounts.exception}</p>
        </Tile>
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <section aria-labelledby="finance-accounts" className="min-w-0 space-y-3 rounded-2xl bg-muted/35 p-3 sm:p-4">
          <h2 id="finance-accounts" className="px-1 text-sm font-medium text-foreground">
            Source accounts
          </h2>
          {view.accounts.length === 0 ? (
            <p className="px-1 pb-2 text-sm text-muted-foreground">
              No source accounts yet.{' '}
              {canManage ? 'Add the first bank or gateway account to start recording statements.' : 'Ask a finance manager to add one.'}
            </p>
          ) : (
            <Table data-ui="finance-accounts-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Account</TableHead>
                  <TableHead className="hidden md:table-cell">Type</TableHead>
                  <TableHead className="text-right">Money in</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Money out</TableHead>
                  <TableHead className="hidden text-right lg:table-cell">Rows</TableHead>
                  <TableHead className="hidden lg:table-cell">Last statement</TableHead>
                  {canManage && <TableHead className="text-right">Status</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.accounts.map((account) => (
                  <TableRow key={account.id}>
                    <TableCell>
                      <Link
                        href={financeHref({ status: filter.status, account: account.id })}
                        className="font-medium text-foreground hover:underline"
                      >
                        {account.code}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {account.name}
                        {account.accountMask ? ` · ••${account.accountMask}` : ''}
                        {account.active ? '' : ' · inactive'}
                      </p>
                    </TableCell>
                    <TableCell className="hidden text-xs text-muted-foreground md:table-cell">
                      {FINANCE_ACCOUNT_KIND_LABELS[account.kind]}
                      {account.institution ? ` · ${account.institution}` : ''}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {formatMoney(account.creditTotal, account.currency)}
                    </TableCell>
                    <TableCell className="hidden text-right text-xs tabular-nums sm:table-cell">
                      {formatMoney(account.debitTotal, account.currency)}
                    </TableCell>
                    <TableCell className="hidden text-right text-xs tabular-nums lg:table-cell">
                      {account.transactionCount}
                      {account.exceptionCount ? (
                        <span className="text-destructive"> · {account.exceptionCount} exc.</span>
                      ) : null}
                    </TableCell>
                    <TableCell className="hidden text-xs text-muted-foreground lg:table-cell">
                      {account.lastImportAt ? formatColomboInstant(account.lastImportAt) : 'Never'}
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right">
                        <AccountStatusButton accountId={account.id} code={account.code} active={account.active} />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>

        <aside aria-labelledby="finance-entry" className="min-w-0 space-y-3 rounded-2xl bg-muted/45 p-4">
          <h2 id="finance-entry" className="flex items-center gap-1.5 text-sm font-medium text-foreground">
            <FilePlus2 className="size-4 text-muted-foreground" />
            Add statement
          </h2>
          {canImport ? (
            <RecordStatementForm
              accounts={activeAccounts.map(({ id, code, name, currency }) => ({ id, code, name, currency }))}
              today={view.today}
              initialSubmissionId={initialSubmissionId}
            />
          ) : (
            <p className="text-xs text-muted-foreground">
              Recording statements requires the finance.import permission.
            </p>
          )}
        </aside>
      </div>

      <section aria-labelledby="finance-transactions" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="finance-transactions" className="text-sm font-medium text-foreground">
            Statement transactions
            {filter.accountId ? (
              <span className="font-normal text-muted-foreground">
                {' '}
                · {view.accounts.find((a) => a.id === filter.accountId)?.code ?? 'account'}{' '}
                <Link href={financeHref({ status: filter.status })} className="underline">
                  clear
                </Link>
              </span>
            ) : null}
          </h2>
          <nav aria-label="Review status filter" className="flex flex-wrap gap-1 rounded-full bg-muted p-1">
            {filterTabs.map((tab) => (
              <Link
                key={tab.key}
                href={financeHref({ status: tab.key, account: filter.accountId })}
                aria-current={filter.status === tab.key ? 'page' : undefined}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                  filter.status === tab.key
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {tab.label}
                {tab.count !== undefined && <span className="ml-1 tabular-nums">{tab.count}</span>}
              </Link>
            ))}
          </nav>
        </div>

        <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
          {view.transactions.length === 0 ? (
            <p className="p-3 text-sm text-muted-foreground">No statement transactions match this view.</p>
          ) : (
            <Table data-ui="finance-transactions-table">
              <TableHeader>
                <TableRow>
                  <TableHead className="hidden sm:table-cell">Date</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Balance</TableHead>
                  <TableHead className="hidden sm:table-cell">Status</TableHead>
                  {canReview && <TableHead className="text-right">Action</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.transactions.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="hidden align-top text-xs whitespace-nowrap tabular-nums sm:table-cell">
                      {formatCalendarDate(t.bookingDate)}
                      <p className="text-muted-foreground">{t.accountCode}</p>
                    </TableCell>
                    <TableCell className="max-w-[22rem] align-top text-xs">
                      <p className="text-muted-foreground tabular-nums sm:hidden">
                        {formatCalendarDate(t.bookingDate)} · {t.accountCode}
                      </p>
                      <p className="break-words whitespace-normal text-foreground">{t.description}</p>
                      <p className="text-muted-foreground">
                        {t.reference ? `Ref ${t.reference} · ` : 'No bank reference · '}
                        statement #{t.importId}, entry {t.sourceLine}
                      </p>
                      {t.reviewStatus === 'exception' && t.exceptionReason && (
                        <p className="mt-1 whitespace-normal text-destructive">{t.exceptionReason}</p>
                      )}
                      {t.reviewStatus !== 'exception' && t.lastReviewNote && (
                        <p className="mt-1 whitespace-normal text-muted-foreground">
                          {t.lastReviewNote} — {t.lastReviewedByName ?? 'staff'}, {formatColomboInstant(t.lastReviewedAt)}
                        </p>
                      )}
                    </TableCell>
                    <TableCell
                      className={cn(
                        'text-right align-top text-xs whitespace-nowrap tabular-nums',
                        t.direction === 'credit' ? 'text-brand-ink' : 'text-foreground',
                      )}
                    >
                      {t.direction === 'debit' ? '−' : '+'}
                      {formatMoney(t.amount, t.currency)}
                      <div className="mt-1 sm:hidden">
                        <StatusBadge status={t.reviewStatus} />
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-right align-top text-xs whitespace-nowrap text-muted-foreground tabular-nums md:table-cell">
                      {t.balanceAfter ? formatMoney(t.balanceAfter, t.currency) : '—'}
                    </TableCell>
                    <TableCell className="hidden align-top sm:table-cell">
                      <StatusBadge status={t.reviewStatus} />
                    </TableCell>
                    {canReview && (
                      <TableCell className="text-right align-top">
                        <ReviewTransactionButton transaction={t} />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <div className="flex items-center justify-between gap-3 px-2 pt-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {filter.matching} matching · page {filter.page} of {filter.pageCount}
            </span>
            <span className="flex gap-3">
              {filter.page > 1 && (
                <Link href={financeHref({ status: filter.status, account: filter.accountId, page: filter.page - 1 })} className="hover:text-foreground">
                  Newer
                </Link>
              )}
              {filter.page < filter.pageCount && (
                <Link href={financeHref({ status: filter.status, account: filter.accountId, page: filter.page + 1 })} className="hover:text-foreground">
                  Older
                </Link>
              )}
            </span>
          </div>
        </div>
      </section>

      <section aria-labelledby="finance-imports" className="space-y-3">
        <h2 id="finance-imports" className="text-sm font-medium text-foreground">
          Recent statements
        </h2>
        <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
          {view.imports.length === 0 ? (
            <p className="p-3 text-sm text-muted-foreground">No statements recorded yet.</p>
          ) : (
            <Table data-ui="finance-statements-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Statement</TableHead>
                  <TableHead className="hidden md:table-cell">Period</TableHead>
                  <TableHead className="text-right">Entries</TableHead>
                  <TableHead className="hidden text-right lg:table-cell">Totals (in / out)</TableHead>
                  <TableHead className="hidden sm:table-cell">Recorded</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.imports.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="text-xs">
                      <p className="font-medium text-foreground">
                        #{i.id} {i.fileName}
                      </p>
                      <p className="text-muted-foreground">
                        {i.accountCode} · {i.format === 'manual-form-v1' ? 'Manual form' : i.format}
                      </p>
                    </TableCell>
                    <TableCell className="hidden text-xs tabular-nums md:table-cell">
                      {formatCalendarDate(i.periodStart)} – {formatCalendarDate(i.periodEnd)}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {i.importedCount} new
                      <p className="text-muted-foreground">
                        {i.duplicateCount} dup · {i.flaggedCount} flagged
                      </p>
                    </TableCell>
                    <TableCell className="hidden text-right text-xs tabular-nums lg:table-cell">
                      {formatMoney(i.creditTotal, i.currency)}
                      <p className="text-muted-foreground">{formatMoney(i.debitTotal, i.currency)}</p>
                    </TableCell>
                    <TableCell className="hidden text-xs text-muted-foreground sm:table-cell">
                      {formatColomboInstant(i.createdAt)}
                      <p>{i.importedByName ?? 'Unknown staff'}</p>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </section>
    </div>
  );
}
