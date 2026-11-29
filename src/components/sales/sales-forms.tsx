'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  CalendarClock,
  CheckCheck,
  Copy,
  PackageCheck,
  Pencil,
  Plus,
  Send,
  UserRoundCog,
  Undo2,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  addLeadNoteAction,
  assignLeadAction,
  cancelOrderAction,
  changeLeadStageAction,
  copyQuotationAction,
  createLeadAction,
  createOrderAction,
  setFollowUpAction,
  transitionQuotationAction,
  updateLeadAction,
  type SalesActionResult,
} from '@/modules/sales/actions';
import {
  LEAD_MANUAL_TRANSITIONS,
  LEAD_SOURCES,
  LEAD_SOURCE_LABELS,
  LEAD_STAGE_LABELS,
  type LeadDetail,
  type OwnerOption,
  type QuotationAction,
} from '@/modules/sales/types';

import {
  ActionDialog,
  Field,
  Hidden,
  ResultMessage,
  selectClass,
  textareaClass,
} from '@/components/shared/action-dialog';

export { Field, ResultMessage };

function LeadFields({ lead }: { lead?: LeadDetail }) {
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Business name">
          <Input name="businessName" required maxLength={120} defaultValue={lead?.businessName} autoComplete="off" />
        </Field>
        <Field label="Contact person">
          <Input name="contactName" required maxLength={120} defaultValue={lead?.contactName} autoComplete="off" />
        </Field>
        <Field label="Phone">
          <Input name="phone" type="tel" maxLength={20} defaultValue={lead?.phone ?? ''} autoComplete="off" />
        </Field>
        <Field label="Email">
          <Input name="email" type="email" maxLength={254} defaultValue={lead?.email ?? ''} autoComplete="off" />
        </Field>
      </div>
      <p className="-mt-1 text-xs text-muted-foreground">Enter a phone number, an email address, or both.</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Source">
          <select name="source" defaultValue={lead?.source ?? 'referral'} className={selectClass}>
            {LEAD_SOURCES.map((source) => (
              <option key={source} value={source}>
                {LEAD_SOURCE_LABELS[source]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Source detail (optional)">
          <Input name="sourceDetail" maxLength={200} defaultValue={lead?.sourceDetail ?? ''} placeholder="Who referred them, which campaign…" />
        </Field>
        <Field label="Estimated value (optional)" hint="A pipeline estimate, not revenue.">
          <Input
            name="estimatedValue"
            inputMode="decimal"
            maxLength={20}
            defaultValue={lead?.estimatedValue ?? ''}
            placeholder="450000.00"
          />
        </Field>
        <Field label="Currency">
          <Input name="currency" maxLength={3} pattern="[A-Za-z]{3}" defaultValue={lead?.currency ?? 'LKR'} required />
        </Field>
      </div>
      <Field label="Notes (optional)">
        <textarea name="notes" maxLength={1000} defaultValue={lead?.notes ?? ''} className={textareaClass} />
      </Field>
    </>
  );
}

export function AddLeadDialog({ owners, today }: { owners: OwnerOption[]; today: string }) {
  return (
    <ActionDialog
      wide
      title="New lead"
      description="Record a prospect. Leads are separate from customers; convert one by confirming an order."
      action={createLeadAction}
      submitLabel="Create lead"
      pendingLabel="Creating…"
      trigger={
        <Button size="sm">
          <Plus className="size-4" />
          New lead
        </Button>
      }
    >
      <LeadFields />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Owner">
          <select name="ownerId" defaultValue="" className={selectClass}>
            <option value="">Me</option>
            {owners.map((owner) => (
              <option key={owner.id} value={owner.id}>
                {owner.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="First follow-up (optional)">
          <Input name="nextFollowUpOn" type="date" min={today} />
        </Field>
      </div>
    </ActionDialog>
  );
}

export function EditLeadDialog({ lead }: { lead: LeadDetail }) {
  return (
    <ActionDialog
      wide
      title="Edit lead details"
      description="Changes are recorded on the lead timeline."
      action={updateLeadAction}
      submitLabel="Save details"
      trigger={
        <Button size="xs" variant="ghost">
          <Pencil className="size-3" />
          Edit
        </Button>
      }
    >
      <Hidden values={{ leadId: lead.id, expectedVersion: lead.version }} />
      <LeadFields lead={lead} />
    </ActionDialog>
  );
}

export function StageDialog({ lead }: { lead: LeadDetail }) {
  const targets = LEAD_MANUAL_TRANSITIONS[lead.stage];
  if (!targets.length) return null;
  const noteRequired = (stage: string) => stage === 'lost' || lead.stage === 'lost';
  return (
    <StageDialogInner lead={lead} targets={targets} noteRequired={noteRequired} />
  );
}

function StageDialogInner({
  lead,
  targets,
  noteRequired,
}: {
  lead: LeadDetail;
  targets: readonly string[];
  noteRequired: (stage: string) => boolean;
}) {
  const [target, setTarget] = useState(targets[0]);
  return (
    <ActionDialog
      title="Change lead stage"
      description={`Currently ${LEAD_STAGE_LABELS[lead.stage].toLowerCase()}. A lead becomes won only when an order is confirmed.`}
      action={changeLeadStageAction}
      submitLabel="Move lead"
      destructive={target === 'lost'}
      trigger={
        <Button size="sm" variant="outline">
          <ArrowRightLeft className="size-4" />
          Change stage
        </Button>
      }
    >
      <Hidden values={{ leadId: lead.id, expectedVersion: lead.version }} />
      <Field label="Move to">
        <select
          name="stage"
          value={target}
          onChange={(event) => setTarget(event.target.value)}
          className={selectClass}
        >
          {targets.map((stage) => (
            <option key={stage} value={stage}>
              {LEAD_STAGE_LABELS[stage as keyof typeof LEAD_STAGE_LABELS]}
            </option>
          ))}
        </select>
      </Field>
      <Field label={noteRequired(target) ? 'Reason (required)' : 'Note (optional)'}>
        <textarea name="note" maxLength={400} required={noteRequired(target)} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function FollowUpDialog({ lead, today }: { lead: LeadDetail; today: string }) {
  return (
    <ActionDialog
      title="Next follow-up"
      description="Leave the date empty to clear the follow-up."
      action={setFollowUpAction}
      submitLabel="Save follow-up"
      trigger={
        <Button size="sm" variant="outline">
          <CalendarClock className="size-4" />
          Follow-up
        </Button>
      }
    >
      <Hidden values={{ leadId: lead.id, expectedVersion: lead.version }} />
      <Field label="Date">
        <Input name="date" type="date" min={today} defaultValue={lead.nextFollowUpOn ?? ''} />
      </Field>
      <Field label="Note (optional)">
        <Input name="note" maxLength={400} placeholder="Call to confirm demo time" />
      </Field>
    </ActionDialog>
  );
}

export function AssignDialog({ lead, owners }: { lead: LeadDetail; owners: OwnerOption[] }) {
  if (!owners.length) return null;
  return (
    <ActionDialog
      title="Reassign lead"
      description="The new owner is recorded on the lead timeline."
      action={assignLeadAction}
      submitLabel="Reassign"
      trigger={
        <Button size="sm" variant="outline">
          <UserRoundCog className="size-4" />
          Reassign
        </Button>
      }
    >
      <Hidden values={{ leadId: lead.id, expectedVersion: lead.version }} />
      <Field label="Owner">
        <select name="ownerId" defaultValue={lead.ownerId ?? ''} className={selectClass} required>
          {owners.map((owner) => (
            <option key={owner.id} value={owner.id}>
              {owner.name}
            </option>
          ))}
        </select>
      </Field>
    </ActionDialog>
  );
}

export function LeadNoteForm({ leadId }: { leadId: number }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<SalesActionResult | null, FormData>(addLeadNoteAction, null);
  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);
  return (
    <form ref={formRef} action={action} className="space-y-2">
      <input type="hidden" name="leadId" value={leadId} />
      <label className="grid gap-1 text-xs font-medium text-foreground">
        <span>Add a note</span>
        <textarea name="note" required minLength={2} maxLength={1000} className={textareaClass} placeholder="What happened, what was agreed…" />
      </label>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" variant="secondary" disabled={pending}>
          {pending ? 'Saving…' : 'Add note'}
        </Button>
        <ResultMessage state={state} />
      </div>
    </form>
  );
}

const ACTION_COPY: Record<
  QuotationAction,
  { label: string; icon: React.ComponentType<{ className?: string }>; title: string; description: string; noteLabel: string; noteRequired: boolean; destructive?: boolean; variant: 'default' | 'outline' | 'ghost' | 'destructive' }
> = {
  submit: {
    label: 'Submit',
    icon: Send,
    title: 'Submit quotation',
    description: 'Totals and lines are locked once submitted. Discounts above the approval threshold go to an independent approver first.',
    noteLabel: 'Note (optional)',
    noteRequired: false,
    variant: 'default',
  },
  approve: {
    label: 'Approve discount',
    icon: CheckCheck,
    title: 'Approve discount',
    description: 'You are confirming that this discount is justified. The quotation is then issued to the customer.',
    noteLabel: 'Note (optional)',
    noteRequired: false,
    variant: 'default',
  },
  return: {
    label: 'Return to draft',
    icon: Undo2,
    title: 'Return to draft',
    description: 'The creator can revise the lines and submit again.',
    noteLabel: 'Reason (required)',
    noteRequired: true,
    variant: 'outline',
  },
  accept: {
    label: 'Mark accepted',
    icon: CheckCheck,
    title: 'Record customer acceptance',
    description: 'Only record this once the customer has agreed. An accepted quotation can be confirmed as an order.',
    noteLabel: 'How was it accepted? (optional)',
    noteRequired: false,
    variant: 'default',
  },
  reject: {
    label: 'Mark rejected',
    icon: XCircle,
    title: 'Record customer rejection',
    description: 'The quotation closes. You can copy it to quote again.',
    noteLabel: 'Reason (required)',
    noteRequired: true,
    variant: 'outline',
  },
  expire: {
    label: 'Mark expired',
    icon: CalendarClock,
    title: 'Mark as expired',
    description: 'The valid-until date has passed. You can copy the quotation to quote again.',
    noteLabel: 'Note (optional)',
    noteRequired: false,
    variant: 'outline',
  },
  cancel: {
    label: 'Cancel',
    icon: XCircle,
    title: 'Cancel quotation',
    description: 'A cancelled quotation cannot be reopened. You can copy it to start again.',
    noteLabel: 'Reason (required)',
    noteRequired: true,
    destructive: true,
    variant: 'ghost',
  },
};

export function QuotationActionButton({
  quotationId,
  version,
  action,
  label,
}: {
  quotationId: number;
  version: number;
  action: QuotationAction;
  label?: string;
}) {
  const copy = ACTION_COPY[action];
  const Icon = copy.icon;
  return (
    <ActionDialog
      title={copy.title}
      description={copy.description}
      action={transitionQuotationAction}
      submitLabel={label ?? copy.label}
      destructive={copy.destructive}
      trigger={
        <Button size="sm" variant={copy.variant}>
          <Icon className="size-4" />
          {label ?? copy.label}
        </Button>
      }
    >
      <Hidden values={{ quotationId, action, expectedVersion: version }} />
      <Field label={copy.noteLabel}>
        <textarea name="note" maxLength={400} required={copy.noteRequired} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function CopyQuotationButton({ quotationId }: { quotationId: number }) {
  const [state, action, pending] = useActionState<SalesActionResult | null, FormData>(copyQuotationAction, null);
  return (
    <form action={action} className="inline-flex items-center gap-2">
      <input type="hidden" name="quotationId" value={quotationId} />
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        <Copy className="size-4" />
        {pending ? 'Copying…' : 'Copy as new draft'}
      </Button>
      {state && !state.ok ? <ResultMessage state={state} /> : null}
    </form>
  );
}

export function CreateOrderButton({ quotationId, total }: { quotationId: number; total: string }) {
  return (
    <ActionDialog
      title="Confirm order"
      description={`This creates one order for ${total} from the accepted quotation. Prices, discounts and terms are copied and cannot be changed afterwards. Invoicing and payment come later.`}
      action={createOrderAction}
      submitLabel="Confirm order"
      pendingLabel="Confirming…"
      trigger={
        <Button size="sm">
          <PackageCheck className="size-4" />
          Confirm order
        </Button>
      }
    >
      <Hidden values={{ quotationId }} />
      <p className="text-xs text-muted-foreground">Confirming twice is safe: the same order is returned.</p>
    </ActionDialog>
  );
}

export function CancelOrderDialog({ orderId, version }: { orderId: number; version: number }) {
  return (
    <ActionDialog
      title="Cancel order"
      description="The order and its copied lines stay on record as cancelled. The lead remains won and the quotation stays accepted; copy the quotation to quote again."
      action={cancelOrderAction}
      submitLabel="Cancel order"
      destructive
      trigger={
        <Button size="sm" variant="destructive">
          <XCircle className="size-4" />
          Cancel order
        </Button>
      }
    >
      <Hidden values={{ orderId, expectedVersion: version }} />
      <Field label="Reason (recorded in the audit log)">
        <textarea name="reason" required minLength={3} maxLength={400} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}
