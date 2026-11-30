'use client';

import { Ban, CheckSquare, Coins, GitBranchPlus, Pencil, Plus, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  ActionDialog,
  Field,
  Hidden,
  selectClass,
  textareaClass,
} from '@/components/shared/action-dialog';
import {
  attributeLeadToCampaignAction,
  createCampaignAction,
  createMarketingTaskAction,
  recordCampaignSpendAction,
  reverseCampaignSpendAction,
  transitionCampaignAction,
  updateCampaignAction,
  updateMarketingTaskStatusAction,
} from '@/modules/marketing/actions';
import {
  MARKETING_ATTRIBUTION_MODEL_LABELS,
  MARKETING_ATTRIBUTION_MODELS,
  MARKETING_CAMPAIGN_STATUS_LABELS,
  MARKETING_CAMPAIGN_TRANSITIONS,
  MARKETING_CHANNEL_LABELS,
  MARKETING_CHANNELS,
  MARKETING_TASK_STATUS_LABELS,
  MARKETING_TASK_STATUSES,
  MARKETING_TASK_TYPE_LABELS,
  MARKETING_TASK_TYPES,
  marketingSpendNumber,
  marketingTaskNumber,
  type MarketingCampaignDetail,
  type MarketingCampaignOption,
  type MarketingOption,
  type MarketingSpendRecord,
  type MarketingTaskRow,
} from '@/modules/marketing/types';

export function NewCampaignDialog({
  owners,
  today,
}: {
  owners: MarketingOption[];
  today: string;
}) {
  return (
    <ActionDialog
      wide
      title="New campaign"
      description="Define an online or offline campaign with an explicit attribution rule and optional budget."
      action={createCampaignAction}
      submitLabel="Create campaign"
      pendingLabel="Creating…"
      resetOnSuccess
      trigger={
        <Button size="sm" data-ui="new-campaign">
          <Plus className="size-4" />
          New campaign
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Campaign code" hint="2–40 chars (e.g. CAMP-FB-Q4)">
          <Input name="code" required maxLength={40} placeholder="CAMP-FB-Q4" autoComplete="off" />
        </Field>
        <Field label="Campaign name">
          <Input name="name" required maxLength={120} placeholder="Colombo POS Launch Q4" autoComplete="off" />
        </Field>
        <Field label="Channel">
          <select name="channel" defaultValue="facebook_ads" className={selectClass}>
            {MARKETING_CHANNELS.map((ch) => (
              <option key={ch} value={ch}>
                {MARKETING_CHANNEL_LABELS[ch]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Attribution model">
          <select name="attributionModel" defaultValue="explicit_first_touch" className={selectClass}>
            {MARKETING_ATTRIBUTION_MODELS.map((m) => (
              <option key={m} value={m}>
                {MARKETING_ATTRIBUTION_MODEL_LABELS[m]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Start date">
          <Input name="startDate" type="date" required defaultValue={today} />
        </Field>
        <Field label="End date (optional)">
          <Input name="endDate" type="date" />
        </Field>
        <Field label="Budget (optional)">
          <Input name="budget" inputMode="decimal" maxLength={20} placeholder="150000.00" />
        </Field>
        <Field label="Currency">
          <Input name="currency" required maxLength={3} defaultValue="LKR" autoComplete="off" />
        </Field>
        <Field label="Referral / QR code (optional)">
          <Input name="referralCode" maxLength={40} placeholder="REF-EXPO26" autoComplete="off" />
        </Field>
        <Field label="Owner (optional)">
          <select name="ownerId" defaultValue="" className={selectClass}>
            <option value="">Unassigned</option>
            {owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="UTM source (optional)">
          <Input name="utmSource" maxLength={80} placeholder="facebook" autoComplete="off" />
        </Field>
        <Field label="UTM medium / campaign (optional)">
          <div className="grid grid-cols-2 gap-2">
            <Input name="utmMedium" maxLength={80} placeholder="paid_social" autoComplete="off" />
            <Input name="utmCampaign" maxLength={80} placeholder="pos_q4" autoComplete="off" />
          </div>
        </Field>
      </div>
      <Field label="Notes & scope (optional)">
        <textarea name="notes" maxLength={1000} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function EditCampaignDialog({
  campaign,
  owners,
}: {
  campaign: MarketingCampaignDetail;
  owners: MarketingOption[];
}) {
  return (
    <ActionDialog
      wide
      title={`Edit ${campaign.code}`}
      description="Update campaign metadata, attribution tags or planned budget."
      action={updateCampaignAction}
      submitLabel="Save changes"
      pendingLabel="Saving…"
      trigger={
        <Button size="sm" variant="outline">
          <Pencil className="size-3.5" />
          Edit campaign
        </Button>
      }
    >
      <Hidden values={{ campaignId: campaign.id, expectedVersion: campaign.version }} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Campaign name">
          <Input name="name" required maxLength={120} defaultValue={campaign.name} />
        </Field>
        <Field label="Channel">
          <select name="channel" defaultValue={campaign.channel} className={selectClass}>
            {MARKETING_CHANNELS.map((ch) => (
              <option key={ch} value={ch}>
                {MARKETING_CHANNEL_LABELS[ch]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Attribution model">
          <select name="attributionModel" defaultValue={campaign.attributionModel} className={selectClass}>
            {MARKETING_ATTRIBUTION_MODELS.map((m) => (
              <option key={m} value={m}>
                {MARKETING_ATTRIBUTION_MODEL_LABELS[m]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Budget (optional)">
          <Input name="budget" inputMode="decimal" maxLength={20} defaultValue={campaign.budget ?? ''} />
        </Field>
        <Field label="Start date">
          <Input name="startDate" type="date" required defaultValue={campaign.startDate} />
        </Field>
        <Field label="End date (optional)">
          <Input name="endDate" type="date" defaultValue={campaign.endDate ?? ''} />
        </Field>
        <Field label="Referral / QR code (optional)">
          <Input name="referralCode" maxLength={40} defaultValue={campaign.referralCode ?? ''} />
        </Field>
        <Field label="Owner">
          <select name="ownerId" defaultValue={campaign.ownerId ?? ''} className={selectClass}>
            <option value="">Unassigned</option>
            {owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="UTM source">
          <Input name="utmSource" maxLength={80} defaultValue={campaign.utmSource ?? ''} />
        </Field>
        <Field label="UTM medium / campaign">
          <div className="grid grid-cols-2 gap-2">
            <Input name="utmMedium" maxLength={80} defaultValue={campaign.utmMedium ?? ''} />
            <Input name="utmCampaign" maxLength={80} defaultValue={campaign.utmCampaign ?? ''} />
          </div>
        </Field>
      </div>
      <Field label="Notes (optional)">
        <textarea name="notes" maxLength={1000} defaultValue={campaign.notes ?? ''} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function TransitionCampaignDialog({ campaign }: { campaign: MarketingCampaignDetail }) {
  const nextStates = MARKETING_CAMPAIGN_TRANSITIONS[campaign.status];
  if (!nextStates.length) return null;

  return (
    <ActionDialog
      title={`Change status · ${campaign.code}`}
      description="Transition campaign lifecycle state. Cancelled and completed campaigns cannot be edited."
      action={transitionCampaignAction}
      submitLabel="Update status"
      pendingLabel="Updating…"
      trigger={
        <Button size="sm" variant="outline" data-ui="transition-campaign">
          <Ban className="size-3.5" />
          Change status
        </Button>
      }
    >
      <Hidden values={{ campaignId: campaign.id, expectedVersion: campaign.version }} />
      <Field label="Next status">
        <select name="status" defaultValue={nextStates[0]} className={selectClass}>
          {nextStates.map((st) => (
            <option key={st} value={st}>
              {MARKETING_CAMPAIGN_STATUS_LABELS[st]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Note (required when cancelling)">
        <textarea name="note" maxLength={400} className={textareaClass} placeholder="Reason or milestone note…" />
      </Field>
    </ActionDialog>
  );
}

export function RecordSpendDialog({
  campaign,
  today,
}: {
  campaign: MarketingCampaignDetail;
  today: string;
}) {
  return (
    <ActionDialog
      title={`Log spend · ${campaign.code}`}
      description={`Record an append-only campaign cost entry in ${campaign.currency}.`}
      action={recordCampaignSpendAction}
      submitLabel="Record spend"
      pendingLabel="Recording…"
      resetOnSuccess
      trigger={
        <Button size="sm" data-ui="record-spend">
          <Coins className="size-4" />
          Record spend
        </Button>
      }
    >
      <Hidden values={{ campaignId: campaign.id, currency: campaign.currency }} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Spend date">
          <Input name="spendDate" type="date" required defaultValue={today} />
        </Field>
        <Field label={`Amount (${campaign.currency})`}>
          <Input name="amount" required inputMode="decimal" maxLength={20} placeholder="25000.00" />
        </Field>
        <Field label="Vendor / channel platform">
          <Input name="vendor" required maxLength={120} placeholder="Meta Ads / Print House" />
        </Field>
        <Field label="Reference (optional)">
          <Input name="reference" maxLength={80} placeholder="INV-META-091" />
        </Field>
      </div>
      <Field label="Note (optional)">
        <textarea name="note" maxLength={400} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function ReverseSpendDialog({ spend }: { spend: MarketingSpendRecord }) {
  return (
    <ActionDialog
      title={`Reverse ${marketingSpendNumber(spend.id)}`}
      description="Spend entries are never deleted. Record an audit reason to reverse this entry."
      action={reverseCampaignSpendAction}
      submitLabel="Reverse entry"
      pendingLabel="Reversing…"
      destructive
      trigger={
        <Button size="xs" variant="ghost">
          <RotateCcw className="size-3.5" />
          Reverse
        </Button>
      }
    >
      <Hidden values={{ spendId: spend.id }} />
      <Field label="Reason for reversal">
        <textarea name="reason" required maxLength={400} className={textareaClass} placeholder="Duplicate invoice entry…" />
      </Field>
    </ActionDialog>
  );
}

export function NewMarketingTaskDialog({
  campaigns,
  owners,
  presetCampaignId,
}: {
  campaigns: MarketingCampaignOption[];
  owners: MarketingOption[];
  presetCampaignId?: number;
}) {
  return (
    <ActionDialog
      wide
      title="New campaign task"
      description="Track creative, landing page, QR print or partner outreach deliverables."
      action={createMarketingTaskAction}
      submitLabel="Create task"
      pendingLabel="Creating…"
      resetOnSuccess
      trigger={
        <Button size="sm" variant="outline" data-ui="new-marketing-task">
          <CheckSquare className="size-4" />
          Add task
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {presetCampaignId ? (
          <Hidden values={{ campaignId: presetCampaignId }} />
        ) : (
          <Field label="Campaign">
            <select name="campaignId" required defaultValue={campaigns[0]?.id ?? ''} className={selectClass}>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Task type">
          <select name="taskType" defaultValue="creative" className={selectClass}>
            {MARKETING_TASK_TYPES.map((t) => (
              <option key={t} value={t}>
                {MARKETING_TASK_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Title">
          <Input name="title" required maxLength={160} placeholder="Print 500 QR table tents" />
        </Field>
        <Field label="Due date (optional)">
          <Input name="dueDate" type="date" />
        </Field>
        <Field label="Assignee (optional)">
          <select name="assigneeId" defaultValue="" className={selectClass}>
            <option value="">Unassigned</option>
            {owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Notes (optional)">
        <textarea name="notes" maxLength={1000} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function UpdateMarketingTaskDialog({ task }: { task: MarketingTaskRow }) {
  return (
    <ActionDialog
      title={`Update ${marketingTaskNumber(task.id)}`}
      description={task.title}
      action={updateMarketingTaskStatusAction}
      submitLabel="Save task"
      pendingLabel="Saving…"
      trigger={
        <Button size="xs" variant="outline">
          Update
        </Button>
      }
    >
      <Hidden values={{ taskId: task.id, expectedVersion: task.version }} />
      <Field label="Status">
        <select name="status" defaultValue={task.status} className={selectClass}>
          {MARKETING_TASK_STATUSES.map((st) => (
            <option key={st} value={st}>
              {MARKETING_TASK_STATUS_LABELS[st]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Notes (optional)">
        <textarea name="notes" maxLength={1000} defaultValue={task.notes ?? ''} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function AttributeLeadDialog({
  campaigns,
  leads,
  presetCampaignId,
}: {
  campaigns?: MarketingCampaignOption[];
  leads: MarketingOption[];
  presetCampaignId?: number;
}) {
  return (
    <ActionDialog
      wide
      title="Attribute lead to campaign"
      description="Explicitly link a Sales lead to a marketing campaign and UTM tag. Nothing is ever auto-matched by business name."
      action={attributeLeadToCampaignAction}
      submitLabel="Save attribution"
      pendingLabel="Saving…"
      resetOnSuccess
      trigger={
        <Button size="sm" variant="outline" data-ui="attribute-lead">
          <GitBranchPlus className="size-4" />
          Attribute lead
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Sales lead">
          <select name="leadId" required defaultValue={leads[0]?.id ?? ''} className={selectClass}>
            {leads.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </Field>
        {presetCampaignId ? (
          <Hidden values={{ campaignId: presetCampaignId }} />
        ) : (
          <Field label="Campaign (leave blank to clear)">
            <select name="campaignId" defaultValue={campaigns?.[0]?.id ?? ''} className={selectClass}>
              <option value="">None (clear attribution)</option>
              {(campaigns ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="UTM source (optional override)">
          <Input name="utmSource" maxLength={80} placeholder="facebook / qr_flyer" />
        </Field>
        <Field label="UTM medium (optional override)">
          <Input name="utmMedium" maxLength={80} placeholder="paid_social / print" />
        </Field>
      </div>
      <Field label="Attribution evidence / note">
        <Input
          name="attributionNote"
          maxLength={240}
          placeholder="Scanned QR flyer code or UTM capture note"
        />
      </Field>
    </ActionDialog>
  );
}
