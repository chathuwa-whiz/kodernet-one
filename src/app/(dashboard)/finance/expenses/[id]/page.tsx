import { Suspense } from 'react';
import { ExpenseDetailPage } from '@/components/finance/expense-detail';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { getExpenseDetail } from '@/modules/finance/expenses';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { orNotFound } from '@/modules/sales/page-data';

export const metadata = { title: 'Expense' };

async function ExpenseContent({ params }: { params: Promise<{ id: string }> }) {
  await requireEmployee('finance.read');
  const { id } = await params;
  const view = await orNotFound(getExpenseDetail(await sessionToken(), id));
  return <ExpenseDetailPage view={view} />;
}

export default function ExpensePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading expense" />}>
      <ExpenseContent params={params} />
    </Suspense>
  );
}
