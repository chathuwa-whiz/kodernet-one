'use client';

import Link from 'next/link';
import { useActionState, useId, useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  KeyRound,
  Search,
  ShieldCheck,
  ExternalLink,
  X,
} from 'lucide-react';
import { cn } from 'cn';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AssignDepartmentDialog } from '@/components/people/people-forms';
import { Pagination } from '@/components/shell/admin-fields';
import { changeAccess } from '@/modules/identity/actions';
import type {
  DirectoryUserRecord,
  UsersWorkspaceView,
} from '@/modules/identity/admin';

type StatusFilter = 'all' | 'active' | 'restricted';

interface UsersControlCenterProps {
  actor: {
    id: number;
    permissions: string[];
  };
  page: number;
  view: UsersWorkspaceView;
}

const STATUS_META: Record<
  DirectoryUserRecord['status'],
  { label: string; dotClass: string; badgeClass: string }
> = {
  active: {
    label: 'Active',
    dotClass: 'bg-brand-ink',
    badgeClass: 'bg-brand/15 text-brand-ink',
  },
  pending: {
    label: 'Unlinked',
    dotClass: 'bg-muted-foreground',
    badgeClass: 'bg-background text-muted-foreground',
  },
  suspended: {
    label: 'Suspended',
    dotClass: 'bg-destructive',
    badgeClass: 'bg-destructive/10 text-destructive',
  },
  inactive: {
    label: 'Inactive',
    dotClass: 'bg-muted-foreground',
    badgeClass: 'bg-background text-muted-foreground',
  },
};

function initialsOf(name: string | null, email: string) {
  const source = (name ?? '').trim() || email;
  const parts = source.split(/[\s.@_-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function UserInspectorBody({
  user,
  actorId,
  canAssignRoles,
  canSuspendUsers,
  roleOptions,
  departments,
  inSheet = false,
}: {
  user: DirectoryUserRecord;
  actorId: number;
  canAssignRoles: boolean;
  canSuspendUsers: boolean;
  roleOptions: { key: string; name: string }[];
  departments: UsersWorkspaceView['departments'] | null;
  inSheet?: boolean;
}) {
  const isSelf = user.id === actorId;
  const statusInfo = STATUS_META[user.status];
  const baseId = useId();
  const roleSelectId = `${baseId}-role`;
  const opSelectId = `${baseId}-op`;
  const roleReasonId = `${baseId}-role-reason`;
  const stateSelectId = `${baseId}-state`;
  const stateReasonId = `${baseId}-state-reason`;

  const [roleKey, setRoleKey] = useState('');
  const [roleOp, setRoleOp] = useState<'grant' | 'remove'>('grant');
  const [roleReason, setRoleReason] = useState('');
  const [statusValue, setStatusValue] = useState<
    'active' | 'suspended' | 'inactive'
  >(user.status === 'active' ? 'suspended' : 'active');
  const [statusReason, setStatusReason] = useState('');

  const [roleMessage, roleAction, roleBusy] = useActionState(changeAccess, '');
  const [statusMessage, statusAction, statusBusy] = useActionState(
    changeAccess,
    '',
  );

  const selectedRoleValue = roleOptions.some((r) => r.key === roleKey)
    ? roleKey
    : '';

  return (
    <div className="space-y-6">
      <div className={cn('flex items-start gap-3.5', inSheet && 'pr-10')}>
        <Avatar size="lg">
          <AvatarFallback className="bg-brand/15 text-sm font-semibold text-brand-ink">
            {initialsOf(user.name, user.email)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {inSheet ? (
              <SheetTitle className="truncate text-lg font-medium tracking-tight text-foreground">
                {user.name || 'Unnamed user'}
              </SheetTitle>
            ) : (
              <h2 className="truncate text-lg font-medium tracking-tight text-foreground">
                {user.name || 'Unnamed user'}
              </h2>
            )}
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium',
                statusInfo.badgeClass,
              )}
            >
              <span
                aria-hidden="true"
                className={cn('size-1.5 rounded-full', statusInfo.dotClass)}
              />
              {statusInfo.label}
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {user.email}
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-3 gap-2 rounded-xl bg-background p-3.5 text-xs">
        <div>
          <dt className="text-muted-foreground">User ID</dt>
          <dd className="mt-0.5 font-medium tabular-nums text-foreground">
            {user.id}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Department</dt>
          <dd className="mt-0.5 truncate font-medium text-foreground">
            {user.department ?? 'Unassigned'}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Sessions</dt>
          <dd className="mt-0.5 font-medium tabular-nums text-foreground">
            {user.activeSessions} active
          </dd>
        </div>
      </dl>

      <div className="space-y-2.5">
        <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <KeyRound className="size-3.5" />
          Assigned roles
        </p>
        {user.roles.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {user.roles.map((r) => (
              <button
                key={r}
                type="button"
                disabled={isSelf || !canAssignRoles}
                title={
                  isSelf
                    ? 'Self-modification is restricted'
                    : canAssignRoles
                      ? `Select ${r} to remove`
                      : r
                }
                onClick={() => {
                  setRoleKey(r);
                  setRoleOp('remove');
                }}
                className={cn(
                  'inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors',
                  inSheet ? 'bg-muted/60' : 'bg-background',
                  !isSelf && canAssignRoles
                    ? 'text-foreground hover:bg-muted'
                    : 'text-muted-foreground',
                )}
              >
                <span>{r}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Unassigned
          </p>
        )}
      </div>

      {departments && user.status !== 'pending' && (
        <AssignDepartmentDialog
          userId={user.id}
          currentDepartmentId={user.departmentId}
          departments={departments}
        />
      )}

      {isSelf ? (
        <p className="rounded-xl bg-background px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
          Self-modification is restricted. Ask another administrator to update
          your own role grants or access status.
        </p>
      ) : user.status === 'pending' ? (
        <p className="rounded-xl bg-background px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
          Contact an authorized operator to review this legacy account and verify its identity.
        </p>
      ) : (
        <div className="space-y-5">
          {canAssignRoles && roleOptions.length > 0 && (
            <form
              action={roleAction}
              onSubmit={(e) => {
                if (
                  !window.confirm(
                    'Apply this role change and revoke the employee’s existing sessions?',
                  )
                ) {
                  e.preventDefault();
                }
              }}
              className="space-y-3 pt-1"
            >
              <input type="hidden" name="kind" value="membership" />
              <input type="hidden" name="id" value={String(user.id)} />

              <p className="text-xs font-medium text-foreground">
                Role membership
              </p>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
                <div className="grid gap-1 text-xs text-muted-foreground">
                  <label htmlFor={roleSelectId}>Role</label>
                  <select
                    id={roleSelectId}
                    name="role"
                    required
                    value={selectedRoleValue}
                    onChange={(e) => setRoleKey(e.target.value)}
                    className="h-9 min-w-0 rounded-xl border border-input bg-background px-2.5 text-sm text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
                  >
                    <option value="">Select a role</option>
                    {roleOptions.map((r) => (
                      <option key={r.key} value={r.key}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid gap-1 text-xs text-muted-foreground">
                  <label htmlFor={opSelectId}>Action</label>
                  <select
                    id={opSelectId}
                    name="operation"
                    value={roleOp}
                    onChange={(e) =>
                      setRoleOp(e.target.value as 'grant' | 'remove')
                    }
                    className="h-9 min-w-0 rounded-xl border border-input bg-background px-2.5 text-sm text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
                  >
                    <option value="grant">Grant role</option>
                    <option value="remove">Remove role</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="grid gap-1 text-xs text-muted-foreground">
                  <label htmlFor={roleReasonId}>Reason</label>
                  <Input
                    id={roleReasonId}
                    name="reason"
                    required
                    maxLength={240}
                    value={roleReason}
                    onChange={(e) => setRoleReason(e.target.value)}
                    placeholder="Reason for audit log"
                    className="h-9 rounded-xl border border-input bg-background text-sm"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {['Role onboarding', 'Team transfer', 'Access review'].map(
                    (preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setRoleReason(preset)}
                        className={cn(
                          'rounded-lg px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground',
                          inSheet
                            ? 'bg-muted/60 hover:bg-muted'
                            : 'bg-background hover:bg-muted',
                        )}
                      >
                        {preset}
                      </button>
                    ),
                  )}
                </div>
              </div>

              <Button
                type="submit"
                disabled={roleBusy}
                className="h-9 w-full rounded-xl bg-brand text-brand-foreground hover:bg-brand/90"
              >
                {roleBusy ? 'Applying…' : 'Apply role change'}
              </Button>

              {roleMessage && (
                <p
                  aria-live="polite"
                  className={cn(
                    'rounded-xl px-3 py-2 text-xs',
                    roleMessage === 'Change saved.'
                      ? 'bg-brand/15 font-medium text-brand-ink'
                      : 'bg-destructive/10 text-destructive',
                  )}
                >
                  {roleMessage}
                </p>
              )}
            </form>
          )}

          {canSuspendUsers && (
            <form
              action={statusAction}
              onSubmit={(e) => {
                if (
                  !window.confirm(
                    'Change access and revoke this employee’s existing sessions?',
                  )
                ) {
                  e.preventDefault();
                }
              }}
              className="space-y-3 pt-2"
            >
              <input type="hidden" name="kind" value="status" />
              <input type="hidden" name="id" value={String(user.id)} />

              <p className="text-xs font-medium text-foreground">
                Access status
              </p>

              <div className="grid gap-1 text-xs text-muted-foreground">
                <label htmlFor={stateSelectId}>State</label>
                <select
                  id={stateSelectId}
                  name="state"
                  value={statusValue}
                  onChange={(e) =>
                    setStatusValue(
                      e.target.value as 'active' | 'suspended' | 'inactive',
                    )
                  }
                  className="h-9 min-w-0 rounded-xl border border-input bg-background px-2.5 text-sm text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
                >
                  <option value="active">Activate employee and account</option>
                  <option value="suspended">Suspend account</option>
                  <option value="inactive">Mark employment inactive</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <div className="grid gap-1 text-xs text-muted-foreground">
                  <label htmlFor={stateReasonId}>Reason</label>
                  <Input
                    id={stateReasonId}
                    name="reason"
                    required
                    maxLength={240}
                    value={statusReason}
                    onChange={(e) => setStatusReason(e.target.value)}
                    placeholder="Reason for access change"
                    className="h-9 rounded-xl border border-input bg-background text-sm"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {['Access review', 'Leave of absence', 'Offboarding'].map(
                    (preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setStatusReason(preset)}
                        className={cn(
                          'rounded-lg px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground',
                          inSheet
                            ? 'bg-muted/60 hover:bg-muted'
                            : 'bg-background hover:bg-muted',
                        )}
                      >
                        {preset}
                      </button>
                    ),
                  )}
                </div>
              </div>

              <Button
                type="submit"
                variant="outline"
                disabled={statusBusy}
                className="h-9 w-full rounded-xl"
              >
                {statusBusy ? 'Updating…' : 'Update access status'}
              </Button>

              {statusMessage && (
                <p
                  aria-live="polite"
                  className={cn(
                    'rounded-xl px-3 py-2 text-xs',
                    statusMessage === 'Change saved.'
                      ? 'bg-brand/15 font-medium text-brand-ink'
                      : 'bg-destructive/10 text-destructive',
                  )}
                >
                  {statusMessage}
                </p>
              )}
            </form>
          )}
        </div>
      )}
    </div>
  );
}

export function UsersControlCenter({
  actor,
  page,
  view,
}: UsersControlCenterProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(
    () => view.users[0]?.id ?? null,
  );
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const canAssignDepartments = actor.permissions.includes('people.manage');
  const canAssignRoles = actor.permissions.includes('roles.assign');
  const canSuspendUsers = actor.permissions.includes('users.suspend');
  const canReadRoles = actor.permissions.includes('roles.read');

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return view.users.filter((u) => {
      if (filter === 'active' && u.status !== 'active') return false;
      if (filter === 'restricted' && u.status === 'active') return false;
      if (!q) return true;
      return (
        (u.name ?? '').toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.department ?? '').toLowerCase().includes(q) ||
        u.roles.some((r) => r.toLowerCase().includes(q)) ||
        String(u.id) === q
      );
    });
  }, [filter, query, view.users]);

  const selectedUser =
    view.users.find((u) => u.id === selectedId) ??
    filteredUsers[0] ??
    view.users[0] ??
    null;

  function selectUser(id: number, openSheetOnSmall = false) {
    setSelectedId(id);
    if (
      openSheetOnSmall &&
      typeof window !== 'undefined' &&
      window.innerWidth < 1024
    ) {
      setMobileSheetOpen(true);
    }
  }

  const authoritySummary =
    [
      canAssignDepartments ? 'Assign departments' : null,
      canAssignRoles ? 'Assign roles' : null,
      canSuspendUsers ? 'Manage status' : null,
    ]
      .filter(Boolean)
      .join(' · ') || 'Read-only directory';

  return (
    <div className="space-y-6 sm:space-y-8">
      <h1 className="sr-only">Users</h1>

      <section
        aria-label="Directory summary"
        className="rounded-2xl bg-muted/40 p-4 sm:p-5 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300"
      >
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4 xl:gap-6">
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">
              Active staff
            </p>
            <p className="flex items-center gap-1.5 text-base font-medium tabular-nums text-foreground">
              <ShieldCheck
                className="size-4 shrink-0 text-brand-ink"
                strokeWidth={1.8}
              />
              <span>{view.counts.approvedActiveStaff} active</span>
            </p>
            <p className="text-xs tabular-nums text-muted-foreground">
              {view.counts.totalUsers} total accounts
            </p>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">
              Restricted or unlinked
            </p>
            <p className="text-base font-medium tabular-nums text-foreground">
              {view.counts.pendingOrRestricted} accounts
            </p>
            <p className="text-xs text-muted-foreground">
              Suspended, inactive or unlinked
            </p>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">
              Departments
            </p>
            <p className="flex items-center gap-1.5 text-base font-medium tabular-nums text-foreground">
              <Building2
                className="size-4 shrink-0 text-muted-foreground"
                strokeWidth={1.75}
              />
              <span>{view.counts.departmentsCount} configured</span>
            </p>
            <p className="text-xs text-muted-foreground">
              Managed in People &amp; HR
            </p>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">
              Your authority
            </p>
            <p className="text-base font-medium text-foreground">
              {authoritySummary}
            </p>
            <p className="text-xs tabular-nums text-muted-foreground">
              Page {page} · {view.users.length} loaded
            </p>
          </div>
        </div>
      </section>

      <section
        aria-label="Workforce directory"
        className="space-y-5 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300 motion-safe:delay-75"
      >
        <p className="text-sm text-muted-foreground">
          Employees appear here after their first successful Google sign-in. Select an employee to manage access.
        </p>
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Tabs
              value={filter}
              onValueChange={(v) => setFilter(v as StatusFilter)}
            >
              <TabsList className="h-9 w-full justify-start sm:w-auto">
                <TabsTrigger value="all">All</TabsTrigger>
                <TabsTrigger value="active">Active</TabsTrigger>
                <TabsTrigger value="restricted">Restricted</TabsTrigger>
              </TabsList>
            </Tabs>

            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                strokeWidth={1.75}
              />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, email, role…"
                aria-label="Filter workforce accounts"
                className="h-9 rounded-xl bg-muted/50 pr-8 pl-9 text-sm"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear user filter"
                  onClick={() => setQuery('')}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href="https://admin.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-2 rounded-xl bg-brand px-3.5 text-sm font-medium text-brand-foreground hover:bg-brand/90"
            >
              Open Google Admin Console
              <ExternalLink className="size-4" aria-hidden="true" />
            </a>
            {canReadRoles && (
              <Link
                href="/roles"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              >
                Role matrix
                <ArrowRight className="size-4" />
              </Link>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4">
            {filteredUsers.length === 0 ? (
              <div className="rounded-2xl bg-muted/35 px-5 py-10 text-center">
                <p className="text-sm font-medium text-foreground">
                  {view.users.length === 0
                    ? 'No accounts on this page.'
                    : 'No employees match this filter.'}
                </p>
                {view.users.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setFilter('all');
                      setQuery('');
                    }}
                    className="mt-3 rounded-xl"
                  >
                    Reset filter
                  </Button>
                )}
              </div>
            ) : (
              <>
                {/* Mobile touch cards (< md) */}
                <div data-ui className="space-y-2.5 md:hidden">
                  {filteredUsers.map((u) => {
                    const selected = selectedUser?.id === u.id;
                    const statusInfo = STATUS_META[u.status];
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => selectUser(u.id, true)}
                        className={cn(
                          'flex w-full items-start justify-between gap-3 rounded-2xl p-4 text-left transition-colors',
                          selected
                            ? 'bg-card ring-2 ring-brand-ink/80'
                            : 'bg-muted/35 hover:bg-muted/65',
                        )}
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          <Avatar size="sm" className="mt-0.5">
                            <AvatarFallback className="bg-brand/15 text-[11px] font-semibold text-brand-ink">
                              {initialsOf(u.name, u.email)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 space-y-1">
                            <p className="truncate text-sm font-medium text-foreground">
                              {u.name || 'Unnamed user'}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {u.email}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-muted-foreground">
                              <span className="inline-flex items-center gap-1 font-medium text-foreground">
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    'size-1.5 rounded-full',
                                    statusInfo.dotClass,
                                  )}
                                />
                                {statusInfo.label}
                              </span>
                              {u.department && <span>· {u.department}</span>}
                            </div>
                            <p className="text-xs text-muted-foreground">
                              Roles: {u.roles.join(', ') || 'Unassigned'}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                          #{u.id}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Tablet & desktop interactive table (md+) */}
                <div className="hidden rounded-2xl bg-muted/35 p-2 md:block">
                  <div className="overflow-hidden rounded-xl bg-background">
                    <Table className="table-fixed">
                      <caption className="sr-only">Workforce accounts</caption>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="h-10 w-12 text-xs font-medium text-muted-foreground">
                            ID
                          </TableHead>
                          <TableHead className="h-10 w-[34%] text-xs font-medium text-muted-foreground">
                            Employee
                          </TableHead>
                          <TableHead className="h-10 w-[18%] text-xs font-medium text-muted-foreground">
                            Department
                          </TableHead>
                          <TableHead className="h-10 w-[20%] text-xs font-medium text-muted-foreground">
                            Status
                          </TableHead>
                          <TableHead className="h-10 w-[22%] text-xs font-medium text-muted-foreground">
                            Roles
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredUsers.map((u) => {
                          const selected = selectedUser?.id === u.id;
                          const statusInfo = STATUS_META[u.status];
                          return (
                            <TableRow
                              key={u.id}
                              data-state={selected ? 'selected' : undefined}
                              onClick={() => selectUser(u.id, true)}
                              className={cn(
                                'cursor-pointer',
                                selected && 'bg-brand/[0.06] hover:bg-brand/[0.09]',
                              )}
                            >
                              <TableCell className="py-3 font-medium tabular-nums text-muted-foreground">
                                {u.id}
                              </TableCell>
                              <TableCell className="py-3">
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <Avatar size="sm" className="shrink-0">
                                    <AvatarFallback className="bg-brand/15 text-[11px] font-semibold text-brand-ink">
                                      {initialsOf(u.name, u.email)}
                                    </AvatarFallback>
                                  </Avatar>
                                  <div className="min-w-0">
                                    <button
                                      type="button"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        selectUser(u.id, true);
                                      }}
                                      className="block max-w-full truncate text-left font-medium text-foreground"
                                    >
                                      {u.name || 'Unnamed user'}
                                    </button>
                                    <p className="truncate text-xs text-muted-foreground">
                                      {u.email}
                                    </p>
                                  </div>
                                </div>
                              </TableCell>
                              <TableCell className="truncate py-3 text-muted-foreground">
                                {u.department ?? '—'}
                              </TableCell>
                              <TableCell className="py-3">
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                                  <span
                                    aria-hidden="true"
                                    className={cn(
                                      'size-1.5 rounded-full',
                                      statusInfo.dotClass,
                                    )}
                                  />
                                  {statusInfo.label}
                                </span>
                              </TableCell>
                              <TableCell className="truncate py-3 text-muted-foreground">
                                {u.roles.join(', ') || 'Unassigned'}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              </>
            )}

            {selectedUser && (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-muted/45 px-4 py-3 lg:hidden">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {selectedUser.name || 'Unnamed user'}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {STATUS_META[selectedUser.status].label} ·{' '}
                    {selectedUser.roles.join(', ') || 'Unassigned'}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setMobileSheetOpen(true)}
                  className="shrink-0 rounded-xl"
                >
                  Manage user
                </Button>
              </div>
            )}

            <Pagination
              path="/users"
              page={page}
              more={view.hasMore}
            />
          </div>

          {selectedUser && (
            <aside
              aria-label="Selected employee controls"
              data-ui
              className="hidden rounded-2xl bg-muted/40 p-6 lg:sticky lg:top-24 lg:block"
            >
              <UserInspectorBody
                key={selectedUser.id}
                user={selectedUser}
                actorId={actor.id}
                canAssignRoles={canAssignRoles}
                canSuspendUsers={canSuspendUsers}
                roleOptions={view.roleOptions}
                departments={canAssignDepartments ? view.departments : null}
              />
            </aside>
          )}
        </div>
      </section>

      {selectedUser && (
        <Sheet open={mobileSheetOpen} onOpenChange={setMobileSheetOpen}>
          <SheetContent
            side="bottom"
            className="max-h-[85dvh] overflow-y-auto rounded-t-2xl bg-popover p-5 sm:p-6 lg:hidden"
          >
            <SheetHeader className="sr-only">
              <SheetDescription>{selectedUser.email}</SheetDescription>
            </SheetHeader>
            <UserInspectorBody
              key={`sheet-${selectedUser.id}`}
              user={selectedUser}
              actorId={actor.id}
              canAssignRoles={canAssignRoles}
              canSuspendUsers={canSuspendUsers}
              roleOptions={view.roleOptions}
              departments={canAssignDepartments ? view.departments : null}
              inSheet
            />
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}
