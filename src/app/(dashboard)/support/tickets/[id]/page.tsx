import { Suspense } from 'react';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { TicketDetailPage } from '@/components/support/ticket-detail';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { orNotFound } from '@/modules/sales/page-data';
import { getTicketDetail } from '@/modules/support/service';

export const metadata = { title: 'Support ticket' };

async function TicketContent({ params }: { params: Promise<{ id: string }> }) {
  await requireEmployee('support.read');
  const { id } = await params;
  const view = await orNotFound(getTicketDetail(await sessionToken(), id));
  return <TicketDetailPage view={view} />;
}

export default function SupportTicketPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading support ticket" />}>
      <TicketContent params={params} />
    </Suspense>
  );
}
