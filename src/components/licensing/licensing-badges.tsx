'use client';

import { useState, useTransition } from 'react';
import { Check, Copy, Eye, EyeOff } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { formatColomboCompact, formatColomboDateTime } from '@/components/dashboard/format-colombo';
import { revealKeyAction } from '@/modules/licensing/actions';
import {
  LICENSE_PLANS,
  type DeviceConnectionStatus,
  type LicenseRecord,
} from '@/modules/licensing/types';

export { formatColomboCompact, formatColomboDateTime };

export function formatLkr(decimalString: string | null | undefined): string {
  const num = Number(decimalString ?? '0');
  if (!Number.isFinite(num)) return 'LKR 0.00';
  return `LKR ${num.toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatUptime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '-';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function formatGb(decimalString: string | null): string {
  if (!decimalString) return '-';
  const num = Number(decimalString);
  return Number.isFinite(num) ? `${num.toFixed(1)} GB` : '-';
}

export function DeviceStatusPill({
  status,
}: {
  status: DeviceConnectionStatus;
}) {
  const meta: Record<
    DeviceConnectionStatus,
    { label: string; dot: string; badge: string }
  > = {
    online: {
      label: 'Online',
      dot: 'bg-brand-ink',
      badge: 'bg-brand/15 text-brand-ink',
    },
    offline: {
      label: 'Offline',
      dot: 'bg-muted-foreground',
      badge: 'bg-muted text-muted-foreground',
    },
    locked: {
      label: 'Locked',
      dot: 'bg-destructive',
      badge: 'bg-destructive/10 text-destructive',
    },
  };
  const info = meta[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        info.badge,
      )}
    >
      <span className={cn('size-1.5 rounded-full', info.dot)} aria-hidden />
      {info.label}
    </span>
  );
}

export function LicenseStatusPill({ license }: { license: LicenseRecord }) {
  if (!license.isActive) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-destructive/10 px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-destructive">
        Deactivated
      </span>
    );
  }
  if (!license.machineId && !license.activatedAt) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-foreground">
        Unused
      </span>
    );
  }
  if (!license.machineId && license.activatedAt) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-muted-foreground">
        Unbound
      </span>
    );
  }
  if (license.expired) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-destructive/10 px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-destructive">
        Expired
      </span>
    );
  }
  if (license.expiringSoon) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-amber-700 dark:text-amber-300">
        Expiring soon
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/15 px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-brand-ink">
      Active
    </span>
  );
}

export function LogLevelBadge({ level }: { level: string }) {
  const styles: Record<string, string> = {
    critical: 'bg-destructive/15 text-destructive',
    error: 'bg-destructive/10 text-destructive',
    warn: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    info: 'bg-brand/15 text-brand-ink',
    debug: 'bg-muted text-muted-foreground',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium capitalize',
        styles[level] ?? styles.info,
      )}
    >
      {level}
    </span>
  );
}

export function CommandStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    pending: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    delivered: 'bg-brand/15 text-brand-ink',
    acked: 'bg-brand/15 text-brand-ink',
    failed: 'bg-destructive/10 text-destructive',
  };
  const labels: Record<string, string> = {
    pending: 'Queued',
    delivered: 'Delivered',
    acked: 'Acknowledged',
    failed: 'Failed',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
        styles[status] ?? 'bg-muted text-muted-foreground',
      )}
    >
      {labels[status] ?? status}
    </span>
  );
}

export function PlanSummary({
  type,
  installmentsPaid,
  totalInstallments,
}: {
  type: LicenseRecord['type'];
  installmentsPaid: number;
  totalInstallments: number;
}) {
  const meta = LICENSE_PLANS[type];
  return (
    <span className="text-xs tabular-nums text-foreground">
      {meta.shortLabel}
      {totalInstallments > 0 ? ` · ${installmentsPaid}/${totalInstallments}` : ''}
    </span>
  );
}

export function MaskedKeyControl({
  licenseId,
  keyMasked,
  canReveal,
}: {
  licenseId: number;
  keyMasked: string;
  canReveal: boolean;
}) {
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleToggleReveal() {
    setError(null);
    if (visible) {
      setVisible(false);
      return;
    }
    if (revealedKey) {
      setVisible(true);
      return;
    }
    startTransition(async () => {
      const res = await revealKeyAction(licenseId);
      if (res.ok && res.revealedKey?.id === licenseId) {
        setRevealedKey(res.revealedKey.key);
        setVisible(true);
      } else {
        setError(res.message);
      }
    });
  }

  async function handleCopy() {
    if (!revealedKey) return;
    try {
      await navigator.clipboard.writeText(revealedKey);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard copy failed.');
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <code className="rounded-lg border bg-background px-2.5 py-1 text-xs tabular-nums text-foreground">
          {visible && revealedKey ? revealedKey : keyMasked}
        </code>
        {canReveal && (
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={pending}
            onClick={handleToggleReveal}
          >
            {visible ? (
              <>
                <EyeOff className="size-3.5" />
                Hide key
              </>
            ) : (
              <>
                <Eye className="size-3.5" />
                {pending ? 'Revealing…' : 'Reveal key'}
              </>
            )}
          </Button>
        )}
        {visible && revealedKey && (
          <Button type="button" variant="outline" size="xs" onClick={handleCopy}>
            {copied ? (
              <>
                <Check className="size-3.5 text-brand-ink" />
                Copied
              </>
            ) : (
              <>
                <Copy className="size-3.5" />
                Copy
              </>
            )}
          </Button>
        )}
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
