import { randomUUID } from 'node:crypto';
import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { FinanceWorkspace } from '@/components/finance/finance-workspace';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { getFinanceWorkspace } from '@/modules/finance/service';

export const metadata = { title: 'Finance' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function FinanceSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading finance">
      <Skeleton className="h-12 w-80 rounded-xl" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
      </div>
      <Skeleton className="h-72 rounded-2xl" />
    </div>
  );
}

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function FinanceContent({ searchParams }: { searchParams: SearchParams }) {
  await requireEmployee('finance.read');
  const params = await searchParams;
  const view = await getFinanceWorkspace(await sessionToken(), {
    status: first(params.status),
    accountId: first(params.account),
    page: first(params.page),
  });
  return <FinanceWorkspace view={view} initialSubmissionId={randomUUID()} />;
}

export default function FinancePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<FinanceSkeleton />}>
      <FinanceContent searchParams={searchParams} />
    </Suspense>
  );
}
