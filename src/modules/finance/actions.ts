'use server';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { origin } from '@/modules/identity/google';
import { AccessError, InputError } from '@/modules/identity/policy';
import { sessionToken } from '@/modules/identity/request';
import {
  createFinanceAccount,
  recordStatement,
  reviewTransaction,
  setFinanceAccountActive,
} from './service';
import type { StatementRecordResult } from './types';

export interface FinanceActionResult {
  ok: boolean;
  message: string;
  recordResult?: StatementRecordResult;
}

function failureMessage(error: unknown): string {
  if (error instanceof AccessError || error instanceof InputError) return error.message;
  return 'Request could not be completed. Verify the input and try again.';
}

async function verifySameOrigin() {
  return (await headers()).get('origin') === origin();
}

function readText(form: FormData, key: string): string {
  const value = form.get(key);
  if (value !== null && typeof value !== 'string') throw new InputError('Invalid form input.');
  return value ?? '';
}

function done(message: string, extra: Partial<FinanceActionResult> = {}): FinanceActionResult {
  revalidatePath('/finance');
  return { ok: true, message, ...extra };
}

export async function createAccountAction(
  _prev: FinanceActionResult | null,
  form: FormData,
): Promise<FinanceActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const account = await createFinanceAccount(await sessionToken(), {
      code: readText(form, 'code'),
      name: readText(form, 'name'),
      kind: readText(form, 'kind'),
      institution: readText(form, 'institution'),
      accountMask: readText(form, 'accountMask'),
      currency: readText(form, 'currency'),
    });
    return done(`Account ${account.code} created.`);
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function setAccountActiveAction(
  _prev: FinanceActionResult | null,
  form: FormData,
): Promise<FinanceActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const active = readText(form, 'active') === 'true';
    await setFinanceAccountActive(await sessionToken(), {
      accountId: readText(form, 'accountId'),
      active,
      reason: readText(form, 'reason'),
    });
    return done(active ? 'Account reactivated.' : 'Account deactivated.');
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function recordStatementAction(
  _prev: FinanceActionResult | null,
  form: FormData,
): Promise<FinanceActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    let entries: unknown;
    try {
      entries = JSON.parse(readText(form, 'entries'));
    } catch {
      throw new InputError('Invalid statement entries.');
    }
    const result = await recordStatement(await sessionToken(), {
      accountId: readText(form, 'accountId'),
      statementLabel: readText(form, 'statementLabel'),
      entries,
      submissionId: readText(form, 'submissionId'),
    });
    const parts = [`${result.importedCount} new`];
    if (result.duplicateCount) parts.push(`${result.duplicateCount} already recorded`);
    if (result.flaggedCount) parts.push(`${result.flaggedCount} flagged as possible duplicates`);
    return done(
      `Recorded ${result.rowCount} ${result.rowCount === 1 ? 'entry' : 'entries'}: ${parts.join(', ')}.`,
      { recordResult: result },
    );
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function reviewTransactionAction(
  _prev: FinanceActionResult | null,
  form: FormData,
): Promise<FinanceActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const result = await reviewTransaction(await sessionToken(), {
      transactionId: readText(form, 'transactionId'),
      status: readText(form, 'status'),
      note: readText(form, 'note'),
      expectedVersion: readText(form, 'expectedVersion'),
    });
    return done(`Transaction marked ${result.status}.`);
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}
