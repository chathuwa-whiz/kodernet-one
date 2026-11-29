'use server';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { origin } from '@/modules/identity/google';
import { AccessError, InputError } from '@/modules/identity/policy';
import { sessionToken } from '@/modules/identity/request';
import {
  createPaymentClaim,
  issueInvoice,
  rejectPaymentClaim,
  reversePaymentClaim,
  verifyPaymentClaim,
  voidInvoice,
  withdrawPaymentClaim,
} from './receivables';

export interface ReceivablesActionResult {
  ok: boolean;
  message: string;
}

type Action = (previous: ReceivablesActionResult | null, form: FormData) => Promise<ReceivablesActionResult>;

function failureMessage(error: unknown): string {
  if (error instanceof AccessError || error instanceof InputError) return error.message;
  return 'Request could not be completed. Verify the input and try again.';
}

function readText(form: FormData, key: string): string {
  const value = form.get(key);
  if (value !== null && typeof value !== 'string') throw new InputError('Invalid form input.');
  return value ?? '';
}

/** Same-origin check, uniform error reporting, then revalidate everything that shows receivables. */
function guarded(work: (form: FormData, token: string | undefined) => Promise<string>): Action {
  return async (_previous, form) => {
    if ((await headers()).get('origin') !== origin()) return { ok: false, message: 'Access denied.' };
    try {
      const message = await work(form, await sessionToken());
      revalidatePath('/finance', 'layout');
      revalidatePath('/sales', 'layout');
      return { ok: true, message };
    } catch (error) {
      return { ok: false, message: failureMessage(error) };
    }
  };
}

export async function issueInvoiceAction(previous: ReceivablesActionResult | null, form: FormData) {
  return guarded(async (data, token) => {
    const result = await issueInvoice(token, {
      orderId: readText(data, 'orderId'),
      dueDate: readText(data, 'dueDate'),
      notes: readText(data, 'notes'),
    });
    return result.created ? 'Invoice issued.' : 'This order already has an invoice.';
  })(previous, form);
}

export async function voidInvoiceAction(previous: ReceivablesActionResult | null, form: FormData) {
  return guarded(async (data, token) => {
    await voidInvoice(token, {
      invoiceId: readText(data, 'invoiceId'),
      reason: readText(data, 'reason'),
      expectedVersion: readText(data, 'expectedVersion'),
    });
    return 'Invoice voided.';
  })(previous, form);
}

export async function createClaimAction(previous: ReceivablesActionResult | null, form: FormData) {
  return guarded(async (data, token) => {
    await createPaymentClaim(token, {
      invoiceId: readText(data, 'invoiceId'),
      amount: readText(data, 'amount'),
      method: readText(data, 'method'),
      paidOn: readText(data, 'paidOn'),
      payerReference: readText(data, 'payerReference'),
      note: readText(data, 'note'),
    });
    return 'Payment claim recorded. Finance will verify it against the bank statement.';
  })(previous, form);
}

export async function withdrawClaimAction(previous: ReceivablesActionResult | null, form: FormData) {
  return guarded(async (data, token) => {
    await withdrawPaymentClaim(token, {
      claimId: readText(data, 'claimId'),
      reason: readText(data, 'reason'),
      expectedVersion: readText(data, 'expectedVersion'),
    });
    return 'Claim withdrawn.';
  })(previous, form);
}

export async function rejectClaimAction(previous: ReceivablesActionResult | null, form: FormData) {
  return guarded(async (data, token) => {
    await rejectPaymentClaim(token, {
      claimId: readText(data, 'claimId'),
      reason: readText(data, 'reason'),
      expectedVersion: readText(data, 'expectedVersion'),
    });
    return 'Claim rejected.';
  })(previous, form);
}

export async function verifyClaimAction(previous: ReceivablesActionResult | null, form: FormData) {
  return guarded(async (data, token) => {
    await verifyPaymentClaim(token, {
      claimId: readText(data, 'claimId'),
      transactionId: readText(data, 'transactionId'),
      note: readText(data, 'note'),
      expectedVersion: readText(data, 'expectedVersion'),
    });
    return 'Claim verified against the bank credit.';
  })(previous, form);
}

export async function reverseClaimAction(previous: ReceivablesActionResult | null, form: FormData) {
  return guarded(async (data, token) => {
    await reversePaymentClaim(token, {
      claimId: readText(data, 'claimId'),
      reason: readText(data, 'reason'),
      expectedVersion: readText(data, 'expectedVersion'),
    });
    return 'Verified payment reversed.';
  })(previous, form);
}
