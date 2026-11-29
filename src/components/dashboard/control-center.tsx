'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Link2,
  Search,
  Shield,
  X,
} from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SYSTEM_ICONS } from '@/components/workspace/system-icon';
import {
  KODERNET_SYSTEMS,
  hasSystemRoleAccess,
  type KodernetSystem,
  type SystemId,
} from '@/modules/workspace/systems';

type FilterTab = 'all' | 'access' | 'live' | 'planned';

interface ControlCenterProps {
  roles: string[];
  permissions: string[];
}

function SystemInspectorBody({
  system,
  roles,
  permissions,
  inSheet = false,
}: {
  system: KodernetSystem;
  roles: string[];
  permissions: string[];
  inSheet?: boolean;
}) {
  const Icon = SYSTEM_ICONS[system.id];
  const canReadUsers = permissions.includes('users.read');
  const canReadRoles = permissions.includes('roles.read');
  const canReadLicensing = permissions.includes('licensing.read');
  const roleMatched = hasSystemRoleAccess(system, roles, permissions);
  const connected = system.connectsTo
    .map((id) => KODERNET_SYSTEMS.find((s) => s.id === id))
    .filter((s): s is KodernetSystem => Boolean(s));

  return (
    <div className="space-y-6">
      <div className={cn('flex items-start gap-3.5', inSheet && 'pr-10')}>
        <span
          className={cn(
            'grid size-11 shrink-0 place-items-center rounded-xl bg-background',
            system.status === 'live' ? 'text-brand-ink' : 'text-foreground',
          )}
        >
          <Icon className="size-5" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {inSheet ? (
              <SheetTitle className="text-lg font-medium tracking-tight text-foreground">
                {system.name}
              </SheetTitle>
            ) : (
              <h3 className="text-lg font-medium tracking-tight text-foreground">
                {system.name}
              </h3>
            )}
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium',
                system.status === 'live'
                  ? 'bg-brand/15 text-brand-ink'
                  : 'bg-background text-muted-foreground',
              )}
            >
              {system.status === 'live' ? (
                <CheckCircle2 className="size-3" />
              ) : (
                <Clock className="size-3" />
              )}
              {system.phase}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {roleMatched
              ? 'Included in your current workspace role'
              : `Mapped to: ${system.ownerRoles.join(', ')}`}
          </p>
        </div>
      </div>

      <p className="text-sm leading-relaxed text-foreground/90">
        {system.purpose}
      </p>

      <div className="space-y-2.5">
        <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Link2 className="size-3.5" />
          Connected inside Kodernet One
        </p>
        <div className="flex flex-wrap gap-1.5">
          {connected.map((target) => {
            const TargetIcon = SYSTEM_ICONS[target.id];
            return (
              <Link
                key={target.id}
                href={target.route}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-foreground transition-colors',
                  inSheet
                    ? 'bg-muted/60 hover:bg-muted'
                    : 'bg-background hover:bg-muted',
                )}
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
              </Link>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5">
        <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Shield className="size-3.5" />
          Platform safeguards
        </p>
        <ul className="space-y-2 text-sm leading-relaxed text-muted-foreground">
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

      <div className="pt-2">
        {system.id === 'identity' ? (
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-muted-foreground">
              {canReadUsers || canReadRoles
                ? 'This module is live in production. Open the directories below to manage staff access.'
                : 'Your account is authenticated through Workforce & Access. Administrator permissions are required to view directories.'}
            </p>
            {(canReadUsers || canReadRoles) && (
              <div className="flex flex-wrap gap-2">
                {canReadUsers && (
                  <Link
                    href="/users"
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-sm font-medium text-brand-foreground transition-opacity hover:opacity-90"
                  >
                    Open Users
                    <ArrowRight className="size-4" />
                  </Link>
                )}
                {canReadRoles && (
                  <Link
                    href="/roles"
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    Open Roles
                  </Link>
                )}
              </div>
            )}
          </div>
        ) : system.id === 'licensing' ? (
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-muted-foreground">
              {canReadLicensing
                ? 'POS licensing, device health telemetry and remote terminal controls are live inside Kodernet One.'
                : 'Your account requires the licensing.read permission to open customer license keys and POS devices.'}
            </p>
            {canReadLicensing ? (
              <Link
                href="/licensing"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-sm font-medium text-brand-foreground transition-opacity hover:opacity-90"
              >
                Open Licensing & Devices
                <ArrowRight className="size-4" />
              </Link>
            ) : (
              canReadRoles && (
                <Link
                  href="/roles"
                  className="inline-flex items-center gap-1 pt-1 text-xs font-medium text-brand-ink underline underline-offset-4"
                >
                  Review role grants
                  <ArrowRight className="size-3" />
                </Link>
              )
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs font-medium text-foreground">
              Scheduled module ({system.phase})
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              No synthetic metrics are shown before this module connects to live
              PostgreSQL tables. Access will follow your Kodernet One roles.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href={system.route}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-sm font-medium text-brand-foreground transition-opacity hover:opacity-90"
              >
                Open {system.shortName}
                <ArrowRight className="size-4" />
              </Link>
              {canReadRoles && (
                <Link
                  href="/roles"
                  className="inline-flex items-center gap-1 text-xs font-medium text-brand-ink underline underline-offset-4"
                >
                  Review role grants
                  <ArrowRight className="size-3" />
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function ControlCenter({ roles, permissions }: ControlCenterProps) {
  const [selectedId, setSelectedId] = useState<SystemId>('identity');

  const [filter, setFilter] = useState<FilterTab>('all');
  const [query, setQuery] = useState('');
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const filteredSystems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return KODERNET_SYSTEMS.filter((sys) => {
      if (filter === 'live' && sys.status !== 'live') return false;
      if (filter === 'planned' && sys.status !== 'planned') return false;
      if (filter === 'access' && !hasSystemRoleAccess(sys, roles, permissions))
        return false;
      if (!q) return true;
      return (
        sys.name.toLowerCase().includes(q) ||
        sys.summary.toLowerCase().includes(q) ||
        sys.ownerRoles.some((r) => r.toLowerCase().includes(q))
      );
    });
  }, [filter, permissions, query, roles]);

  const selectedSystem =
    KODERNET_SYSTEMS.find((s) => s.id === selectedId) ?? KODERNET_SYSTEMS[0];

  function handleSelectSystem(id: SystemId, openSheetOnSmallScreens = false) {
    setSelectedId(id);
    if (
      typeof window !== 'undefined' &&
      openSheetOnSmallScreens &&
      window.innerWidth < 1024
    ) {
      setMobileSheetOpen(true);
    }
  }

  return (
    <section
      aria-labelledby="ecosystem-heading"
      className="space-y-5 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300 motion-safe:delay-75"
    >
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1">
          <h2
            id="ecosystem-heading"
            className="text-xl font-medium tracking-tight text-foreground"
          >
            Kodernet ecosystem
          </h2>
          <p className="text-sm text-muted-foreground">
            Select any business area to trace its connections, safeguards and
            current readiness.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <Tabs
            value={filter}
            onValueChange={(value) => setFilter(value as FilterTab)}
          >
            <TabsList className="h-9 w-full justify-start overflow-x-auto sm:w-auto">
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="access">Your access</TabsTrigger>
              <TabsTrigger value="live">Live</TabsTrigger>
              <TabsTrigger value="planned">Planned</TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="relative w-full sm:w-52">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.75}
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter systems…"
              aria-label="Filter connected systems"
              className="h-9 rounded-xl bg-muted/50 pr-8 pl-9 text-sm"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear system filter"
                onClick={() => setQuery('')}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-3">
          {filteredSystems.length === 0 ? (
            <div className="rounded-2xl bg-muted/35 px-5 py-10 text-center">
              <p className="text-sm font-medium text-foreground">
                No systems match your current filter.
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Reset the filter or search term to see all Kodernet One modules.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setFilter('all');
                  setQuery('');
                }}
                className="mt-4 rounded-xl"
              >
                Show all systems
              </Button>
            </div>
          ) : (
            <div
              data-ui
              className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            >
              {filteredSystems.map((sys) => {
                const Icon = SYSTEM_ICONS[sys.id];
                const selected = sys.id === selectedSystem.id;
                const roleMatched = hasSystemRoleAccess(
                  sys,
                  roles,
                  permissions,
                );
                return (
                  <button
                    key={sys.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleSelectSystem(sys.id, true)}
                    className={cn(
                      'group flex min-h-[7.25rem] flex-col justify-between gap-3 rounded-2xl p-4 text-left outline-none',
                      'transition-[background-color,box-shadow,transform] duration-150 ease-out motion-safe:active:scale-[0.99]',
                      'focus-visible:ring-2 focus-visible:ring-brand-ink',
                      selected
                        ? 'bg-card ring-2 ring-brand-ink/80'
                        : 'bg-muted/35 hover:bg-muted/70',
                    )}
                  >
                    <div className="flex w-full items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={cn(
                            'grid size-9 shrink-0 place-items-center rounded-xl transition-colors',
                            selected || sys.status === 'live'
                              ? 'bg-brand/15 text-brand-ink'
                              : 'bg-background text-muted-foreground group-hover:text-foreground',
                          )}
                        >
                          <Icon className="size-[18px]" strokeWidth={1.75} />
                        </span>
                        <span className="text-sm font-medium text-foreground">
                          {sys.name}
                        </span>
                      </div>

                      <span
                        className={cn(
                          'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
                          sys.status === 'live'
                            ? 'bg-brand/15 text-brand-ink'
                            : 'text-muted-foreground',
                        )}
                      >
                        {sys.status === 'live' ? 'Live' : sys.phase}
                      </span>
                    </div>

                    <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                      {sys.summary}
                    </p>

                    <div className="flex w-full items-center justify-between text-xs text-muted-foreground">
                      <span className="tabular-nums">
                        {sys.connectsTo.length} connected{' '}
                        {sys.connectsTo.length === 1 ? 'system' : 'systems'}
                      </span>
                      {selected ? (
                        <span className="inline-flex items-center gap-1 font-medium text-brand-ink">
                          Active
                          <ArrowRight className="size-3" />
                        </span>
                      ) : (
                        roleMatched &&
                        sys.status !== 'live' && (
                          <span className="text-[11px] text-foreground/70">
                            Role access
                          </span>
                        )
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Compact mobile/tablet summary trigger so selected state stays obvious without scrolling */}
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-muted/45 px-4 py-3 lg:hidden">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-foreground">
                {selectedSystem.name}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {selectedSystem.phase} · {selectedSystem.connectsTo.length}{' '}
                connections
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setMobileSheetOpen(true)}
              className="shrink-0 rounded-xl"
            >
              View details
            </Button>
          </div>
        </div>

        {/* Desktop sticky inspector */}
        <aside
          aria-label="Selected system details"
          data-ui
          className="hidden rounded-2xl bg-muted/40 p-6 lg:sticky lg:top-24 lg:block"
        >
          <SystemInspectorBody
            system={selectedSystem}
            roles={roles}
            permissions={permissions}
          />
        </aside>
      </div>

      {/* Mobile & tablet detail sheet */}
      <Sheet open={mobileSheetOpen} onOpenChange={setMobileSheetOpen}>
        <SheetContent
          side="bottom"
          className="max-h-[85dvh] overflow-y-auto rounded-t-2xl bg-popover p-5 sm:p-6 lg:hidden"
        >
          <SheetHeader className="sr-only">
            <SheetDescription>{selectedSystem.summary}</SheetDescription>
          </SheetHeader>
          <SystemInspectorBody
            system={selectedSystem}
            roles={roles}
            permissions={permissions}
            inSheet
          />
        </SheetContent>
      </Sheet>
    </section>
  );
}
