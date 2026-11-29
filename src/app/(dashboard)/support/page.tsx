import { Suspense } from 'react';
import { SystemModuleOverview } from '@/components/workspace/system-module-overview';

export const metadata = { title: 'Support' };

export default function SupportPage() {
  return (
    <Suspense>
      <SystemModuleOverview systemId="support" />
    </Suspense>
  );
}
