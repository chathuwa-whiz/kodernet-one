import { Suspense } from 'react';
import { MarketingWorkspace } from '@/components/marketing/marketing-workspace';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { getMarketingWorkspace } from '@/modules/marketing/service';

export const metadata = { title: 'Marketing' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function MarketingContent({ searchParams }: { searchParams: SearchParams }) {
  await requireEmployee('marketing.read');
  const params = await searchParams;
  const view = await getMarketingWorkspace(await sessionToken(), {
    tab: first(params.tab),
    status: first(params.status),
    channel: first(params.channel),
    q: first(params.q),
    page: first(params.page),
  });
  return <MarketingWorkspace view={view} />;
}

export default function MarketingPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading Marketing & Growth" />}>
      <MarketingContent searchParams={searchParams} />
    </Suspense>
  );
}
