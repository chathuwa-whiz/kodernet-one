import { Suspense } from 'react';
import { ProductDetailPage } from '@/components/products/product-detail';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { getProductDetail } from '@/modules/catalog/service';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { orNotFound } from '@/modules/sales/page-data';

export const metadata = { title: 'Product' };

async function ProductContent({ params }: { params: Promise<{ id: string }> }) {
  await requireEmployee('products.read');
  const { id } = await params;
  const view = await orNotFound(getProductDetail(await sessionToken(), id));
  return <ProductDetailPage view={view} />;
}

export default function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading product" />}>
      <ProductContent params={params} />
    </Suspense>
  );
}
