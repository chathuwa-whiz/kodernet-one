import Link from 'next/link';
import { cn } from 'cn';
import { AlertTriangle, Cpu, ShieldCheck, Wrench } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { formatColomboInstant } from '@/lib/format';
import {
  INSTALLATION_STATUS_LABELS,
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
  WARRANTY_STATE_LABELS,
  type InstallationStatus,
  type SupportDeviceDiagnostics,
  type TicketPriority,
  type TicketStatus,
  type WarrantyDerivedState,
} from '@/modules/support/types';

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  const variant =
    status === 'closed' || status === 'resolved'
      ? 'default'
      : status === 'open'
        ? 'outline'
        : 'secondary';
  return (
    <Badge
      variant={variant}
      className={cn(
        status === 'resolved' && 'bg-brand text-brand-foreground',
        status === 'in_progress' && 'ring-1 ring-brand-ink/40',
      )}
    >
      {TICKET_STATUS_LABELS[status]}
    </Badge>
  );
}

export function TicketPriorityBadge({ priority }: { priority: TicketPriority }) {
  const variant =
    priority === 'urgent'
      ? 'destructive'
      : priority === 'high'
        ? 'secondary'
        : 'outline';
  return (
    <Badge
      variant={variant}
      className={cn(priority === 'high' && 'ring-1 ring-brand-ink/40')}
    >
      {TICKET_PRIORITY_LABELS[priority]}
    </Badge>
  );
}

export function InstallationStatusBadge({ status }: { status: InstallationStatus }) {
  const variant =
    status === 'cancelled'
      ? 'destructive'
      : status === 'completed'
        ? 'default'
        : status === 'in_progress'
          ? 'secondary'
          : 'outline';
  return (
    <Badge
      variant={variant}
      className={cn(
        status === 'completed' && 'bg-brand text-brand-foreground',
        status === 'in_progress' && 'ring-1 ring-brand-ink/40',
      )}
    >
      {INSTALLATION_STATUS_LABELS[status]}
    </Badge>
  );
}

export function WarrantyStateBadge({ state }: { state: WarrantyDerivedState }) {
  const variant =
    state === 'void'
      ? 'destructive'
      : state === 'active'
        ? 'default'
        : state === 'expiring_soon'
          ? 'secondary'
          : 'outline';
  return (
    <Badge
      variant={variant}
      className={cn(
        state === 'active' && 'bg-brand text-brand-foreground',
        state === 'expiring_soon' && 'ring-1 ring-brand-ink/40',
      )}
    >
      {WARRANTY_STATE_LABELS[state]}
    </Badge>
  );
}

export function SupportQuickLegend() {
  return (
    <span className="inline-flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1">
        <Wrench className="size-3.5" /> Handover requires linked POS device
      </span>
      <span className="inline-flex items-center gap-1">
        <ShieldCheck className="size-3.5" /> Duplicate active serials blocked
      </span>
    </span>
  );
}

export function DeviceDiagnosticsCard({
  device,
  canReadLicensing,
}: {
  device: SupportDeviceDiagnostics | null;
  canReadLicensing: boolean;
}) {
  if (!device) {
    return (
      <div className="rounded-2xl bg-muted/35 p-4 text-xs text-muted-foreground" data-ui="support-device-card">
        No registered POS terminal linked yet.
      </div>
    );
  }
  const title = device.nickname ?? device.hostname ?? device.machineId;
  return (
    <div className="space-y-3 rounded-2xl bg-muted/35 p-4" data-ui="support-device-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Cpu className="size-3.5" />
            POS terminal diagnostics
          </p>
          <p className="mt-1 truncate text-sm font-medium text-foreground">{title}</p>
          <p className="truncate font-mono text-xs text-muted-foreground">{device.machineId}</p>
        </div>
        {canReadLicensing && (
          <Link
            href={`/licensing/devices/${encodeURIComponent(device.machineId)}`}
            className="text-xs font-medium text-brand-ink hover:underline"
          >
            Open Device Console →
          </Link>
        )}
      </div>

      {device.isLocked && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          <span>
            Remote lock active{device.lockReason ? `: ${device.lockReason}` : '.'}
          </span>
        </div>
      )}

      <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="text-muted-foreground">Host &amp; OS</dt>
          <dd className="mt-0.5 text-foreground">
            {[device.hostname, device.platform, device.osVersion].filter(Boolean).join(' · ') || '—'}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">POS version</dt>
          <dd className="mt-0.5 text-foreground">{device.appVersion ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Last heartbeat (SLST)</dt>
          <dd className="mt-0.5 text-foreground">
            {formatColomboInstant(device.lastHeartbeatAt ?? device.lastSeenAt)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Masked license</dt>
          <dd className="mt-0.5 font-mono text-foreground">
            {device.maskedLicenseKey
              ? `${device.maskedLicenseKey}${device.licenseType ? ` (${device.licenseType})` : ''}`
              : 'Unlicensed'}
          </dd>
        </div>
      </dl>
    </div>
  );
}
