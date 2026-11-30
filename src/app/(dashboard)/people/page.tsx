import { Suspense } from 'react';
import { PeopleWorkspace } from '@/components/people/people-workspace';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { getPeopleWorkspace } from '@/modules/people/service';

export const metadata = { title: 'People & HR' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function PeopleContent({ searchParams }: { searchParams: SearchParams }) {
  await requireEmployee('people.read');
  const params = await searchParams;
  const view = await getPeopleWorkspace(await sessionToken(), {
    tab: first(params.tab),
    dept: first(params.dept),
    q: first(params.q),
  });
  return <PeopleWorkspace view={view} />;
}

export default function PeoplePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading People & HR" />}>
      <PeopleContent searchParams={searchParams} />
    </Suspense>
  );
}
