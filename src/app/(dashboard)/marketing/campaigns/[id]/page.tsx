import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { CampaignDetailPage } from '@/components/marketing/campaign-detail';
import { SalesSkeleton } from '@/components/sales/sales-skeleton';
import { InputError } from '@/modules/identity/policy';
import { requireEmployee, sessionToken } from '@/modules/identity/request';
import { getCampaignDetail } from '@/modules/marketing/service';

export const metadata = { title: 'Campaign' };

async function CampaignContent({ params }: { params: Promise<{ id: string }> }) {
  await requireEmployee('marketing.read');
  const { id } = await params;
  let view;
  try {
    view = await getCampaignDetail(await sessionToken(), id);
  } catch (error) {
    if (error instanceof InputError) notFound();
    throw error;
  }
  return <CampaignDetailPage view={view} />;
}

export default function MarketingCampaignPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<SalesSkeleton label="Loading campaign details" />}>
      <CampaignContent params={params} />
    </Suspense>
  );
}
