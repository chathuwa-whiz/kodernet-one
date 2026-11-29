import { Suspense } from 'react';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { roleDirectory, pageNumber, pageSize } from '@/modules/identity/admin';
import { permissions } from '@/modules/identity/policy';
import { AdminForm } from '@/components/shell/admin-form';
import { Input, Operation, Pagination } from '@/components/shell/admin-fields';
export const metadata = { title: 'Roles' };

async function RolesContent({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const actor = await requireEmployee('roles.read');
  const page = pageNumber((await searchParams).page);
  const roles = await roleDirectory(await sessionToken(), page);
  return (
    <>
      <div className="table-wrap">
        <table>
          <caption className="sr-only">Role directory</caption>
          <thead>
            <tr>
              <th>Role</th>
              <th>Key</th>
              <th>Administration permissions</th>
            </tr>
          </thead>
          <tbody>
            {roles.slice(0, pageSize).map((r) => (
              <tr key={r.key}>
                <td>{r.name}</td>
                <td>{r.key}</td>
                <td>
                  {r.grants.map((g) => g.permissionKey).join(', ') || 'None'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!roles.length && <p className="empty">No roles on this page.</p>}
      </div>
      <Pagination
        path="/administration/roles"
        page={page}
        more={roles.length > pageSize}
      />
      {actor.permissions.includes('roles.manage') && (
        <AdminForm kind="role" title="Create role">
          <Input name="role" label="Role key" max={48} />
          <Input name="name" label="Display name" max={80} />
        </AdminForm>
      )}
      {actor.roles.includes('administrator') && (
        <AdminForm
          kind="permission"
          title="Change role permission"
          confirmation="Update the grant and revoke sessions for members of this role?"
        >
          <Input name="role" label="Role key" max={48} />
          <label className="grid gap-1.5 text-xs font-medium text-foreground">
            <span>Permission</span>
            <select
              name="permission"
              className="h-10 min-w-0 rounded-xl border border-input bg-background px-3 text-sm font-normal text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
            >
              {permissions.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <Operation />
        </AdminForm>
      )}
    </>
  );
}

export default function Roles({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  return (
    <>
      <h1>Roles</h1>
      <p className="lede">Responsibilities and the permissions they grant.</p>
      <Suspense
        fallback={
          <p className="loading" role="status">
            Loading roles…
          </p>
        }
      >
        <RolesContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}
