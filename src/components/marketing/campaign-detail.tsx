import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCalendarDate, formatColomboInstant, formatMoney } from '@/lib/format';
import { leadNumber } from '@/modules/sales/types';
import {
  MARKETING_ATTRIBUTION_MODEL_LABELS,
  MARKETING_CHANNEL_LABELS,
  MARKETING_TASK_TYPE_LABELS,
  marketingSpendNumber,
  marketingTaskNumber,
  type MarketingCampaignDetailView,
} from '@/modules/marketing/types';
import {
  AttributeLeadDialog,
  EditCampaignDialog,
  NewMarketingTaskDialog,
  RecordSpendDialog,
  ReverseSpendDialog,
  TransitionCampaignDialog,
  UpdateMarketingTaskDialog,
} from './marketing-forms';
import { CampaignStatusBadge, Fact, MarketingTaskStatusBadge } from './marketing-ui';

export function CampaignDetailPage({ view }: { view: MarketingCampaignDetailView }) {
  const { campaign, roi } = view;
  const canManage = view.actorPermissions.includes('marketing.manage');
  const canReadSales = view.actorPermissions.includes('sales.read');
  const editable = campaign.status !== 'completed' && campaign.status !== 'cancelled';

  return (
    <div className="space-y-6 sm:space-y-8">
      <Link
        href="/marketing"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        Marketing &amp; Growth
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">{campaign.code}</p>
          <h1 className="text-2xl font-medium tracking-tight text-foreground">{campaign.name}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <CampaignStatusBadge status={campaign.status} />
            <span>{MARKETING_CHANNEL_LABELS[campaign.channel]}</span>
            <span>{MARKETING_ATTRIBUTION_MODEL_LABELS[campaign.attributionModel]}</span>
            {campaign.ownerName ? <span>Owner: {campaign.ownerName}</span> : null}
          </div>
        </div>
        {canManage && editable && (
          <div className="flex flex-wrap items-center gap-2" data-ui="campaign-actions">
            <EditCampaignDialog campaign={campaign} owners={view.owners} />
            <TransitionCampaignDialog campaign={campaign} />
            <RecordSpendDialog campaign={campaign} today={view.today} />
          </div>
        )}
      </header>

      {view.foreignCurrencyOrdersNote && (
        <p className="rounded-2xl bg-muted px-4 py-3 text-xs text-muted-foreground" role="status">
          {view.foreignCurrencyOrdersNote}
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section className="space-y-4 rounded-2xl bg-muted/45 p-4 sm:p-5">
          <h2 className="text-sm font-medium text-foreground">Attribution &amp; Schedule</h2>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Fact label="Schedule">
              {formatCalendarDate(campaign.startDate)}
              {campaign.endDate ? ` — ${formatCalendarDate(campaign.endDate)}` : ' — ongoing'}
            </Fact>
            <Fact label="Budget">
              {campaign.budget ? formatMoney(campaign.budget, campaign.currency) : 'No budget cap'}
            </Fact>
            <Fact label="Attribution model">
              {MARKETING_ATTRIBUTION_MODEL_LABELS[campaign.attributionModel]}
            </Fact>
            <Fact label="Referral / QR tag">
              {campaign.referralCode ?? '—'}
            </Fact>
            <Fact label="UTM parameters">
              {campaign.utmSource || campaign.utmMedium || campaign.utmCampaign
                ? `${campaign.utmSource ?? '—'} / ${campaign.utmMedium ?? '—'} / ${campaign.utmCampaign ?? '—'}`
                : 'Not specified'}
            </Fact>
            <Fact label="Created by">
              {campaign.createdByName ?? 'Unknown'} · {formatColomboInstant(campaign.createdAt)}
            </Fact>
          </dl>
          {campaign.notes ? (
            <p className="border-t border-border/60 pt-3 text-sm whitespace-pre-wrap text-foreground">
              {campaign.notes}
            </p>
          ) : null}
        </section>

        <section className="space-y-4 rounded-2xl border border-border/60 bg-card p-4 sm:p-5">
          <h2 className="text-sm font-medium text-foreground">ROI Breakdown ({campaign.currency})</h2>
          <dl className="grid grid-cols-2 gap-4">
            <Fact label="Measured spend">
              <span className="font-medium tabular-nums">{formatMoney(roi.spend, campaign.currency)}</span>
            </Fact>
            <Fact label="Cost per attributed lead">
              <span className="tabular-nums">
                {roi.costPerLead ? formatMoney(roi.costPerLead, campaign.currency) : '—'}
              </span>
            </Fact>
            <Fact label="Confirmed order revenue (measured)">
              <span className="font-medium tabular-nums">
                {formatMoney(roi.orderRevenue, campaign.currency)}
              </span>
              {roi.orderRoiPct !== null ? (
                <span className="block text-xs text-muted-foreground">Order ROI: {roi.orderRoiPct}%</span>
              ) : null}
            </Fact>
            <Fact label="Collected cash (verified allocations)">
              <span className="font-medium tabular-nums">
                {formatMoney(roi.collectedRevenue, campaign.currency)}
              </span>
              {roi.collectedRoiPct !== null ? (
                <span className="block text-xs text-muted-foreground">
                  Collected ROI: {roi.collectedRoiPct}%
                </span>
              ) : null}
            </Fact>
            <Fact label="Open lead pipeline estimate">
              <span className="tabular-nums text-muted-foreground">
                {formatMoney(roi.estimatedPipeline, campaign.currency)}
              </span>
              <span className="block text-xs text-muted-foreground">Unconfirmed estimate, excluded from ROI</span>
            </Fact>
            <Fact label="Lead conversion">
              <span className="tabular-nums">
                {roi.conversionRatePct !== null ? `${roi.conversionRatePct}% won` : 'No leads yet'}
              </span>
            </Fact>
          </dl>
        </section>
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-medium text-foreground">Campaign Spend Ledger</h2>
          {canManage && campaign.status !== 'cancelled' && (
            <RecordSpendDialog campaign={campaign} today={view.today} />
          )}
        </div>
        {view.spends.length === 0 ? (
          <p className="rounded-2xl border border-border/60 bg-muted/30 p-4 text-sm text-muted-foreground">
            No spend entries logged for this campaign yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border/60 bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Entry</TableHead>
                  <TableHead>Spend date</TableHead>
                  <TableHead>Vendor / Platform</TableHead>
                  <TableHead>Reference / Note</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>State</TableHead>
                  {canManage && <TableHead className="text-right">Action</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.spends.map((s) => (
                  <TableRow key={s.id} className={s.reversedAt ? 'opacity-65' : undefined}>
                    <TableCell className="text-xs font-medium">{marketingSpendNumber(s.id)}</TableCell>
                    <TableCell className="text-xs tabular-nums">{formatCalendarDate(s.spendDate)}</TableCell>
                    <TableCell className="text-xs">{s.vendor}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {s.reference ?? '—'}
                      {s.note ? <span className="block">{s.note}</span> : null}
                      {s.reversedAt ? (
                        <span className="block text-destructive">Reversed: {s.reverseReason}</span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      <span className={s.reversedAt ? 'line-through' : 'font-medium'}>
                        {formatMoney(s.amount, s.currency)}
                      </span>
                    </TableCell>
                    <TableCell className="text-xs">{s.reversedAt ? 'Reversed' : 'Posted'}</TableCell>
                    {canManage && (
                      <TableCell className="text-right">
                        {!s.reversedAt ? <ReverseSpendDialog spend={s} /> : null}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-medium text-foreground">Campaign Tasks &amp; Deliverables</h2>
          {canManage && campaign.status !== 'cancelled' && (
            <NewMarketingTaskDialog
              campaigns={[{ id: campaign.id, code: campaign.code, name: campaign.name, channel: campaign.channel, status: campaign.status }]}
              owners={view.owners}
              presetCampaignId={campaign.id}
            />
          )}
        </div>
        {view.tasks.length === 0 ? (
          <p className="rounded-2xl border border-border/60 bg-muted/30 p-4 text-sm text-muted-foreground">
            No tasks assigned to this campaign.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border/60 bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Task</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Assignee</TableHead>
                  <TableHead>Due</TableHead>
                  <TableHead>Status</TableHead>
                  {canManage && <TableHead className="text-right">Action</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.tasks.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="text-xs">
                      <p className="font-medium text-foreground">
                        {marketingTaskNumber(t.id)} · {t.title}
                      </p>
                      {t.notes ? <p className="text-muted-foreground">{t.notes}</p> : null}
                    </TableCell>
                    <TableCell className="text-xs">{MARKETING_TASK_TYPE_LABELS[t.taskType]}</TableCell>
                    <TableCell className="text-xs">{t.assigneeName ?? 'Unassigned'}</TableCell>
                    <TableCell className="text-xs tabular-nums">
                      {t.dueDate ? formatCalendarDate(t.dueDate) : '—'}
                    </TableCell>
                    <TableCell>
                      <MarketingTaskStatusBadge status={t.status} />
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right">
                        <UpdateMarketingTaskDialog task={t} />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-medium text-foreground">Attributed Sales Leads</h2>
          {canManage && campaign.status !== 'cancelled' && view.candidateLeads.length > 0 && (
            <AttributeLeadDialog leads={view.candidateLeads} presetCampaignId={campaign.id} />
          )}
        </div>
        {view.leads.length === 0 ? (
          <p className="rounded-2xl border border-border/60 bg-muted/30 p-4 text-sm text-muted-foreground">
            No leads attributed to {campaign.code} yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border/60 bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Lead</TableHead>
                  <TableHead>Stage</TableHead>
                  <TableHead>Attribution Note</TableHead>
                  <TableHead className="text-right">Pipeline Est.</TableHead>
                  <TableHead className="text-right">Confirmed Orders</TableHead>
                  <TableHead className="text-right">Collected Cash</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.leads.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="text-xs">
                      {canReadSales ? (
                        <Link href={`/sales/leads/${l.id}`} className="font-medium text-foreground hover:underline">
                          {leadNumber(l.id)} · {l.businessName}
                        </Link>
                      ) : (
                        <span className="font-medium text-foreground">
                          {leadNumber(l.id)} · {l.businessName}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs capitalize">{l.stage}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {l.attributionNote ?? 'Explicit link'}
                    </TableCell>
                    <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                      {l.estimatedValue ? formatMoney(l.estimatedValue, l.currency) : '—'}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {formatMoney(l.confirmedOrderTotal, l.currency)}
                    </TableCell>
                    <TableCell className="text-right text-xs font-medium tabular-nums">
                      {formatMoney(l.collectedTotal, l.currency)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
