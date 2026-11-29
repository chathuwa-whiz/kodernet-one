'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeft,
  Users,
  X,
} from 'lucide-react';
import { cn } from 'cn';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { SYSTEM_ICONS } from '@/components/workspace/system-icon';
import {
  KODERNET_SYSTEMS,
  hasSystemRoleAccess,
} from '@/modules/workspace/systems';
import { AppSwitcher } from './app-switcher';
import { CommandPalette } from './command-palette';
import { ThemeToggle } from './theme-toggle';

interface Employee {
  name: string;
  email: string;
  roles: string[];
  permissions: string[];
}

function initialsOf(name: string, email: string) {
  const source = name.trim() || email;
  const parts = source.split(/[\s.@_-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function Navigation({
  employee,
  collapsed = false,
  close,
}: {
  employee: Employee;
  collapsed?: boolean;
  close?: () => void;
}) {
  const path = usePathname();
  const searchParams = useSearchParams();
  const activeSystem = searchParams.get('system');

  const primaryLinks = [
    { label: 'Dashboard', url: '/dashboard', icon: LayoutDashboard },
  ];
  const adminLinks = [
    ...(employee.permissions.includes('users.read')
      ? [{ label: 'Users', url: '/administration/users', icon: Users }]
      : []),
    ...(employee.permissions.includes('roles.read')
      ? [{ label: 'Roles', url: '/administration/roles', icon: KeyRound }]
      : []),
  ];

  function renderNavLink({
    label,
    url,
    icon: Icon,
    active,
  }: {
    label: string;
    url: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    active: boolean;
  }) {
    const link = (
      <Link
        key={url}
        onClick={close}
        href={url}
        title={label}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm transition-colors',
          collapsed ? 'justify-center px-0' : '',
          active
            ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
            : 'text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground',
        )}
      >
        <Icon
          className={cn('size-[17px] shrink-0', active && 'text-brand-ink')}
          strokeWidth={1.75}
        />
        {!collapsed && <span className="truncate">{label}</span>}
      </Link>
    );

    if (!collapsed) return link;
    return (
      <Tooltip key={url}>
        <TooltipTrigger render={link} />
        <TooltipContent side="right">{label}</TooltipContent>
      </Tooltip>
    );
  }

  return (
    <nav
      aria-label="Workspace navigation"
      className="flex flex-1 flex-col gap-5 overflow-y-auto px-2.5 py-4"
    >
      <div className="space-y-1">
        {primaryLinks.map((item) =>
          renderNavLink({
            ...item,
            active: path === item.url && !activeSystem,
          }),
        )}
      </div>

      {adminLinks.length > 0 && (
        <div className="space-y-1">
          {!collapsed && (
            <h2 className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">
              Administration
            </h2>
          )}
          {adminLinks.map((item) =>
            renderNavLink({
              ...item,
              active: path === item.url,
            }),
          )}
        </div>
      )}

      <div className="space-y-1">
        {!collapsed && (
          <h2 className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">
            Connected systems
          </h2>
        )}
        <ul className="space-y-0.5">
          {KODERNET_SYSTEMS.map((sys) => {
            const Icon = SYSTEM_ICONS[sys.id];
            const isSelected = path === '/dashboard' && activeSystem === sys.id;
            const roleReady = hasSystemRoleAccess(
              sys,
              employee.roles,
              employee.permissions,
            );
            const href = `/dashboard?system=${sys.id}`;
            const linkEl = (
              <Link
                href={href}
                onClick={close}
                aria-label={sys.name}
                title={sys.name}
                className={cn(
                  'flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-[13px] transition-colors',
                  collapsed ? 'justify-center px-0 py-2' : '',
                  isSelected
                    ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
                    : 'text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground',
                )}
              >
                <Icon
                  className={cn(
                    'size-4 shrink-0',
                    sys.status === 'live' || isSelected ? 'text-brand-ink' : '',
                  )}
                  strokeWidth={1.7}
                />
                {!collapsed && (
                  <>
                    <span className="min-w-0 flex-1 truncate">
                      {sys.shortName}
                    </span>
                    {sys.status === 'live' ? (
                      <span
                        title="Live module"
                        className="size-1.5 shrink-0 rounded-full bg-brand-ink"
                      />
                    ) : roleReady ? (
                      <span className="text-[11px] text-muted-foreground/80">
                        Role
                      </span>
                    ) : null}
                  </>
                )}
              </Link>
            );

            return (
              <li key={sys.id}>
                {collapsed ? (
                  <Tooltip>
                    <TooltipTrigger render={linkEl} />
                    <TooltipContent side="right">{sys.name}</TooltipContent>
                  </Tooltip>
                ) : (
                  linkEl
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}

export function Workspace({
  employee,
  children,
}: {
  employee: Employee;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const profile = useRef<HTMLDetailsElement>(null);
  const path = usePathname();
  const section = path.startsWith('/administration/')
    ? 'Administration'
    : 'Workspace';
  const title = path.endsWith('/users')
    ? 'Users'
    : path.endsWith('/roles')
      ? 'Roles'
      : 'Dashboard';

  useEffect(() => {
    function dismiss(e: PointerEvent) {
      if (!profile.current?.contains(e.target as Node))
        profile.current?.removeAttribute('open');
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && profile.current?.open) {
        profile.current.open = false;
        profile.current.querySelector('summary')?.focus();
      }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, []);

  const avatarInitials = initialsOf(employee.name, employee.email);

  return (
    <TooltipProvider>
      <div
        className={cn(
          'min-h-[100dvh] bg-background text-foreground md:grid',
          collapsed
            ? 'md:grid-cols-[4rem_minmax(0,1fr)]'
            : 'md:grid-cols-[15.5rem_minmax(0,1fr)]',
        )}
      >
        <a href="#content" className="skip">
          Skip to content
        </a>

        <aside
          data-ui
          className="sticky top-0 hidden h-[100dvh] flex-col bg-sidebar text-sidebar-foreground md:flex"
        >
          <div
            className={cn(
              'flex h-16 shrink-0 items-center',
              collapsed ? 'justify-center px-2' : 'justify-between px-4',
            )}
          >
            {!collapsed && (
              <Link
                href="/dashboard"
                className="flex items-baseline gap-1.5 rounded-sm tracking-tight"
              >
                <span className="wordmark">KODERNET</span>
                <span className="text-[1.02rem] font-medium text-brand-ink">
                  One
                </span>
              </Link>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!collapsed}
              onClick={() => setCollapsed(!collapsed)}
            >
              <PanelLeft className="size-[18px]" strokeWidth={1.75} />
            </Button>
          </div>
          <Navigation employee={employee} collapsed={collapsed} />
          {!collapsed && (
            <div className="px-4 py-3 text-xs text-muted-foreground">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate">{employee.email}</span>
              </div>
            </div>
          )}
        </aside>

        <dialog
          ref={dialog}
          aria-label="Mobile navigation"
          onClick={(e) => {
            if (e.target === dialog.current) dialog.current?.close();
          }}
          className="fixed inset-y-0 left-0 m-0 h-[100dvh] max-h-none w-[min(19.5rem,86vw)] border-0 bg-sidebar p-0 text-sidebar-foreground backdrop:bg-black/40"
        >
          <div className="flex h-full flex-col">
            <div className="flex h-16 shrink-0 items-center justify-between px-4">
              <Link
                href="/dashboard"
                onClick={() => dialog.current?.close()}
                className="flex items-baseline gap-1.5 rounded-sm tracking-tight"
              >
                <span className="wordmark">KODERNET</span>
                <span className="text-[1.02rem] font-medium text-brand-ink">
                  One
                </span>
              </Link>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close navigation"
                onClick={() => dialog.current?.close()}
              >
                <X className="size-[18px]" />
              </Button>
            </div>
            <Navigation
              employee={employee}
              close={() => dialog.current?.close()}
            />
          </div>
        </dialog>

        <div className="flex min-w-0 flex-col">
          <header
            data-ui
            className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 bg-background/95 px-3 sm:px-6 lg:px-10"
          >
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
              <Button
                className="md:hidden"
                variant="ghost"
                size="icon"
                aria-label="Open navigation"
                onClick={() => dialog.current?.showModal()}
              >
                <Menu className="size-5" />
              </Button>
              <nav
                className="flex min-w-0 items-center gap-1.5 text-sm"
                aria-label="Breadcrumb"
              >
                <span className="hidden text-muted-foreground sm:inline">
                  {section}
                </span>
                <ChevronRight
                  size={14}
                  className="hidden shrink-0 text-muted-foreground sm:inline"
                />
                <span
                  aria-current="page"
                  className="truncate font-medium text-foreground"
                >
                  {title}
                </span>
              </nav>
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5">
              <CommandPalette
                roles={employee.roles}
                permissions={employee.permissions}
              />
              <AppSwitcher
                roles={employee.roles}
                permissions={employee.permissions}
              />
              <ThemeToggle />

              <details ref={profile} className="relative text-sm">
                <summary
                  aria-label="Employee profile"
                  className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-2 py-1.5 transition-colors hover:bg-muted/70 [&::-webkit-details-marker]:hidden"
                >
                  <Avatar size="sm">
                    <AvatarFallback className="bg-brand/15 text-[11px] font-semibold text-brand-ink">
                      {avatarInitials}
                    </AvatarFallback>
                  </Avatar>
                  <span className="hidden max-w-[10rem] truncate font-medium sm:inline">
                    {employee.name}
                  </span>
                  <ChevronDown
                    size={14}
                    className="text-muted-foreground"
                  />
                </summary>
                <div className="absolute top-full right-0 z-40 mt-2 grid w-64 gap-3 rounded-2xl border bg-popover p-4 text-popover-foreground shadow-lg /* taste-skill-ignore */">
                  <div className="space-y-0.5">
                    <strong className="block truncate text-sm font-medium">
                      {employee.name}
                    </strong>
                    <small className="block truncate text-xs text-muted-foreground">
                      {employee.email}
                    </small>
                    {employee.roles.length > 0 && (
                      <p className="pt-1 text-xs text-muted-foreground">
                        Roles: {employee.roles.join(', ')}
                      </p>
                    )}
                  </div>
                  <div className="pt-1">
                    <form action="/api/auth/logout" method="post">
                      <Button
                        type="submit"
                        variant="outline"
                        className="w-full justify-center gap-2 rounded-xl"
                      >
                        <LogOut className="size-4" />
                        Sign out
                      </Button>
                    </form>
                  </div>
                </div>
              </details>
            </div>
          </header>

          <main
            id="content"
            tabIndex={-1}
            className="mx-auto w-full max-w-[82rem] flex-1 px-4 py-6 outline-none sm:px-6 sm:py-8 lg:px-10 lg:py-10"
          >
            {children}
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
}
