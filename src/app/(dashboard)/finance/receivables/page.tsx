import { Suspense } from 'react';
import { ReceivablesWorkspace } from '@/components/finance/receivables-workspace';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { getReceivablesWorkspace } from '@/modules/finance/receivables';
import { requireEmployee, sessionToken } from '@/modules/identity/request';

export const metadata = { title: 'Receivables' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function ReceivablesContent({ searchParams }: { searchParams: SearchParams }) {
  await requireEmployee('finance.read');
  const params = await searchParams;
  const view = await getReceivablesWorkspace(await sessionToken(), {
    state: first(params.state),
    page: first(params.page),
  });
  return <ReceivablesWorkspace view={view} />;
}

export default function ReceivablesPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading receivables" />}>
      <ReceivablesContent searchParams={searchParams} />
    </Suspense>
  );
}
