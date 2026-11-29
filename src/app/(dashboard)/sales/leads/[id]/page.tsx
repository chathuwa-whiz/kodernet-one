import { Suspense } from 'react';
import { LeadDetailPage } from '@/components/sales/lead-detail';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { orNotFound } from '@/modules/sales/page-data';
import { getLeadDetail } from '@/modules/sales/service';

export const metadata = { title: 'Lead' };

async function LeadContent({ params }: { params: Promise<{ id: string }> }) {
  await requireEmployee('sales.read');
  const { id } = await params;
  const view = await orNotFound(getLeadDetail(await sessionToken(), id));
  return <LeadDetailPage view={view} />;
}

export default function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading lead" />}>
      <LeadContent params={params} />
    </Suspense>
  );
}
