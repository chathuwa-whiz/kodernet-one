// Client-safe Marketing & Growth DTOs, attribution labels, status transitions and ROI math.
// Every monetary calculation uses exact BigInt cents so reporting never mixes estimates with closed cash.

import { centsToDecimal, parseMoney } from '@/lib/money';

export const MARKETING_TABS = ['campaigns', 'tasks', 'attribution'] as const;
export type MarketingTab = (typeof MARKETING_TABS)[number];

export const MARKETING_CHANNELS = [
  'facebook_ads',
  'google_ads',
  'referral',
  'qr_print',
  'event_expo',
  'field_outreach',
  'website',
  'other',
] as const;
export type MarketingChannel = (typeof MARKETING_CHANNELS)[number];

export const MARKETING_CHANNEL_LABELS: Record<MarketingChannel, string> = {
  facebook_ads: 'Facebook / Meta Ads',
  google_ads: 'Google Ads',
  referral: 'Partner / Customer Referral',
  qr_print: 'QR Print / Flyers',
  event_expo: 'Trade Expo / Event',
  field_outreach: 'Field Outreach',
  website: 'Organic Website',
  other: 'Other',
};

export const MARKETING_CAMPAIGN_STATUSES = [
  'draft',
  'active',
  'paused',
  'completed',
  'cancelled',
] as const;
export type MarketingCampaignStatus = (typeof MARKETING_CAMPAIGN_STATUSES)[number];

export const MARKETING_CAMPAIGN_STATUS_LABELS: Record<MarketingCampaignStatus, string> = {
  draft: 'Draft',
  active: 'Active',
  paused: 'Paused',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const MARKETING_CAMPAIGN_TRANSITIONS: Record<
  MarketingCampaignStatus,
  readonly MarketingCampaignStatus[]
> = {
  draft: ['active', 'cancelled'],
  active: ['paused', 'completed', 'cancelled'],
  paused: ['active', 'completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

export const MARKETING_ATTRIBUTION_MODELS = [
  'explicit_first_touch',
  'referral_code',
  'qr_scan_tag',
  'utm_tagged',
  'manual_outreach',
] as const;
export type MarketingAttributionModel = (typeof MARKETING_ATTRIBUTION_MODELS)[number];

export const MARKETING_ATTRIBUTION_MODEL_LABELS: Record<MarketingAttributionModel, string> = {
  explicit_first_touch: 'Explicit first-touch link',
  referral_code: 'Referral code',
  qr_scan_tag: 'QR scan tag',
  utm_tagged: 'UTM campaign tag',
  manual_outreach: 'Manual field attribution',
};

export const MARKETING_TASK_STATUSES = ['todo', 'in_progress', 'blocked', 'done', 'cancelled'] as const;
export type MarketingTaskStatus = (typeof MARKETING_TASK_STATUSES)[number];

export const MARKETING_TASK_STATUS_LABELS: Record<MarketingTaskStatus, string> = {
  todo: 'To do',
  in_progress: 'In progress',
  blocked: 'Blocked',
  done: 'Done',
  cancelled: 'Cancelled',
};

export const MARKETING_TASK_TYPES = [
  'creative',
  'landing_page',
  'print_qr',
  'outreach',
  'review',
  'other',
] as const;
export type MarketingTaskType = (typeof MARKETING_TASK_TYPES)[number];

export const MARKETING_TASK_TYPE_LABELS: Record<MarketingTaskType, string> = {
  creative: 'Creative / Copy',
  landing_page: 'Landing Page / Form',
  print_qr: 'Print / QR Collateral',
  outreach: 'Partner Outreach',
  review: 'Audit / QA Review',
  other: 'Other',
};

export const MARKETING_PAGE_SIZE = 25;
export const MAX_MARKETING_PAGE = 500;
export const CAMPAIGN_CODE_PATTERN = /^[A-Z0-9][A-Z0-9._-]{1,39}$/;

export function marketingTaskNumber(id: number) {
  return `MKT-${String(id).padStart(5, '0')}`;
}

export function marketingSpendNumber(id: number) {
  return `SPN-${String(id).padStart(5, '0')}`;
}

export function normalizeCampaignCode(value: string): string {
  return value.trim().toUpperCase();
}

export interface CampaignRoiInput {
  spend: string;
  orderRevenue: string;
  collectedRevenue: string;
  estimatedPipeline: string;
  leadCount: number;
  wonCount: number;
}

export interface CampaignRoiSummary {
  spend: string;
  orderRevenue: string;
  collectedRevenue: string;
  estimatedPipeline: string;
  netOrderReturn: string;
  netCollectedReturn: string;
  /** ROI percentage based ONLY on confirmed SalesOrders, rounded to 1 decimal place. Null when spend is 0. */
  orderRoiPct: number | null;
  /** ROI percentage based ONLY on verified FinanceAllocations, rounded to 1 decimal place. Null when spend is 0. */
  collectedRoiPct: number | null;
  /** Spend per attributed lead in campaign currency. Null when leadCount is 0. */
  costPerLead: string | null;
  /** Percentage of attributed leads marked won, rounded to 1 decimal place. Null when leadCount is 0. */
  conversionRatePct: number | null;
}

function roiPercent(returnCents: bigint, spendCents: bigint): number | null {
  if (spendCents <= BigInt(0)) return null;
  const scaled = (returnCents * BigInt(1000)) / spendCents;
  return Number(scaled) / 10;
}

function divideCentsRounded(totalCents: bigint, divisor: number): string | null {
  if (divisor <= 0) return null;
  const d = BigInt(divisor);
  const quotient = (totalCents + d / BigInt(2)) / d;
  return centsToDecimal(quotient);
}

/**
 * Computes campaign ROI strictly distinguishing measured confirmed/collected revenue
 * from unconfirmed pipeline lead estimates.
 */
export function computeCampaignRoiSummary(input: CampaignRoiInput): CampaignRoiSummary {
  const spendParsed = parseMoney(input.spend);
  const orderParsed = parseMoney(input.orderRevenue);
  const collectedParsed = parseMoney(input.collectedRevenue);
  const estimateParsed = parseMoney(input.estimatedPipeline);

  const spendCents = spendParsed.ok ? spendParsed.cents : BigInt(0);
  const orderCents = orderParsed.ok ? orderParsed.cents : BigInt(0);
  const collectedCents = collectedParsed.ok ? collectedParsed.cents : BigInt(0);
  const estimateCents = estimateParsed.ok ? estimateParsed.cents : BigInt(0);

  const netOrderCents = orderCents - spendCents;
  const netCollectedCents = collectedCents - spendCents;

  return {
    spend: centsToDecimal(spendCents),
    orderRevenue: centsToDecimal(orderCents),
    collectedRevenue: centsToDecimal(collectedCents),
    estimatedPipeline: centsToDecimal(estimateCents),
    netOrderReturn: centsToDecimal(netOrderCents),
    netCollectedReturn: centsToDecimal(netCollectedCents),
    orderRoiPct: roiPercent(netOrderCents, spendCents),
    collectedRoiPct: roiPercent(netCollectedCents, spendCents),
    costPerLead: divideCentsRounded(spendCents, input.leadCount),
    conversionRatePct:
      input.leadCount > 0 ? Math.round((input.wonCount / input.leadCount) * 1000) / 10 : null,
  };
}

export interface MarketingOption {
  id: number;
  label: string;
}

export interface MarketingCampaignOption {
  id: number;
  code: string;
  name: string;
  channel: MarketingChannel;
  status: MarketingCampaignStatus;
}

export interface MarketingCampaignRow {
  id: number;
  code: string;
  name: string;
  channel: MarketingChannel;
  status: MarketingCampaignStatus;
  attributionModel: MarketingAttributionModel;
  referralCode: string | null;
  utmCampaign: string | null;
  currency: string;
  budget: string | null;
  startDate: string;
  endDate: string | null;
  ownerName: string | null;
  leadCount: number;
  wonCount: number;
  openTaskCount: number;
  roi: CampaignRoiSummary;
}

export interface MarketingTaskRow {
  id: number;
  campaignId: number;
  campaignCode: string;
  campaignName: string;
  title: string;
  taskType: MarketingTaskType;
  status: MarketingTaskStatus;
  dueDate: string | null;
  assigneeId: number | null;
  assigneeName: string | null;
  notes: string | null;
  completedAt: string | null;
  version: number;
}

export interface MarketingSpendRecord {
  id: number;
  campaignId: number;
  spendDate: string;
  amount: string;
  currency: string;
  vendor: string;
  reference: string | null;
  note: string | null;
  recordedByName: string | null;
  createdAt: string;
  reversedAt: string | null;
  reversedByName: string | null;
  reverseReason: string | null;
}

export interface MarketingAttributedLeadRow {
  id: number;
  businessName: string;
  stage: string;
  source: string;
  campaignId: number | null;
  campaignCode: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  attributionNote: string | null;
  estimatedValue: string | null;
  currency: string;
  confirmedOrderTotal: string;
  collectedTotal: string;
}

export interface MarketingChannelRollup {
  channel: MarketingChannel;
  campaignCount: number;
  leadCount: number;
  wonCount: number;
  currency: string;
  spend: string;
  orderRevenue: string;
  collectedRevenue: string;
  estimatedPipeline: string;
}

export interface MarketingCurrencyTotals {
  currency: string;
  spend: string;
  orderRevenue: string;
  collectedRevenue: string;
  estimatedPipeline: string;
}

export interface MarketingWorkspaceView {
  actorPermissions: string[];
  today: string;
  tab: MarketingTab;
  statusFilter: MarketingCampaignStatus | 'all';
  channelFilter: MarketingChannel | 'all';
  searchQuery: string;
  page: number;
  pageCount: number;
  totalMatching: number;
  counts: {
    activeCampaigns: number;
    draftCampaigns: number;
    openTasks: number;
    attributedLeads: number;
    wonAttributedLeads: number;
  };
  totalsByCurrency: MarketingCurrencyTotals[];
  campaigns: MarketingCampaignRow[];
  tasks: MarketingTaskRow[];
  attributedLeads: MarketingAttributedLeadRow[];
  channelRollups: MarketingChannelRollup[];
  owners: MarketingOption[];
  activeCampaignOptions: MarketingCampaignOption[];
  candidateLeads: MarketingOption[];
}

export interface MarketingCampaignDetail {
  id: number;
  code: string;
  name: string;
  channel: MarketingChannel;
  status: MarketingCampaignStatus;
  attributionModel: MarketingAttributionModel;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  referralCode: string | null;
  budget: string | null;
  currency: string;
  startDate: string;
  endDate: string | null;
  notes: string | null;
  ownerId: number | null;
  ownerName: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface MarketingCampaignDetailView {
  actorPermissions: string[];
  today: string;
  campaign: MarketingCampaignDetail;
  roi: CampaignRoiSummary;
  foreignCurrencyOrdersNote: string | null;
  spends: MarketingSpendRecord[];
  tasks: MarketingTaskRow[];
  leads: MarketingAttributedLeadRow[];
  owners: MarketingOption[];
  candidateLeads: MarketingOption[];
}
