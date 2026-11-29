'use client';

import {
  Building2,
  CircleSlash,
  KeyRound,
  Link2,
  Pencil,
  RotateCcw,
  Star,
  Unlink,
  UserPlus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ActionDialog, Field, Hidden, selectClass, textareaClass } from '@/components/shared/action-dialog';
import {
  addContactAction,
  convertLeadAction,
  createCustomerAction,
  linkLeadAction,
  linkLicenseAction,
  setContactActiveAction,
  setCustomerStatusAction,
  setPrimaryContactAction,
  unlinkLeadAction,
  unlinkLicenseAction,
  updateCustomerAction,
} from '@/modules/crm/actions';
import {
  customerNumber,
  type CustomerDetail,
  type LinkableLeadOption,
  type LinkableLicenseOption,
} from '@/modules/crm/types';
import { LEAD_STAGE_LABELS, leadNumber } from '@/modules/sales/types';

export function AddCustomerDialog() {
  return (
    <ActionDialog
      wide
      title="New customer"
      description="Create an established customer account with its primary contact."
      action={createCustomerAction}
      submitLabel="Create customer"
      pendingLabel="Creating…"
      trigger={
        <Button size="sm" data-ui="add-customer">
          <Building2 className="size-4" />
          New customer
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Business name">
          <Input name="businessName" required maxLength={120} autoComplete="off" />
        </Field>
        <Field label="Business registration no. (optional)">
          <Input name="registrationNo" maxLength={64} autoComplete="off" />
        </Field>
        <Field label="City (optional)">
          <Input name="city" maxLength={80} autoComplete="off" />
        </Field>
        <Field label="Address (optional)">
          <Input name="address" maxLength={300} autoComplete="off" />
        </Field>
      </div>
      <div className="grid gap-3 border-t border-border/60 pt-3 sm:grid-cols-2">
        <Field label="Primary contact name">
          <Input name="contactName" required maxLength={120} autoComplete="off" />
        </Field>
        <Field label="Role / title (optional)">
          <Input name="contactRole" maxLength={80} placeholder="Owner, Manager…" autoComplete="off" />
        </Field>
        <Field label="Phone">
          <Input name="phone" type="tel" maxLength={20} autoComplete="off" />
        </Field>
        <Field label="Email">
          <Input name="email" type="email" maxLength={254} autoComplete="off" />
        </Field>
      </div>
      <p className="-mt-1 text-xs text-muted-foreground">Enter a phone number, an email address, or both.</p>
      <Field label="Notes (optional)">
        <textarea name="notes" maxLength={1000} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function ConvertLeadSelectorDialog({ leads }: { leads: LinkableLeadOption[] }) {
  return (
    <ActionDialog
      wide
      title="Convert lead to customer"
      description="Creates a customer account from the selected sales lead and carries over its contact details."
      action={convertLeadAction}
      submitLabel="Convert to customer"
      pendingLabel="Converting…"
      trigger={
        <Button size="sm" variant="outline" data-ui="convert-lead-selector" disabled={!leads.length}>
          <Link2 className="size-4" />
          Convert lead
        </Button>
      }
    >
      <Field label="Sales lead">
        <select name="leadId" required className={selectClass} defaultValue="">
          <option value="" disabled>
            Choose a lead
          </option>
          {leads.map((lead) => (
            <option key={lead.id} value={lead.id}>
              {leadNumber(lead.id)} · {lead.businessName} ({LEAD_STAGE_LABELS[lead.stage]})
            </option>
          ))}
        </select>
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="City (optional)">
          <Input name="city" maxLength={80} autoComplete="off" />
        </Field>
        <Field label="Business registration no. (optional)">
          <Input name="registrationNo" maxLength={64} autoComplete="off" />
        </Field>
      </div>
      <Field label="Address (optional)">
        <Input name="address" maxLength={300} autoComplete="off" />
      </Field>
      <Field label="Customer notes (optional)">
        <textarea name="notes" maxLength={1000} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function ConvertLeadDialog({ leadId, businessName }: { leadId: number; businessName: string }) {
  return (
    <ActionDialog
      title="Convert to customer"
      description={`Creates a canonical customer account for ${businessName} and links ${leadNumber(leadId)} to it.`}
      action={convertLeadAction}
      submitLabel="Create customer account"
      pendingLabel="Creating…"
      trigger={
        <Button size="sm" variant="outline" data-ui="convert-lead">
          <Building2 className="size-4" />
          Convert to customer
        </Button>
      }
    >
      <Hidden values={{ leadId }} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="City (optional)">
          <Input name="city" maxLength={80} autoComplete="off" />
        </Field>
        <Field label="Business registration no. (optional)">
          <Input name="registrationNo" maxLength={64} autoComplete="off" />
        </Field>
      </div>
      <Field label="Address (optional)">
        <Input name="address" maxLength={300} autoComplete="off" />
      </Field>
      <Field label="Notes (optional)">
        <textarea name="notes" maxLength={1000} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function LinkCustomerForLeadDialog({
  leadId,
  customers,
}: {
  leadId: number;
  customers: { id: number; businessName: string }[];
}) {
  return (
    <ActionDialog
      title="Link existing customer"
      description="Attach this sales inquiry to an established Kodernet customer account."
      action={linkLeadAction}
      submitLabel="Link customer"
      trigger={
        <Button size="sm" variant="outline" data-ui="link-existing-customer" disabled={!customers.length}>
          <Link2 className="size-4" />
          Link customer
        </Button>
      }
    >
      <Hidden values={{ leadId }} />
      <Field label="Customer">
        <select name="customerId" required className={selectClass} defaultValue="">
          <option value="" disabled>
            Choose a customer
          </option>
          {customers.map((customer) => (
            <option key={customer.id} value={customer.id}>
              {customerNumber(customer.id)} · {customer.businessName}
            </option>
          ))}
        </select>
      </Field>
    </ActionDialog>
  );
}

export function EditCustomerDialog({ customer }: { customer: CustomerDetail }) {
  return (
    <ActionDialog
      wide
      title="Edit customer"
      action={updateCustomerAction}
      submitLabel="Save changes"
      trigger={
        <Button size="sm" variant="outline" data-ui="edit-customer">
          <Pencil className="size-4" />
          Edit
        </Button>
      }
    >
      <Hidden values={{ customerId: customer.id, expectedVersion: customer.version }} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Business name">
          <Input name="businessName" required maxLength={120} defaultValue={customer.businessName} />
        </Field>
        <Field label="Business registration no. (optional)">
          <Input name="registrationNo" maxLength={64} defaultValue={customer.registrationNo ?? ''} />
        </Field>
        <Field label="City (optional)">
          <Input name="city" maxLength={80} defaultValue={customer.city ?? ''} />
        </Field>
        <Field label="Address (optional)">
          <Input name="address" maxLength={300} defaultValue={customer.address ?? ''} />
        </Field>
      </div>
      <Field label="Notes (optional)">
        <textarea name="notes" maxLength={1000} defaultValue={customer.notes ?? ''} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function CustomerStatusDialog({ customer }: { customer: CustomerDetail }) {
  const deactivating = customer.status === 'active';
  return (
    <ActionDialog
      title={deactivating ? 'Mark customer inactive' : 'Reactivate customer'}
      description={
        deactivating
          ? 'Inactive customers stay on historical orders, invoices and licenses, but cannot take new links.'
          : 'The customer can be linked to new leads and licenses again.'
      }
      action={setCustomerStatusAction}
      submitLabel={deactivating ? 'Mark inactive' : 'Reactivate'}
      destructive={deactivating}
      trigger={
        <Button size="sm" variant={deactivating ? 'destructive' : 'outline'} data-ui="customer-status">
          {deactivating ? <CircleSlash className="size-4" /> : <RotateCcw className="size-4" />}
          {deactivating ? 'Deactivate' : 'Reactivate'}
        </Button>
      }
    >
      <Hidden
        values={{
          customerId: customer.id,
          expectedVersion: customer.version,
          status: deactivating ? 'inactive' : 'active',
        }}
      />
      <Field label="Reason (recorded in the audit log)">
        <textarea name="reason" required minLength={3} maxLength={400} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function AddContactDialog({ customerId }: { customerId: number }) {
  return (
    <ActionDialog
      title="Add contact"
      action={addContactAction}
      submitLabel="Add contact"
      resetOnSuccess
      trigger={
        <Button size="sm" variant="outline" data-ui="add-contact">
          <UserPlus className="size-4" />
          Add contact
        </Button>
      }
    >
      <Hidden values={{ customerId }} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name">
          <Input name="name" required maxLength={120} autoComplete="off" />
        </Field>
        <Field label="Role / title (optional)">
          <Input name="roleTitle" maxLength={80} autoComplete="off" />
        </Field>
        <Field label="Phone">
          <Input name="phone" type="tel" maxLength={20} autoComplete="off" />
        </Field>
        <Field label="Email">
          <Input name="email" type="email" maxLength={254} autoComplete="off" />
        </Field>
      </div>
      <p className="-mt-1 text-xs text-muted-foreground">Enter a phone number, an email address, or both.</p>
      <label className="flex items-center gap-2 text-xs font-medium text-foreground">
        <input type="checkbox" name="isPrimary" className="size-4 rounded border-input" />
        Make primary contact
      </label>
    </ActionDialog>
  );
}

export function PrimaryContactButton({ customerId, contactId }: { customerId: number; contactId: number }) {
  return (
    <ActionDialog
      title="Make primary contact"
      description="Replaces the current primary contact for this customer."
      action={setPrimaryContactAction}
      submitLabel="Set primary"
      trigger={
        <Button size="xs" variant="ghost">
          <Star className="size-3" />
          Make primary
        </Button>
      }
    >
      <Hidden values={{ customerId, contactId }} />
    </ActionDialog>
  );
}

export function ToggleContactButton({
  customerId,
  contactId,
  active,
}: {
  customerId: number;
  contactId: number;
  active: boolean;
}) {
  return (
    <ActionDialog
      title={active ? 'Deactivate contact' : 'Reactivate contact'}
      description={
        active
          ? 'The contact stays on record as inactive. Primary contacts must be replaced first.'
          : 'The contact becomes active again.'
      }
      action={setContactActiveAction}
      submitLabel={active ? 'Deactivate' : 'Reactivate'}
      destructive={active}
      trigger={
        <Button size="xs" variant="ghost">
          {active ? 'Deactivate' : 'Reactivate'}
        </Button>
      }
    >
      <Hidden values={{ customerId, contactId, active: active ? 'false' : 'true' }} />
    </ActionDialog>
  );
}

export function LinkLeadDialog({ customerId, leads }: { customerId: number; leads: LinkableLeadOption[] }) {
  return (
    <ActionDialog
      title="Link sales lead"
      description="Explicitly link an unattached sales lead and its orders to this customer."
      action={linkLeadAction}
      submitLabel="Link lead"
      trigger={
        <Button size="sm" variant="outline" data-ui="link-lead" disabled={!leads.length}>
          <Link2 className="size-4" />
          Link lead
        </Button>
      }
    >
      <Hidden values={{ customerId }} />
      <Field label="Sales lead">
        <select name="leadId" required className={selectClass} defaultValue="">
          <option value="" disabled>
            Choose a lead
          </option>
          {leads.map((lead) => (
            <option key={lead.id} value={lead.id}>
              {leadNumber(lead.id)} · {lead.businessName} ({LEAD_STAGE_LABELS[lead.stage]})
            </option>
          ))}
        </select>
      </Field>
    </ActionDialog>
  );
}

export function UnlinkLeadDialog({ customerId, leadId }: { customerId: number; leadId: number }) {
  return (
    <ActionDialog
      title={`Unlink ${leadNumber(leadId)}`}
      description="Removes the link between this lead and customer without deleting either record."
      action={unlinkLeadAction}
      submitLabel="Unlink lead"
      destructive
      trigger={
        <Button size="xs" variant="ghost" aria-label={`Unlink ${leadNumber(leadId)}`}>
          <Unlink className="size-3" />
          Unlink
        </Button>
      }
    >
      <Hidden values={{ customerId, leadId }} />
      <Field label="Reason (recorded in the timeline and audit log)">
        <textarea name="reason" required minLength={3} maxLength={400} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function LinkLicenseDialog({
  customerId,
  licenses,
}: {
  customerId: number;
  licenses: LinkableLicenseOption[];
}) {
  return (
    <ActionDialog
      title="Link POS license"
      description="Links a POS license key and its bound terminal explicitly to this customer."
      action={linkLicenseAction}
      submitLabel="Link license"
      trigger={
        <Button size="sm" variant="outline" data-ui="link-license" disabled={!licenses.length}>
          <KeyRound className="size-4" />
          Link license
        </Button>
      }
    >
      <Hidden values={{ customerId }} />
      <Field label="POS license">
        <select name="licenseId" required className={selectClass} defaultValue="">
          <option value="" disabled>
            Choose a license
          </option>
          {licenses.map((lic) => (
            <option key={lic.id} value={lic.id}>
              {lic.maskedKey} · {lic.type}
              {lic.customerName ? ` (${lic.customerName})` : ''}
            </option>
          ))}
        </select>
      </Field>
    </ActionDialog>
  );
}

export function UnlinkLicenseDialog({
  customerId,
  licenseId,
  maskedKey,
}: {
  customerId: number;
  licenseId: number;
  maskedKey: string;
}) {
  return (
    <ActionDialog
      title={`Unlink ${maskedKey}`}
      description="Removes the customer link from this POS license without changing device activation."
      action={unlinkLicenseAction}
      submitLabel="Unlink license"
      destructive
      trigger={
        <Button size="xs" variant="ghost" aria-label={`Unlink license ${licenseId}`}>
          <Unlink className="size-3" />
          Unlink
        </Button>
      }
    >
      <Hidden values={{ customerId, licenseId }} />
      <Field label="Reason (recorded in the audit log)">
        <textarea name="reason" required minLength={3} maxLength={400} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}
