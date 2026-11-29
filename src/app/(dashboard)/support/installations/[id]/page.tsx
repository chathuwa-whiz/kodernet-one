import { Suspense } from 'react';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { InstallationDetailPage } from '@/components/support/installation-detail';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { orNotFound } from '@/modules/sales/page-data';
import { getInstallationDetail } from '@/modules/support/service';

export const metadata = { title: 'Installation job' };

async function InstallationContent({ params }: { params: Promise<{ id: string }> }) {
  await requireEmployee('support.read');
  const { id } = await params;
  const view = await orNotFound(getInstallationDetail(await sessionToken(), id));
  return <InstallationDetailPage view={view} />;
}

export default function SupportInstallationPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading installation job" />}>
      <InstallationContent params={params} />
    </Suspense>
  );
}
