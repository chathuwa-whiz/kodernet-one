'use client';

import { useActionState, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { revokeOtherSessions } from '@/modules/identity/actions';
import {
  KODERNET_SYSTEMS,
  hasSystemRoleAccess,
} from '@/modules/workspace/systems';
import { formatColomboDateTime, formatColomboTime } from './format-colombo';

interface ReadinessStripProps {
  employee: {
    email: string;
    departmentName: string | null;
    roles: string[];
    permissions: string[];
  };
  security: {
    activeSessionCount: number;
    currentSessionExpiresAtIso: string | null;
  };
  initialHealth: {
    status: 'connected';
    latencyMs: number;
    checkedAtIso: string;
  };
}

export function ReadinessStrip({
  employee,
  security,
  initialHealth,
}: ReadinessStripProps) {
  const [health, setHealth] = useState<{
    status: 'connected' | 'disconnected' | 'checking';
    latencyMs: number;
    checkedAtIso: string;
  }>(initialHealth);

  const [sessionMessage, revokeAction, revoking] = useActionState(
    revokeOtherSessions,
    '',
  );

  async function recheckHealth() {
    setHealth((prev) => ({ ...prev, status: 'checking' }));
    const started = performance.now();
    try {
      const response = await fetch('/api/health/db', { cache: 'no-store' });
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      setHealth({
        status: response.ok ? 'connected' : 'disconnected',
        latencyMs,
        checkedAtIso: new Date().toISOString(),
      });
    } catch {
      setHealth({
        status: 'disconnected',
        latencyMs: Math.max(1, Math.round(performance.now() - started)),
        checkedAtIso: new Date().toISOString(),
      });
    }
  }

  const accessibleCount = KODERNET_SYSTEMS.filter((sys) =>
    hasSystemRoleAccess(sys, employee.roles, employee.permissions),
  ).length;
  const liveCount = KODERNET_SYSTEMS.filter(
    (sys) => sys.status === 'live',
  ).length;

  const accountSummary =
    employee.departmentName ||
    (employee.roles.length > 0 ? employee.roles.join(', ') : 'Active staff');

  return (
    <section
      aria-label="Workspace readiness"
      className="rounded-2xl bg-muted/40 p-4 sm:p-5 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300"
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4 xl:gap-6">
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Account</p>
          <p className="text-base font-medium text-foreground capitalize">
            {accountSummary}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {employee.email}
          </p>
        </div>

        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">
            Active sessions
          </p>
          <p className="flex items-center gap-1.5 text-base font-medium tabular-nums text-foreground">
            <ShieldCheck
              className="size-4 shrink-0 text-brand-ink"
              strokeWidth={1.8}
            />
            <span>
              {security.activeSessionCount}{' '}
              {security.activeSessionCount === 1 ? 'device' : 'devices'}
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-xs tabular-nums text-muted-foreground">
              Expires {formatColomboDateTime(security.currentSessionExpiresAtIso)}
            </span>
            {security.activeSessionCount > 1 && (
              <form action={revokeAction}>
                <button
                  type="submit"
                  disabled={revoking}
                  className="text-xs font-medium text-brand-ink underline underline-offset-4 transition-opacity hover:opacity-80 disabled:opacity-50"
                >
                  {revoking ? 'Signing out…' : 'Sign out others'}
                </button>
              </form>
            )}
          </div>
          {sessionMessage && (
            <p aria-live="polite" className="text-xs text-foreground">
              {sessionMessage}
            </p>
          )}
        </div>

        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Database</p>
          <p className="flex items-center gap-2 text-base font-medium tabular-nums text-foreground">
            <span
              aria-hidden="true"
              className={cn(
                'size-2 rounded-full',
                health.status === 'connected'
                  ? 'bg-brand-ink'
                  : health.status === 'checking'
                    ? 'bg-muted-foreground'
                    : 'bg-destructive',
              )}
            />
            <span>
              {health.status === 'connected'
                ? `Connected (${health.latencyMs} ms)`
                : health.status === 'checking'
                  ? 'Checking…'
                  : 'Disconnected'}
            </span>
          </p>
          <div className="flex items-center gap-2.5">
            <span className="text-xs tabular-nums text-muted-foreground">
              Checked {formatColomboTime(health.checkedAtIso)}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={recheckHealth}
              disabled={health.status === 'checking'}
              className="h-6 rounded-lg px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              <RefreshCw
                className={cn(
                  'size-3',
                  health.status === 'checking' && 'animate-spin',
                )}
              />
              Check
            </Button>
          </div>
        </div>

        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">
            Connected systems
          </p>
          <p className="text-base font-medium tabular-nums text-foreground">
            {accessibleCount} of {KODERNET_SYSTEMS.length} matched to your role
          </p>
          <p className="text-xs tabular-nums text-muted-foreground">
            {liveCount} live now, {KODERNET_SYSTEMS.length - liveCount} on
            roadmap
          </p>
        </div>
      </div>
    </section>
  );
}
