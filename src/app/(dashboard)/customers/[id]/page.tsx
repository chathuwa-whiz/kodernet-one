import { Suspense } from 'react';
import { CustomerDetailPage } from '@/components/customers/customer-detail';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { getCustomerDetail } from '@/modules/crm/service';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { orNotFound } from '@/modules/sales/page-data';

export const metadata = { title: 'Customer' };

async function CustomerContent({ params }: { params: Promise<{ id: string }> }) {
  await requireEmployee('customers.read');
  const { id } = await params;
  const view = await orNotFound(getCustomerDetail(await sessionToken(), id));
  return <CustomerDetailPage view={view} />;
}

export default function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading customer" />}>
      <CustomerContent params={params} />
    </Suspense>
  );
}
