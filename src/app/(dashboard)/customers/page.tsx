import { Suspense } from 'react';
import { CustomersWorkspace } from '@/components/customers/customers-workspace';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { getCustomerList } from '@/modules/crm/service';
import { requireEmployee, sessionToken } from '@/modules/identity/request';

export const metadata = { title: 'Customers' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function CustomersContent({ searchParams }: { searchParams: SearchParams }) {
  await requireEmployee('customers.read');
  const params = await searchParams;
  const view = await getCustomerList(await sessionToken(), {
    status: first(params.status),
    q: first(params.q),
    page: first(params.page),
  });
  return <CustomersWorkspace view={view} />;
}

export default function CustomersPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading customers" />}>
      <CustomersContent searchParams={searchParams} />
    </Suspense>
  );
}
