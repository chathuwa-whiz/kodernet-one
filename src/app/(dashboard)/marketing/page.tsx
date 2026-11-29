import { Suspense } from 'react';
import { SystemModuleOverview } from '@/components/workspace/system-module-overview';

export const metadata = { title: 'Marketing' };

export default function MarketingPage() {
  return (
    <Suspense>
      <SystemModuleOverview systemId="marketing" />
    </Suspense>
  );
}
