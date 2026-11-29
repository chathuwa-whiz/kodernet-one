import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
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
import { decimalToCents } from '@/lib/money';
import {
  EXPENSE_CATEGORY_LABELS,
  expenseNumber,
  type ExpenseDetailView,
} from '@/modules/finance/expenses-types';
import {
  AllocateDebitDialog,
  ApproveExpenseDialog,
  CancelExpenseDialog,
  RejectExpenseDialog,
  ReverseExpenseAllocationDialog,
  WithdrawExpenseDialog,
} from './expenses-forms';
import { ExpenseStateBadge } from './expenses-ui';

export function ExpenseDetailPage({ view }: { view: ExpenseDetailView }) {
  const { expense: e, allocations } = view;
  const can = (permission: string) => view.actorPermissions.includes(permission);
  const canReview = can('finance.review');
  const canManage = can('finance.manage');
  const ownSubmission = e.submittedById === view.actorId;
  const hasActiveAllocations = allocations.some((a) => a.reversedAt === null);
  const remainingCents = decimalToCents(e.remaining);

  const amounts = [
    { key: 'total', label: 'Expense amount', value: e.amount, note: EXPENSE_CATEGORY_LABELS[e.category] },
    { key: 'paid', label: 'Matched to bank debits', value: e.paid, note: 'Verified money out' },
    { key: 'remaining', label: 'Remaining unpaid', value: e.remaining, note: e.status === 'approved' ? 'Open to match' : 'Not payable in current status' },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <Link
        href="/finance/expenses"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        Expenses
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <p className="text-xs text-muted-foreground">{expenseNumber(e.id)}</p>
          <h1 className="text-2xl font-medium tracking-tight text-foreground">{e.vendorName}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <ExpenseStateBadge state={e.state} />
            <span>{EXPENSE_CATEGORY_LABELS[e.category]}</span>
            <span>Date {formatCalendarDate(e.expenseDate)}</span>
            {e.reference ? <span>Ref {e.reference}</span> : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {e.status === 'submitted' && canReview && (
            <ApproveExpenseDialog expense={e} ownSubmission={ownSubmission} />
          )}
          {e.status === 'submitted' && canReview && <RejectExpenseDialog expense={e} />}
          {e.status === 'submitted' && ownSubmission && canManage && (
            <WithdrawExpenseDialog expense={e} />
          )}
          {e.status === 'approved' && remainingCents > BigInt(0) && canReview && (
            <AllocateDebitDialog expense={e} candidates={view.candidates} />
          )}
          {e.status === 'approved' && !hasActiveAllocations && canManage && (
            <CancelExpenseDialog expense={e} />
          )}
        </div>
      </header>

      <section
        aria-label="Expense amounts"
        data-ui="expense-amounts"
        className="grid grid-cols-1 divide-y divide-border/60 rounded-2xl bg-muted/35 sm:grid-cols-3 sm:divide-x sm:divide-y-0"
      >
        {amounts.map((item) => (
          <div key={item.key} className="flex flex-col gap-1 px-4 py-3">
            <span className="text-xs text-muted-foreground">{item.label}</span>
            <span className="text-base font-medium tabular-nums text-foreground" data-amount={item.key}>
              {formatMoney(item.value, e.currency)}
            </span>
            <span className="text-xs text-muted-foreground">{item.note}</span>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <section aria-labelledby="expense-details" className="h-fit space-y-4 rounded-2xl bg-muted/45 p-4 sm:p-5">
          <PanelHeading id="expense-details">Details</PanelHeading>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-1">
            <Fact label="Description">{e.description}</Fact>
            <Fact label="Submitted">
              {formatColomboInstant(e.createdAt)}
              <span className="block text-xs text-muted-foreground">by {e.submittedByName ?? 'unknown staff'}</span>
            </Fact>
            {e.decidedAt ? (
              <Fact label="Decision">
                {e.decidedByName ?? 'unknown staff'} · {formatColomboInstant(e.decidedAt)}
                {e.decisionNote ? <span className="block text-xs text-muted-foreground">{e.decisionNote}</span> : null}
              </Fact>
            ) : null}
          </dl>
          {e.notes ? (
            <div className="rounded-xl bg-background p-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
              {e.notes}
            </div>
          ) : null}
        </section>

        <section aria-labelledby="expense-allocations" className="space-y-3" data-ui="expense-allocations">
          <PanelHeading id="expense-allocations">Bank debit matches</PanelHeading>
          <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
            {allocations.length ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Statement debit</TableHead>
                    <TableHead className="text-right">Matched</TableHead>
                    <TableHead>Status</TableHead>
                    {canReview && <TableHead className="text-right">Action</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {allocations.map((allocation) => (
                    <TableRow key={allocation.id}>
                      <TableCell className="align-top text-xs">
                        <p className="font-medium text-foreground">{allocation.description}</p>
                        <p className="text-muted-foreground">
                          {allocation.accountCode} · {formatCalendarDate(allocation.bookingDate)}
                          {allocation.reference ? ` · ${allocation.reference}` : ''}
                        </p>
                        <p className="text-muted-foreground">
                          Matched by {allocation.allocatedByName ?? 'unknown'} · {formatColomboInstant(allocation.createdAt)}
                        </p>
                      </TableCell>
                      <TableCell className="text-right align-top text-xs whitespace-nowrap tabular-nums">
                        {formatMoney(allocation.amount, e.currency)}
                      </TableCell>
                      <TableCell className="align-top text-xs">
                        {allocation.reversedAt ? (
                          <div className="space-y-0.5">
                            <Badge variant="outline">Reversed</Badge>
                            <p className="text-muted-foreground">
                              {allocation.reversedByName ?? 'staff'}: {allocation.reverseReason}
                            </p>
                          </div>
                        ) : (
                          <Badge variant="secondary">Active</Badge>
                        )}
                      </TableCell>
                      {canReview && (
                        <TableCell className="text-right align-top">
                          {allocation.reversedAt === null && (
                            <ReverseExpenseAllocationDialog
                              allocation={allocation}
                              currency={e.currency}
                              expenseVersion={e.version}
                            />
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="p-3 text-sm text-muted-foreground">
                No bank debit matched yet.{' '}
                {e.status === 'submitted'
                  ? 'Approve this expense first.'
                  : e.status === 'approved' && canReview
                    ? 'Use “Match bank debit” to reconcile against a statement debit.'
                    : ''}
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
