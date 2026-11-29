import { Suspense } from 'react';
import { SystemModuleOverview } from '@/components/workspace/system-module-overview';

export const metadata = { title: 'Finance' };

export default function FinancePage() {
  return (
    <Suspense>
      <SystemModuleOverview systemId="finance" />
    </Suspense>
  );
}
