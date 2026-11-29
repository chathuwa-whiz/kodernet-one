'use server';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { ActionResult } from '@/components/shared/action-dialog';
import { origin } from '@/modules/identity/google';
import { AccessError, InputError } from '@/modules/identity/policy';
import { sessionToken } from '@/modules/identity/request';
import {
  addCustomerContact,
  convertLeadToCustomer,
  createCustomer,
  linkLeadToCustomer,
  linkLicenseToCustomer,
  setContactActive,
  setCustomerStatus,
  setPrimaryContact,
  unlinkLeadFromCustomer,
  unlinkLicenseFromCustomer,
  updateCustomer,
} from './service';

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

function refreshCustomer(customerId?: number, leadId?: number) {
  revalidatePath('/customers');
  if (customerId) revalidatePath(`/customers/${customerId}`);
  if (leadId) {
    revalidatePath('/sales');
    revalidatePath(`/sales/leads/${leadId}`);
  }
}

export async function createCustomerAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  let id: number;
  try {
    ({ id } = await createCustomer(await sessionToken(), {
      businessName: readText(form, 'businessName'),
      address: readText(form, 'address'),
      city: readText(form, 'city'),
      registrationNo: readText(form, 'registrationNo'),
      notes: readText(form, 'notes'),
      contactName: readText(form, 'contactName'),
      contactRole: readText(form, 'contactRole'),
      phone: readText(form, 'phone'),
      email: readText(form, 'email'),
    }));
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
  refreshCustomer(id);
  redirect(`/customers/${id}`);
}

export async function updateCustomerAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const { id } = await updateCustomer(await sessionToken(), {
      customerId: readText(form, 'customerId'),
      expectedVersion: readText(form, 'expectedVersion'),
      businessName: readText(form, 'businessName'),
      address: readText(form, 'address'),
      city: readText(form, 'city'),
      registrationNo: readText(form, 'registrationNo'),
      notes: readText(form, 'notes'),
    });
    refreshCustomer(id);
    return { ok: true, message: 'Customer details saved.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function setCustomerStatusAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const result = await setCustomerStatus(await sessionToken(), {
      customerId: readText(form, 'customerId'),
      expectedVersion: readText(form, 'expectedVersion'),
      status: readText(form, 'status'),
      reason: readText(form, 'reason'),
    });
    refreshCustomer(result.id);
    return {
      ok: true,
      message: result.status === 'inactive' ? 'Customer marked inactive.' : 'Customer reactivated.',
    };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function addContactAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const customerId = Number(readText(form, 'customerId'));
    await addCustomerContact(await sessionToken(), {
      customerId,
      name: readText(form, 'name'),
      roleTitle: readText(form, 'roleTitle'),
      phone: readText(form, 'phone'),
      email: readText(form, 'email'),
      isPrimary: form.get('isPrimary') !== null,
    });
    refreshCustomer(customerId);
    return { ok: true, message: 'Contact added.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function setPrimaryContactAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const customerId = Number(readText(form, 'customerId'));
    await setPrimaryContact(await sessionToken(), {
      customerId,
      contactId: readText(form, 'contactId'),
    });
    refreshCustomer(customerId);
    return { ok: true, message: 'Primary contact updated.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function setContactActiveAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const customerId = Number(readText(form, 'customerId'));
    const active = readText(form, 'active') === 'true';
    await setContactActive(await sessionToken(), {
      customerId,
      contactId: readText(form, 'contactId'),
      active,
    });
    refreshCustomer(customerId);
    return { ok: true, message: active ? 'Contact reactivated.' : 'Contact deactivated.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function convertLeadAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  let id: number;
  const leadId = Number(readText(form, 'leadId'));
  try {
    ({ id } = await convertLeadToCustomer(await sessionToken(), {
      leadId,
      address: readText(form, 'address'),
      city: readText(form, 'city'),
      registrationNo: readText(form, 'registrationNo'),
      notes: readText(form, 'notes'),
    }));
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
  refreshCustomer(id, leadId);
  redirect(`/customers/${id}`);
}

export async function linkLeadAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const result = await linkLeadToCustomer(await sessionToken(), {
      customerId: readText(form, 'customerId'),
      leadId: readText(form, 'leadId'),
    });
    refreshCustomer(result.customerId, result.leadId);
    return { ok: true, message: 'Lead linked.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function unlinkLeadAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const result = await unlinkLeadFromCustomer(await sessionToken(), {
      customerId: readText(form, 'customerId'),
      leadId: readText(form, 'leadId'),
      reason: readText(form, 'reason'),
    });
    refreshCustomer(result.customerId, result.leadId);
    return { ok: true, message: 'Lead unlinked.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function linkLicenseAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const result = await linkLicenseToCustomer(await sessionToken(), {
      customerId: readText(form, 'customerId'),
      licenseId: readText(form, 'licenseId'),
    });
    refreshCustomer(result.customerId);
    return { ok: true, message: 'License linked.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function unlinkLicenseAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const result = await unlinkLicenseFromCustomer(await sessionToken(), {
      customerId: readText(form, 'customerId'),
      licenseId: readText(form, 'licenseId'),
      reason: readText(form, 'reason'),
    });
    refreshCustomer(result.customerId);
    return { ok: true, message: 'License unlinked.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}
