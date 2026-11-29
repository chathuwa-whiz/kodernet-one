import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { UsersControlCenter } from '@/components/administration/users-control-center';
import { AdminForm } from '@/components/shell/admin-form';
import { Input, Operation } from '@/components/shell/admin-fields';
import { pageNumber, usersWorkspaceView } from '@/modules/identity/admin';
import { requireEmployee, sessionToken } from '@/modules/identity/request';

export const metadata = { title: 'Users' };

function UsersSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading users">
      <div className="space-y-2">
        <Skeleton className="h-9 w-40 rounded-lg" />
        <Skeleton className="h-5 w-80 max-w-full rounded-lg" />
      </div>
      <Skeleton className="h-24 w-full rounded-2xl" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Skeleton className="h-72 rounded-2xl" />
        <Skeleton className="hidden h-72 rounded-2xl lg:block" />
      </div>
    </div>
  );
}

async function UsersContent({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const actor = await requireEmployee('users.read');
  const page = pageNumber((await searchParams).page);
  const view = await usersWorkspaceView(await sessionToken(), page);

  const canApprove = actor.permissions.includes('users.approve');
  const canAssignRoles = actor.permissions.includes('roles.assign');
  const canSuspendUsers = actor.permissions.includes('users.suspend');

  return (
    <div className="space-y-10">
      <UsersControlCenter
        actor={{ id: actor.id, permissions: actor.permissions }}
        page={page}
        view={view}
      />

      {(canApprove || canAssignRoles || canSuspendUsers) && (
        <section aria-label="Direct administration actions" className="space-y-3">
          <div className="space-y-0.5">
            <h2 className="text-base font-medium text-foreground">
              Direct actions
            </h2>
            <p className="text-xs text-muted-foreground">
              Onboard a new employee or submit an update directly by user ID.
            </p>
          </div>

          {view.departmentNames.length > 0 && (
            <datalist id="kodernet-departments">
              {view.departmentNames.map((dept) => (
                <option key={dept} value={dept} />
              ))}
            </datalist>
          )}

          {view.roleOptions.length > 0 && (
            <datalist id="kodernet-role-keys">
              {view.roleOptions.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.name}
                </option>
              ))}
            </datalist>
          )}

          <div className="space-y-3">
            {canApprove && (
              <AdminForm
                id="approve-employee-panel"
                kind="approve"
                title="Approve employee"
                description="Enroll a verified @kodernet.com Google account or link an existing user ID."
              >
                <Input
                  name="name"
                  label="Employee name"
                  placeholder="Full name"
                />
                <Input
                  name="email"
                  label="Company email"
                  type="email"
                  max={254}
                  placeholder="name@kodernet.com"
                />
                <Input
                  name="subject"
                  label="Verified Google subject"
                  max={255}
                  placeholder="Google OIDC subject ID"
                />
                <Input
                  name="legacyId"
                  label="Existing user ID (if linking)"
                  required={false}
                  type="number"
                  placeholder="Optional numeric ID"
                />
                <Input
                  name="department"
                  label="Department (optional)"
                  max={80}
                  required={false}
                  list="kodernet-departments"
                  placeholder="e.g. Sales, Support"
                />
              </AdminForm>
            )}

            {canAssignRoles && (
              <AdminForm
                kind="membership"
                title="Change role assignment"
                description="Grant or remove a role by user ID and revoke active sessions."
                confirmation="Apply this role change and revoke the employee’s existing sessions?"
              >
                <Input
                  name="id"
                  type="number"
                  label="User ID"
                  placeholder="Numeric ID"
                />
                <Input
                  name="role"
                  label="Role key"
                  max={48}
                  list="kodernet-role-keys"
                  placeholder="e.g. sales, support"
                />
                <Operation />
              </AdminForm>
            )}

            {canSuspendUsers && (
              <AdminForm
                kind="status"
                title="Change employee access"
                description="Activate, suspend or mark an employee inactive by user ID."
                confirmation="Change access and revoke this employee’s existing sessions?"
              >
                <Input
                  name="id"
                  type="number"
                  label="User ID"
                  placeholder="Numeric ID"
                />
                <label className="grid gap-1.5 text-xs font-medium text-foreground">
                  <span>Access state</span>
                  <select
                    name="state"
                    className="h-10 min-w-0 rounded-xl border border-input bg-background px-3 text-sm font-normal text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
                  >
                    <option value="suspended">Suspend account</option>
                    <option value="inactive">Mark employment inactive</option>
                    <option value="active">
                      Activate employee and account
                    </option>
                  </select>
                </label>
              </AdminForm>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

export default function Users({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  return (
    <Suspense fallback={<UsersSkeleton />}>
      <UsersContent searchParams={searchParams} />
    </Suspense>
  );
}
