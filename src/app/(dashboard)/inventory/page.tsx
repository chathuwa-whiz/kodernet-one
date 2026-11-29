import { Suspense } from 'react';
import { SystemModuleOverview } from '@/components/workspace/system-module-overview';

export const metadata = { title: 'Inventory' };

export default function InventoryPage() {
  return (
    <Suspense>
      <SystemModuleOverview systemId="inventory" />
    </Suspense>
  );
}
