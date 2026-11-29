'use client';

import { BadgeCheck, FilePlus2, HandCoins, Undo2, Ban, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ActionDialog, Field, Hidden, selectClass, textareaClass } from '@/components/shared/action-dialog';
import { decimalToCents } from '@/lib/money';
import {
  createClaimAction,
  issueInvoiceAction,
  rejectClaimAction,
  reverseClaimAction,
  verifyClaimAction,
  voidInvoiceAction,
  withdrawClaimAction,
} from '@/modules/finance/receivables-actions';
import {
  CLAIM_METHODS,
  CLAIM_METHOD_LABELS,
  claimNumber,
  type CandidateTransaction,
  type ClaimRecord,
} from '@/modules/finance/receivables-types';
import { formatCalendarDate, formatMoney } from '@/lib/format';

const reasonField = (label = 'Reason (recorded in the audit log)') => (
  <Field label={label}>
    <textarea name="reason" required minLength={3} maxLength={400} className={textareaClass} />
  </Field>
);

export function IssueInvoiceDialog({
  orderId,
  total,
  currency,
  defaultDue,
  minDue,
  maxDue,
}: {
  orderId: number;
  total: string;
  currency: string;
  defaultDue: string;
  minDue: string;
  maxDue: string;
}) {
  return (
    <ActionDialog
      title="Issue invoice"
      description={`Creates one invoice for ${formatMoney(total, currency)} from this order. Customer details, lines, prices and terms are copied and cannot be edited; an invoice can only be voided.`}
      action={issueInvoiceAction}
      submitLabel="Issue invoice"
      pendingLabel="Issuing…"
      trigger={
        <Button size="sm" data-ui="issue-invoice">
          <FilePlus2 className="size-4" />
          Issue invoice
        </Button>
      }
    >
      <Hidden values={{ orderId }} />
      <Field label="Due date" hint="Payment terms are 14 days by default. Amounts are before tax.">
        <Input type="date" name="dueDate" required defaultValue={defaultDue} min={minDue} max={maxDue} />
      </Field>
      <Field label="Note for the customer (optional)">
        <textarea name="notes" maxLength={1000} className={textareaClass} />
      </Field>
      <p className="text-xs text-muted-foreground">Issuing twice is safe: the same invoice is returned.</p>
    </ActionDialog>
  );
}

export function VoidInvoiceDialog({ invoiceId, version }: { invoiceId: number; version: number }) {
  return (
    <ActionDialog
      title="Void invoice"
      description="A void invoice stays on record and can no longer take payments. Pending claims must be withdrawn or rejected, and verified payments reversed, first. The order can then be invoiced again."
      action={voidInvoiceAction}
      submitLabel="Void invoice"
      destructive
      trigger={
        <Button size="sm" variant="destructive" data-ui="void-invoice">
          <Ban className="size-4" />
          Void invoice
        </Button>
      }
    >
      <Hidden values={{ invoiceId, expectedVersion: version }} />
      {reasonField()}
    </ActionDialog>
  );
}

export function RecordClaimDialog({
  invoiceId,
  currency,
  today,
  remaining,
}: {
  invoiceId: number;
  currency: string;
  today: string;
  remaining: string;
}) {
  return (
    <ActionDialog
      title="Record a payment claim"
      description="A claim is what the customer says they paid. It does not reduce the balance until finance matches it to a credit on a bank statement."
      action={createClaimAction}
      submitLabel="Record claim"
      pendingLabel="Recording…"
      resetOnSuccess
      trigger={
        <Button size="sm" variant="outline" data-ui="record-claim">
          <HandCoins className="size-4" />
          Record payment claim
        </Button>
      }
    >
      <Hidden values={{ invoiceId }} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={`Amount (${currency})`} hint={`Up to ${formatMoney(remaining, currency)} can still be claimed.`}>
          <Input name="amount" inputMode="decimal" required maxLength={20} placeholder="25000.00" autoComplete="off" />
        </Field>
        <Field label="Paid on">
          <Input type="date" name="paidOn" required defaultValue={today} max={today} />
        </Field>
        <Field label="How was it paid?">
          <select name="method" defaultValue="bank_transfer" className={selectClass}>
            {CLAIM_METHODS.map((method) => (
              <option key={method} value={method}>
                {CLAIM_METHOD_LABELS[method]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Slip or reference (optional)">
          <Input name="payerReference" maxLength={128} autoComplete="off" />
        </Field>
      </div>
      <Field label="Note (optional)">
        <textarea name="note" maxLength={500} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function WithdrawClaimDialog({ claim }: { claim: ClaimRecord }) {
  return (
    <ActionDialog
      title={`Withdraw ${claimNumber(claim.id)}`}
      description="Use this when the claim was entered by mistake. It stays on record as withdrawn."
      action={withdrawClaimAction}
      submitLabel="Withdraw claim"
      destructive
      trigger={
        <Button size="xs" variant="ghost" data-ui="withdraw-claim">
          Withdraw
        </Button>
      }
    >
      <Hidden values={{ claimId: claim.id, expectedVersion: claim.version }} />
      {reasonField()}
    </ActionDialog>
  );
}

export function RejectClaimDialog({ claim }: { claim: ClaimRecord }) {
  return (
    <ActionDialog
      title={`Reject ${claimNumber(claim.id)}`}
      description="Reject a claim when no matching bank credit exists. The reason is kept with the claim."
      action={rejectClaimAction}
      submitLabel="Reject claim"
      destructive
      trigger={
        <Button size="xs" variant="ghost" data-ui="reject-claim">
          <XCircle className="size-3.5" />
          Reject
        </Button>
      }
    >
      <Hidden values={{ claimId: claim.id, expectedVersion: claim.version }} />
      {reasonField()}
    </ActionDialog>
  );
}

export function ReverseClaimDialog({ claim }: { claim: ClaimRecord }) {
  return (
    <ActionDialog
      title={`Reverse ${claimNumber(claim.id)}`}
      description="Reversing keeps the original verification on record, restores the invoice balance and frees the bank credit for another claim."
      action={reverseClaimAction}
      submitLabel="Reverse payment"
      destructive
      trigger={
        <Button size="xs" variant="ghost" data-ui="reverse-claim">
          <Undo2 className="size-3.5" />
          Reverse
        </Button>
      }
    >
      <Hidden values={{ claimId: claim.id, expectedVersion: claim.version }} />
      {reasonField()}
    </ActionDialog>
  );
}

export function VerifyClaimDialog({
  claim,
  candidates,
  currency,
  ownClaim,
}: {
  claim: ClaimRecord;
  candidates: CandidateTransaction[];
  currency: string;
  ownClaim: boolean;
}) {
  const need = decimalToCents(claim.amount);
  const usable = candidates.filter((c) => decimalToCents(c.remaining) >= need);
  return (
    <ActionDialog
      title={`Verify ${claimNumber(claim.id)}`}
      description={`Match this ${formatMoney(claim.amount, currency)} claim to a credit on an imported bank statement. Only matched money counts as collected.`}
      action={verifyClaimAction}
      submitLabel="Verify against bank credit"
      pendingLabel="Verifying…"
      wide
      trigger={
        <Button size="xs" data-ui="verify-claim" disabled={ownClaim} title={ownClaim ? 'Someone else must verify a claim you recorded' : undefined}>
          <BadgeCheck className="size-3.5" />
          Verify
        </Button>
      }
    >
      <Hidden values={{ claimId: claim.id, expectedVersion: claim.version }} />
      {usable.length ? (
        <fieldset className="space-y-2">
          <legend className="mb-1 text-xs font-medium text-foreground">Bank credit</legend>
          <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
            {usable.map((candidate) => {
              const exact = decimalToCents(candidate.remaining) === need;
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
                    <span className="block text-muted-foreground">{exact ? 'Exact match' : 'left of ' + formatMoney(candidate.amount, candidate.currency)}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : (
        <p className="rounded-xl bg-muted/45 p-3 text-xs text-muted-foreground">
          No imported bank credit has enough unallocated money for this claim. Import the latest statement under Finance, or reject the claim.
        </p>
      )}
      <Field label="Note (optional)">
        <textarea name="note" maxLength={400} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}
