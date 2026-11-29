import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { LicensingControlCenter } from '@/components/licensing/licensing-control-center';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { getLicensingWorkspace } from '@/modules/licensing/service';

export const metadata = { title: 'Licensing' };

function LicensingSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading licensing">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Skeleton className="h-80 rounded-2xl" />
        <Skeleton className="hidden h-80 rounded-2xl xl:block" />
      </div>
    </div>
  );
}

async function LicensingContent() {
  await requireEmployee('licensing.read');
  const view = await getLicensingWorkspace(await sessionToken());

  return (
    <>
      <h1 className="sr-only">Licensing & Devices</h1>
      <LicensingControlCenter view={view} />
    </>
  );
}

export default function LicensingPage() {
  return (
    <Suspense fallback={<LicensingSkeleton />}>
      <LicensingContent />
    </Suspense>
  );
}
