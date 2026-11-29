'use client';

import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardCheck, Plus, Power, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { centsToDecimal } from '@/lib/money';
import {
  createAccountAction,
  recordStatementAction,
  reviewTransactionAction,
  setAccountActiveAction,
  type FinanceActionResult,
} from '@/modules/finance/actions';
import {
  MAX_DESCRIPTION,
  MAX_REFERENCE,
  MAX_STATEMENT_ENTRIES,
  MAX_STATEMENT_LABEL,
  validateStatementEntries,
} from '@/modules/finance/statement';
import {
  FINANCE_ACCOUNT_KIND_LABELS,
  FINANCE_ACCOUNT_KINDS,
  REVIEW_STATUS_LABELS,
  REVIEW_STATUSES,
  type FinanceTransactionRecord,
} from '@/modules/finance/types';
import { formatCalendarDate, formatMoney } from './format';

const selectClass =
  'h-9 min-w-0 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none disabled:opacity-50';
const textareaClass =
  'min-h-20 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none';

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
    <label className="grid min-w-0 gap-1 text-xs font-medium text-foreground">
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
              record. Store only the last four digits of an account number.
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
                ? 'Inactive accounts keep all recorded history but refuse new statements.'
                : 'The account will accept statements again.'}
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

interface EntryRow {
  key: number;
  bookingDate: string;
  direction: 'credit' | 'debit';
  amount: string;
  description: string;
  reference: string;
  balanceAfter: string;
}

function emptyEntry(key: number, bookingDate: string): EntryRow {
  return {
    key,
    bookingDate,
    direction: 'credit',
    amount: '',
    description: '',
    reference: '',
    balanceAfter: '',
  };
}

export function RecordStatementForm({
  accounts,
  today,
  initialSubmissionId = 'statement-form',
}: {
  accounts: { id: number; code: string; name: string; currency: string }[];
  today: string;
  initialSubmissionId?: string;
}) {
  const nextKey = useRef(2);
  const [accountId, setAccountId] = useState(() => (accounts[0] ? String(accounts[0].id) : ''));
  const [statementLabel, setStatementLabel] = useState('');
  const [rows, setRows] = useState<EntryRow[]>(() => [emptyEntry(1, today)]);
  const [submissionId, setSubmissionId] = useState(initialSubmissionId);

  const selectedAccount = accounts.find((a) => String(a.id) === accountId) ?? accounts[0] ?? null;

  const [state, action, pending] = useActionState<FinanceActionResult | null, FormData>(
    async (previous, form) => {
      const result = await recordStatementAction(previous, form);
      if (result.ok) {
        setStatementLabel('');
        setRows([emptyEntry(nextKey.current++, today)]);
        setSubmissionId(crypto.randomUUID());
      }
      return result;
    },
    null,
  );

  const payload = useMemo(
    () =>
      rows.map(({ bookingDate, direction, amount, description, reference, balanceAfter }) => ({
        bookingDate,
        direction,
        amount,
        description,
        reference,
        balanceAfter,
      })),
    [rows],
  );

  const preview = useMemo(
    () => (selectedAccount ? validateStatementEntries(payload, selectedAccount.currency) : null),
    [payload, selectedAccount],
  );

  if (!selectedAccount) {
    return (
      <p className="text-xs leading-relaxed text-muted-foreground">
        Add an active source account before recording statements.
      </p>
    );
  }

  const updateRow = (key: number, patch: Partial<EntryRow>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const hasStartedTyping = rows.some(
    (row) => row.amount.trim() !== '' || row.description.trim() !== '' || row.reference.trim() !== '',
  );

  return (
    <form action={action} className="space-y-3" data-ui="statement-entry-form">
      <input type="hidden" name="entries" value={JSON.stringify(payload)} />
      <input type="hidden" name="submissionId" value={submissionId} />

      <Field label="Account">
        <select
          name="accountId"
          required
          className={selectClass}
          value={String(selectedAccount.id)}
          onChange={(e) => setAccountId(e.target.value)}
        >
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.code} · {account.name} ({account.currency})
            </option>
          ))}
        </select>
      </Field>

      <Field label="Statement label (optional)">
        <Input
          name="statementLabel"
          value={statementLabel}
          onChange={(e) => setStatementLabel(e.target.value)}
          maxLength={MAX_STATEMENT_LABEL}
          placeholder="November 2026 bank statement"
          autoComplete="off"
        />
      </Field>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-foreground">
            Entries ({rows.length})
          </span>
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={rows.length >= MAX_STATEMENT_ENTRIES}
            onClick={() => {
              const lastDate = rows.at(-1)?.bookingDate || today;
              setRows((current) => [...current, emptyEntry(nextKey.current++, lastDate)]);
            }}
          >
            <Plus className="size-3.5" />
            Add row
          </Button>
        </div>

        <ul className="space-y-2.5">
          {rows.map((row, index) => (
            <li
              key={row.key}
              className="space-y-2.5 rounded-xl bg-background p-3"
              data-ui="statement-entry-row"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Entry {index + 1}
                </span>
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  disabled={rows.length === 1}
                  onClick={() => setRows((current) => current.filter((r) => r.key !== row.key))}
                  aria-label={`Remove entry ${index + 1}`}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Field label="Date">
                  <Input
                    type="date"
                    required
                    value={row.bookingDate}
                    onChange={(e) => updateRow(row.key, { bookingDate: e.target.value })}
                    aria-label={`Entry ${index + 1} date`}
                  />
                </Field>
                <Field label="Type">
                  <select
                    value={row.direction}
                    onChange={(e) =>
                      updateRow(row.key, {
                        direction: e.target.value === 'debit' ? 'debit' : 'credit',
                      })
                    }
                    className={selectClass}
                    aria-label={`Entry ${index + 1} type`}
                  >
                    <option value="credit">Money in (credit)</option>
                    <option value="debit">Money out (debit)</option>
                  </select>
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Field label={`Amount (${selectedAccount.currency})`}>
                  <Input
                    value={row.amount}
                    onChange={(e) => updateRow(row.key, { amount: e.target.value })}
                    inputMode="decimal"
                    placeholder="0.00"
                    required
                    autoComplete="off"
                    aria-label={`Entry ${index + 1} amount`}
                  />
                </Field>
                <Field label="Balance after (opt.)">
                  <Input
                    value={row.balanceAfter}
                    onChange={(e) => updateRow(row.key, { balanceAfter: e.target.value })}
                    inputMode="decimal"
                    placeholder="0.00"
                    autoComplete="off"
                    aria-label={`Entry ${index + 1} balance after`}
                  />
                </Field>
              </div>

              <Field label="Description">
                <Input
                  value={row.description}
                  onChange={(e) => updateRow(row.key, { description: e.target.value })}
                  maxLength={MAX_DESCRIPTION}
                  placeholder="Customer transfer or bank charge"
                  required
                  autoComplete="off"
                  aria-label={`Entry ${index + 1} description`}
                />
              </Field>

              <Field label="Reference (optional)">
                <Input
                  value={row.reference}
                  onChange={(e) => updateRow(row.key, { reference: e.target.value })}
                  maxLength={MAX_REFERENCE}
                  placeholder="FT-0001"
                  autoComplete="off"
                  aria-label={`Entry ${index + 1} reference`}
                />
              </Field>
            </li>
          ))}
        </ul>
      </div>

      {preview?.ok ? (
        <dl
          className="space-y-1 rounded-xl bg-background p-3 text-xs"
          data-ui="statement-entry-preview"
        >
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Money in</dt>
            <dd className="tabular-nums text-brand-ink">
              +{formatMoney(centsToDecimal(preview.value.creditCents), selectedAccount.currency)}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Money out</dt>
            <dd className="tabular-nums text-foreground">
              −{formatMoney(centsToDecimal(preview.value.debitCents), selectedAccount.currency)}
            </dd>
          </div>
        </dl>
      ) : hasStartedTyping && preview ? (
        <p className="rounded-xl bg-background p-3 text-xs leading-relaxed text-muted-foreground">
          {preview.error}
        </p>
      ) : null}

      <Button type="submit" disabled={pending} className="w-full">
        <Save className="size-4" />
        {pending ? 'Saving statement…' : 'Save statement'}
      </Button>
      <ResultMessage state={state} />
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
