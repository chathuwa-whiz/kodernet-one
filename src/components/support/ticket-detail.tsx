import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Fact, PanelHeading } from '@/components/sales/sales-ui';
import { formatColomboInstant } from '@/lib/format';
import { customerNumber } from '@/modules/crm/types';
import {
  TICKET_CATEGORY_LABELS,
  installationNumber,
  ticketNumber,
  warrantyNumber,
  type SupportTicketDetailView,
} from '@/modules/support/types';
import {
  AssignTicketDialog,
  TicketLinksDialog,
  TicketNoteForm,
  TicketPriorityDialog,
  TicketStatusDialog,
} from './support-forms';
import {
  DeviceDiagnosticsCard,
  TicketPriorityBadge,
  TicketStatusBadge,
} from './support-ui';

export function TicketDetailPage({ view }: { view: SupportTicketDetailView }) {
  const { ticket: t, events } = view;
  const canManage = view.actorPermissions.includes('support.manage');
  const canReadCustomers = view.actorPermissions.includes('customers.read');
  const canReadLicensing = view.actorPermissions.includes('licensing.read');

  return (
    <div className="space-y-6 sm:space-y-8">
      <Link
        href="/support"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        Support
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <p className="text-xs text-muted-foreground">{ticketNumber(t.id)}</p>
          <h1 className="text-2xl font-medium tracking-tight text-foreground">{t.subject}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <TicketPriorityBadge priority={t.priority} />
            <TicketStatusBadge status={t.status} />
            <span>{TICKET_CATEGORY_LABELS[t.category]}</span>
            <span className={t.slaBreached ? 'font-medium text-destructive' : undefined}>
              SLA {formatColomboInstant(t.slaDueAt)}
              {t.slaBreached ? ' (breached)' : ''}
            </span>
          </div>
        </div>

        {canManage && (
          <div className="flex flex-wrap gap-2">
            <TicketStatusDialog
              ticketId={t.id}
              currentStatus={t.status}
              expectedVersion={t.version}
              customerId={t.customerId}
              machineId={t.machineId}
            />
            <AssignTicketDialog
              ticketId={t.id}
              currentAssigneeId={t.assignedToId}
              expectedVersion={t.version}
              staff={view.staff}
            />
            <TicketPriorityDialog
              ticketId={t.id}
              currentPriority={t.priority}
              expectedVersion={t.version}
              disabled={t.status === 'closed'}
            />
            <TicketLinksDialog
              ticketId={t.id}
              expectedVersion={t.version}
              customerId={t.customerId}
              currentMachineId={t.machineId}
              currentJobId={t.installationJobId}
              currentWarrantyId={t.warrantyId}
              devices={view.devices}
              customerJobs={view.customerJobs}
              customerWarranties={view.customerWarranties}
            />
          </div>
        )}
      </header>

      <dl className="grid grid-cols-1 gap-4 rounded-2xl bg-muted/35 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Fact label="Customer">
          {canReadCustomers ? (
            <Link href={`/customers/${t.customerId}`} className="font-medium hover:underline">
              {customerNumber(t.customerId)} · {t.customerName}
            </Link>
          ) : (
            t.customerName
          )}
        </Fact>
        <Fact label="Assigned owner">{t.assignedToName ?? 'Unassigned'}</Fact>
        <Fact label="Installation job">
          {t.installationJobId ? (
            <Link href={`/support/installations/${t.installationJobId}`} className="hover:underline">
              {installationNumber(t.installationJobId)}
            </Link>
          ) : (
            'None'
          )}
        </Fact>
        <Fact label="Warranty link">
          {t.warrantyId ? warrantyNumber(t.warrantyId) : 'None'}
        </Fact>
        <div className="sm:col-span-2 lg:col-span-4">
          <Fact label="Issue summary">{t.description}</Fact>
        </div>
        {t.resolutionNote && (
          <div className="sm:col-span-2 lg:col-span-4">
            <Fact label={`Resolution${t.resolvedAt ? ` (${formatColomboInstant(t.resolvedAt)})` : ''}`}>
              {t.resolutionNote}
            </Fact>
          </div>
        )}
      </dl>

      <section aria-labelledby="ticket-device-heading" className="space-y-3">
        <PanelHeading id="ticket-device-heading">Linked POS terminal</PanelHeading>
        <DeviceDiagnosticsCard device={view.device} canReadLicensing={canReadLicensing} />
      </section>

      <section aria-labelledby="ticket-timeline-heading" className="space-y-3">
        <PanelHeading id="ticket-timeline-heading">Timeline ({events.length})</PanelHeading>
        {canManage && (
          <div className="rounded-2xl bg-muted/35 p-4">
            <TicketNoteForm ticketId={t.id} />
          </div>
        )}
        <div className="space-y-2 rounded-2xl bg-muted/35 p-4" data-ui="ticket-timeline">
          {events.map((ev) => (
            <div key={ev.id} className="border-b border-border/50 pb-2.5 last:border-none last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{ev.kind.replace(/_/g, ' ')}</span>
                <span>
                  {ev.actorName ?? 'System'} · {formatColomboInstant(ev.createdAt)}
                </span>
              </div>
              <p className="mt-1 text-sm text-foreground">{ev.note}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
