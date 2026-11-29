import { Suspense } from 'react';
import { QuotationEditor } from '@/components/sales/quotation-editor';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { orNotFound } from '@/modules/sales/page-data';
import { getQuotationEditor } from '@/modules/sales/quotation-service';

export const metadata = { title: 'Edit quotation' };

async function EditQuotationContent({ params }: { params: Promise<{ id: string }> }) {
  await requireEmployee('sales.manage');
  const { id } = await params;
  const view = await orNotFound(getQuotationEditor(await sessionToken(), { quotationId: id }));
  return <QuotationEditor view={view} />;
}

export default function EditQuotationPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading quotation editor" />}>
      <EditQuotationContent params={params} />
    </Suspense>
  );
}
