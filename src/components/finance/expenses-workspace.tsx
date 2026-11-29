import Link from 'next/link';
import { cn } from 'cn';
import { ArrowLeft, BadgeCheck, CheckCircle2, Clock } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCalendarDate, formatColomboInstant, formatMoney } from '@/lib/format';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_PAYMENT_STATES,
  EXPENSE_STATE_LABELS,
  expenseNumber,
  type ExpenseCategory,
  type ExpensePaymentState,
  type ExpensesWorkspaceView,
} from '@/modules/finance/expenses-types';
import { SubmitExpenseDialog } from './expenses-forms';
import { ExpenseStateBadge } from './expenses-ui';

function href(params: { state?: string; category?: string; page?: number }) {
  const query = new URLSearchParams();
  if (params.state && params.state !== 'all') query.set('state', params.state);
  if (params.category && params.category !== 'all') query.set('category', params.category);
  if (params.page && params.page > 1) query.set('page', String(params.page));
  const text = query.toString();
  return text ? `/finance/expenses?${text}` : '/finance/expenses';
}

function MoneyStack({
  items,
  pick,
  empty = '—',
}: {
  items: ExpensesWorkspaceView['totals'];
  pick: 'pendingApproval' | 'approvedUnpaid' | 'paid';
  empty?: string;
}) {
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

export function ExpensesWorkspace({ view }: { view: ExpensesWorkspaceView }) {
  const canManage = view.actorPermissions.includes('finance.manage');
  const total = Object.values(view.stateCounts).reduce((a, b) => a + b, 0);
  const tiles = [
    {
      key: 'pending',
      icon: Clock,
      label: 'Awaiting approval',
      value: <MoneyStack items={view.totals} pick="pendingApproval" empty="None" />,
      note: 'Submitted expenses needing independent sign-off',
      to: href({ state: 'submitted' }),
    },
    {
      key: 'unpaid',
      icon: BadgeCheck,
      label: 'Approved, awaiting payment match',
      value: <MoneyStack items={view.totals} pick="approvedUnpaid" empty="None" />,
      note: 'Approved but not yet matched to a bank debit',
      to: href({ state: 'unpaid' }),
    },
    {
      key: 'paid',
      icon: CheckCircle2,
      label: 'Paid & matched',
      value: <MoneyStack items={view.totals} pick="paid" empty="None yet" />,
      note: 'Backed by recorded bank or cash debits',
      to: href({ state: 'paid' }),
    },
  ];
  const tabs: { key: ExpensePaymentState | 'all'; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: total },
    ...EXPENSE_PAYMENT_STATES.map((state) => ({
      key: state,
      label: EXPENSE_STATE_LABELS[state],
      count: view.stateCounts[state],
    })),
  ];
  const { filter } = view;

  return (
    <div className="space-y-6 sm:space-y-8">
      <h1 className="sr-only">Expenses</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/finance"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          Observed funds
        </Link>
        {canManage && <SubmitExpenseDialog today={view.today} />}
      </div>

      <section
        aria-label="Expenses summary"
        data-ui="expenses-summary"
        className="grid grid-cols-1 divide-y divide-border/60 rounded-2xl bg-muted/35 sm:grid-cols-3 sm:divide-x sm:divide-y-0"
      >
        {tiles.map(({ key, icon: Icon, label, value, note, to }) => (
          <Link key={key} href={to} className="flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-muted/60">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Icon className="size-3.5" />
              {label}
            </span>
            <span className="text-base font-medium text-foreground">{value}</span>
            <span className="text-xs text-muted-foreground">{note}</span>
          </Link>
        ))}
      </section>

      <section aria-labelledby="expense-queue-heading" className="space-y-3" data-ui="expense-queue">
        <div className="flex items-baseline justify-between gap-2 px-1">
          <h2 id="expense-queue-heading" className="text-sm font-medium text-foreground">
            Expenses awaiting approval
          </h2>
          <span className="text-xs text-muted-foreground tabular-nums">{view.queue.length}</span>
        </div>
        <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
          {view.queue.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Expense</TableHead>
                  <TableHead className="hidden sm:table-cell">Category</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="hidden md:table-cell">Submitted by</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.queue.map((expense) => (
                  <TableRow key={expense.id}>
                    <TableCell className="align-top text-xs">
                      <Link href={`/finance/expenses/${expense.id}`} className="font-medium text-foreground hover:underline">
                        {expenseNumber(expense.id)} · {expense.vendorName}
                      </Link>
                      <p className="text-muted-foreground">{expense.description}</p>
                    </TableCell>
                    <TableCell className="hidden align-top text-xs text-muted-foreground sm:table-cell">
                      {EXPENSE_CATEGORY_LABELS[expense.category]}
                      <p>{formatCalendarDate(expense.expenseDate)}</p>
                    </TableCell>
                    <TableCell className="text-right align-top text-xs whitespace-nowrap tabular-nums">
                      {formatMoney(expense.amount, expense.currency)}
                    </TableCell>
                    <TableCell className="hidden align-top text-xs text-muted-foreground md:table-cell">
                      {expense.submittedByName ?? 'Unknown'}
                      <p>{formatColomboInstant(expense.createdAt)}</p>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="p-3 text-sm text-muted-foreground">No expenses are waiting for approval.</p>
          )}
        </div>
      </section>

      <section aria-labelledby="expenses-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="expenses-heading" className="sr-only">
            All expenses
          </h2>
          <nav aria-label="Expense state" className="flex flex-wrap gap-1 rounded-full bg-muted p-1">
            {tabs.map((tab) => (
              <Link
                key={tab.key}
                href={href({ state: tab.key, category: filter.category })}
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
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-muted-foreground">Category:</span>
            <Link
              href={href({ state: filter.state, category: 'all' })}
              className={cn(
                'rounded-full px-2.5 py-1 transition-colors',
                filter.category === 'all' ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              All
            </Link>
            {EXPENSE_CATEGORIES.map((category: ExpenseCategory) => (
              <Link
                key={category}
                href={href({ state: filter.state, category })}
                className={cn(
                  'rounded-full px-2.5 py-1 transition-colors',
                  filter.category === category ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {EXPENSE_CATEGORY_LABELS[category]}
              </Link>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
          {view.expenses.length ? (
            <Table data-ui="expenses-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Expense</TableHead>
                  <TableHead className="hidden md:table-cell">Category</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Matched</TableHead>
                  <TableHead className="hidden text-right lg:table-cell">Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.expenses.map((expense) => (
                  <TableRow key={expense.id}>
                    <TableCell className="align-top text-xs">
                      <Link href={`/finance/expenses/${expense.id}`} className="font-medium text-foreground hover:underline">
                        {expenseNumber(expense.id)} · {expense.vendorName}
                      </Link>
                      <p className="text-muted-foreground">{expense.description}</p>
                    </TableCell>
                    <TableCell className="hidden align-top text-xs text-muted-foreground md:table-cell">
                      {EXPENSE_CATEGORY_LABELS[expense.category]}
                    </TableCell>
                    <TableCell className="align-top">
                      <ExpenseStateBadge state={expense.state} />
                    </TableCell>
                    <TableCell className="text-right align-top text-xs whitespace-nowrap tabular-nums">
                      {formatMoney(expense.amount, expense.currency)}
                    </TableCell>
                    <TableCell className="hidden text-right align-top text-xs whitespace-nowrap text-muted-foreground tabular-nums sm:table-cell">
                      {formatMoney(expense.paid, expense.currency)}
                    </TableCell>
                    <TableCell className="hidden text-right align-top text-xs whitespace-nowrap text-muted-foreground tabular-nums lg:table-cell">
                      {formatCalendarDate(expense.expenseDate)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="p-3 text-sm text-muted-foreground">No expenses match this view.</p>
          )}
          <div className="flex items-center justify-between gap-3 px-2 pt-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {filter.matching} matching · page {filter.page} of {filter.pageCount}
            </span>
            <span className="flex gap-3">
              {filter.page > 1 && (
                <Link href={href({ state: filter.state, category: filter.category, page: filter.page - 1 })} className="hover:text-foreground">
                  Newer
                </Link>
              )}
              {filter.page < filter.pageCount && (
                <Link href={href({ state: filter.state, category: filter.category, page: filter.page + 1 })} className="hover:text-foreground">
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
