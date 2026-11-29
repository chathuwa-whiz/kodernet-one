'use server';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { origin } from '@/modules/identity/google';
import { AccessError, InputError } from '@/modules/identity/policy';
import { sessionToken } from '@/modules/identity/request';
import {
  cancelOrder,
  copyQuotation,
  createOrderFromQuotation,
  createQuotation,
  transitionQuotation,
  updateQuotationDraft,
} from './quotation-service';
import {
  addLeadNote,
  assignLead,
  changeLeadStage,
  createLead,
  setLeadFollowUp,
  updateLead,
} from './service';

export interface SalesActionResult {
  ok: boolean;
  message: string;
}

const MAX_LINES_PAYLOAD = 80_000;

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

function done(message: string): SalesActionResult {
  revalidatePath('/sales', 'layout');
  return { ok: true, message };
}

const denied: SalesActionResult = { ok: false, message: 'Access denied.' };

type Action = (previous: SalesActionResult | null, form: FormData) => Promise<SalesActionResult>;

/** Wraps an action with the same-origin check and uniform error reporting. */
function guarded(work: (form: FormData, token: string | undefined) => Promise<string>): Action {
  return async (_previous, form) => {
    if (!(await verifySameOrigin())) return denied;
    try {
      return done(await work(form, await sessionToken()));
    } catch (error) {
      return { ok: false, message: failureMessage(error) };
    }
  };
}

/** Like guarded(), but navigates to the returned path once the work has committed. */
function guardedRedirect(work: (form: FormData, token: string | undefined) => Promise<string>): Action {
  return async (_previous, form) => {
    if (!(await verifySameOrigin())) return denied;
    let destination: string;
    try {
      destination = await work(form, await sessionToken());
    } catch (error) {
      return { ok: false, message: failureMessage(error) };
    }
    revalidatePath('/sales', 'layout');
    redirect(destination);
  };
}

function leadFields(form: FormData) {
  return {
    businessName: readText(form, 'businessName'),
    contactName: readText(form, 'contactName'),
    phone: readText(form, 'phone'),
    email: readText(form, 'email'),
    source: readText(form, 'source'),
    sourceDetail: readText(form, 'sourceDetail'),
    estimatedValue: readText(form, 'estimatedValue'),
    currency: readText(form, 'currency'),
    notes: readText(form, 'notes'),
  };
}

const createLeadActionImpl = guardedRedirect(async (form, token) => {
  const lead = await createLead(token, {
    ...leadFields(form),
    ownerId: readText(form, 'ownerId'),
    nextFollowUpOn: readText(form, 'nextFollowUpOn'),
  });
  return `/sales/leads/${lead.id}`;
});

const updateLeadActionImpl = guarded(async (form, token) => {
  await updateLead(token, {
    ...leadFields(form),
    leadId: readText(form, 'leadId'),
    expectedVersion: readText(form, 'expectedVersion'),
  });
  return 'Lead details saved.';
});

const changeLeadStageActionImpl = guarded(async (form, token) => {
  const result = await changeLeadStage(token, {
    leadId: readText(form, 'leadId'),
    stage: readText(form, 'stage'),
    note: readText(form, 'note'),
    expectedVersion: readText(form, 'expectedVersion'),
  });
  return `Lead moved to ${result.stage}.`;
});

const addLeadNoteActionImpl = guarded(async (form, token) => {
  await addLeadNote(token, { leadId: readText(form, 'leadId'), note: readText(form, 'note') });
  return 'Note added.';
});

const setFollowUpActionImpl = guarded(async (form, token) => {
  await setLeadFollowUp(token, {
    leadId: readText(form, 'leadId'),
    date: readText(form, 'date'),
    note: readText(form, 'note'),
    expectedVersion: readText(form, 'expectedVersion'),
  });
  return 'Follow-up saved.';
});

const assignLeadActionImpl = guarded(async (form, token) => {
  await assignLead(token, {
    leadId: readText(form, 'leadId'),
    ownerId: readText(form, 'ownerId'),
    expectedVersion: readText(form, 'expectedVersion'),
  });
  return 'Lead reassigned.';
});

function quotationFields(form: FormData) {
  const payload = readText(form, 'lines');
  if (payload.length > MAX_LINES_PAYLOAD) throw new InputError('The quotation is too large.');
  let lines: unknown;
  try {
    lines = JSON.parse(payload);
  } catch {
    throw new InputError('The line items could not be read. Reload and try again.');
  }
  return {
    currency: readText(form, 'currency'),
    validUntil: readText(form, 'validUntil'),
    terms: readText(form, 'terms'),
    lines,
  };
}

const saveQuotationActionImpl = guardedRedirect(async (form, token) => {
  const quotationId = readText(form, 'quotationId');
  if (quotationId) {
    const result = await updateQuotationDraft(token, {
      ...quotationFields(form),
      quotationId,
      expectedVersion: readText(form, 'expectedVersion'),
    });
    return `/sales/quotations/${result.id}`;
  }
  const result = await createQuotation(token, { ...quotationFields(form), leadId: readText(form, 'leadId') });
  return `/sales/quotations/${result.id}`;
});

const transitionQuotationActionImpl = guarded(async (form, token) => {
  const result = await transitionQuotation(token, {
    quotationId: readText(form, 'quotationId'),
    action: readText(form, 'action'),
    note: readText(form, 'note'),
    expectedVersion: readText(form, 'expectedVersion'),
  });
  return `Quotation is now ${result.status.replaceAll('_', ' ')}.`;
});

const copyQuotationActionImpl = guardedRedirect(async (form, token) => {
  const result = await copyQuotation(token, { quotationId: readText(form, 'quotationId') });
  return `/sales/quotations/${result.id}/edit`;
});

const createOrderActionImpl = guardedRedirect(async (form, token) => {
  const result = await createOrderFromQuotation(token, { quotationId: readText(form, 'quotationId') });
  return `/sales/orders/${result.id}`;
});

const cancelOrderActionImpl = guarded(async (form, token) => {
  await cancelOrder(token, {
    orderId: readText(form, 'orderId'),
    reason: readText(form, 'reason'),
    expectedVersion: readText(form, 'expectedVersion'),
  });
  return 'Order cancelled.';
});

// Next.js requires every export of a "use server" file to be an async function declaration.
export async function createLeadAction(previous: SalesActionResult | null, form: FormData): Promise<SalesActionResult> {
  return createLeadActionImpl(previous, form);
}

export async function updateLeadAction(previous: SalesActionResult | null, form: FormData): Promise<SalesActionResult> {
  return updateLeadActionImpl(previous, form);
}

export async function changeLeadStageAction(previous: SalesActionResult | null, form: FormData): Promise<SalesActionResult> {
  return changeLeadStageActionImpl(previous, form);
}

export async function addLeadNoteAction(previous: SalesActionResult | null, form: FormData): Promise<SalesActionResult> {
  return addLeadNoteActionImpl(previous, form);
}

export async function setFollowUpAction(previous: SalesActionResult | null, form: FormData): Promise<SalesActionResult> {
  return setFollowUpActionImpl(previous, form);
}

export async function assignLeadAction(previous: SalesActionResult | null, form: FormData): Promise<SalesActionResult> {
  return assignLeadActionImpl(previous, form);
}

export async function saveQuotationAction(previous: SalesActionResult | null, form: FormData): Promise<SalesActionResult> {
  return saveQuotationActionImpl(previous, form);
}

export async function transitionQuotationAction(previous: SalesActionResult | null, form: FormData): Promise<SalesActionResult> {
  return transitionQuotationActionImpl(previous, form);
}

export async function copyQuotationAction(previous: SalesActionResult | null, form: FormData): Promise<SalesActionResult> {
  return copyQuotationActionImpl(previous, form);
}

export async function createOrderAction(previous: SalesActionResult | null, form: FormData): Promise<SalesActionResult> {
  return createOrderActionImpl(previous, form);
}

export async function cancelOrderAction(previous: SalesActionResult | null, form: FormData): Promise<SalesActionResult> {
  return cancelOrderActionImpl(previous, form);
}
