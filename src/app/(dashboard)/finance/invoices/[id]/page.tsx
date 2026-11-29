import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { InvoiceDetailPage } from '@/components/finance/invoice-detail';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { getInvoiceDetail } from '@/modules/finance/receivables';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { orNotFound } from '@/modules/sales/page-data';

export const metadata = { title: 'Invoice' };

async function InvoiceContent({ params }: { params: Promise<{ id: string }> }) {
  // Finance staff and sales staff can both open an invoice; the service re-checks either permission.
  const employee = await requireEmployee();
  if (!employee.permissions.includes('finance.read') && !employee.permissions.includes('sales.read')) {
    redirect('/access-denied');
  }
  const { id } = await params;
  const view = await orNotFound(getInvoiceDetail(await sessionToken(), id));
  return <InvoiceDetailPage view={view} />;
}

export default function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading invoice" />}>
      <InvoiceContent params={params} />
    </Suspense>
  );
}
