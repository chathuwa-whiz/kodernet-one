'use server';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { ActionResult } from '@/components/shared/action-dialog';
import { origin } from '@/modules/identity/google';
import { AccessError, InputError } from '@/modules/identity/policy';
import { sessionToken } from '@/modules/identity/request';
import {
  addTicketNote,
  assignInstallationJob,
  assignTicket,
  cancelInstallationJob,
  changeTicketPriority,
  completeInstallationJob,
  createInstallationJob,
  createTicket,
  linkTicketContext,
  linkWarrantyDevice,
  registerWarranty,
  startInstallationJob,
  transitionTicketStatus,
  voidWarranty,
} from './service';
import {
  installationNumber,
  TICKET_STATUS_LABELS,
  ticketNumber,
  warrantyNumber,
} from './types';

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

function refreshSupport(opts?: {
  ticketId?: number;
  jobId?: number;
  customerId?: string | number;
  machineId?: string;
}) {
  revalidatePath('/support');
  if (opts?.ticketId) revalidatePath(`/support/tickets/${opts.ticketId}`);
  if (opts?.jobId) revalidatePath(`/support/installations/${opts.jobId}`);
  const cid = Number(opts?.customerId);
  if (Number.isSafeInteger(cid) && cid > 0) {
    revalidatePath(`/customers/${cid}`);
  }
  const mid = typeof opts?.machineId === 'string' ? opts.machineId.trim() : '';
  if (mid) {
    revalidatePath(`/licensing/devices/${encodeURIComponent(mid)}`);
  }
}

export async function createTicketAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  const customerId = readText(form, 'customerId');
  const machineId = readText(form, 'machineId');
  let id: number;
  try {
    ({ id } = await createTicket(await sessionToken(), {
      customerId,
      machineId,
      installationJobId: readText(form, 'installationJobId'),
      warrantyId: readText(form, 'warrantyId'),
      category: readText(form, 'category'),
      priority: readText(form, 'priority'),
      subject: readText(form, 'subject'),
      description: readText(form, 'description'),
      assignedToId: readText(form, 'assignedToId'),
    }));
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
  refreshSupport({ ticketId: id, customerId, machineId });
  redirect(`/support/tickets/${id}`);
}

export async function transitionTicketAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const result = await transitionTicketStatus(await sessionToken(), {
      ticketId: readText(form, 'ticketId'),
      status: readText(form, 'status'),
      note: readText(form, 'note'),
      resolutionNote: readText(form, 'resolutionNote'),
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshSupport({
      ticketId: result.id,
      customerId: readText(form, 'customerId'),
      machineId: readText(form, 'machineId'),
    });
    return {
      ok: true,
      message: `${ticketNumber(result.id)} marked ${TICKET_STATUS_LABELS[result.status].toLowerCase()}.`,
    };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function assignTicketAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const result = await assignTicket(await sessionToken(), {
      ticketId: readText(form, 'ticketId'),
      assignedToId: readText(form, 'assignedToId'),
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshSupport({ ticketId: result.id });
    return { ok: true, message: `${ticketNumber(result.id)} assignment updated.` };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function priorityTicketAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const result = await changeTicketPriority(await sessionToken(), {
      ticketId: readText(form, 'ticketId'),
      priority: readText(form, 'priority'),
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshSupport({ ticketId: result.id });
    return {
      ok: true,
      message: `${ticketNumber(result.id)} priority updated to ${result.priority}.`,
    };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function addTicketNoteAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const result = await addTicketNote(await sessionToken(), {
      ticketId: readText(form, 'ticketId'),
      note: readText(form, 'note'),
    });
    refreshSupport({ ticketId: result.id });
    return { ok: true, message: 'Note added to ticket timeline.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function linkTicketContextAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const result = await linkTicketContext(await sessionToken(), {
      ticketId: readText(form, 'ticketId'),
      machineId: readText(form, 'machineId'),
      installationJobId: readText(form, 'installationJobId'),
      warrantyId: readText(form, 'warrantyId'),
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshSupport({
      ticketId: result.id,
      customerId: readText(form, 'customerId'),
      machineId: readText(form, 'machineId'),
    });
    return { ok: true, message: `${ticketNumber(result.id)} links updated.` };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function createInstallationAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  const customerId = readText(form, 'customerId');
  const machineId = readText(form, 'machineId');
  let id: number;
  try {
    ({ id } = await createInstallationJob(await sessionToken(), {
      customerId,
      orderId: readText(form, 'orderId'),
      machineId,
      siteAddress: readText(form, 'siteAddress'),
      contactName: readText(form, 'contactName'),
      contactPhone: readText(form, 'contactPhone'),
      scheduledDate: readText(form, 'scheduledDate'),
      assignedToId: readText(form, 'assignedToId'),
      notes: readText(form, 'notes'),
    }));
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
  refreshSupport({ jobId: id, customerId, machineId });
  redirect(`/support/installations/${id}`);
}

export async function assignInstallationAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const result = await assignInstallationJob(await sessionToken(), {
      jobId: readText(form, 'jobId'),
      assignedToId: readText(form, 'assignedToId'),
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshSupport({ jobId: result.id });
    return { ok: true, message: `${installationNumber(result.id)} technician updated.` };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function startInstallationAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const machineId = readText(form, 'machineId');
    const result = await startInstallationJob(await sessionToken(), {
      jobId: readText(form, 'jobId'),
      machineId,
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshSupport({
      jobId: result.id,
      customerId: readText(form, 'customerId'),
      machineId,
    });
    return { ok: true, message: `${installationNumber(result.id)} started.` };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function completeInstallationAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const machineId = readText(form, 'machineId');
    const result = await completeInstallationJob(await sessionToken(), {
      jobId: readText(form, 'jobId'),
      machineId,
      handoverNote: readText(form, 'handoverNote'),
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshSupport({
      jobId: result.id,
      customerId: readText(form, 'customerId'),
      machineId,
    });
    return { ok: true, message: `${installationNumber(result.id)} handover completed.` };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function cancelInstallationAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const result = await cancelInstallationJob(await sessionToken(), {
      jobId: readText(form, 'jobId'),
      reason: readText(form, 'reason'),
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshSupport({
      jobId: result.id,
      customerId: readText(form, 'customerId'),
    });
    return { ok: true, message: `${installationNumber(result.id)} cancelled.` };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function registerWarrantyAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const customerId = readText(form, 'customerId');
    const machineId = readText(form, 'machineId');
    const result = await registerWarranty(await sessionToken(), {
      customerId,
      machineId,
      productId: readText(form, 'productId'),
      orderId: readText(form, 'orderId'),
      itemName: readText(form, 'itemName'),
      serialNumber: readText(form, 'serialNumber'),
      warrantyMonths: readText(form, 'warrantyMonths'),
      startDate: readText(form, 'startDate'),
      notes: readText(form, 'notes'),
    });
    refreshSupport({ customerId, machineId });
    return { ok: true, message: `Registered warranty ${warrantyNumber(result.id)}.` };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function linkWarrantyDeviceAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const machineId = readText(form, 'machineId');
    const result = await linkWarrantyDevice(await sessionToken(), {
      warrantyId: readText(form, 'warrantyId'),
      machineId,
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshSupport({
      customerId: readText(form, 'customerId'),
      machineId,
    });
    return { ok: true, message: `${warrantyNumber(result.id)} linked to device.` };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function voidWarrantyAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const result = await voidWarranty(await sessionToken(), {
      warrantyId: readText(form, 'warrantyId'),
      reason: readText(form, 'reason'),
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshSupport({
      customerId: readText(form, 'customerId'),
      machineId: readText(form, 'machineId'),
    });
    return { ok: true, message: `${warrantyNumber(result.id)} voided.` };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}
