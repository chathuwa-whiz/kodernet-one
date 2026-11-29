import { Suspense } from 'react';
import { SystemModuleOverview } from '@/components/workspace/system-module-overview';

export const metadata = { title: 'Products' };

export default function ProductsPage() {
  return (
    <Suspense>
      <SystemModuleOverview systemId="products" />
    </Suspense>
  );
}
