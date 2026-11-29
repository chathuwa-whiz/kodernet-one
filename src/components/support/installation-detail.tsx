import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Fact, PanelHeading } from '@/components/sales/sales-ui';
import { formatCalendarDate, formatColomboInstant } from '@/lib/format';
import { customerNumber } from '@/modules/crm/types';
import { orderNumber } from '@/modules/sales/types';
import {
  installationNumber,
  ticketNumber,
  type SupportInstallationDetailView,
} from '@/modules/support/types';
import {
  AssignInstallationDialog,
  CancelInstallationDialog,
  CompleteInstallationDialog,
  StartInstallationDialog,
} from './support-forms';
import {
  DeviceDiagnosticsCard,
  InstallationStatusBadge,
  TicketPriorityBadge,
  TicketStatusBadge,
} from './support-ui';

export function InstallationDetailPage({ view }: { view: SupportInstallationDetailView }) {
  const { job: j, tickets } = view;
  const canManage = view.actorPermissions.includes('support.manage');
  const canReadCustomers = view.actorPermissions.includes('customers.read');
  const canReadLicensing = view.actorPermissions.includes('licensing.read');
  const canReadSales = view.actorPermissions.includes('sales.read');
  const isTerminal = j.status === 'completed' || j.status === 'cancelled';

  return (
    <div className="space-y-6 sm:space-y-8">
      <Link
        href="/support?tab=installations"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        Installations
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <p className="text-xs text-muted-foreground">{installationNumber(j.id)}</p>
          <h1 className="text-2xl font-medium tracking-tight text-foreground">{j.customerName}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <InstallationStatusBadge status={j.status} />
            <span>Scheduled {formatCalendarDate(j.scheduledDate)}</span>
            <span>{j.assignedToName ?? 'Unassigned'}</span>
          </div>
        </div>

        {canManage && !isTerminal && (
          <div className="flex flex-wrap gap-2">
            {j.status === 'scheduled' && (
              <StartInstallationDialog
                jobId={j.id}
                expectedVersion={j.version}
                customerId={j.customerId}
                currentMachineId={j.machineId}
                devices={view.devices}
              />
            )}
            {j.status === 'in_progress' && (
              <CompleteInstallationDialog
                jobId={j.id}
                expectedVersion={j.version}
                customerId={j.customerId}
                currentMachineId={j.machineId}
                devices={view.devices}
              />
            )}
            <AssignInstallationDialog
              jobId={j.id}
              currentAssigneeId={j.assignedToId}
              expectedVersion={j.version}
              staff={view.staff}
            />
            <CancelInstallationDialog
              jobId={j.id}
              expectedVersion={j.version}
              customerId={j.customerId}
            />
          </div>
        )}
      </header>

      <dl className="grid grid-cols-1 gap-4 rounded-2xl bg-muted/35 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Fact label="Customer">
          {canReadCustomers ? (
            <Link href={`/customers/${j.customerId}`} className="font-medium hover:underline">
              {customerNumber(j.customerId)} · {j.customerName}
            </Link>
          ) : (
            j.customerName
          )}
        </Fact>
        <Fact label="On-site contact">
          {[j.contactName, j.contactPhone].filter(Boolean).join(' · ')}
        </Fact>
        <Fact label="Confirmed order">
          {j.orderId ? (
            canReadSales ? (
              <Link href={`/sales/orders/${j.orderId}`} className="hover:underline">
                {orderNumber(j.orderId)}
              </Link>
            ) : (
              orderNumber(j.orderId)
            )
          ) : (
            'None'
          )}
        </Fact>
        <Fact label="Created by">{j.createdByName ?? '—'}</Fact>
        <div className="sm:col-span-2 lg:col-span-4">
          <Fact label="Site address">{j.siteAddress}</Fact>
        </div>
        {j.notes && (
          <div className="sm:col-span-2 lg:col-span-4">
            <Fact label="Pre-install notes">{j.notes}</Fact>
          </div>
        )}
        {j.handoverNote && (
          <div className="sm:col-span-2 lg:col-span-4">
            <Fact
              label={`Handover sign-off${j.completedByName ? ` by ${j.completedByName}` : ''}${j.completedAt ? ` · ${formatColomboInstant(j.completedAt)}` : ''}`}
            >
              {j.handoverNote}
            </Fact>
          </div>
        )}
        {j.cancelReason && (
          <div className="sm:col-span-2 lg:col-span-4">
            <Fact
              label={`Cancellation reason${j.cancelledByName ? ` by ${j.cancelledByName}` : ''}${j.cancelledAt ? ` · ${formatColomboInstant(j.cancelledAt)}` : ''}`}
            >
              {j.cancelReason}
            </Fact>
          </div>
        )}
      </dl>

      <section aria-labelledby="install-device-heading" className="space-y-3">
        <PanelHeading id="install-device-heading">Linked POS terminal</PanelHeading>
        <DeviceDiagnosticsCard device={view.device} canReadLicensing={canReadLicensing} />
      </section>

      <section aria-labelledby="install-tickets-heading" className="space-y-3">
        <PanelHeading id="install-tickets-heading">Linked tickets ({tickets.length})</PanelHeading>
        <div className="space-y-2 rounded-2xl bg-muted/35 p-4">
          {tickets.length ? (
            tickets.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-2 last:border-none last:pb-0 text-xs">
                <Link href={`/support/tickets/${t.id}`} className="font-medium text-foreground hover:underline">
                  {ticketNumber(t.id)} · {t.subject}
                </Link>
                <div className="flex items-center gap-1.5">
                  <TicketPriorityBadge priority={t.priority} />
                  <TicketStatusBadge status={t.status} />
                </div>
              </div>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">No support tickets linked to this installation job.</p>
          )}
        </div>
      </section>
    </div>
  );
}
