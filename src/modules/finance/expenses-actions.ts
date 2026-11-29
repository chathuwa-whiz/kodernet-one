'use server';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { ActionResult } from '@/components/shared/action-dialog';
import { origin } from '@/modules/identity/google';
import { AccessError, InputError } from '@/modules/identity/policy';
import { sessionToken } from '@/modules/identity/request';
import {
  allocateExpenseToDebit,
  approveExpense,
  cancelExpense,
  createExpense,
  rejectExpense,
  reverseExpenseAllocation,
  withdrawExpense,
} from './expenses';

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

function refreshExpenses(expenseId?: number) {
  revalidatePath('/finance');
  revalidatePath('/finance/expenses');
  if (expenseId) revalidatePath(`/finance/expenses/${expenseId}`);
}

export async function createExpenseAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  let id: number;
  try {
    ({ id } = await createExpense(await sessionToken(), {
      vendorName: readText(form, 'vendorName'),
      category: readText(form, 'category'),
      description: readText(form, 'description'),
      expenseDate: readText(form, 'expenseDate'),
      currency: readText(form, 'currency'),
      amount: readText(form, 'amount'),
      reference: readText(form, 'reference'),
      notes: readText(form, 'notes'),
    }));
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
  refreshExpenses(id);
  redirect(`/finance/expenses/${id}`);
}

export async function approveExpenseAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const { id } = await approveExpense(await sessionToken(), {
      expenseId: readText(form, 'expenseId'),
      expectedVersion: readText(form, 'expectedVersion'),
      note: readText(form, 'note'),
    });
    refreshExpenses(id);
    return { ok: true, message: 'Expense approved.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function rejectExpenseAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const { id } = await rejectExpense(await sessionToken(), {
      expenseId: readText(form, 'expenseId'),
      expectedVersion: readText(form, 'expectedVersion'),
      reason: readText(form, 'reason'),
    });
    refreshExpenses(id);
    return { ok: true, message: 'Expense rejected.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function withdrawExpenseAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const { id } = await withdrawExpense(await sessionToken(), {
      expenseId: readText(form, 'expenseId'),
      expectedVersion: readText(form, 'expectedVersion'),
      reason: readText(form, 'reason'),
    });
    refreshExpenses(id);
    return { ok: true, message: 'Expense withdrawn.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function cancelExpenseAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const { id } = await cancelExpense(await sessionToken(), {
      expenseId: readText(form, 'expenseId'),
      expectedVersion: readText(form, 'expectedVersion'),
      reason: readText(form, 'reason'),
    });
    refreshExpenses(id);
    return { ok: true, message: 'Expense cancelled.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function allocateExpenseAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const expenseId = Number(readText(form, 'expenseId'));
    await allocateExpenseToDebit(await sessionToken(), {
      expenseId,
      transactionId: readText(form, 'transactionId'),
      amount: readText(form, 'amount'),
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshExpenses(expenseId);
    return { ok: true, message: 'Matched against bank debit.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function reverseExpenseAllocationAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const { expenseId } = await reverseExpenseAllocation(await sessionToken(), {
      allocationId: readText(form, 'allocationId'),
      expectedVersion: readText(form, 'expectedVersion'),
      reason: readText(form, 'reason'),
    });
    refreshExpenses(expenseId);
    return { ok: true, message: 'Allocation reversed.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}
