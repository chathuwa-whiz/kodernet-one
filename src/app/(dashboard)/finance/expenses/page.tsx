import { Suspense } from 'react';
import { ExpensesWorkspace } from '@/components/finance/expenses-workspace';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { getExpensesWorkspace } from '@/modules/finance/expenses';
import { requireEmployee, sessionToken } from '@/modules/identity/request';

export const metadata = { title: 'Expenses' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function ExpensesContent({ searchParams }: { searchParams: SearchParams }) {
  await requireEmployee('finance.read');
  const params = await searchParams;
  const view = await getExpensesWorkspace(await sessionToken(), {
    state: first(params.state),
    category: first(params.category),
    page: first(params.page),
  });
  return <ExpensesWorkspace view={view} />;
}

export default function ExpensesPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading expenses" />}>
      <ExpensesContent searchParams={searchParams} />
    </Suspense>
  );
}
