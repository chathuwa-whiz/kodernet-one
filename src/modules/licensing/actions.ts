'use server';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { origin } from '@/modules/identity/google';
import { AccessError, InputError } from '@/modules/identity/policy';
import { sessionToken } from '@/modules/identity/request';
import {
  deleteUnusedLicense,
  dispatchDeviceCommands,
  extendLicenseInstallment,
  generateLicenses,
  renameDevice,
  revealLicenseKey,
  setLicenseActive,
  unbindLicense,
  updateLicenseDetails,
} from './service';

export interface LicensingActionResult {
  ok: boolean;
  message: string;
  generatedKeys?: {
    id: number;
    key: string;
    type: string;
    customerName: string | null;
  }[];
  revealedKey?: { id: number; key: string };
}

function failureMessage(error: unknown): string {
  if (error instanceof AccessError || error instanceof InputError) {
    return error.message;
  }
  return 'Request could not be completed. Verify the input and try again.';
}

async function verifySameOrigin(): Promise<boolean> {
  return (await headers()).get('origin') === origin();
}

function revalidateLicensingPaths(machineIds?: string[]) {
  revalidatePath('/licensing');
  revalidatePath('/dashboard');
  if (machineIds) {
    for (const id of machineIds.slice(0, 20)) {
      revalidatePath(`/licensing/devices/${encodeURIComponent(id)}`);
    }
  }
}

function readText(form: FormData, key: string): string {
  const val = form.get(key);
  if (val !== null && typeof val !== 'string') {
    throw new InputError('Invalid form input.');
  }
  return val ?? '';
}

export async function generateKeysAction(
  _prev: LicensingActionResult | null,
  form: FormData,
): Promise<LicensingActionResult> {
  if (!(await verifySameOrigin())) {
    return { ok: false, message: 'Access denied.' };
  }
  try {
    const res = await generateLicenses(await sessionToken(), {
      type: readText(form, 'type'),
      count: readText(form, 'count'),
      customerName: readText(form, 'customerName'),
      notes: readText(form, 'notes'),
    });
    revalidateLicensingPaths();
    return {
      ok: true,
      message: `Generated ${res.keys.length} license key${res.keys.length === 1 ? '' : 's'}.`,
      generatedKeys: res.keys,
    };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function revealKeyAction(
  licenseId: number,
): Promise<LicensingActionResult> {
  if (!(await verifySameOrigin())) {
    return { ok: false, message: 'Access denied.' };
  }
  try {
    const revealedKey = await revealLicenseKey(await sessionToken(), licenseId);
    revalidateLicensingPaths();
    return { ok: true, message: 'Activation key revealed.', revealedKey };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function extendLicenseAction(
  _prev: LicensingActionResult | null,
  form: FormData,
): Promise<LicensingActionResult> {
  if (!(await verifySameOrigin())) {
    return { ok: false, message: 'Access denied.' };
  }
  try {
    const machineId = readText(form, 'machineId');
    const result = await extendLicenseInstallment(await sessionToken(), {
      licenseId: readText(form, 'licenseId'),
      count: readText(form, 'count') || '1',
      expectedInstallmentsPaid: readText(form, 'expectedInstallmentsPaid'),
      reason: readText(form, 'reason'),
    });
    revalidateLicensingPaths(machineId ? [machineId] : undefined);
    return {
      ok: true,
      message: result.upgradedToLifetime
        ? 'All plan installments reached — license converted to lifetime entitlement.'
        : `Entitlement extended to installment #${result.installmentsPaid}.`,
    };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function updateLicenseAction(
  _prev: LicensingActionResult | null,
  form: FormData,
): Promise<LicensingActionResult> {
  if (!(await verifySameOrigin())) {
    return { ok: false, message: 'Access denied.' };
  }
  try {
    const machineId = readText(form, 'machineId');
    await updateLicenseDetails(await sessionToken(), {
      licenseId: readText(form, 'licenseId'),
      customerName: readText(form, 'customerName'),
      notes: readText(form, 'notes'),
    });
    revalidateLicensingPaths(machineId ? [machineId] : undefined);
    return { ok: true, message: 'License details saved.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function toggleLicenseActiveAction(
  _prev: LicensingActionResult | null,
  form: FormData,
): Promise<LicensingActionResult> {
  if (!(await verifySameOrigin())) {
    return { ok: false, message: 'Access denied.' };
  }
  try {
    const nextActive = readText(form, 'nextActive') === 'true';
    const machineId = readText(form, 'machineId');
    await setLicenseActive(await sessionToken(), {
      licenseId: readText(form, 'licenseId'),
      isActive: nextActive,
      reason: readText(form, 'reason'),
    });
    revalidateLicensingPaths(machineId ? [machineId] : undefined);
    return {
      ok: true,
      message: nextActive ? 'License reactivated.' : 'License deactivated.',
    };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function unbindLicenseAction(
  _prev: LicensingActionResult | null,
  form: FormData,
): Promise<LicensingActionResult> {
  if (!(await verifySameOrigin())) {
    return { ok: false, message: 'Access denied.' };
  }
  try {
    const machineId = readText(form, 'machineId');
    await unbindLicense(await sessionToken(), {
      licenseId: readText(form, 'licenseId'),
      reason: readText(form, 'reason'),
    });
    revalidateLicensingPaths(machineId ? [machineId] : undefined);
    return { ok: true, message: 'License unbound from device.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function deleteLicenseAction(
  _prev: LicensingActionResult | null,
  form: FormData,
): Promise<LicensingActionResult> {
  if (!(await verifySameOrigin())) {
    return { ok: false, message: 'Access denied.' };
  }
  try {
    await deleteUnusedLicense(await sessionToken(), {
      licenseId: readText(form, 'licenseId'),
      reason: readText(form, 'reason'),
    });
    revalidateLicensingPaths();
    return { ok: true, message: 'Unused license key deleted.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function renameDeviceAction(
  _prev: LicensingActionResult | null,
  form: FormData,
): Promise<LicensingActionResult> {
  if (!(await verifySameOrigin())) {
    return { ok: false, message: 'Access denied.' };
  }
  try {
    const machineId = readText(form, 'machineId');
    await renameDevice(await sessionToken(), {
      machineId,
      nickname: readText(form, 'nickname'),
    });
    revalidateLicensingPaths([machineId]);
    return { ok: true, message: 'Device nickname updated.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function sendCommandsAction(
  _prev: LicensingActionResult | null,
  form: FormData,
): Promise<LicensingActionResult> {
  if (!(await verifySameOrigin())) {
    return { ok: false, message: 'Access denied.' };
  }
  try {
    const rawIds = form.getAll('machineIds').filter((v): v is string => typeof v === 'string');
    const singleId = readText(form, 'machineId');
    const machineIds = rawIds.length > 0 ? rawIds : singleId ? [singleId] : [];
    const type = readText(form, 'type');
    const reason = readText(form, 'reason');

    const payload: Record<string, unknown> = {};
    if (type === 'lock') {
      payload.reason = readText(form, 'lockReason') || reason;
    } else if (type === 'message') {
      payload.title = readText(form, 'messageTitle');
      payload.body = readText(form, 'messageBody');
      payload.severity = readText(form, 'messageSeverity');
    } else if (type === 'extend_trial') {
      payload.days = readText(form, 'trialDays');
    }

    const res = await dispatchDeviceCommands(await sessionToken(), {
      machineIds,
      type,
      payload,
      reason,
    });
    revalidateLicensingPaths(machineIds);
    return {
      ok: true,
      message: `Queued "${res.type}" command for ${res.queued} device${res.queued === 1 ? '' : 's'}.`,
    };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}
