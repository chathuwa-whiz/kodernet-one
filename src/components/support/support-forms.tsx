'use client';

import { useActionState, useRef, useState } from 'react';
import {
  Ban,
  CalendarPlus,
  CheckCircle2,
  Cpu,
  Link2,
  MessageSquarePlus,
  Play,
  ShieldPlus,
  SlidersHorizontal,
  TicketPlus,
  UserCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  ActionDialog,
  Field,
  Hidden,
  ResultMessage,
  selectClass,
  textareaClass,
  type ActionResult,
} from '@/components/shared/action-dialog';
import {
  addTicketNoteAction,
  assignInstallationAction,
  assignTicketAction,
  cancelInstallationAction,
  completeInstallationAction,
  createInstallationAction,
  createTicketAction,
  linkTicketContextAction,
  linkWarrantyDeviceAction,
  priorityTicketAction,
  registerWarrantyAction,
  startInstallationAction,
  transitionTicketAction,
  voidWarrantyAction,
} from '@/modules/support/actions';
import { customerNumber } from '@/modules/crm/types';
import {
  TICKET_CATEGORIES,
  TICKET_CATEGORY_LABELS,
  TICKET_PRIORITIES,
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
  TICKET_TRANSITIONS,
  WARRANTY_STATE_LABELS,
  deviceOptionLabel,
  type InstallationStatus,
  type SupportCustomerOption,
  type SupportDeviceOption,
  type SupportOrderOption,
  type SupportProductOption,
  type SupportStaffOption,
  type TicketPriority,
  type TicketStatus,
  type WarrantyDerivedState,
} from '@/modules/support/types';
import { installationNumber, warrantyNumber } from '@/modules/support/types';

function customerOptionLabel(c: SupportCustomerOption) {
  return `${customerNumber(c.id)} · ${c.businessName}`;
}

function DeviceSelect({
  name = 'machineId',
  devices,
  defaultValue,
  required,
  emptyLabel = 'No linked device yet',
}: {
  name?: string;
  devices: SupportDeviceOption[];
  defaultValue?: string | null;
  required?: boolean;
  emptyLabel?: string;
}) {
  return (
    <select
      name={name}
      defaultValue={defaultValue ?? ''}
      required={required}
      className={selectClass}
    >
      <option value="">{emptyLabel}</option>
      {devices.map((d) => (
        <option key={d.machineId} value={d.machineId}>
          {deviceOptionLabel(d)}
        </option>
      ))}
    </select>
  );
}

export function NewTicketDialog({
  customers,
  devices,
  staff,
  defaultCustomerId,
  defaultMachineId,
}: {
  customers: SupportCustomerOption[];
  devices: SupportDeviceOption[];
  staff: SupportStaffOption[];
  defaultCustomerId?: number;
  defaultMachineId?: string;
}) {
  return (
    <ActionDialog
      wide
      title="Open support ticket"
      description="Create a support case with automatic SLA tracking against the customer and optional POS terminal."
      action={createTicketAction}
      submitLabel="Open ticket"
      pendingLabel="Creating…"
      trigger={
        <Button size="sm" data-ui="new-ticket" disabled={!customers.length}>
          <TicketPlus className="size-4" />
          New ticket
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Customer">
          <select name="customerId" defaultValue={defaultCustomerId ? String(defaultCustomerId) : ''} required className={selectClass}>
            <option value="">Select active customer…</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {customerOptionLabel(c)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Category">
          <select name="category" defaultValue="pos_software" className={selectClass}>
            {TICKET_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {TICKET_CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Priority & SLA">
          <select name="priority" defaultValue="normal" className={selectClass}>
            {TICKET_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {TICKET_PRIORITY_LABELS[p]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Assign to (optional)">
          <select name="assignedToId" defaultValue="" className={selectClass}>
            <option value="">Unassigned</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="POS terminal (optional)">
        <DeviceSelect devices={devices} defaultValue={defaultMachineId} />
      </Field>
      <Field label="Subject">
        <Input
          name="subject"
          required
          minLength={3}
          maxLength={200}
          placeholder="Receipt printer offline on counter 1…"
          autoComplete="off"
        />
      </Field>
      <Field label="Issue details">
        <textarea
          name="description"
          required
          minLength={5}
          maxLength={2000}
          placeholder="Symptoms, error screen, store contact callback window…"
          className={textareaClass}
        />
      </Field>
    </ActionDialog>
  );
}

export function TicketStatusDialog({
  ticketId,
  currentStatus,
  expectedVersion,
  customerId,
  machineId,
}: {
  ticketId: number;
  currentStatus: TicketStatus;
  expectedVersion: number;
  customerId: number;
  machineId: string | null;
}) {
  const allowed = TICKET_TRANSITIONS[currentStatus];
  const [selected, setSelected] = useState<TicketStatus>(allowed[0] ?? currentStatus);
  const needsResolution = selected === 'resolved' || selected === 'closed';

  return (
    <ActionDialog
      title="Update ticket status"
      description="Closing or resolving a ticket requires a resolution summary."
      action={transitionTicketAction}
      submitLabel="Save status"
      pendingLabel="Saving…"
      resetOnSuccess
      trigger={
        <Button size="sm" data-ui="ticket-status-btn" disabled={allowed.length === 0}>
          <CheckCircle2 className="size-4" />
          Update status
        </Button>
      }
    >
      <Hidden
        values={{
          ticketId,
          expectedVersion,
          customerId,
          machineId: machineId ?? '',
        }}
      />
      <Field label="Next status">
        <select
          name="status"
          value={selected}
          onChange={(e) => setSelected(e.target.value as TicketStatus)}
          className={selectClass}
        >
          {allowed.map((s) => (
            <option key={s} value={s}>
              {TICKET_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </Field>
      {needsResolution && (
        <Field label="Resolution summary (required)">
          <textarea
            name="resolutionNote"
            required
            minLength={5}
            maxLength={1000}
            placeholder="Root cause and fix confirmed with the shop…"
            className={textareaClass}
          />
        </Field>
      )}
      <Field label="Timeline note (optional)">
        <Input name="note" maxLength={1000} placeholder="Additional handoff or wait context" autoComplete="off" />
      </Field>
    </ActionDialog>
  );
}

export function AssignTicketDialog({
  ticketId,
  currentAssigneeId,
  expectedVersion,
  staff,
}: {
  ticketId: number;
  currentAssigneeId: number | null;
  expectedVersion: number;
  staff: SupportStaffOption[];
}) {
  return (
    <ActionDialog
      title="Assign ticket"
      action={assignTicketAction}
      submitLabel="Save assignee"
      pendingLabel="Saving…"
      trigger={
        <Button size="sm" variant="outline" data-ui="ticket-assign-btn">
          <UserCheck className="size-4" />
          Assign
        </Button>
      }
    >
      <Hidden values={{ ticketId, expectedVersion }} />
      <Field label="Support owner">
        <select name="assignedToId" defaultValue={currentAssigneeId ? String(currentAssigneeId) : ''} className={selectClass}>
          <option value="">Unassigned</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </Field>
    </ActionDialog>
  );
}

export function TicketPriorityDialog({
  ticketId,
  currentPriority,
  expectedVersion,
  disabled,
}: {
  ticketId: number;
  currentPriority: TicketPriority;
  expectedVersion: number;
  disabled?: boolean;
}) {
  return (
    <ActionDialog
      title="Change priority"
      description="Recalculates the ticket's SLA deadline from now using the selected severity."
      action={priorityTicketAction}
      submitLabel="Update priority"
      pendingLabel="Updating…"
      trigger={
        <Button size="sm" variant="outline" data-ui="ticket-priority-btn" disabled={disabled}>
          <SlidersHorizontal className="size-4" />
          Priority
        </Button>
      }
    >
      <Hidden values={{ ticketId, expectedVersion }} />
      <Field label="Priority">
        <select name="priority" defaultValue={currentPriority} className={selectClass}>
          {TICKET_PRIORITIES.map((p) => (
            <option key={p} value={p} disabled={p === currentPriority}>
              {TICKET_PRIORITY_LABELS[p]}
            </option>
          ))}
        </select>
      </Field>
    </ActionDialog>
  );
}

export function TicketLinksDialog({
  ticketId,
  expectedVersion,
  customerId,
  currentMachineId,
  currentJobId,
  currentWarrantyId,
  devices,
  customerJobs,
  customerWarranties,
}: {
  ticketId: number;
  expectedVersion: number;
  customerId: number;
  currentMachineId: string | null;
  currentJobId: number | null;
  currentWarrantyId: number | null;
  devices: SupportDeviceOption[];
  customerJobs: { id: number; siteAddress: string; status: InstallationStatus }[];
  customerWarranties: { id: number; itemName: string; derivedState: WarrantyDerivedState }[];
}) {
  return (
    <ActionDialog
      wide
      title="Link POS device, installation or warranty"
      description="Attach this ticket to a registered PosInstallation terminal, installation job or warranty record belonging to the same customer."
      action={linkTicketContextAction}
      submitLabel="Save links"
      pendingLabel="Saving…"
      trigger={
        <Button size="sm" variant="outline" data-ui="ticket-links-btn">
          <Link2 className="size-4" />
          Link device / job
        </Button>
      }
    >
      <Hidden values={{ ticketId, expectedVersion, customerId }} />
      <Field label="POS terminal">
        <DeviceSelect devices={devices} defaultValue={currentMachineId} emptyLabel="None" />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Customer installation job">
          <select
            name="installationJobId"
            defaultValue={currentJobId ? String(currentJobId) : ''}
            className={selectClass}
          >
            <option value="">None</option>
            {customerJobs.map((j) => (
              <option key={j.id} value={j.id}>
                {installationNumber(j.id)} · {j.siteAddress}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Customer warranty">
          <select
            name="warrantyId"
            defaultValue={currentWarrantyId ? String(currentWarrantyId) : ''}
            className={selectClass}
          >
            <option value="">None</option>
            {customerWarranties.map((w) => (
              <option key={w.id} value={w.id}>
                {warrantyNumber(w.id)} · {w.itemName} ({WARRANTY_STATE_LABELS[w.derivedState]})
              </option>
            ))}
          </select>
        </Field>
      </div>
    </ActionDialog>
  );
}

export function TicketNoteForm({ ticketId }: { ticketId: number }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (prev, form) => {
      const result = await addTicketNoteAction(prev, form);
      if (result.ok) formRef.current?.reset();
      return result;
    },
    null,
  );

  return (
    <form ref={formRef} action={formAction} className="space-y-2" data-ui="ticket-note-form">
      <input type="hidden" name="ticketId" value={ticketId} />
      <Field label="Add internal support note">
        <textarea
          name="note"
          required
          minLength={2}
          maxLength={1500}
          placeholder="Call outcome, diagnostic findings, remote AnyDesk checks…"
          className={textareaClass}
        />
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ResultMessage state={state} />
        <Button type="submit" size="sm" variant="outline" disabled={pending}>
          <MessageSquarePlus className="size-4" />
          {pending ? 'Posting…' : 'Post note'}
        </Button>
      </div>
    </form>
  );
}

export function ScheduleInstallationDialog({
  customers,
  orders,
  devices,
  staff,
  defaultDate,
}: {
  customers: SupportCustomerOption[];
  orders: SupportOrderOption[];
  devices: SupportDeviceOption[];
  staff: SupportStaffOption[];
  defaultDate: string;
}) {
  return (
    <ActionDialog
      wide
      title="Schedule installation job"
      description="Create an on-site or remote POS rollout job. Handover requires a linked PosInstallation terminal."
      action={createInstallationAction}
      submitLabel="Schedule job"
      pendingLabel="Scheduling…"
      trigger={
        <Button size="sm" variant="outline" data-ui="new-installation" disabled={!customers.length}>
          <CalendarPlus className="size-4" />
          Schedule install
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Customer">
          <select name="customerId" required defaultValue="" className={selectClass}>
            <option value="">Select active customer…</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {customerOptionLabel(c)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Scheduled date">
          <Input name="scheduledDate" type="date" required defaultValue={defaultDate} />
        </Field>
        <Field label="Confirmed sales order (optional)">
          <select name="orderId" defaultValue="" className={selectClass}>
            <option value="">No linked order</option>
            {orders.map((o) => (
              <option key={o.id} value={o.id}>
                SO-{String(o.id).padStart(5, '0')} · {o.businessName}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Technician (optional)">
          <select name="assignedToId" defaultValue="" className={selectClass}>
            <option value="">Unassigned</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="On-site contact name">
          <Input name="contactName" required maxLength={120} autoComplete="off" />
        </Field>
        <Field label="Contact phone (optional)">
          <Input name="contactPhone" type="tel" maxLength={20} autoComplete="off" />
        </Field>
      </div>
      <Field label="Installation site address">
        <Input name="siteAddress" required maxLength={300} autoComplete="off" />
      </Field>
      <Field label="Pre-linked POS terminal (optional)">
        <DeviceSelect devices={devices} />
      </Field>
      <Field label="Pre-install notes (optional)">
        <textarea name="notes" maxLength={1000} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function AssignInstallationDialog({
  jobId,
  currentAssigneeId,
  expectedVersion,
  staff,
  disabled,
}: {
  jobId: number;
  currentAssigneeId: number | null;
  expectedVersion: number;
  staff: SupportStaffOption[];
  disabled?: boolean;
}) {
  return (
    <ActionDialog
      title="Assign technician"
      action={assignInstallationAction}
      submitLabel="Save technician"
      pendingLabel="Saving…"
      trigger={
        <Button size="sm" variant="outline" data-ui="install-assign-btn" disabled={disabled}>
          <UserCheck className="size-4" />
          Assign
        </Button>
      }
    >
      <Hidden values={{ jobId, expectedVersion }} />
      <Field label="Field / setup technician">
        <select name="assignedToId" defaultValue={currentAssigneeId ? String(currentAssigneeId) : ''} className={selectClass}>
          <option value="">Unassigned</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </Field>
    </ActionDialog>
  );
}

export function StartInstallationDialog({
  jobId,
  expectedVersion,
  customerId,
  currentMachineId,
  devices,
}: {
  jobId: number;
  expectedVersion: number;
  customerId: number;
  currentMachineId: string | null;
  devices: SupportDeviceOption[];
}) {
  return (
    <ActionDialog
      title="Start installation"
      description="Mark site setup in progress and optionally attach the registered POS terminal."
      action={startInstallationAction}
      submitLabel="Start job"
      pendingLabel="Starting…"
      trigger={
        <Button size="sm" data-ui="install-start-btn">
          <Play className="size-4" />
          Start job
        </Button>
      }
    >
      <Hidden values={{ jobId, expectedVersion, customerId }} />
      <Field label="POS terminal (optional)">
        <DeviceSelect devices={devices} defaultValue={currentMachineId} />
      </Field>
    </ActionDialog>
  );
}

export function CompleteInstallationDialog({
  jobId,
  expectedVersion,
  customerId,
  currentMachineId,
  devices,
}: {
  jobId: number;
  expectedVersion: number;
  customerId: number;
  currentMachineId: string | null;
  devices: SupportDeviceOption[];
}) {
  return (
    <ActionDialog
      title="Complete installation handover"
      description="Completion requires a registered POS terminal (PosInstallation) and signed handover notes."
      action={completeInstallationAction}
      submitLabel="Complete handover"
      pendingLabel="Completing…"
      trigger={
        <Button size="sm" data-ui="install-complete-btn">
          <CheckCircle2 className="size-4" />
          Complete handover
        </Button>
      }
    >
      <Hidden values={{ jobId, expectedVersion, customerId }} />
      <Field
        label="Installed POS terminal"
        hint={!devices.length ? 'Register a POS device first via the terminal client (/api/register).' : undefined}
      >
        <DeviceSelect
          devices={devices}
          defaultValue={currentMachineId}
          required
          emptyLabel="Select registered POS terminal…"
        />
      </Field>
      <Field label="Handover checklist & sign-off">
        <textarea
          name="handoverNote"
          required
          minLength={3}
          maxLength={1000}
          placeholder="Cash drawer & thermal printer tested, staff trained, backup verified…"
          className={textareaClass}
        />
      </Field>
    </ActionDialog>
  );
}

export function CancelInstallationDialog({
  jobId,
  expectedVersion,
  customerId,
}: {
  jobId: number;
  expectedVersion: number;
  customerId: number;
}) {
  return (
    <ActionDialog
      title="Cancel installation job"
      description="Records cancellation reason on the field schedule."
      action={cancelInstallationAction}
      submitLabel="Cancel job"
      pendingLabel="Cancelling…"
      destructive
      trigger={
        <Button size="sm" variant="destructive" data-ui="install-cancel-btn">
          <Ban className="size-4" />
          Cancel job
        </Button>
      }
    >
      <Hidden values={{ jobId, expectedVersion, customerId }} />
      <Field label="Cancellation reason">
        <Input name="reason" required minLength={3} maxLength={300} autoComplete="off" />
      </Field>
    </ActionDialog>
  );
}

export function RegisterWarrantyDialog({
  customers,
  products,
  orders,
  devices,
  defaultDate,
}: {
  customers: SupportCustomerOption[];
  products: SupportProductOption[];
  orders: SupportOrderOption[];
  devices: SupportDeviceOption[];
  defaultDate: string;
}) {
  const [selectedProductId, setSelectedProductId] = useState('');
  const [itemName, setItemName] = useState('');
  const [months, setMonths] = useState('12');

  function onProductChange(value: string) {
    setSelectedProductId(value);
    const prod = products.find((p) => String(p.id) === value);
    if (prod) {
      setItemName(prod.name);
      if (prod.warrantyMonths) setMonths(String(prod.warrantyMonths));
    }
  }

  return (
    <ActionDialog
      wide
      title="Register warranty"
      description="Issue a calendar-date warranty term. Duplicate active serial numbers are automatically rejected."
      action={registerWarrantyAction}
      submitLabel="Register warranty"
      pendingLabel="Registering…"
      resetOnSuccess
      trigger={
        <Button size="sm" variant="outline" data-ui="new-warranty" disabled={!customers.length}>
          <ShieldPlus className="size-4" />
          Register warranty
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Customer">
          <select name="customerId" required defaultValue="" className={selectClass}>
            <option value="">Select active customer…</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {customerOptionLabel(c)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Catalog product (optional)">
          <select
            name="productId"
            value={selectedProductId}
            onChange={(e) => onProductChange(e.target.value)}
            className={selectClass}
          >
            <option value="">Custom hardware / package</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.sku} · {p.name}
                {p.warrantyMonths ? ` (${p.warrantyMonths}m)` : ''}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Covered item name">
          <Input
            name="itemName"
            required
            maxLength={160}
            value={itemName}
            onChange={(e) => setItemName(e.target.value)}
            placeholder="Kodernet POS Terminal i5"
            autoComplete="off"
          />
        </Field>
        <Field label="Hardware serial number (optional)">
          <Input name="serialNumber" maxLength={80} placeholder="SN-2026-0001" autoComplete="off" />
        </Field>
        <Field label="Start date">
          <Input name="startDate" type="date" required defaultValue={defaultDate} />
        </Field>
        <Field label="Warranty term (months)">
          <Input
            name="warrantyMonths"
            type="number"
            min={1}
            max={120}
            required
            value={months}
            onChange={(e) => setMonths(e.target.value)}
          />
        </Field>
        <Field label="Confirmed order (optional)">
          <select name="orderId" defaultValue="" className={selectClass}>
            <option value="">No linked order</option>
            {orders.map((o) => (
              <option key={o.id} value={o.id}>
                SO-{String(o.id).padStart(5, '0')} · {o.businessName}
              </option>
            ))}
          </select>
        </Field>
        <Field label="POS terminal (optional)">
          <DeviceSelect devices={devices} />
        </Field>
      </div>
      <Field label="Coverage notes (optional)">
        <textarea name="notes" maxLength={1000} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function LinkWarrantyDeviceDialog({
  warrantyId,
  expectedVersion,
  customerId,
  currentMachineId,
  devices,
}: {
  warrantyId: number;
  expectedVersion: number;
  customerId: number;
  currentMachineId: string | null;
  devices: SupportDeviceOption[];
}) {
  return (
    <ActionDialog
      title={`Link device to ${warrantyNumber(warrantyId)}`}
      description="Attach coverage to a registered PosInstallation terminal."
      action={linkWarrantyDeviceAction}
      submitLabel="Link device"
      pendingLabel="Linking…"
      trigger={
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" data-ui={`warranty-link-${warrantyId}`}>
          <Cpu className="size-3.5" />
          Link device
        </Button>
      }
    >
      <Hidden values={{ warrantyId, expectedVersion, customerId }} />
      <Field label="POS terminal">
        <DeviceSelect
          devices={devices}
          defaultValue={currentMachineId}
          required
          emptyLabel="Select registered POS terminal…"
        />
      </Field>
    </ActionDialog>
  );
}

export function VoidWarrantyDialog({
  warrantyId,
  expectedVersion,
  customerId,
  machineId,
}: {
  warrantyId: number;
  expectedVersion: number;
  customerId: number;
  machineId: string | null;
}) {
  return (
    <ActionDialog
      title={`Void ${warrantyNumber(warrantyId)}`}
      description="Voiding releases the serial number if an active warranty must be replaced."
      action={voidWarrantyAction}
      submitLabel="Void warranty"
      pendingLabel="Voiding…"
      destructive
      trigger={
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-destructive" data-ui={`warranty-void-${warrantyId}`}>
          <Ban className="size-3.5" />
          Void
        </Button>
      }
    >
      <Hidden
        values={{
          warrantyId,
          expectedVersion,
          customerId,
          machineId: machineId ?? '',
        }}
      />
      <Field label="Void reason">
        <Input name="reason" required minLength={3} maxLength={300} autoComplete="off" />
      </Field>
    </ActionDialog>
  );
}
