import Link from 'next/link';
import { PanelHeading } from '@/components/sales/sales-ui';
import { formatCalendarDate, formatColomboInstant } from '@/lib/format';
import {
  installationNumber,
  ticketNumber,
  warrantyNumber,
  type CustomerSupportSummary,
} from '@/modules/support/types';
import {
  InstallationStatusBadge,
  TicketPriorityBadge,
  TicketStatusBadge,
  WarrantyStateBadge,
} from './support-ui';

export function SupportSummaryPanel({
  support,
  headingId = 'support-summary-heading',
  dataUi = 'support-summary-panel',
  title = 'Support, installations & warranties',
}: {
  support: CustomerSupportSummary;
  headingId?: string;
  dataUi?: string;
  title?: string;
}) {
  const total = support.tickets.length + support.installations.length + support.warranties.length;

  return (
    <section aria-labelledby={headingId} className="space-y-3" data-ui={dataUi}>
      <PanelHeading
        id={headingId}
        aside={
          <Link href="/support" className="text-xs font-medium text-brand-ink hover:underline">
            Open Support →
          </Link>
        }
      >
        {title} ({total})
      </PanelHeading>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <div className="rounded-2xl bg-muted/35 p-3">
          <p className="mb-2 text-xs font-medium text-muted-foreground">
            Tickets ({support.tickets.length})
          </p>
          {support.tickets.length ? (
            <ul className="space-y-2">
              {support.tickets.map((t) => (
                <li key={t.id} className="border-b border-border/50 pb-2 text-xs last:border-none last:pb-0">
                  <Link href={`/support/tickets/${t.id}`} className="font-medium text-foreground hover:underline">
                    {ticketNumber(t.id)} · {t.subject}
                  </Link>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <TicketPriorityBadge priority={t.priority} />
                    <TicketStatusBadge status={t.status} />
                    {t.slaBreached && <span className="font-medium text-destructive">SLA breached</span>}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">No support tickets recorded.</p>
          )}
        </div>

        <div className="rounded-2xl bg-muted/35 p-3">
          <p className="mb-2 text-xs font-medium text-muted-foreground">
            Installations ({support.installations.length})
          </p>
          {support.installations.length ? (
            <ul className="space-y-2">
              {support.installations.map((j) => (
                <li key={j.id} className="border-b border-border/50 pb-2 text-xs last:border-none last:pb-0">
                  <Link href={`/support/installations/${j.id}`} className="font-medium text-foreground hover:underline">
                    {installationNumber(j.id)} · {formatCalendarDate(j.scheduledDate)}
                  </Link>
                  <p className="truncate text-muted-foreground">{j.siteAddress}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <InstallationStatusBadge status={j.status} />
                    {j.completedAt && (
                      <span className="text-muted-foreground">
                        Handover {formatColomboInstant(j.completedAt)}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">No installation jobs recorded.</p>
          )}
        </div>

        <div className="rounded-2xl bg-muted/35 p-3">
          <p className="mb-2 text-xs font-medium text-muted-foreground">
            Warranties ({support.warranties.length})
          </p>
          {support.warranties.length ? (
            <ul className="space-y-2">
              {support.warranties.map((w) => (
                <li key={w.id} className="border-b border-border/50 pb-2 text-xs last:border-none last:pb-0">
                  <Link href="/support?tab=warranties" className="font-medium text-foreground hover:underline">
                    {warrantyNumber(w.id)} · {w.itemName}
                  </Link>
                  <p className="text-muted-foreground">
                    {formatCalendarDate(w.startDate)} → {formatCalendarDate(w.endDate)}
                    {w.serialNumber ? ` · SN ${w.serialNumber}` : ''}
                  </p>
                  <div className="mt-1">
                    <WarrantyStateBadge state={w.derivedState} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">No warranties registered.</p>
          )}
        </div>
      </div>
    </section>
  );
}
