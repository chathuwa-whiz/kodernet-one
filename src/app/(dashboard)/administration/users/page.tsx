import { Suspense } from 'react';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { directory, pageNumber, pageSize } from '@/modules/identity/admin';
import { AdminForm } from '@/components/shell/admin-form';
import { Input, Operation, Pagination } from '@/components/shell/admin-fields';
export const metadata = { title: 'Users' };

async function UsersContent({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const actor = await requireEmployee('users.read');
  const page = pageNumber((await searchParams).page);
  const users = await directory(await sessionToken(), page);
  return (
    <>
      <div className="table-wrap">
        <table>
          <caption className="sr-only">Workforce accounts</caption>
          <thead>
            <tr>
              {['ID', 'Employee', 'Status', 'Roles'].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {users.slice(0, pageSize).map((u) => (
              <tr key={u.id}>
                <td>{u.id}</td>
                <td>
                  {u.name || 'Unnamed user'}
                  <small>{u.email}</small>
                </td>
                <td>
                  {!u.employee
                    ? 'Pending approval'
                    : !u.approved
                      ? 'Suspended'
                      : !u.employee.active
                        ? 'Inactive'
                        : 'Active'}
                </td>
                <td>{u.roles.map((r) => r.roleKey).join(', ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!users.length && <p className="empty">No accounts on this page.</p>}
      </div>
      <Pagination
        path="/administration/users"
        page={page}
        more={users.length > pageSize}
      />
      {actor.permissions.includes('users.approve') && (
        <AdminForm kind="approve" title="Approve employee">
          <Input name="name" label="Employee name" />
          <Input name="email" label="Company email" type="email" max={254} />
          <Input name="subject" label="Verified Google subject" max={255} />
          <Input
            name="legacyId"
            label="Existing user ID (if linking)"
            required={false}
            type="number"
          />
          <Input
            name="department"
            label="Department (optional)"
            max={80}
            required={false}
          />
        </AdminForm>
      )}
      {actor.permissions.includes('roles.assign') && (
        <AdminForm
          kind="membership"
          title="Change role assignment"
          confirmation="Apply this role change and revoke the employee’s existing sessions?"
        >
          <Input name="id" type="number" label="User ID" />
          <Input name="role" label="Role key" max={48} />
          <Operation />
        </AdminForm>
      )}
      {actor.permissions.includes('users.suspend') && (
        <AdminForm
          kind="status"
          title="Change employee access"
          confirmation="Change access and revoke this employee’s existing sessions?"
        >
          <Input name="id" type="number" label="User ID" />
          <label>
            Access state
            <select name="state">
              <option value="suspended">Suspend account</option>
              <option value="inactive">Mark employment inactive</option>
              <option value="active">Activate employee and account</option>
            </select>
          </label>
        </AdminForm>
      )}
    </>
  );
}

export default function Users({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  return (
    <>
      <h1>Users</h1>
      <p className="lede">Workforce accounts and access.</p>
      <Suspense
        fallback={
          <p className="loading" role="status">
            Loading users…
          </p>
        }
      >
        <UsersContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}
