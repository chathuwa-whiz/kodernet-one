import { Suspense } from 'react';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { SalesWorkspace } from '@/components/sales/sales-workspace';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { getSalesWorkspace } from '@/modules/sales/service';

export const metadata = { title: 'Sales' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function SalesContent({ searchParams }: { searchParams: SearchParams }) {
  await requireEmployee('sales.read');
  const params = await searchParams;
  const view = await getSalesWorkspace(await sessionToken(), {
    view: first(params.view),
    stage: first(params.stage),
    status: first(params.status),
    page: first(params.page),
  });
  return <SalesWorkspace view={view} />;
}

export default function SalesPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<SalesSkeleton />}>
      <SalesContent searchParams={searchParams} />
    </Suspense>
  );
}
