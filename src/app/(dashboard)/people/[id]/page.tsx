import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { PersonDetailPage } from '@/components/people/person-detail';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { InputError } from '@/modules/identity/policy';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { getPersonDetail } from '@/modules/people/service';

export const metadata = { title: 'Staff HR Profile' };

async function PersonContent({ params }: { params: Promise<{ id: string }> }) {
  await requireEmployee('people.read');
  const { id } = await params;
  let view;
  try {
    view = await getPersonDetail(await sessionToken(), id);
  } catch (error) {
    if (error instanceof InputError) notFound();
    throw error;
  }
  return <PersonDetailPage view={view} />;
}

export default function PeopleDetailRoute({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading staff HR profile" />}>
      <PersonContent params={params} />
    </Suspense>
  );
}
