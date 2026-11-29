import { Suspense } from 'react';
import { SystemModuleOverview } from '@/components/workspace/system-module-overview';

export const metadata = { title: 'People' };

export default function PeoplePage() {
  return (
    <Suspense>
      <SystemModuleOverview systemId="people" />
    </Suspense>
  );
}
