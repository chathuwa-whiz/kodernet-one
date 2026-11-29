import { Suspense } from 'react';
import { OrderDetailPage } from '@/components/sales/order-detail';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { orNotFound } from '@/modules/sales/page-data';
import { getOrderDetail } from '@/modules/sales/quotation-service';

export const metadata = { title: 'Order' };

async function OrderContent({ params }: { params: Promise<{ id: string }> }) {
  await requireEmployee('sales.read');
  const { id } = await params;
  const view = await orNotFound(getOrderDetail(await sessionToken(), id));
  return <OrderDetailPage view={view} />;
}

export default function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading order" />}>
      <OrderContent params={params} />
    </Suspense>
  );
}
