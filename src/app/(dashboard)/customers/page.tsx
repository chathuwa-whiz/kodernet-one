import { Suspense } from 'react';
import { SystemModuleOverview } from '@/components/workspace/system-module-overview';

export const metadata = { title: 'Customers' };

export default function CustomersPage() {
  return (
    <Suspense>
      <SystemModuleOverview systemId="customers" />
    </Suspense>
  );
}
