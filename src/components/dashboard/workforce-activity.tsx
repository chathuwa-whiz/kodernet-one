'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowRight, KeyRound, ShieldCheck, Users } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { DashboardAdminSummary } from '@/modules/identity/dashboard';
import {
  KODERNET_SYSTEMS,
  hasSystemRoleAccess,
} from '@/modules/workspace/systems';
import {
  formatColomboCompact,
  formatColomboDateTime,
} from './format-colombo';

interface WorkforceActivityProps {
  employee: {
    name: string;
    email: string;
    departmentName: string | null;
    roles: string[];
    permissions: string[];
  };
  security: {
    activeSessionCount: number;
    currentSessionIssuedAtIso: string | null;
    currentSessionExpiresAtIso: string | null;
  };
  admin: DashboardAdminSummary | null;
}

type AuditFilter = 'all' | 'signin' | 'access';

function formatActionLabel(action: string) {
  switch (action) {
    case 'signin.accepted':
      return 'Sign-in accepted';
    case 'signin.denied':
      return 'Sign-in denied';
    case 'session.logout':
      return 'Signed out';
    case 'session.revoked_others':
      return 'Revoked other sessions';
    case 'administrator.bootstrap':
      return 'Admin bootstrapped';
    case 'administrator.identity.repaired':
      return 'Admin identity repaired';
    case 'employee.provisioned':
      return 'Employee joined';
    case 'approve':
      return 'Employee approved';
    case 'role.created':
      return 'Role created';
    case 'membership.granted':
      return 'Role granted';
    case 'membership.removed':
      return 'Role removed';
    case 'permission.granted':
      return 'Permission granted';
    case 'permission.removed':
      return 'Permission removed';
    case 'employee.active':
      return 'Employee activated';
    case 'employee.suspended':
      return 'Employee suspended';
    case 'employee.inactive':
      return 'Employee inactive';
    default:
      return action;
  }
}

export function WorkforceActivity({
  employee,
  security,
  admin,
}: WorkforceActivityProps) {
  const [auditFilter, setAuditFilter] = useState<AuditFilter>('all');

  const canReadUsers = employee.permissions.includes('users.read');
  const canReadRoles = employee.permissions.includes('roles.read');

  const filteredAudit = useMemo(() => {
    if (!admin) return [];
    return admin.recentAudit.filter((entry) => {
      if (auditFilter === 'signin') {
        return (
          entry.action.startsWith('signin.') ||
          entry.action.startsWith('session.')
        );
      }
      if (auditFilter === 'access') {
        return (
          !entry.action.startsWith('signin.') &&
          !entry.action.startsWith('session.')
        );
      }
      return true;
    });
  }, [admin, auditFilter]);

  if (!admin) {
    const matchingSystems = KODERNET_SYSTEMS.filter((sys) =>
      hasSystemRoleAccess(sys, employee.roles, employee.permissions),
    );

    return (
      <section
        aria-label="Account and access overview"
        className="grid grid-cols-1 gap-6 md:grid-cols-2 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300 motion-safe:delay-150"
      >
        <div className="rounded-2xl bg-muted/40 p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <ShieldCheck
              className="size-4 text-brand-ink"
              strokeWidth={1.8}
            />
            <h2 className="text-base font-medium text-foreground">
              Your account &amp; session
            </h2>
          </div>
          <dl className="mt-4 grid grid-cols-1 gap-3.5 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted-foreground">Company email</dt>
              <dd className="mt-0.5 truncate font-medium text-foreground">
                {employee.email}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Department</dt>
              <dd className="mt-0.5 font-medium text-foreground">
                {employee.departmentName ?? 'Unassigned'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Assigned roles</dt>
              <dd className="mt-0.5 font-medium text-foreground">
                {employee.roles.length > 0
                  ? employee.roles.join(', ')
                  : 'Unassigned'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">
                Current sign-in
              </dt>
              <dd className="mt-0.5 font-medium tabular-nums text-foreground">
                {formatColomboDateTime(security.currentSessionIssuedAtIso)}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-2xl bg-muted/40 p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <KeyRound className="size-4 text-brand-ink" strokeWidth={1.8} />
            <h2 className="text-base font-medium text-foreground">
              Role-mapped systems
            </h2>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
            Business areas aligned with your assigned Kodernet One roles.
          </p>
          {matchingSystems.length > 0 ? (
            <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {matchingSystems.map((sys) => (
                <li
                  key={sys.id}
                  className="flex items-center justify-between rounded-xl bg-background px-3 py-2 text-sm"
                >
                  <span className="font-medium text-foreground">
                    {sys.name}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {sys.phase}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">
              No business system roles assigned yet. Contact an administrator if
              you need module access.
            </p>
          )}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Workforce administration and audit activity"
      className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)] motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300 motion-safe:delay-150"
    >
      <div className="flex min-w-0 flex-col justify-between gap-6 rounded-2xl bg-muted/40 p-5 sm:p-6">
        <div>
          <div className="flex items-center gap-2">
            <Users className="size-4 text-brand-ink" strokeWidth={1.8} />
            <h2 className="text-lg font-medium tracking-tight text-foreground">
              Workforce directory
            </h2>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Live counts from your PostgreSQL identity records.
          </p>

          <dl className="mt-5 space-y-3 text-sm">
            {admin.counts.approvedActiveStaff !== null && (
              <div className="flex items-baseline justify-between rounded-xl bg-background px-3.5 py-2.5">
                <dt className="text-muted-foreground">Approved active staff</dt>
                <dd className="text-base font-medium tabular-nums text-foreground">
                  {admin.counts.approvedActiveStaff}
                </dd>
              </div>
            )}
            {admin.counts.pendingOrInactive !== null && (
              <div className="flex items-baseline justify-between rounded-xl bg-background px-3.5 py-2.5">
                <dt className="text-muted-foreground">
                  Pending or inactive accounts
                </dt>
                <dd className="text-base font-medium tabular-nums text-foreground">
                  {admin.counts.pendingOrInactive}
                </dd>
              </div>
            )}
            {admin.counts.activeSessions !== null && (
              <div className="flex items-baseline justify-between rounded-xl bg-background px-3.5 py-2.5">
                <dt className="text-muted-foreground">
                  Active workspace sessions
                </dt>
                <dd className="text-base font-medium tabular-nums text-foreground">
                  {admin.counts.activeSessions}
                </dd>
              </div>
            )}
            {admin.counts.departments !== null && (
              <div className="flex items-baseline justify-between rounded-xl bg-background px-3.5 py-2.5">
                <dt className="text-muted-foreground">Departments</dt>
                <dd className="text-base font-medium tabular-nums text-foreground">
                  {admin.counts.departments}
                </dd>
              </div>
            )}
            {admin.counts.roles !== null && (
              <div className="flex items-baseline justify-between rounded-xl bg-background px-3.5 py-2.5">
                <dt className="text-muted-foreground">Configured roles</dt>
                <dd className="text-base font-medium tabular-nums text-foreground">
                  {admin.counts.roles}
                </dd>
              </div>
            )}
          </dl>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {canReadUsers && (
            <Link
              href="/users"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              Manage staff directory
              <ArrowRight className="size-4" />
            </Link>
          )}
          {canReadRoles && (
            <Link
              href="/roles"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              Manage role matrix
            </Link>
          )}
        </div>
      </div>

      {canReadUsers && (
        <div className="min-w-0 rounded-2xl bg-muted/40 p-5 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-medium tracking-tight text-foreground">
                Recent audit trail
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Latest recorded sign-ins and access decisions (Asia/Colombo).
              </p>
            </div>
            <Tabs
              value={auditFilter}
              onValueChange={(v) => setAuditFilter(v as AuditFilter)}
            >
              <TabsList className="h-8">
                <TabsTrigger value="all" className="text-xs">
                  All
                </TabsTrigger>
                <TabsTrigger value="signin" className="text-xs">
                  Sign-ins
                </TabsTrigger>
                <TabsTrigger value="access" className="text-xs">
                  Access
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {filteredAudit.length === 0 ? (
            <p className="mt-6 rounded-xl bg-background px-4 py-8 text-center text-sm text-muted-foreground">
              No recent audit events match this view.
            </p>
          ) : (
            <>
              {/* Mobile compact cards */}
              <ul className="mt-4 space-y-2.5 sm:hidden">
                {filteredAudit.map((entry) => (
                  <li
                    key={entry.id}
                    className="rounded-xl bg-background p-3.5 text-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-foreground">
                        {formatActionLabel(entry.action)}
                      </span>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {formatColomboDateTime(entry.createdAtIso)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Actor: {entry.actorName} · Target: {entry.target}
                    </p>
                    <p className="mt-1 text-xs text-foreground/80">
                      {entry.reason}
                    </p>
                  </li>
                ))}
              </ul>

              {/* Tablet & desktop clean table */}
              <div className="mt-4 hidden overflow-hidden rounded-xl bg-background sm:block">
                <Table className="table-fixed">
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="h-10 w-[26%] text-xs font-medium text-muted-foreground">
                        Event
                      </TableHead>
                      <TableHead className="h-10 w-[20%] text-xs font-medium text-muted-foreground">
                        Actor
                      </TableHead>
                      <TableHead className="h-10 w-[33%] text-xs font-medium text-muted-foreground">
                        Detail
                      </TableHead>
                      <TableHead className="h-10 w-[21%] text-right text-xs font-medium text-muted-foreground">
                        Time (SLST)
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredAudit.map((entry) => (
                      <TableRow key={entry.id}>
                        <TableCell className="truncate py-2.5 font-medium text-foreground">
                          {formatActionLabel(entry.action)}
                        </TableCell>
                        <TableCell className="truncate py-2.5 text-muted-foreground">
                          {entry.actorName}
                        </TableCell>
                        <TableCell className="truncate py-2.5 text-muted-foreground">
                          {entry.reason}
                        </TableCell>
                        <TableCell className="py-2.5 text-right text-xs tabular-nums text-muted-foreground">
                          {formatColomboCompact(entry.createdAtIso)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
