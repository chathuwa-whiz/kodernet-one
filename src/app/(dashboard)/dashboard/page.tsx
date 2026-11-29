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
    <div className="space-y-8" role="status" aria-label="Loading dashboard">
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
    <div className="space-y-8 sm:space-y-10">
      <header className="space-y-1.5">
        <h1>Dashboard</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
          Welcome back, {snapshot.employee.name}. Control your Kodernet One
          access, connected systems and workspace readiness from one place.
        </p>
      </header>

      <ReadinessStrip
        employee={snapshot.employee}
        security={snapshot.security}
        initialHealth={snapshot.health}
      />

      <ControlCenter
        roles={snapshot.employee.roles}
        permissions={snapshot.employee.permissions}
      />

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
