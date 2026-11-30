import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { ReadinessStrip } from '@/components/dashboard/readiness-strip';
import { ControlCenter } from '@/components/dashboard/control-center';
import { WorkforceActivity } from '@/components/dashboard/workforce-activity';
import { getDashboardSnapshot } from '@/modules/identity/dashboard';
import { requireEmployee, sessionToken } from '@/modules/identity/request';

export const metadata = { title: 'Dashboard' };

function DashboardSkeleton() {
  return (
    <div className="space-y-6 sm:space-y-8" role="status" aria-label="Loading dashboard">
      <Skeleton className="h-24 w-full rounded-2xl" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
        <Skeleton className="hidden h-72 rounded-2xl lg:block" />
      </div>
    </div>
  );
}

async function DashboardContent() {
  await requireEmployee();
  const snapshot = await getDashboardSnapshot(await sessionToken());

  return (
    <div className="space-y-6 sm:space-y-8">
      <h1 className="sr-only">Dashboard</h1>

      <ReadinessStrip
        employee={snapshot.employee}
        security={snapshot.security}
        initialHealth={snapshot.health}
      />

      {snapshot.employee.roles.length === 0 ? (
        <section className="space-y-1 rounded-2xl bg-muted/40 p-5">
          <h2 className="text-base font-medium">Your employee account is ready</h2>
          <p className="text-sm text-muted-foreground">
            Business modules become available once an administrator assigns you a role.
          </p>
        </section>
      ) : (
        <ControlCenter
          roles={snapshot.employee.roles}
          permissions={snapshot.employee.permissions}
        />
      )}

      <WorkforceActivity
        employee={snapshot.employee}
        security={snapshot.security}
        admin={snapshot.admin}
      />
    </div>
  );
}

export default function Dashboard() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardContent />
    </Suspense>
  );
}
