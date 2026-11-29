import { Suspense } from 'react';
import { QuotationEditor } from '@/components/sales/quotation-editor';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { orNotFound } from '@/modules/sales/page-data';
import { getQuotationEditor } from '@/modules/sales/quotation-service';

export const metadata = { title: 'New quotation' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function NewQuotationContent({ searchParams }: { searchParams: SearchParams }) {
  await requireEmployee('sales.manage');
  const { lead } = await searchParams;
  const view = await orNotFound(
    getQuotationEditor(await sessionToken(), { leadId: Array.isArray(lead) ? lead[0] : lead }),
  );
  return <QuotationEditor view={view} />;
}

export default function NewQuotationPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading quotation editor" />}>
      <NewQuotationContent searchParams={searchParams} />
    </Suspense>
  );
}
