import { Suspense } from 'react';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { SupportWorkspace } from '@/components/support/support-workspace';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { getSupportWorkspace } from '@/modules/support/service';

export const metadata = { title: 'Support' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function SupportContent({ searchParams }: { searchParams: SearchParams }) {
  await requireEmployee('support.read');
  const params = await searchParams;
  const view = await getSupportWorkspace(await sessionToken(), {
    tab: first(params.tab),
    status: first(params.status),
    q: first(params.q),
    page: first(params.page),
  });
  return <SupportWorkspace view={view} />;
}

export default function SupportPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading Support & Field Ops" />}>
      <SupportContent searchParams={searchParams} />
    </Suspense>
  );
}
