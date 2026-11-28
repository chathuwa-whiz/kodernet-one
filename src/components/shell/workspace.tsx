'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  KeyRound,
  PanelLeft,
  Menu,
  X,
  ChevronDown,
  ChevronRight,
  CircleUserRound,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from './theme-toggle';

const modules = [
  ['CRM & Customer Management', 'sales'],
  ['Sales Management', 'sales'],
  ['Product Management', 'product'],
  ['Inventory Management', 'inventory'],
  ['Marketing Management', 'marketing'],
  ['Employee Management', 'hr'],
  ['Finance Management', 'finance'],
  ['License & Device Management', 'support'],
  ['Support Management', 'support'],
];
interface Employee {
  name: string;
  email: string;
  roles: string[];
  permissions: string[];
}
function Navigation({
  employee,
  close,
}: {
  employee: Employee;
  close?: () => void;
}) {
  const path = usePathname();
  const links = [
    { label: 'Dashboard', url: '/dashboard', icon: LayoutDashboard },
    ...(employee.permissions.includes('users.read')
      ? [{ label: 'Users', url: '/administration/users', icon: Users }]
      : []),
    ...(employee.permissions.includes('roles.read')
      ? [{ label: 'Roles', url: '/administration/roles', icon: KeyRound }]
      : []),
  ];
  const planned = modules.filter(
    ([, role]) =>
      employee.roles.includes(role) ||
      employee.roles.some((r) => ['administrator', 'management'].includes(r)),
  );
  return (
    <nav aria-label="Workspace navigation">
      {links.map(({ label, url, icon: Icon }, index) => (
        <div key={url}>
          {index === 1 && <h2>Administration</h2>}
          <Link
            onClick={close}
            href={url}
            title={label}
            aria-label={label}
            aria-current={path === url ? 'page' : undefined}
          >
            <Icon size={17} />
            <span>{label}</span>
          </Link>
        </div>
      ))}
      {planned.length > 0 && (
        <div className="planned">
          <h2>Planned modules</h2>
          <ul>
            {planned.map(([label]) => (
              <li key={label}>{label}</li>
            ))}
          </ul>
        </div>
      )}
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
  return (
    <div className={'workspace ' + (collapsed ? 'collapsed' : '')}>
      <a href="#content" className="skip">
        Skip to content
      </a>
      <aside className="rail">
        <div className="rail-head">
          {!collapsed && <span className="wordmark">Kodernet One</span>}
          <Button
            variant="ghost"
            size="icon"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            onClick={() => setCollapsed(!collapsed)}
          >
            <PanelLeft />
          </Button>
        </div>
        <Navigation employee={employee} />
      </aside>
      <dialog ref={dialog} aria-label="Mobile navigation">
        <div className="rail-head">
          <span className="wordmark">Kodernet One</span>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close navigation"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </Button>
        </div>
        <Navigation employee={employee} close={() => dialog.current?.close()} />
      </dialog>
      <div className="workspace-body">
        <header className="topbar">
          <Button
            className="mobile-menu"
            variant="ghost"
            size="icon"
            aria-label="Open navigation"
            onClick={() => dialog.current?.showModal()}
          >
            <Menu />
          </Button>
          <nav className="crumbs" aria-label="Breadcrumb">
            <span>{section}</span>
            <ChevronRight size={14} />
            <span aria-current="page">{title}</span>
          </nav>
          <div className="header-end">
            <ThemeToggle />
            <details ref={profile} className="profile">
              <summary aria-label="Employee profile">
                <CircleUserRound size={18} />
                <span>{employee.name}</span>
                <ChevronDown size={14} />
              </summary>
              <div className="profile-panel">
                <strong>{employee.name}</strong>
                <small>{employee.email}</small>
                <form action="/api/auth/logout" method="post">
                  <Button type="submit" variant="outline">
                    Sign out
                  </Button>
                </form>
              </div>
            </details>
          </div>
        </header>
        <main id="content" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
