import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { Skeleton } from '@/components/ui/skeleton';
import { DeviceDetailConsole } from '@/components/licensing/device-detail-view';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { getDeviceDetail } from '@/modules/licensing/service';

export const metadata = { title: 'Device console' };

function DeviceDetailSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading device console">
      <Skeleton className="h-28 w-full rounded-2xl" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
      </div>
      <Skeleton className="h-72 rounded-2xl" />
    </div>
  );
}

async function DeviceDetailContent({
  params,
}: {
  params: Promise<{ machineId: string }>;
}) {
  await requireEmployee('licensing.read');
  const { machineId } = await params;
  const decoded = decodeURIComponent(machineId);
  const view = await getDeviceDetail(await sessionToken(), decoded);
  if (!view) notFound();

  return (
    <>
      <h1 className="sr-only">
        Device console: {view.device.nickname ?? view.device.hostname ?? view.device.machineId}
      </h1>
      <DeviceDetailConsole view={view} />
    </>
  );
}

export default function DeviceDetailPage({
  params,
}: {
  params: Promise<{ machineId: string }>;
}) {
  return (
    <Suspense fallback={<DeviceDetailSkeleton />}>
      <DeviceDetailContent params={params} />
    </Suspense>
  );
}
