import { Suspense } from 'react';
import { InventoryWorkspace } from '@/components/inventory/inventory-workspace';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { getInventoryWorkspace } from '@/modules/inventory/service';

export const metadata = { title: 'Inventory' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function InventoryContent({ searchParams }: { searchParams: SearchParams }) {
  await requireEmployee('inventory.read');
  const params = await searchParams;
  const view = await getInventoryWorkspace(await sessionToken(), {
    tab: first(params.tab),
    status: first(params.status),
    q: first(params.q),
    page: first(params.page),
  });
  return <InventoryWorkspace view={view} />;
}

export default function InventoryPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading Inventory & Procurement" />}>
      <InventoryContent searchParams={searchParams} />
    </Suspense>
  );
}
