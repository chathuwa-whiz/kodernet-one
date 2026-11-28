import { Suspense } from 'react';
import { Workspace } from '@/components/shell/workspace';
import { requireEmployee } from '@/modules/identity/request';

async function Protected({ children }: { children: React.ReactNode }) {
  const employee = await requireEmployee();
  return <Workspace employee={employee}>{children}</Workspace>;
}
export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <p className="loading" role="status">
          Opening workspace…
        </p>
      }
    >
      <Protected>{children}</Protected>
    </Suspense>
  );
}
