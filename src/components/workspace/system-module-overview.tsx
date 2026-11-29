import Link from 'next/link';
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, Link2, Shield } from 'lucide-react';
import { cn } from 'cn';
import { SYSTEM_ICONS } from '@/components/workspace/system-icon';
import { requireEmployee } from '@/modules/identity/request';
import {
  KODERNET_SYSTEMS,
  hasSystemRoleAccess,
  type KodernetSystem,
  type SystemId,
} from '@/modules/workspace/systems';

export async function SystemModuleOverview({
  systemId,
}: {
  systemId: SystemId;
}) {
  const employee = await requireEmployee();
  const system =
    KODERNET_SYSTEMS.find((s) => s.id === systemId) ?? KODERNET_SYSTEMS[0];
  const Icon = SYSTEM_ICONS[system.id];
  const roleMatched = hasSystemRoleAccess(
    system,
    employee.roles,
    employee.permissions,
  );
  const canReadRoles = employee.permissions.includes('roles.read');

  const connected = system.connectsTo
    .map((id) => KODERNET_SYSTEMS.find((s) => s.id === id))
    .filter((s): s is KodernetSystem => Boolean(s));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          Back to Dashboard
        </Link>

        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium',
            system.status === 'live'
              ? 'bg-brand/15 text-brand-ink'
              : 'bg-muted text-muted-foreground',
          )}
        >
          {system.status === 'live' ? (
            <CheckCircle2 className="size-3.5" />
          ) : (
            <Clock className="size-3.5" />
          )}
          {system.phase}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section
          aria-label="Module scope"
          className="space-y-5 rounded-2xl bg-muted/45 p-6"
        >
          <div className="flex items-start gap-3.5">
            <span
              className={cn(
                'grid size-11 shrink-0 place-items-center rounded-xl bg-background',
                system.status === 'live'
                  ? 'text-brand-ink'
                  : 'text-muted-foreground',
              )}
            >
              <Icon className="size-5" strokeWidth={1.75} />
            </span>
            <div className="min-w-0 space-y-1">
              <h1 className="text-xl font-medium tracking-tight text-foreground">
                {system.name}
              </h1>
              <p className="text-xs text-muted-foreground">
                {roleMatched
                  ? 'Included in your current workspace role'
                  : `Mapped roles: ${system.ownerRoles.join(', ')}`}
              </p>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-foreground/90">
            {system.purpose}
          </p>

          <div className="rounded-xl bg-background p-4 text-xs leading-relaxed text-muted-foreground">
            <p className="font-medium text-foreground">
              Scheduled rollout ({system.phase})
            </p>
            <p className="mt-1">
              No synthetic figures are shown before this module connects to
              verified PostgreSQL tables. Access will follow Kodernet One roles.
            </p>
          </div>

          <div className="space-y-2.5">
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Link2 className="size-3.5" />
              Connected modules inside Kodernet One
            </p>
            <div className="flex flex-wrap gap-2">
              {connected.map((target) => {
                const TargetIcon = SYSTEM_ICONS[target.id];
                return (
                  <Link
                    key={target.id}
                    href={target.route}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    <TargetIcon
                      className={cn(
                        'size-3.5',
                        target.status === 'live'
                          ? 'text-brand-ink'
                          : 'text-muted-foreground',
                      )}
                    />
                    {target.shortName}
                    <ArrowRight className="size-3 text-muted-foreground" />
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        <aside
          aria-label="Module governance and safeguards"
          className="space-y-5 rounded-2xl bg-muted/45 p-6"
        >
          <div className="space-y-3">
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Shield className="size-3.5" />
              Platform safeguards
            </p>
            <ul className="space-y-2.5 text-sm leading-relaxed text-muted-foreground">
              {system.safeguards.map((rule) => (
                <li key={rule} className="flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className="mt-2 size-1.5 shrink-0 rounded-full bg-brand-ink/70"
                  />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </div>

          {canReadRoles && (
            <Link
              href="/roles"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border bg-background px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              Review role grants
              <ArrowRight className="size-3.5" />
            </Link>
          )}
        </aside>
      </div>
    </div>
  );
}
