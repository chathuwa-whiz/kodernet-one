import { Suspense } from 'react';
import { QuotationDetailPage } from '@/components/sales/quotation-detail';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { orNotFound } from '@/modules/sales/page-data';
import { getQuotationDetail } from '@/modules/sales/quotation-service';

export const metadata = { title: 'Quotation' };

async function QuotationContent({ params }: { params: Promise<{ id: string }> }) {
  await requireEmployee('sales.read');
  const { id } = await params;
  const view = await orNotFound(getQuotationDetail(await sessionToken(), id));
  return <QuotationDetailPage view={view} />;
}

export default function QuotationPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading quotation" />}>
      <QuotationContent params={params} />
    </Suspense>
  );
}
