import Link from 'next/link';
import { cn } from 'cn';
import { CheckCircle2, Coins, Megaphone, Sparkles, Target } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCalendarDate, formatMoney } from '@/lib/format';
import { leadNumber } from '@/modules/sales/types';
import {
  MARKETING_ATTRIBUTION_MODEL_LABELS,
  MARKETING_CAMPAIGN_STATUS_LABELS,
  MARKETING_CAMPAIGN_STATUSES,
  MARKETING_CHANNEL_LABELS,
  MARKETING_CHANNELS,
  MARKETING_TASK_TYPE_LABELS,
  marketingTaskNumber,
  type MarketingTab,
  type MarketingWorkspaceView,
} from '@/modules/marketing/types';
import {
  AttributeLeadDialog,
  NewCampaignDialog,
  NewMarketingTaskDialog,
  UpdateMarketingTaskDialog,
} from './marketing-forms';
import { CampaignStatusBadge, MarketingTaskStatusBadge } from './marketing-ui';

function href(params: {
  tab?: MarketingTab | string;
  status?: string;
  channel?: string;
  q?: string;
  page?: number;
}) {
  const query = new URLSearchParams();
  if (params.tab && params.tab !== 'campaigns') query.set('tab', params.tab);
  if (params.status && params.status !== 'all') query.set('status', params.status);
  if (params.channel && params.channel !== 'all') query.set('channel', params.channel);
  if (params.q) query.set('q', params.q);
  if (params.page && params.page > 1) query.set('page', String(params.page));
  const text = query.toString();
  return text ? `/marketing?${text}` : '/marketing';
}

export function MarketingWorkspace({ view }: { view: MarketingWorkspaceView }) {
  const canManage = view.actorPermissions.includes('marketing.manage');
  const canReadSales = view.actorPermissions.includes('sales.read');
  const { counts, tab } = view;

  const primaryTotals = view.totalsByCurrency[0] ?? {
    currency: 'LKR',
    spend: '0.00',
    orderRevenue: '0.00',
    collectedRevenue: '0.00',
    estimatedPipeline: '0.00',
  };

  const tiles = [
    {
      key: 'campaigns',
      icon: Megaphone,
      label: 'Active campaigns',
      value: String(counts.activeCampaigns),
      note: `${counts.draftCampaigns} in draft · ${counts.openTasks} open task(s)`,
      to: href({ tab: 'campaigns' }),
    },
    {
      key: 'spend',
      icon: Coins,
      label: `Campaign spend (${primaryTotals.currency})`,
      value: formatMoney(primaryTotals.spend, primaryTotals.currency),
      note: `${counts.attributedLeads} attributed lead(s) · ${counts.wonAttributedLeads} won`,
      to: href({ tab: 'campaigns' }),
    },
    {
      key: 'measured',
      icon: CheckCircle2,
      label: `Measured collected (${primaryTotals.currency})`,
      value: formatMoney(primaryTotals.collectedRevenue, primaryTotals.currency),
      note: `Confirmed orders: ${formatMoney(primaryTotals.orderRevenue, primaryTotals.currency)}`,
      to: href({ tab: 'attribution' }),
    },
    {
      key: 'pipeline',
      icon: Sparkles,
      label: `Pipeline estimate (${primaryTotals.currency})`,
      value: formatMoney(primaryTotals.estimatedPipeline, primaryTotals.currency),
      note: 'Unconfirmed open lead estimate — not revenue',
      to: href({ tab: 'attribution' }),
    },
  ];

  const tabs: { key: MarketingTab; label: string; badge?: number }[] = [
    { key: 'campaigns', label: 'Campaigns', badge: view.totalMatching },
    { key: 'tasks', label: 'Content & tasks', badge: counts.openTasks },
    { key: 'attribution', label: 'Attribution & ROI', badge: counts.attributedLeads },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-medium tracking-tight text-foreground">Marketing &amp; Growth</h1>
          <p className="text-sm text-muted-foreground">
            Online and offline campaigns, UTM and referral/QR attribution, spend logs and ROI separated from pipeline estimates.
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2" data-ui="marketing-actions">
            {view.candidateLeads.length > 0 && view.activeCampaignOptions.length > 0 && (
              <AttributeLeadDialog
                campaigns={view.activeCampaignOptions}
                leads={view.candidateLeads}
              />
            )}
            {view.activeCampaignOptions.length > 0 && (
              <NewMarketingTaskDialog
                campaigns={view.activeCampaignOptions}
                owners={view.owners}
              />
            )}
            <NewCampaignDialog owners={view.owners} today={view.today} />
          </div>
        )}
      </header>

      <section aria-label="Marketing KPI summary" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <Link
              key={tile.key}
              href={tile.to}
              className="rounded-2xl border border-border/60 bg-card p-4 transition-colors hover:bg-muted/40"
            >
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>{tile.label}</span>
                <Icon className="size-4 text-muted-foreground" />
              </div>
              <p className="mt-2 text-xl font-medium tracking-tight text-foreground tabular-nums">
                {tile.value}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{tile.note}</p>
            </Link>
          );
        })}
      </section>

      <nav aria-label="Marketing views" className="flex flex-wrap gap-1 border-b border-border/60 pb-2">
        {tabs.map((item) => {
          const active = tab === item.key;
          return (
            <Link
              key={item.key}
              href={href({ tab: item.key })}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-colors',
                active
                  ? 'bg-foreground font-medium text-background'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <span>{item.label}</span>
              {typeof item.badge === 'number' && (
                <span className={cn('text-xs tabular-nums', active ? 'text-background/80' : 'text-muted-foreground')}>
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {tab === 'campaigns' && (
        <section className="space-y-4">
          <form method="get" action="/marketing" className="flex flex-wrap items-center gap-2">
            <Input
              name="q"
              defaultValue={view.searchQuery}
              placeholder="Search code, name or referral code…"
              className="max-w-xs"
            />
            <select
              name="status"
              defaultValue={view.statusFilter}
              aria-label="Status filter"
              className="h-10 rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="all">All statuses</option>
              {MARKETING_CAMPAIGN_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {MARKETING_CAMPAIGN_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
            <select
              name="channel"
              defaultValue={view.channelFilter}
              aria-label="Channel filter"
              className="h-10 rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="all">All channels</option>
              {MARKETING_CHANNELS.map((ch) => (
                <option key={ch} value={ch}>
                  {MARKETING_CHANNEL_LABELS[ch]}
                </option>
              ))}
            </select>
            <Button type="submit" size="sm" variant="outline">
              Filter
            </Button>
          </form>

          {view.campaigns.length === 0 ? (
            <p className="rounded-2xl border border-border/60 bg-muted/30 p-6 text-sm text-muted-foreground">
              No campaigns match this filter.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-border/60 bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Campaign</TableHead>
                    <TableHead>Channel &amp; Attribution</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Spend</TableHead>
                    <TableHead className="text-right">Leads (Won)</TableHead>
                    <TableHead className="text-right">Measured Orders</TableHead>
                    <TableHead className="text-right">Collected Cash</TableHead>
                    <TableHead className="text-right">Pipeline Est.</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.campaigns.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell>
                        <Link
                          href={`/marketing/campaigns/${c.id}`}
                          className="font-medium text-foreground hover:underline"
                        >
                          {c.code} · {c.name}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          From {formatCalendarDate(c.startDate)}
                          {c.endDate ? ` to ${formatCalendarDate(c.endDate)}` : ''}
                          {c.referralCode ? ` · Tag ${c.referralCode}` : ''}
                        </p>
                      </TableCell>
                      <TableCell className="text-xs">
                        <p className="font-medium text-foreground">{MARKETING_CHANNEL_LABELS[c.channel]}</p>
                        <p className="text-muted-foreground">
                          {MARKETING_ATTRIBUTION_MODEL_LABELS[c.attributionModel]}
                        </p>
                      </TableCell>
                      <TableCell>
                        <CampaignStatusBadge status={c.status} />
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums">
                        {formatMoney(c.roi.spend, c.currency)}
                        {c.budget ? (
                          <span className="block text-muted-foreground">
                            Budget {formatMoney(c.budget, c.currency)}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums">
                        {c.leadCount} ({c.wonCount})
                        {c.roi.conversionRatePct !== null ? (
                          <span className="block text-muted-foreground">{c.roi.conversionRatePct}% won</span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums">
                        {formatMoney(c.roi.orderRevenue, c.currency)}
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums">
                        {formatMoney(c.roi.collectedRevenue, c.currency)}
                        {c.roi.collectedRoiPct !== null ? (
                          <span className="block text-muted-foreground">ROI {c.roi.collectedRoiPct}%</span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                        {formatMoney(c.roi.estimatedPipeline, c.currency)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {view.pageCount > 1 && (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Page {view.page} of {view.pageCount}
              </span>
              <div className="flex gap-2">
                {view.page > 1 && (
                  <Link
                    href={href({
                      tab: 'campaigns',
                      status: view.statusFilter,
                      channel: view.channelFilter,
                      q: view.searchQuery,
                      page: view.page - 1,
                    })}
                    className="rounded-lg border px-2.5 py-1 hover:bg-muted"
                  >
                    Previous
                  </Link>
                )}
                {view.page < view.pageCount && (
                  <Link
                    href={href({
                      tab: 'campaigns',
                      status: view.statusFilter,
                      channel: view.channelFilter,
                      q: view.searchQuery,
                      page: view.page + 1,
                    })}
                    className="rounded-lg border px-2.5 py-1 hover:bg-muted"
                  >
                    Next
                  </Link>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {tab === 'tasks' && (
        <section className="space-y-4">
          {view.tasks.length === 0 ? (
            <p className="rounded-2xl border border-border/60 bg-muted/30 p-6 text-sm text-muted-foreground">
              No marketing tasks recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-border/60 bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Task</TableHead>
                    <TableHead>Campaign</TableHead>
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
                      <TableCell>
                        <p className="font-medium text-foreground">
                          {marketingTaskNumber(t.id)} · {t.title}
                        </p>
                        {t.notes ? <p className="text-xs text-muted-foreground">{t.notes}</p> : null}
                      </TableCell>
                      <TableCell className="text-xs">
                        <Link href={`/marketing/campaigns/${t.campaignId}`} className="hover:underline">
                          {t.campaignCode}
                        </Link>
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
      )}

      {tab === 'attribution' && (
        <section className="space-y-6">
          <div className="space-y-2">
            <h2 className="flex items-center gap-2 text-base font-medium text-foreground">
              <Target className="size-4 text-muted-foreground" />
              Channel performance (Measured Revenue vs Estimates)
            </h2>
            {view.channelRollups.length === 0 ? (
              <p className="rounded-2xl border border-border/60 bg-muted/30 p-5 text-sm text-muted-foreground">
                Create campaigns and log spend to populate channel ROI.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-border/60 bg-card">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Channel</TableHead>
                      <TableHead className="text-right">Campaigns</TableHead>
                      <TableHead className="text-right">Spend</TableHead>
                      <TableHead className="text-right">Leads (Won)</TableHead>
                      <TableHead className="text-right">Confirmed Orders</TableHead>
                      <TableHead className="text-right">Collected Cash</TableHead>
                      <TableHead className="text-right">Pipeline Estimate</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {view.channelRollups.map((r) => (
                      <TableRow key={`${r.channel}-${r.currency}`}>
                        <TableCell className="font-medium text-foreground">
                          {MARKETING_CHANNEL_LABELS[r.channel]} ({r.currency})
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">{r.campaignCount}</TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {formatMoney(r.spend, r.currency)}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {r.leadCount} ({r.wonCount})
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {formatMoney(r.orderRevenue, r.currency)}
                        </TableCell>
                        <TableCell className="text-right text-xs font-medium tabular-nums">
                          {formatMoney(r.collectedRevenue, r.currency)}
                        </TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                          {formatMoney(r.estimatedPipeline, r.currency)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-medium text-foreground">Attributed Leads</h2>
            {view.attributedLeads.length === 0 ? (
              <p className="rounded-2xl border border-border/60 bg-muted/30 p-5 text-sm text-muted-foreground">
                No leads have been attributed to campaigns yet. Use “Attribute lead” to link a Sales lead explicitly.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-border/60 bg-card">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Lead</TableHead>
                      <TableHead>Campaign</TableHead>
                      <TableHead>UTM / Note</TableHead>
                      <TableHead>Stage</TableHead>
                      <TableHead className="text-right">Pipeline Est.</TableHead>
                      <TableHead className="text-right">Confirmed Orders</TableHead>
                      <TableHead className="text-right">Collected Cash</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {view.attributedLeads.map((l) => (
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
                        <TableCell className="text-xs">
                          {l.campaignId ? (
                            <Link href={`/marketing/campaigns/${l.campaignId}`} className="hover:underline">
                              {l.campaignCode}
                            </Link>
                          ) : (
                            '—'
                          )}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {l.utmSource || l.utmMedium ? `${l.utmSource ?? '—'} / ${l.utmMedium ?? '—'}` : ''}
                          {l.attributionNote ? (
                            <span className="block">{l.attributionNote}</span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-xs capitalize">{l.stage}</TableCell>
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
          </div>
        </section>
      )}
    </div>
  );
}
