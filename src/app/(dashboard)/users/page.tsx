import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { UsersControlCenter } from '@/components/administration/users-control-center';
import { pageNumber, usersWorkspaceView } from '@/modules/identity/admin';
import { requireEmployee, sessionToken } from '@/modules/identity/request';

export const metadata = { title: 'Users' };

function UsersSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading users">
      <Skeleton className="h-24 w-full rounded-2xl" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Skeleton className="h-72 rounded-2xl" />
        <Skeleton className="hidden h-72 rounded-2xl lg:block" />
      </div>
    </div>
  );
}

async function UsersContent({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const actor = await requireEmployee('users.read');
  const page = pageNumber((await searchParams).page);
  const view = await usersWorkspaceView(await sessionToken(), page);

  return (
    <UsersControlCenter
      actor={{ id: actor.id, permissions: actor.permissions }}
      page={page}
      view={view}
    />
  );
}

export default function Users({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  return (
    <Suspense fallback={<UsersSkeleton />}>
      <UsersContent searchParams={searchParams} />
    </Suspense>
  );
}
