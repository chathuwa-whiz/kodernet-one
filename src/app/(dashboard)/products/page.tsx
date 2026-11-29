import { Suspense } from 'react';
import { ProductsWorkspace } from '@/components/products/products-workspace';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { getProductList } from '@/modules/catalog/service';
import { requireEmployee, sessionToken } from '@/modules/identity/request';

export const metadata = { title: 'Products' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function ProductsContent({ searchParams }: { searchParams: SearchParams }) {
  await requireEmployee('products.read');
  const params = await searchParams;
  const view = await getProductList(await sessionToken(), {
    status: first(params.status),
    kind: first(params.kind),
    q: first(params.q),
    page: first(params.page),
  });
  return <ProductsWorkspace view={view} />;
}

export default function ProductsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading products" />}>
      <ProductsContent searchParams={searchParams} />
    </Suspense>
  );
}
