'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  MonitorCheck,
  Users,
} from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { SYSTEM_ICONS } from '@/components/workspace/system-icon';
import {
  KODERNET_SYSTEMS,
  hasSystemRoleAccess,
} from '@/modules/workspace/systems';

interface AppSwitcherProps {
  roles: string[];
  permissions: string[];
}

export function AppSwitcher({ roles, permissions }: AppSwitcherProps) {
  const [open, setOpen] = useState(false);
  const canReadUsers = permissions.includes('users.read');
  const canReadRoles = permissions.includes('roles.read');
  const canReadLicensing = permissions.includes('licensing.read');

  const liveShortcuts = [
    { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
    ...(canReadLicensing
      ? [{ label: 'Licensing', href: '/licensing', icon: MonitorCheck }]
      : []),
    ...(canReadUsers
      ? [{ label: 'Users', href: '/users', icon: Users }]
      : []),
    ...(canReadRoles
      ? [{ label: 'Roles', href: '/roles', icon: KeyRound }]
      : []),
  ];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Open connected apps"
          />
        }
      >
        <LayoutGrid className="size-[18px]" strokeWidth={1.75} />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        data-ui
        className="w-[min(23rem,calc(100vw-1.5rem))] rounded-2xl border bg-popover p-4 shadow-lg ring-0 /* taste-skill-ignore */"
      >
        <div className="flex items-baseline justify-between pb-3">
          <div>
            <p className="text-sm font-medium text-foreground">
              Kodernet One apps
            </p>
            <p className="text-xs text-muted-foreground">
              Switch workspaces or inspect modules
            </p>
          </div>
          <span className="text-xs font-medium text-brand-ink">
            kodernet.com
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5 pb-3">
          {liveShortcuts.map(({ label, href, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className="flex flex-col items-center gap-1.5 rounded-xl bg-muted/50 px-2 py-2.5 text-center text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              <span className="grid size-8 place-items-center rounded-lg bg-background text-brand-ink">
                <Icon className="size-4" strokeWidth={1.75} />
              </span>
              <span className="line-clamp-1">{label}</span>
            </Link>
          ))}
        </div>

        <div className="rounded-xl bg-muted/30 p-2.5">
          <p className="mb-2 px-1 text-xs font-medium text-muted-foreground">
            All modules
          </p>
          <div className="grid grid-cols-3 gap-1">
            {KODERNET_SYSTEMS.filter(
              (sys) => sys.id !== 'people' || permissions.includes('people.read'),
            ).map((sys) => {
              const Icon = SYSTEM_ICONS[sys.id];
              const isLive = sys.status === 'live';
              const accessible = hasSystemRoleAccess(sys, roles, permissions);
              return (
                <Link
                  key={sys.id}
                  href={sys.route}
                  onClick={() => setOpen(false)}
                  className="group flex flex-col items-center gap-1 rounded-xl px-1.5 py-2 text-center transition-colors hover:bg-muted/70"
                >
                  <span
                    className={cn(
                      'relative grid size-8 place-items-center rounded-lg transition-colors',
                      isLive
                        ? 'bg-brand/15 text-brand-ink'
                        : accessible
                          ? 'bg-muted text-foreground'
                          : 'bg-muted/50 text-muted-foreground',
                    )}
                  >
                    <Icon className="size-4" strokeWidth={1.7} />
                    {isLive && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-brand-ink ring-2 ring-popover"
                      />
                    )}
                  </span>
                  <span className="line-clamp-1 text-[11px] font-medium text-foreground">
                    {sys.shortName}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
