'use server';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { origin } from '@/modules/identity/google';
import { AccessError, InputError } from '@/modules/identity/policy';
import { sessionToken } from '@/modules/identity/request';
import {
  attributeLeadToCampaign,
  createCampaign,
  createMarketingTask,
  recordCampaignSpend,
  reverseCampaignSpend,
  transitionCampaign,
  updateCampaign,
  updateMarketingTaskStatus,
} from './service';

export interface MarketingActionResult {
  ok: boolean;
  message: string;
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

function done(message: string): MarketingActionResult {
  revalidatePath('/marketing', 'layout');
  revalidatePath('/sales', 'layout');
  return { ok: true, message };
}

const denied: MarketingActionResult = { ok: false, message: 'Access denied.' };

type Action = (
  previous: MarketingActionResult | null,
  form: FormData,
) => Promise<MarketingActionResult>;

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

function guardedRedirect(work: (form: FormData, token: string | undefined) => Promise<string>): Action {
  return async (_previous, form) => {
    if (!(await verifySameOrigin())) return denied;
    let destination: string;
    try {
      destination = await work(form, await sessionToken());
    } catch (error) {
      return { ok: false, message: failureMessage(error) };
    }
    revalidatePath('/marketing', 'layout');
    revalidatePath('/sales', 'layout');
    redirect(destination);
  };
}

export const createCampaignAction = guardedRedirect(async (form, token) => {
  const created = await createCampaign(token, {
    code: readText(form, 'code'),
    name: readText(form, 'name'),
    channel: readText(form, 'channel'),
    attributionModel: readText(form, 'attributionModel'),
    utmSource: readText(form, 'utmSource'),
    utmMedium: readText(form, 'utmMedium'),
    utmCampaign: readText(form, 'utmCampaign'),
    referralCode: readText(form, 'referralCode'),
    budget: readText(form, 'budget'),
    currency: readText(form, 'currency'),
    startDate: readText(form, 'startDate'),
    endDate: readText(form, 'endDate'),
    ownerId: readText(form, 'ownerId'),
    notes: readText(form, 'notes'),
  });
  return `/marketing/campaigns/${created.id}`;
});

export const updateCampaignAction = guarded(async (form, token) => {
  await updateCampaign(token, {
    campaignId: readText(form, 'campaignId'),
    expectedVersion: readText(form, 'expectedVersion'),
    name: readText(form, 'name'),
    channel: readText(form, 'channel'),
    attributionModel: readText(form, 'attributionModel'),
    utmSource: readText(form, 'utmSource'),
    utmMedium: readText(form, 'utmMedium'),
    utmCampaign: readText(form, 'utmCampaign'),
    referralCode: readText(form, 'referralCode'),
    budget: readText(form, 'budget'),
    startDate: readText(form, 'startDate'),
    endDate: readText(form, 'endDate'),
    ownerId: readText(form, 'ownerId'),
    notes: readText(form, 'notes'),
  });
  return 'Campaign updated.';
});

export const transitionCampaignAction = guarded(async (form, token) => {
  const res = await transitionCampaign(token, {
    campaignId: readText(form, 'campaignId'),
    status: readText(form, 'status'),
    expectedVersion: readText(form, 'expectedVersion'),
    note: readText(form, 'note'),
  });
  return `Campaign status updated to ${res.status}.`;
});

export const recordCampaignSpendAction = guarded(async (form, token) => {
  await recordCampaignSpend(token, {
    campaignId: readText(form, 'campaignId'),
    spendDate: readText(form, 'spendDate'),
    amount: readText(form, 'amount'),
    currency: readText(form, 'currency'),
    vendor: readText(form, 'vendor'),
    reference: readText(form, 'reference'),
    note: readText(form, 'note'),
  });
  return 'Campaign spend entry recorded.';
});

export const reverseCampaignSpendAction = guarded(async (form, token) => {
  await reverseCampaignSpend(token, {
    spendId: readText(form, 'spendId'),
    reason: readText(form, 'reason'),
  });
  return 'Campaign spend entry reversed.';
});

export const createMarketingTaskAction = guarded(async (form, token) => {
  await createMarketingTask(token, {
    campaignId: readText(form, 'campaignId'),
    title: readText(form, 'title'),
    taskType: readText(form, 'taskType'),
    dueDate: readText(form, 'dueDate'),
    assigneeId: readText(form, 'assigneeId'),
    notes: readText(form, 'notes'),
  });
  return 'Campaign task added.';
});

export const updateMarketingTaskStatusAction = guarded(async (form, token) => {
  const res = await updateMarketingTaskStatus(token, {
    taskId: readText(form, 'taskId'),
    status: readText(form, 'status'),
    expectedVersion: readText(form, 'expectedVersion'),
    notes: readText(form, 'notes'),
  });
  return `Task marked ${res.status.replaceAll('_', ' ')}.`;
});

export const attributeLeadToCampaignAction = guarded(async (form, token) => {
  const res = await attributeLeadToCampaign(token, {
    leadId: readText(form, 'leadId'),
    campaignId: readText(form, 'campaignId'),
    utmSource: readText(form, 'utmSource'),
    utmMedium: readText(form, 'utmMedium'),
    attributionNote: readText(form, 'attributionNote'),
  });
  return res.campaignId ? 'Lead attributed to campaign.' : 'Lead campaign attribution cleared.';
});
