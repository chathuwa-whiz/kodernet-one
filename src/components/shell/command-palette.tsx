'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowRight,
  KeyRound,
  LayoutDashboard,
  MonitorCheck,
  Moon,
  Search,
  Sun,
  Users,
} from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { SYSTEM_ICONS } from '@/components/workspace/system-icon';
import {
  KODERNET_SYSTEMS,
  hasSystemRoleAccess,
} from '@/modules/workspace/systems';

interface CommandPaletteProps {
  roles: string[];
  permissions: string[];
}

interface PaletteItem {
  id: string;
  label: string;
  description: string;
  group: string;
  badge?: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  run: () => void;
}

export function CommandPalette({ roles, permissions }: CommandPaletteProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [healthText, setHealthText] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const runHealthProbe = useCallback(async () => {
    setHealthText('Checking PostgreSQL…');
    try {
      const started = performance.now();
      const res = await fetch('/api/health/db', { cache: 'no-store' });
      const ms = Math.max(1, Math.round(performance.now() - started));
      setHealthText(
        res.ok ? `Connected (${ms} ms)` : `Unavailable (HTTP ${res.status})`,
      );
    } catch {
      setHealthText('Connection check failed');
    }
  }, []);

  const items = useMemo<PaletteItem[]>(() => {
    const canReadUsers = permissions.includes('users.read');
    const canReadRoles = permissions.includes('roles.read');
    const canReadLicensing = permissions.includes('licensing.read');

    const base: PaletteItem[] = [
      {
        id: 'nav-dashboard',
        label: 'Control center dashboard',
        description: 'Return to Kodernet One overview and ecosystem hub',
        group: 'Workspace',
        badge: 'Live',
        icon: LayoutDashboard,
        run: () => {
          setOpen(false);
          router.push('/dashboard');
        },
      },
      ...(canReadLicensing
        ? [
            {
              id: 'nav-licensing',
              label: 'Licensing & Devices',
              description:
                'Manage POS keys, customer hardware terminals and remote commands',
              group: 'Workspace',
              badge: 'Live',
              icon: MonitorCheck,
              run: () => {
                setOpen(false);
                router.push('/licensing');
              },
            },
          ]
        : []),
      ...(canReadUsers
        ? [
            {
              id: 'nav-users',
              label: 'Users directory',
              description: 'Approve accounts, update status and assign roles',
              group: 'Workspace',
              badge: 'Live',
              icon: Users,
              run: () => {
                setOpen(false);
                router.push('/users');
              },
            },
          ]
        : []),
      ...(canReadRoles
        ? [
            {
              id: 'nav-roles',
              label: 'Roles & permissions',
              description: 'Manage workspace roles and permission grants',
              group: 'Workspace',
              badge: 'Live',
              icon: KeyRound,
              run: () => {
                setOpen(false);
                router.push('/roles');
              },
            },
          ]
        : []),
      ...KODERNET_SYSTEMS.filter(
        (sys) => sys.id !== 'people' || permissions.includes('people.read'),
      ).map((sys) => ({
        id: `sys-${sys.id}`,
        label: sys.name,
        description: sys.summary,
        group: 'Modules',
        badge:
          sys.status === 'live'
            ? 'Live'
            : hasSystemRoleAccess(sys, roles, permissions)
              ? 'Your role'
              : sys.phase,
        icon: SYSTEM_ICONS[sys.id],
        run: () => {
          setOpen(false);
          router.push(sys.route);
        },
      })),
      {
        id: 'action-theme',
        label: 'Toggle light or dark appearance',
        description: 'Switch workspace theme immediately',
        group: 'Quick actions',
        icon: Sun,
        run: () => {
          const dark = document.documentElement.classList.toggle('dark');
          try {
            localStorage.setItem('kodernet-theme', dark ? 'dark' : 'light');
          } catch {}
          setOpen(false);
        },
      },
      {
        id: 'action-health',
        label: 'Run database readiness check',
        description: healthText ?? 'Probe /api/health/db right now',
        group: 'Quick actions',
        icon: Activity,
        run: () => {
          void runHealthProbe();
        },
      },
    ];

    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q),
    );
  }, [healthText, permissions, query, roles, router, runHealthProbe]);

  const safeIndex = Math.min(activeIndex, Math.max(0, items.length - 1));

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setQuery('');
      setActiveIndex(0);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!items.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % items.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + items.length) % items.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      items[safeIndex]?.run();
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => setOpen(true)}
        aria-label="Quick jump and search"
        className="h-9 gap-2 rounded-xl border-border/80 bg-muted/40 px-2.5 text-sm font-normal text-muted-foreground hover:bg-muted/70 hover:text-foreground sm:px-3"
      >
        <Search className="size-4 shrink-0" strokeWidth={1.75} />
        <span className="hidden sm:inline">Jump to system…</span>
        <kbd className="hidden rounded-md bg-background px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground md:inline-block">
          Ctrl K
        </kbd>
      </Button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          showCloseButton={false}
          data-ui
          className="top-[18%] max-w-lg translate-y-0 gap-0 overflow-hidden rounded-2xl border bg-popover p-0 shadow-xl ring-0 /* taste-skill-ignore */"
          onKeyDown={handleKeyDown}
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Quick jump</DialogTitle>
            <DialogDescription>
              Search Kodernet One systems, tools and actions.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-2 bg-muted/35 px-3.5 py-2.5">
            <Search
              className="size-4 shrink-0 text-muted-foreground"
              strokeWidth={1.75}
            />
            <Input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              placeholder="Search systems, directory, or actions…"
              className="h-9 border-0 bg-transparent px-1 text-sm shadow-none focus-visible:ring-0"
            />
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => handleOpenChange(false)}
              className="text-xs text-muted-foreground"
            >
              Esc
            </Button>
          </div>

          <div className="max-h-[min(60vh,24rem)] overflow-y-auto p-2">
            {items.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                No matching systems or actions.
              </p>
            ) : (
              <ul className="space-y-0.5" role="listbox">
                {items.map((item, idx) => {
                  const Icon =
                    item.id === 'action-theme'
                      ? Moon
                      : item.icon;
                  const active = idx === safeIndex;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={active}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => item.run()}
                        className={cn(
                          'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors',
                          active
                            ? 'bg-muted text-foreground'
                            : 'text-foreground/90 hover:bg-muted/60',
                        )}
                      >
                        <span
                          className={cn(
                            'grid size-8 shrink-0 place-items-center rounded-lg',
                            item.badge === 'Live'
                              ? 'bg-brand/15 text-brand-ink'
                              : 'bg-muted text-muted-foreground',
                          )}
                        >
                          <Icon className="size-4" strokeWidth={1.75} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">
                            {item.label}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {item.description}
                          </span>
                        </span>
                        {item.badge && (
                          <span
                            className={cn(
                              'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
                              item.badge === 'Live'
                                ? 'bg-brand/15 text-brand-ink'
                                : 'bg-muted text-muted-foreground',
                            )}
                          >
                            {item.badge}
                          </span>
                        )}
                        <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
