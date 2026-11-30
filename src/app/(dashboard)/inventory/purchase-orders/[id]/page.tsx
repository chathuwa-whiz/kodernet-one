import { Suspense } from 'react';
import { PurchaseOrderDetailPage } from '@/components/inventory/po-detail';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { getPurchaseOrderDetail } from '@/modules/inventory/service';
import { orNotFound } from '@/modules/sales/page-data';

export const metadata = { title: 'Purchase order' };

async function PurchaseOrderContent({ params }: { params: Promise<{ id: string }> }) {
  await requireEmployee('inventory.read');
  const { id } = await params;
  const view = await orNotFound(getPurchaseOrderDetail(await sessionToken(), id));
  return <PurchaseOrderDetailPage view={view} />;
}

export default function PurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading purchase order" />}>
      <PurchaseOrderContent params={params} />
    </Suspense>
  );
}
