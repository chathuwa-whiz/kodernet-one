import Link from 'next/link';
import { cn } from 'cn';
import { AlertCircle, ShieldCheck, Ticket, Wrench } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCalendarDate, formatColomboInstant } from '@/lib/format';
import { customerNumber } from '@/modules/crm/types';
import { orderNumber } from '@/modules/sales/types';
import {
  INSTALLATION_STATUSES,
  INSTALLATION_STATUS_LABELS,
  TICKET_CATEGORY_LABELS,
  TICKET_STATUSES,
  TICKET_STATUS_LABELS,
  WARRANTY_DERIVED_STATES,
  WARRANTY_STATE_LABELS,
  installationNumber,
  ticketNumber,
  warrantyNumber,
  type SupportWorkspaceView,
} from '@/modules/support/types';
import {
  LinkWarrantyDeviceDialog,
  NewTicketDialog,
  RegisterWarrantyDialog,
  ScheduleInstallationDialog,
  VoidWarrantyDialog,
} from './support-forms';
import {
  InstallationStatusBadge,
  TicketPriorityBadge,
  TicketStatusBadge,
  WarrantyStateBadge,
} from './support-ui';

function href(params: { tab?: string; status?: string; q?: string; page?: number }) {
  const query = new URLSearchParams();
  if (params.tab && params.tab !== 'tickets') query.set('tab', params.tab);
  if (params.status && params.status !== 'all') query.set('status', params.status);
  if (params.q) query.set('q', params.q);
  if (params.page && params.page > 1) query.set('page', String(params.page));
  const text = query.toString();
  return text ? `/support?${text}` : '/support';
}

export function SupportWorkspace({ view }: { view: SupportWorkspaceView }) {
  const canManage = view.actorPermissions.includes('support.manage');
  const canReadCustomers = view.actorPermissions.includes('customers.read');
  const canReadLicensing = view.actorPermissions.includes('licensing.read');
  const canReadSales = view.actorPermissions.includes('sales.read');
  const { counts, filter, tab } = view;

  const totalTickets = Object.values(view.ticketCounts).reduce((a, b) => a + b, 0);
  const totalInstalls = Object.values(view.installCounts).reduce((a, b) => a + b, 0);
  const totalWarranties = Object.values(view.warrantyCounts).reduce((a, b) => a + b, 0);

  const tiles = [
    {
      key: 'tickets',
      icon: Ticket,
      label: 'Open tickets',
      value: counts.openTickets,
      note: 'Open, in progress or waiting customer',
      to: href({ tab: 'tickets' }),
    },
    {
      key: 'sla',
      icon: AlertCircle,
      label: 'SLA breached',
      value: counts.slaBreached,
      note: counts.slaBreached > 0 ? 'Past target SLA response window' : 'All open cases within SLA',
      to: href({ tab: 'tickets', status: 'breached' }),
    },
    {
      key: 'installations',
      icon: Wrench,
      label: 'Active installations',
      value: counts.activeInstallations,
      note: 'Scheduled or on-site in progress',
      to: href({ tab: 'installations' }),
    },
    {
      key: 'warranties',
      icon: ShieldCheck,
      label: 'Warranties covered',
      value: counts.expiringOrActiveWarranties,
      note: `${view.warrantyCounts.expiring_soon} expiring within 30 days`,
      to: href({ tab: 'warranties' }),
    },
  ];

  const primaryTabs = [
    { key: 'tickets', label: `Tickets (${totalTickets})` },
    { key: 'installations', label: `Installations (${totalInstalls})` },
    { key: 'warranties', label: `Warranties (${totalWarranties})` },
  ] as const;

  const statusFilters =
    tab === 'tickets'
      ? [
          { key: 'all', label: 'All' },
          { key: 'breached', label: `SLA breached (${counts.slaBreached})` },
          ...TICKET_STATUSES.map((s) => ({
            key: s,
            label: `${TICKET_STATUS_LABELS[s]} (${view.ticketCounts[s]})`,
          })),
        ]
      : tab === 'installations'
        ? [
            { key: 'all', label: 'All' },
            ...INSTALLATION_STATUSES.map((s) => ({
              key: s,
              label: `${INSTALLATION_STATUS_LABELS[s]} (${view.installCounts[s]})`,
            })),
          ]
        : [
            { key: 'all', label: 'All' },
            ...WARRANTY_DERIVED_STATES.map((s) => ({
              key: s,
              label: `${WARRANTY_STATE_LABELS[s]} (${view.warrantyCounts[s]})`,
            })),
          ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <h1 className="sr-only">Support &amp; Field Ops</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
          Customer support cases, POS rollout handover jobs and hardware warranty coverage linked explicitly to registered PosInstallation terminals.
        </p>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <NewTicketDialog
              customers={view.customers}
              devices={view.devices}
              staff={view.staff}
            />
            <ScheduleInstallationDialog
              customers={view.customers}
              orders={view.orders}
              devices={view.devices}
              staff={view.staff}
              defaultDate={view.today}
            />
            <RegisterWarrantyDialog
              customers={view.customers}
              products={view.products}
              orders={view.orders}
              devices={view.devices}
              defaultDate={view.today}
            />
          </div>
        )}
      </div>

      <section
        aria-label="Support summary"
        data-ui="support-summary"
        className="grid grid-cols-1 divide-y divide-border/60 rounded-2xl bg-muted/35 sm:grid-cols-2 sm:divide-x lg:grid-cols-4 lg:divide-y-0"
      >
        {tiles.map(({ key, icon: Icon, label, value, note, to }) => (
          <Link
            key={key}
            href={to}
            className="flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-muted/60"
          >
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Icon className={cn('size-3.5', key === 'sla' && value > 0 && 'text-destructive')} />
              {label}
            </span>
            <span className={cn('text-base font-medium tabular-nums text-foreground', key === 'sla' && value > 0 && 'text-destructive')}>
              {value}
            </span>
            <span className="text-xs text-muted-foreground">{note}</span>
          </Link>
        ))}
      </section>

      <section aria-labelledby="support-section-heading" className="space-y-3">
        <h2 id="support-section-heading" className="sr-only">
          Support queues
        </h2>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Support section" className="flex flex-wrap gap-1 rounded-full bg-muted p-1">
            {primaryTabs.map((item) => (
              <Link
                key={item.key}
                href={href({ tab: item.key })}
                aria-current={tab === item.key ? 'page' : undefined}
                data-ui={`support-tab-${item.key}`}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                  tab === item.key
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <form action="/support" method="get" role="search" className="flex flex-wrap items-center gap-2" data-ui="support-search">
            {tab !== 'tickets' && <input type="hidden" name="tab" value={tab} />}
            {filter.status !== 'all' && <input type="hidden" name="status" value={filter.status} />}
            <label className="sr-only" htmlFor="support-q">
              Search support records
            </label>
            <Input
              id="support-q"
              name="q"
              defaultValue={filter.q}
              placeholder={
                tab === 'tickets'
                  ? 'Search subject, customer or device'
                  : tab === 'installations'
                    ? 'Search customer, site or machine ID'
                    : 'Search item, serial, customer or device'
              }
              maxLength={60}
              className="w-52 sm:w-64"
            />
            <Button type="submit" variant="outline" size="sm">
              Search
            </Button>
            {filter.q && (
              <Link
                href={href({ tab, status: filter.status })}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Clear
              </Link>
            )}
          </form>
        </div>

        <nav aria-label="Status filter" className="flex flex-wrap gap-1.5">
          {statusFilters.map((f) => (
            <Link
              key={f.key}
              href={href({ tab, status: f.key, q: filter.q })}
              aria-current={filter.status === f.key ? 'page' : undefined}
              className={cn(
                'rounded-full border px-2.5 py-0.5 text-xs transition-colors',
                filter.status === f.key
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border/70 bg-background text-muted-foreground hover:text-foreground',
              )}
            >
              {f.label}
            </Link>
          ))}
        </nav>

        <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
          {tab === 'tickets' && (
            view.tickets.length ? (
              <Table data-ui="support-tickets">
                <TableHeader>
                  <TableRow>
                    <TableHead>Ticket</TableHead>
                    <TableHead>Customer · Device</TableHead>
                    <TableHead>Priority &amp; Status</TableHead>
                    <TableHead className="hidden md:table-cell">SLA target (SLST)</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">Owner</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.tickets.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell className="align-top text-xs whitespace-normal">
                        <Link
                          href={`/support/tickets/${t.id}`}
                          className="font-medium text-foreground hover:underline"
                        >
                          {ticketNumber(t.id)} · {t.subject}
                        </Link>
                        <p className="text-muted-foreground">{TICKET_CATEGORY_LABELS[t.category]}</p>
                      </TableCell>
                      <TableCell className="align-top text-xs whitespace-normal">
                        {canReadCustomers ? (
                          <Link href={`/customers/${t.customerId}`} className="text-foreground hover:underline">
                            {t.customerName}
                          </Link>
                        ) : (
                          <span className="text-foreground">{t.customerName}</span>
                        )}
                        <p className="text-muted-foreground">
                          {t.machineId ? (
                            canReadLicensing ? (
                              <Link
                                href={`/licensing/devices/${encodeURIComponent(t.machineId)}`}
                                className="hover:underline"
                              >
                                {t.deviceLabel ?? t.machineId}
                              </Link>
                            ) : (
                              t.deviceLabel ?? t.machineId
                            )
                          ) : (
                            'No device linked'
                          )}
                        </p>
                      </TableCell>
                      <TableCell className="align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <TicketPriorityBadge priority={t.priority} />
                          <TicketStatusBadge status={t.status} />
                        </div>
                      </TableCell>
                      <TableCell className="hidden align-top text-xs md:table-cell">
                        <span className={cn('tabular-nums', t.slaBreached ? 'font-medium text-destructive' : 'text-foreground')}>
                          {formatColomboInstant(t.slaDueAt)}
                        </span>
                        {t.slaBreached && <p className="font-medium text-destructive">SLA breached</p>}
                      </TableCell>
                      <TableCell className="hidden text-right align-top text-xs text-muted-foreground sm:table-cell">
                        {t.assignedToName ?? 'Unassigned'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="p-3 text-sm text-muted-foreground">
                No support tickets match this filter.
              </p>
            )
          )}

          {tab === 'installations' && (
            view.installations.length ? (
              <Table data-ui="support-installations">
                <TableHeader>
                  <TableRow>
                    <TableHead>Job</TableHead>
                    <TableHead>Customer · Site</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden md:table-cell">Device</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">Scheduled</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.installations.map((j) => (
                    <TableRow key={j.id}>
                      <TableCell className="align-top text-xs whitespace-normal">
                        <Link
                          href={`/support/installations/${j.id}`}
                          className="font-medium text-foreground hover:underline"
                        >
                          {installationNumber(j.id)}
                        </Link>
                        {j.orderId && (
                          <p className="text-muted-foreground">
                            {canReadSales ? (
                              <Link href={`/sales/orders/${j.orderId}`} className="hover:underline">
                                {orderNumber(j.orderId)}
                              </Link>
                            ) : (
                              orderNumber(j.orderId)
                            )}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="align-top text-xs whitespace-normal">
                        {canReadCustomers ? (
                          <Link href={`/customers/${j.customerId}`} className="font-medium text-foreground hover:underline">
                            {j.customerName}
                          </Link>
                        ) : (
                          <span className="font-medium text-foreground">{j.customerName}</span>
                        )}
                        <p className="text-muted-foreground">
                          {j.siteAddress} · {j.contactName}
                        </p>
                      </TableCell>
                      <TableCell className="align-top">
                        <InstallationStatusBadge status={j.status} />
                      </TableCell>
                      <TableCell className="hidden align-top text-xs md:table-cell">
                        {j.machineId ? (
                          canReadLicensing ? (
                            <Link
                              href={`/licensing/devices/${encodeURIComponent(j.machineId)}`}
                              className="text-foreground hover:underline"
                            >
                              {j.deviceLabel ?? j.machineId}
                            </Link>
                          ) : (
                            j.deviceLabel ?? j.machineId
                          )
                        ) : (
                          <span className="text-muted-foreground">Not linked</span>
                        )}
                      </TableCell>
                      <TableCell className="hidden text-right align-top text-xs tabular-nums sm:table-cell">
                        <span className="text-foreground">{formatCalendarDate(j.scheduledDate)}</span>
                        <p className="text-muted-foreground">{j.assignedToName ?? 'Unassigned'}</p>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="p-3 text-sm text-muted-foreground">
                No installation jobs match this filter.
              </p>
            )
          )}

          {tab === 'warranties' && (
            view.warranties.length ? (
              <Table data-ui="support-warranties">
                <TableHeader>
                  <TableRow>
                    <TableHead>Coverage</TableHead>
                    <TableHead>Customer · Device</TableHead>
                    <TableHead>Term</TableHead>
                    <TableHead>State</TableHead>
                    {canManage && <TableHead className="text-right">Actions</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.warranties.map((w) => (
                    <TableRow key={w.id}>
                      <TableCell className="align-top text-xs whitespace-normal">
                        <p className="font-medium text-foreground">
                          {warrantyNumber(w.id)} · {w.itemName}
                        </p>
                        <p className="text-muted-foreground">
                          {[w.productSku, w.serialNumber ? `SN ${w.serialNumber}` : 'No serial'].filter(Boolean).join(' · ')}
                        </p>
                      </TableCell>
                      <TableCell className="align-top text-xs whitespace-normal">
                        {canReadCustomers ? (
                          <Link href={`/customers/${w.customerId}`} className="text-foreground hover:underline">
                            {customerNumber(w.customerId)} · {w.customerName}
                          </Link>
                        ) : (
                          <span className="text-foreground">{w.customerName}</span>
                        )}
                        <p className="text-muted-foreground">
                          {w.machineId ? (
                            canReadLicensing ? (
                              <Link
                                href={`/licensing/devices/${encodeURIComponent(w.machineId)}`}
                                className="hover:underline"
                              >
                                {w.deviceLabel ?? w.machineId}
                              </Link>
                            ) : (
                              w.deviceLabel ?? w.machineId
                            )
                          ) : (
                            'Unlinked terminal'
                          )}
                        </p>
                      </TableCell>
                      <TableCell className="align-top text-xs tabular-nums">
                        <span className="text-foreground">
                          {formatCalendarDate(w.startDate)} → {formatCalendarDate(w.endDate)}
                        </span>
                        <p className="text-muted-foreground">{w.warrantyMonths} months</p>
                      </TableCell>
                      <TableCell className="align-top">
                        <WarrantyStateBadge state={w.derivedState} />
                      </TableCell>
                      {canManage && (
                        <TableCell className="text-right align-top">
                          {w.status === 'active' ? (
                            <div className="inline-flex flex-wrap justify-end gap-1">
                              <LinkWarrantyDeviceDialog
                                warrantyId={w.id}
                                expectedVersion={w.version}
                                customerId={w.customerId}
                                currentMachineId={w.machineId}
                                devices={view.devices}
                              />
                              <VoidWarrantyDialog
                                warrantyId={w.id}
                                expectedVersion={w.version}
                                customerId={w.customerId}
                                machineId={w.machineId}
                              />
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="p-3 text-sm text-muted-foreground">
                No warranty records match this filter.
              </p>
            )
          )}

          <div className="flex items-center justify-between gap-3 px-2 pt-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {filter.matching} matching · page {filter.page} of {filter.pageCount}
            </span>
            <span className="flex gap-3">
              {filter.page > 1 && (
                <Link
                  href={href({ tab, status: filter.status, q: filter.q, page: filter.page - 1 })}
                  className="hover:text-foreground"
                >
                  Previous
                </Link>
              )}
              {filter.page < filter.pageCount && (
                <Link
                  href={href({ tab, status: filter.status, q: filter.q, page: filter.page + 1 })}
                  className="hover:text-foreground"
                >
                  Next
                </Link>
              )}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
