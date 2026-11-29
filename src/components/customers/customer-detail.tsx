import Link from 'next/link';
import { ArrowLeft, Mail, Phone } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PaymentStateBadge } from '@/components/finance/receivables-ui';
import { Fact, OrderStatusBadge, PanelHeading, StageBadge } from '@/components/sales/sales-ui';
import { formatCalendarDate, formatColomboInstant, formatMoney } from '@/lib/format';
import { customerNumber, type CustomerDetailView } from '@/modules/crm/types';
import { invoiceNumber } from '@/modules/finance/receivables-types';
import { leadNumber, orderNumber } from '@/modules/sales/types';
import {
  AddContactDialog,
  CustomerStatusDialog,
  EditCustomerDialog,
  LinkLeadDialog,
  LinkLicenseDialog,
  PrimaryContactButton,
  ToggleContactButton,
  UnlinkLeadDialog,
  UnlinkLicenseDialog,
} from './customers-forms';
import { CustomerStatusBadge } from './customers-ui';
import { SupportSummaryPanel } from '@/components/support/support-summary-panel';

export function CustomerDetailPage({ view }: { view: CustomerDetailView }) {
  const { customer: c, contacts, leads, orders, licenses } = view;
  const can = (permission: string) => view.actorPermissions.includes(permission);
  const canManage = can('customers.manage');
  const active = c.status === 'active';
  const activeLicenses = licenses.filter((l) => l.isActive).length;

  return (
    <div className="space-y-6 sm:space-y-8">
      <Link
        href="/customers"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        Customers
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <p className="text-xs text-muted-foreground">{customerNumber(c.id)}</p>
          <h1 className="text-2xl font-medium tracking-tight text-foreground">{c.businessName}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <CustomerStatusBadge status={c.status} />
            {c.city ? <span>{c.city}</span> : null}
            {c.registrationNo ? <span>BRN {c.registrationNo}</span> : null}
          </div>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <EditCustomerDialog customer={c} />
            <CustomerStatusDialog customer={c} />
          </div>
        )}
      </header>

      <section aria-label="Customer overview" data-ui="customer-summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl bg-muted/45 p-4">
          <p className="text-xs text-muted-foreground">Contacts</p>
          <p className="mt-1 text-xl font-medium tabular-nums text-foreground">
            {contacts.filter((x) => x.active).length}
          </p>
        </div>
        <div className="rounded-2xl bg-muted/45 p-4">
          <p className="text-xs text-muted-foreground">Linked leads</p>
          <p className="mt-1 text-xl font-medium tabular-nums text-foreground">{leads.length}</p>
        </div>
        <div className="rounded-2xl bg-muted/45 p-4">
          <p className="text-xs text-muted-foreground">Sales orders</p>
          <p className="mt-1 text-xl font-medium tabular-nums text-foreground">{orders.length}</p>
        </div>
        <div className="rounded-2xl bg-muted/45 p-4">
          <p className="text-xs text-muted-foreground">Active licenses</p>
          <p className="mt-1 text-xl font-medium tabular-nums text-foreground">{activeLicenses}</p>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <section aria-labelledby="customer-profile" className="h-fit space-y-4 rounded-2xl bg-muted/45 p-4 sm:p-5">
          <PanelHeading id="customer-profile">Business details</PanelHeading>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Fact label="City">{c.city ?? <span className="text-muted-foreground">Not set</span>}</Fact>
            <Fact label="Registration no.">{c.registrationNo ?? <span className="text-muted-foreground">Not set</span>}</Fact>
            <Fact label="Address">{c.address ?? <span className="text-muted-foreground">Not set</span>}</Fact>
            <Fact label="Created">
              {formatColomboInstant(c.createdAt)}
              <span className="block text-xs text-muted-foreground">by {c.createdByName ?? 'unknown staff'}</span>
            </Fact>
          </dl>
          {c.notes ? (
            <div className="rounded-xl bg-background p-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
              {c.notes}
            </div>
          ) : null}
        </section>

        <section aria-labelledby="customer-contacts" className="space-y-3" data-ui="customer-contacts">
          <PanelHeading
            id="customer-contacts"
            aside={canManage && active ? <AddContactDialog customerId={c.id} /> : null}
          >
            Contacts
          </PanelHeading>
          <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
            {contacts.length ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Contact</TableHead>
                    <TableHead>Reach</TableHead>
                    {canManage && <TableHead className="text-right">Action</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {contacts.map((contact) => (
                    <TableRow key={contact.id}>
                      <TableCell className="align-top text-xs">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-foreground">{contact.name}</span>
                          {contact.isPrimary && <Badge variant="secondary">Primary</Badge>}
                          {!contact.active && <Badge variant="outline">Inactive</Badge>}
                        </div>
                        {contact.roleTitle ? <p className="text-muted-foreground">{contact.roleTitle}</p> : null}
                      </TableCell>
                      <TableCell className="align-top text-xs text-muted-foreground">
                        {contact.phone ? (
                          <span className="flex items-center gap-1.5">
                            <Phone className="size-3" />
                            {contact.phone}
                          </span>
                        ) : null}
                        {contact.email ? (
                          <span className="flex items-center gap-1.5 break-all">
                            <Mail className="size-3 shrink-0" />
                            {contact.email}
                          </span>
                        ) : null}
                      </TableCell>
                      {canManage && (
                        <TableCell className="text-right align-top">
                          <div className="flex flex-wrap justify-end gap-1">
                            {contact.active && !contact.isPrimary && (
                              <PrimaryContactButton customerId={c.id} contactId={contact.id} />
                            )}
                            <ToggleContactButton
                              customerId={c.id}
                              contactId={contact.id}
                              active={contact.active}
                            />
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="p-3 text-sm text-muted-foreground">No contacts recorded.</p>
            )}
          </div>
        </section>
      </div>

      <section aria-labelledby="customer-leads" className="space-y-3" data-ui="customer-leads">
        <PanelHeading
          id="customer-leads"
          aside={canManage && active ? <LinkLeadDialog customerId={c.id} leads={view.linkableLeads} /> : null}
        >
          Sales leads
        </PanelHeading>
        <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
          {leads.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Lead</TableHead>
                  <TableHead>Stage</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Estimate</TableHead>
                  <TableHead className="hidden sm:table-cell">Updated</TableHead>
                  {canManage && <TableHead className="text-right">Action</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {leads.map((lead) => (
                  <TableRow key={lead.id}>
                    <TableCell className="text-xs">
                      {can('sales.read') ? (
                        <Link href={`/sales/leads/${lead.id}`} className="font-medium text-foreground hover:underline">
                          {leadNumber(lead.id)} · {lead.businessName}
                        </Link>
                      ) : (
                        <span className="font-medium text-foreground">
                          {leadNumber(lead.id)} · {lead.businessName}
                        </span>
                      )}
                      <p className="text-muted-foreground">{lead.contactName}</p>
                    </TableCell>
                    <TableCell>
                      <StageBadge stage={lead.stage} />
                    </TableCell>
                    <TableCell className="hidden text-right text-xs tabular-nums sm:table-cell">
                      {lead.estimatedValue ? formatMoney(lead.estimatedValue, lead.currency) : '—'}
                    </TableCell>
                    <TableCell className="hidden text-xs text-muted-foreground sm:table-cell">
                      {formatColomboInstant(lead.updatedAt)}
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right">
                        <UnlinkLeadDialog customerId={c.id} leadId={lead.id} />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="p-3 text-sm text-muted-foreground">No sales leads linked to this customer yet.</p>
          )}
        </div>
      </section>

      <section aria-labelledby="customer-orders" className="space-y-3" data-ui="customer-orders">
        <PanelHeading id="customer-orders">Orders and invoices</PanelHeading>
        <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
          {orders.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Order total</TableHead>
                  <TableHead className="hidden sm:table-cell">Invoice</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Verified / Due</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="text-xs">
                      {can('sales.read') ? (
                        <Link href={`/sales/orders/${order.id}`} className="font-medium text-foreground hover:underline">
                          {orderNumber(order.id)}
                        </Link>
                      ) : (
                        <span className="font-medium text-foreground">{orderNumber(order.id)}</span>
                      )}
                      <p className="text-muted-foreground">{formatColomboInstant(order.createdAt)}</p>
                    </TableCell>
                    <TableCell>
                      <OrderStatusBadge status={order.status} />
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {formatMoney(order.total, order.currency)}
                    </TableCell>
                    <TableCell className="hidden text-xs sm:table-cell">
                      {order.invoiceId ? (
                        <div className="flex flex-wrap items-center gap-2">
                          {can('finance.read') || can('sales.read') ? (
                            <Link href={`/finance/invoices/${order.invoiceId}`} className="font-medium text-foreground hover:underline">
                              {invoiceNumber(order.invoiceId)}
                            </Link>
                          ) : (
                            <span className="font-medium text-foreground">{invoiceNumber(order.invoiceId)}</span>
                          )}
                          {order.invoiceState && <PaymentStateBadge state={order.invoiceState} />}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">Not invoiced</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-right text-xs tabular-nums md:table-cell">
                      {order.invoiceId ? (
                        <>
                          <span>{formatMoney(order.invoiceVerified ?? '0.00', order.currency)}</span>
                          <p className="text-muted-foreground">
                            due {formatMoney(order.invoiceBalance ?? '0.00', order.currency)}
                          </p>
                        </>
                      ) : (
                        '—'
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="p-3 text-sm text-muted-foreground">No sales orders yet.</p>
          )}
        </div>
      </section>

      <section aria-labelledby="customer-licenses" className="space-y-3" data-ui="customer-licenses">
        <PanelHeading
          id="customer-licenses"
          aside={canManage && active ? <LinkLicenseDialog customerId={c.id} licenses={view.linkableLicenses} /> : null}
        >
          POS licenses and devices
        </PanelHeading>
        <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
          {licenses.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>License</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden sm:table-cell">Bound device</TableHead>
                  <TableHead className="hidden md:table-cell">Expiry / Installments</TableHead>
                  {canManage && <TableHead className="text-right">Action</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {licenses.map((lic) => (
                  <TableRow key={lic.id}>
                    <TableCell className="text-xs">
                      <span className="font-mono font-medium text-foreground">{lic.maskedKey}</span>
                      <p className="text-muted-foreground">{lic.type}</p>
                    </TableCell>
                    <TableCell>
                      <Badge variant={lic.isLocked || !lic.isActive ? 'destructive' : 'secondary'}>
                        {lic.isLocked ? 'Locked' : lic.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </TableCell>
                    <TableCell className="hidden text-xs sm:table-cell">
                      {lic.machineId ? (
                        <>
                          {can('licensing.read') ? (
                            <Link href={`/licensing/devices/${encodeURIComponent(lic.machineId)}`} className="font-medium text-foreground hover:underline">
                              {lic.deviceNickname || lic.machineId}
                            </Link>
                          ) : (
                            <span className="font-medium text-foreground">{lic.deviceNickname || lic.machineId}</span>
                          )}
                          <p className="text-muted-foreground">
                            {lic.deviceLastSeenAt ? `Seen ${formatColomboInstant(lic.deviceLastSeenAt)}` : lic.machineId}
                          </p>
                        </>
                      ) : (
                        <span className="text-muted-foreground">Unbound</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-xs text-muted-foreground md:table-cell">
                      {lic.expiresAt ? formatCalendarDate(lic.expiresAt.slice(0, 10)) : 'Lifetime'}
                      {lic.installmentsPaid > 0 ? ` · ${lic.installmentsPaid} paid` : ''}
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right">
                        <UnlinkLicenseDialog customerId={c.id} licenseId={lic.id} maskedKey={lic.maskedKey} />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="p-3 text-sm text-muted-foreground">No POS licenses linked to this customer yet.</p>
          )}
        </div>
      </section>

      {view.support && (
        <SupportSummaryPanel
          support={view.support}
          headingId="customer-support-heading"
          dataUi="customer-support-summary"
        />
      )}
    </div>
  );
}
