import { Suspense } from 'react';
import { SystemModuleOverview } from '@/components/workspace/system-module-overview';

export const metadata = { title: 'Sales' };

export default function SalesPage() {
  return (
    <Suspense>
      <SystemModuleOverview systemId="sales" />
    </Suspense>
  );
}
