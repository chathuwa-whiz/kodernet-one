import Link from 'next/link';
import { Suspense } from 'react';
import { requireEmployee } from '@/modules/identity/request';
export const metadata = { title: 'Dashboard' };

async function DashboardContent() {
  const employee = await requireEmployee();
  return (
    <>
      <p className="lede">Welcome, {employee.name}.</p>
      <section className="section">
        <h2>Your account</h2>
        <dl className="facts">
          <div>
            <dt>Company email</dt>
            <dd>{employee.email}</dd>
          </div>
          <div>
            <dt>Assigned roles</dt>
            <dd>{employee.roles.join(', ') || 'No roles assigned'}</dd>
          </div>
        </dl>
      </section>
      {(employee.permissions.includes('users.read') ||
        employee.permissions.includes('roles.read')) && (
        <section className="section">
          <h2>Administration</h2>
          <div className="quick-links">
            {employee.permissions.includes('users.read') && (
              <Link href="/administration/users">Manage users →</Link>
            )}
            {employee.permissions.includes('roles.read') && (
              <Link href="/administration/roles">Manage roles →</Link>
            )}
          </div>
        </section>
      )}
    </>
  );
}

export default function Dashboard() {
  return (
    <>
      <h1>Dashboard</h1>
      <Suspense
        fallback={
          <p className="loading" role="status">
            Loading workspace…
          </p>
        }
      >
        <DashboardContent />
      </Suspense>
    </>
  );
}
