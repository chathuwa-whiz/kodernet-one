'use client';

import { Ban, CheckCircle2, Landmark, Plus, Undo2, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ActionDialog, Field, Hidden, selectClass, textareaClass } from '@/components/shared/action-dialog';
import { formatCalendarDate, formatMoney } from '@/lib/format';
import { decimalToCents } from '@/lib/money';
import {
  allocateExpenseAction,
  approveExpenseAction,
  cancelExpenseAction,
  createExpenseAction,
  rejectExpenseAction,
  reverseExpenseAllocationAction,
  withdrawExpenseAction,
} from '@/modules/finance/expenses-actions';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  expenseNumber,
  type CandidateDebitTransaction,
  type ExpenseAllocationRecord,
  type ExpenseDetail,
} from '@/modules/finance/expenses-types';

const reasonField = (label = 'Reason (recorded in the audit log)') => (
  <Field label={label}>
    <textarea name="reason" required minLength={3} maxLength={400} className={textareaClass} />
  </Field>
);

export function SubmitExpenseDialog({ today }: { today: string }) {
  return (
    <ActionDialog
      wide
      title="Record expense"
      description="Submits an expense for approval. An approved expense is marked paid only once finance matches it to a debit on a statement."
      action={createExpenseAction}
      submitLabel="Submit expense"
      pendingLabel="Submitting…"
      trigger={
        <Button size="sm" data-ui="submit-expense">
          <Plus className="size-4" />
          New expense
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Vendor or payee">
          <Input name="vendorName" required maxLength={120} autoComplete="off" placeholder="Dialog Axiata, AWS…" />
        </Field>
        <Field label="Category">
          <select name="category" required defaultValue="office_utilities" className={selectClass}>
            {EXPENSE_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {EXPENSE_CATEGORY_LABELS[category]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Description">
        <Input name="description" required maxLength={300} autoComplete="off" placeholder="Fibre internet bill — November 2026" />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Expense date">
          <Input type="date" name="expenseDate" required defaultValue={today} />
        </Field>
        <Field label="Currency">
          <Input name="currency" required defaultValue="LKR" maxLength={3} pattern="[A-Za-z]{3}" className="uppercase" />
        </Field>
        <Field label="Amount">
          <Input name="amount" required inputMode="decimal" placeholder="0.00" autoComplete="off" />
        </Field>
      </div>
      <Field label="Bill or receipt reference (optional)">
        <Input name="reference" maxLength={128} autoComplete="off" />
      </Field>
      <Field label="Notes (optional)">
        <textarea name="notes" maxLength={1000} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function ApproveExpenseDialog({
  expense,
  ownSubmission,
}: {
  expense: ExpenseDetail;
  ownSubmission: boolean;
}) {
  return (
    <ActionDialog
      title={`Approve ${expenseNumber(expense.id)}`}
      description={`Approves ${formatMoney(expense.amount, expense.currency)} to ${expense.vendorName} so it can be matched to a bank debit.`}
      action={approveExpenseAction}
      submitLabel="Approve expense"
      trigger={
        <Button
          size="sm"
          data-ui="approve-expense"
          disabled={ownSubmission}
          title={ownSubmission ? 'Someone else must approve an expense you submitted' : undefined}
        >
          <CheckCircle2 className="size-4" />
          Approve
        </Button>
      }
    >
      <Hidden values={{ expenseId: expense.id, expectedVersion: expense.version }} />
      <Field label="Note (optional)">
        <textarea name="note" maxLength={400} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function RejectExpenseDialog({ expense }: { expense: ExpenseDetail }) {
  return (
    <ActionDialog
      title={`Reject ${expenseNumber(expense.id)}`}
      description="Reject an expense that should not be paid. The reason stays on record."
      action={rejectExpenseAction}
      submitLabel="Reject expense"
      destructive
      trigger={
        <Button size="sm" variant="destructive" data-ui="reject-expense">
          <XCircle className="size-4" />
          Reject
        </Button>
      }
    >
      <Hidden values={{ expenseId: expense.id, expectedVersion: expense.version }} />
      {reasonField()}
    </ActionDialog>
  );
}

export function WithdrawExpenseDialog({ expense }: { expense: ExpenseDetail }) {
  return (
    <ActionDialog
      title={`Withdraw ${expenseNumber(expense.id)}`}
      description="Withdraw an expense entered by mistake while it is still awaiting approval."
      action={withdrawExpenseAction}
      submitLabel="Withdraw expense"
      destructive
      trigger={
        <Button size="sm" variant="outline" data-ui="withdraw-expense">
          Withdraw
        </Button>
      }
    >
      <Hidden values={{ expenseId: expense.id, expectedVersion: expense.version }} />
      {reasonField()}
    </ActionDialog>
  );
}

export function CancelExpenseDialog({ expense }: { expense: ExpenseDetail }) {
  return (
    <ActionDialog
      title={`Cancel ${expenseNumber(expense.id)}`}
      description="Cancels an approved unpaid expense. Existing bank debit matches must be reversed first."
      action={cancelExpenseAction}
      submitLabel="Cancel expense"
      destructive
      trigger={
        <Button size="sm" variant="destructive" data-ui="cancel-expense">
          <Ban className="size-4" />
          Cancel
        </Button>
      }
    >
      <Hidden values={{ expenseId: expense.id, expectedVersion: expense.version }} />
      {reasonField()}
    </ActionDialog>
  );
}

export function AllocateDebitDialog({
  expense,
  candidates,
}: {
  expense: ExpenseDetail;
  candidates: CandidateDebitTransaction[];
}) {
  const remainingCents = decimalToCents(expense.remaining);
  return (
    <ActionDialog
      wide
      title={`Match payment for ${expenseNumber(expense.id)}`}
      description={`Allocate up to ${formatMoney(expense.remaining, expense.currency)} from a recorded statement debit (money out).`}
      action={allocateExpenseAction}
      submitLabel="Match bank debit"
      pendingLabel="Matching…"
      resetOnSuccess
      trigger={
        <Button size="sm" data-ui="match-debit">
          <Landmark className="size-4" />
          Match bank debit
        </Button>
      }
    >
      <Hidden values={{ expenseId: expense.id, expectedVersion: expense.version }} />
      <Field label={`Amount to allocate (${expense.currency})`} hint={`Remaining unpaid: ${formatMoney(expense.remaining, expense.currency)}`}>
        <Input name="amount" required inputMode="decimal" defaultValue={expense.remaining} />
      </Field>
      {candidates.length ? (
        <fieldset className="space-y-2">
          <legend className="mb-1 text-xs font-medium text-foreground">Statement debit</legend>
          <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
            {candidates.map((candidate) => {
              const exact = decimalToCents(candidate.remaining) === remainingCents;
              return (
                <label
                  key={candidate.id}
                  className="flex cursor-pointer items-start gap-3 rounded-xl bg-muted/45 p-3 text-xs has-[:checked]:bg-brand/15 has-[:checked]:ring-1 has-[:checked]:ring-brand-ink/50"
                >
                  <input type="radio" name="transactionId" value={candidate.id} required className="mt-0.5" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-foreground">{candidate.description}</span>
                    <span className="block text-muted-foreground">
                      {candidate.accountCode} · {formatCalendarDate(candidate.bookingDate)}
                      {candidate.reference ? ` · ${candidate.reference}` : ''}
                    </span>
                  </span>
                  <span className="text-right tabular-nums">
                    <span className="block text-foreground">{formatMoney(candidate.remaining, candidate.currency)}</span>
                    <span className="block text-muted-foreground">
                      {exact ? 'Exact match' : `unallocated of ${formatMoney(candidate.amount, candidate.currency)}`}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : (
        <p className="rounded-xl bg-muted/45 p-3 text-xs text-muted-foreground">
          No recorded bank debit has unallocated money in {expense.currency}. Record the statement debit under Finance first.
        </p>
      )}
    </ActionDialog>
  );
}

export function ReverseExpenseAllocationDialog({
  allocation,
  currency,
  expenseVersion,
}: {
  allocation: ExpenseAllocationRecord;
  currency: string;
  expenseVersion: number;
}) {
  return (
    <ActionDialog
      title="Reverse debit match"
      description={`Restores ${formatMoney(allocation.amount, currency)} to the expense balance and frees the bank debit for another match.`}
      action={reverseExpenseAllocationAction}
      submitLabel="Reverse match"
      destructive
      trigger={
        <Button size="xs" variant="ghost" data-ui="reverse-expense-allocation">
          <Undo2 className="size-3.5" />
          Reverse
        </Button>
      }
    >
      <Hidden values={{ allocationId: allocation.id, expectedVersion: expenseVersion }} />
      {reasonField()}
    </ActionDialog>
  );
}
