'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { ClipboardCheck, Plus, Power, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  createAccountAction,
  importStatementAction,
  reviewTransactionAction,
  setAccountActiveAction,
  type FinanceActionResult,
} from '@/modules/finance/actions';
import {
  FINANCE_ACCOUNT_KIND_LABELS,
  FINANCE_ACCOUNT_KINDS,
  REVIEW_STATUS_LABELS,
  REVIEW_STATUSES,
  type FinanceTransactionRecord,
} from '@/modules/finance/types';
import { formatCalendarDate, formatMoney } from './format';

const selectClass =
  'h-9 min-w-0 rounded-xl border border-input bg-background px-3 text-sm text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none disabled:opacity-50';
const textareaClass =
  'min-h-20 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none';
const MAX_UPLOAD_BYTES = 512 * 1024;

function ResultMessage({ state }: { state: FinanceActionResult | null }) {
  if (!state) return null;
  return (
    <p
      role="status"
      className={state.ok ? 'text-xs text-brand-ink' : 'text-xs text-destructive'}
    >
      {state.message}
    </p>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1 text-xs font-medium text-foreground">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function AddAccountDialog() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FinanceActionResult | null, FormData>(
    createAccountAction,
    null,
  );
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <Plus className="size-4" />
        Add source account
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add source account</DialogTitle>
            <DialogDescription>
              A bank account, payment gateway or cash drawer whose statements you
              import. Store only the last four digits of an account number.
            </DialogDescription>
          </DialogHeader>
          <form ref={formRef} action={action} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Account code">
                <Input name="code" required maxLength={32} placeholder="BOC-CURRENT" autoComplete="off" />
              </Field>
              <Field label="Type">
                <select name="kind" defaultValue="bank" className={selectClass}>
                  {FINANCE_ACCOUNT_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {FINANCE_ACCOUNT_KIND_LABELS[kind]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Display name">
              <Input name="name" required maxLength={120} placeholder="Current account" />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_110px_90px]">
              <Field label="Institution (optional)">
                <Input name="institution" maxLength={120} />
              </Field>
              <Field label="Last 4 digits">
                <Input
                  name="accountMask"
                  inputMode="numeric"
                  pattern="[0-9]{4}"
                  maxLength={4}
                  autoComplete="off"
                />
              </Field>
              <Field label="Currency">
                <Input name="currency" defaultValue="LKR" maxLength={3} pattern="[A-Za-z]{3}" required />
              </Field>
            </div>
            <Button type="submit" disabled={pending} className="w-full">
              {pending ? 'Saving…' : 'Create account'}
            </Button>
            <ResultMessage state={state} />
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function AccountStatusButton({
  accountId,
  code,
  active,
}: {
  accountId: number;
  code: string;
  active: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FinanceActionResult | null, FormData>(
    async (previous, form) => {
      const result = await setAccountActiveAction(previous, form);
      if (result.ok) setOpen(false);
      return result;
    },
    null,
  );

  return (
    <>
      <Button size="xs" variant="ghost" onClick={() => setOpen(true)} aria-label={`${active ? 'Deactivate' : 'Reactivate'} ${code}`}>
        <Power className="size-3" />
        {active ? 'Deactivate' : 'Reactivate'}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {active ? 'Deactivate' : 'Reactivate'} {code}
            </DialogTitle>
            <DialogDescription>
              {active
                ? 'Inactive accounts keep all imported history but refuse new statement imports.'
                : 'The account will accept statement imports again.'}
            </DialogDescription>
          </DialogHeader>
          <form action={action} className="space-y-3">
            <input type="hidden" name="accountId" value={accountId} />
            <input type="hidden" name="active" value={active ? 'false' : 'true'} />
            <Field label="Reason (recorded in the audit log)">
              <Input name="reason" required maxLength={400} />
            </Field>
            <Button type="submit" variant={active ? 'destructive' : 'default'} disabled={pending} className="w-full">
              {pending ? 'Saving…' : active ? 'Deactivate account' : 'Reactivate account'}
            </Button>
            <ResultMessage state={state} />
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ImportStatementForm({
  accounts,
}: {
  accounts: { id: number; code: string; name: string; currency: string }[];
}) {
  const [state, action, pending] = useActionState<FinanceActionResult | null, FormData>(
    importStatementAction,
    null,
  );
  const [clientError, setClientError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  if (!accounts.length) {
    return (
      <p className="text-xs leading-relaxed text-muted-foreground">
        Add an active source account before importing statements.
      </p>
    );
  }

  return (
    <form
      ref={formRef}
      action={action}
      className="space-y-3"
      data-ui="statement-import-form"
      onSubmit={(event) => {
        const file = (event.currentTarget.elements.namedItem('file') as HTMLInputElement | null)?.files?.[0];
        if (file && file.size > MAX_UPLOAD_BYTES) {
          event.preventDefault();
          setClientError('Statement files are limited to 512 KB.');
        } else {
          setClientError(null);
        }
      }}
    >
      <Field label="Account">
        <select name="accountId" required className={selectClass} defaultValue={String(accounts[0].id)}>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.code} · {account.name} ({account.currency})
            </option>
          ))}
        </select>
      </Field>
      <Field label="Statement CSV (max 512 KB, 5,000 rows)">
        <input
          name="file"
          type="file"
          accept=".csv,text/csv"
          required
          className="block w-full text-xs text-muted-foreground file:mr-3 file:h-8 file:rounded-full file:border-0 file:bg-muted file:px-3 file:text-xs file:font-medium file:text-foreground hover:file:bg-muted/70"
        />
      </Field>
      <Button type="submit" disabled={pending} className="w-full">
        <Upload className="size-4" />
        {pending ? 'Validating and importing…' : 'Import statement'}
      </Button>
      {clientError ? (
        <p role="status" className="text-xs text-destructive">
          {clientError}
        </p>
      ) : (
        <ResultMessage state={state} />
      )}
    </form>
  );
}

export function ReviewTransactionButton({ transaction }: { transaction: FinanceTransactionRecord }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FinanceActionResult | null, FormData>(
    async (previous, form) => {
      const result = await reviewTransactionAction(previous, form);
      if (result.ok) setOpen(false);
      return result;
    },
    null,
  );
  const options = REVIEW_STATUSES.filter((s) => s !== transaction.reviewStatus);

  return (
    <>
      <Button size="xs" variant="outline" onClick={() => setOpen(true)} aria-label={`Review transaction ${transaction.id}`}>
        <ClipboardCheck className="size-3" />
        Review
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Review statement transaction</DialogTitle>
            <DialogDescription>
              Reviewing confirms what the statement shows. It does not match the
              funds to an invoice or record a verified collection.
            </DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl bg-muted/50 p-3 text-xs">
            <div>
              <dt className="text-muted-foreground">Booking date</dt>
              <dd className="tabular-nums text-foreground">{formatCalendarDate(transaction.bookingDate)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Amount</dt>
              <dd className="tabular-nums text-foreground">
                {transaction.direction === 'debit' ? '−' : '+'}
                {formatMoney(transaction.amount, transaction.currency)}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-muted-foreground">Description</dt>
              <dd className="break-words text-foreground">{transaction.description}</dd>
            </div>
            {transaction.exceptionReason && (
              <div className="col-span-2">
                <dt className="text-muted-foreground">Current exception</dt>
                <dd className="break-words text-foreground">{transaction.exceptionReason}</dd>
              </div>
            )}
          </dl>
          <form action={action} className="space-y-3">
            <input type="hidden" name="transactionId" value={transaction.id} />
            <input type="hidden" name="expectedVersion" value={transaction.version} />
            <Field label="New status">
              <select name="status" className={selectClass} defaultValue={options[0]}>
                {options.map((status) => (
                  <option key={status} value={status}>
                    {REVIEW_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Note (required except when marking a pending row reviewed)">
              <textarea name="note" maxLength={400} className={textareaClass} />
            </Field>
            <Button type="submit" disabled={pending} className="w-full">
              {pending ? 'Saving…' : 'Save review'}
            </Button>
            <ResultMessage state={state} />
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
