// Client-safe Sales DTOs, constants and state machines. Amounts are exact decimal strings.
// Amounts are pre-tax: tax rules are not decided yet and nothing here computes tax.

import type { CatalogueOption } from '@/modules/catalog/types';
import type { OrderInvoiceSummary } from '@/modules/finance/receivables-types';
import type { OrderInventorySummary } from '@/modules/inventory/types';

export const LEAD_SOURCES = ['referral', 'walk_in', 'website', 'campaign', 'phone', 'other'] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];
export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  referral: 'Referral',
  walk_in: 'Walk-in',
  website: 'Website',
  campaign: 'Campaign',
  phone: 'Phone call',
  other: 'Other',
};

export const LEAD_STAGES = ['new', 'contacted', 'qualified', 'quotation', 'won', 'lost'] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];
export const LEAD_STAGE_LABELS: Record<LeadStage, string> = {
  new: 'New',
  contacted: 'Contacted',
  qualified: 'Qualified',
  quotation: 'Quotation',
  won: 'Won',
  lost: 'Lost',
};
export const OPEN_LEAD_STAGES: readonly LeadStage[] = ['new', 'contacted', 'qualified', 'quotation'];

/**
 * Stages staff may move a lead to by hand. "quotation" is entered automatically when a
 * quotation is created and "won" only by confirming an order, so neither appears as a
 * target here. A lost lead can be reopened as "new".
 */
export const LEAD_MANUAL_TRANSITIONS: Record<LeadStage, readonly LeadStage[]> = {
  new: ['contacted', 'qualified', 'lost'],
  contacted: ['qualified', 'lost'],
  qualified: ['contacted', 'lost'],
  quotation: ['qualified', 'lost'],
  won: [],
  lost: ['new'],
};

export const LEAD_EVENT_KINDS = [
  'created',
  'stage_changed',
  'note',
  'follow_up_set',
  'assigned',
  'quotation_created',
  'order_created',
  'customer_linked',
  'campaign_attributed',
] as const;
export type LeadEventKind = (typeof LEAD_EVENT_KINDS)[number];

export const QUOTATION_STATUSES = [
  'draft',
  'pending_approval',
  'sent',
  'accepted',
  'rejected',
  'expired',
  'cancelled',
] as const;
export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];
export const QUOTATION_STATUS_LABELS: Record<QuotationStatus, string> = {
  draft: 'Draft',
  pending_approval: 'Awaiting approval',
  sent: 'Issued',
  accepted: 'Accepted',
  rejected: 'Rejected',
  expired: 'Expired',
  cancelled: 'Cancelled',
};
/** Quotations that still hold the lead's attention (used to block closing a lead as lost). */
export const LIVE_QUOTATION_STATUSES: readonly QuotationStatus[] = ['pending_approval', 'sent', 'accepted'];

export type QuotationAction =
  | 'submit'
  | 'approve'
  | 'return'
  | 'accept'
  | 'reject'
  | 'expire'
  | 'cancel';
export const QUOTATION_ACTIONS = [
  'submit',
  'approve',
  'return',
  'accept',
  'reject',
  'expire',
  'cancel',
] as const satisfies readonly QuotationAction[];

/** Status each action leaves a quotation in, by the status it started from. */
export const QUOTATION_TRANSITIONS: Record<
  QuotationAction,
  Partial<Record<QuotationStatus, QuotationStatus>>
> = {
  // "submit" lands in pending_approval or sent depending on the discount (see service).
  submit: { draft: 'sent' },
  approve: { pending_approval: 'sent' },
  return: { pending_approval: 'draft' },
  accept: { sent: 'accepted' },
  reject: { sent: 'rejected' },
  expire: { sent: 'expired' },
  cancel: { draft: 'cancelled', pending_approval: 'cancelled', sent: 'cancelled' },
};

export const LINE_KINDS = ['software', 'hardware', 'service', 'other'] as const;
export type LineKind = (typeof LINE_KINDS)[number];
export const LINE_KIND_LABELS: Record<LineKind, string> = {
  software: 'Software',
  hardware: 'Hardware',
  service: 'Service',
  other: 'Other',
};

export const ORDER_STATUSES = ['confirmed', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
};

export const SALES_VIEWS = ['leads', 'quotations', 'orders'] as const;
export type SalesView = (typeof SALES_VIEWS)[number];

export const SALES_PAGE_SIZE = 25;
export const MAX_SALES_PAGE = 200;

/** Reference numbers are derived from row ids so they can never drift or repeat. */
export const leadNumber = (id: number) => `LD-${String(id).padStart(5, '0')}`;
export const quotationNumber = (id: number) => `QT-${String(id).padStart(5, '0')}`;
export const orderNumber = (id: number) => `SO-${String(id).padStart(5, '0')}`;

export interface MoneyByCurrency {
  currency: string;
  total: string;
  count: number;
}

export interface LeadRow {
  id: number;
  businessName: string;
  contactName: string;
  phone: string | null;
  email: string | null;
  source: LeadSource;
  stage: LeadStage;
  ownerName: string | null;
  estimatedValue: string | null;
  currency: string;
  nextFollowUpOn: string | null;
  followUpDue: boolean;
  updatedAt: string;
}

export interface QuotationRow {
  id: number;
  leadId: number;
  businessName: string;
  status: QuotationStatus;
  currency: string;
  total: string;
  discountBps: number;
  requiresApproval: boolean;
  validUntil: string;
  createdByName: string | null;
  updatedAt: string;
}

export interface OrderRow {
  id: number;
  quotationId: number;
  leadId: number;
  businessName: string;
  status: OrderStatus;
  currency: string;
  total: string;
  createdByName: string | null;
  createdAt: string;
}

export interface SalesWorkspaceView {
  actorPermissions: string[];
  today: string;
  view: SalesView;
  stage: LeadStage | 'all' | 'open';
  quotationStatus: QuotationStatus | 'all';
  stageCounts: Record<LeadStage, number>;
  stageEstimates: Record<LeadStage, MoneyByCurrency[]>;
  followUpsDue: number;
  quotationCounts: Record<QuotationStatus, number>;
  openQuoteValue: MoneyByCurrency[];
  orderCounts: Record<OrderStatus, number>;
  confirmedOrderValue: MoneyByCurrency[];
  leads: LeadRow[];
  quotations: QuotationRow[];
  orders: OrderRow[];
  owners: OwnerOption[];
  page: number;
  pageCount: number;
  matching: number;
}

export interface OwnerOption {
  id: number;
  name: string;
}

export interface LeadEventRecord {
  id: number;
  kind: LeadEventKind;
  fromStage: LeadStage | null;
  toStage: LeadStage | null;
  note: string;
  actorName: string | null;
  createdAt: string;
}

export interface LeadDetail {
  id: number;
  businessName: string;
  contactName: string;
  phone: string | null;
  email: string | null;
  source: LeadSource;
  sourceDetail: string | null;
  stage: LeadStage;
  lostReason: string | null;
  ownerId: number | null;
  ownerName: string | null;
  estimatedValue: string | null;
  currency: string;
  nextFollowUpOn: string | null;
  notes: string | null;
  customerId: number | null;
  customerBusinessName: string | null;
  campaignId: number | null;
  campaignCode: string | null;
  campaignName: string | null;
  attributionNote: string | null;
  version: number;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LeadDetailView {
  actorId: number;
  actorPermissions: string[];
  today: string;
  lead: LeadDetail;
  events: LeadEventRecord[];
  quotations: QuotationRow[];
  orders: OrderRow[];
  owners: OwnerOption[];
  customers: { id: number; businessName: string }[];
}

export interface QuoteLineRecord {
  position: number;
  kind: LineKind;
  description: string;
  quantity: number;
  unitPrice: string;
  discount: string;
  lineTotal: string;
  /** Catalogue link, when the line was picked from the product catalogue. */
  productId: number | null;
  sku: string | null;
}

export interface QuotationEventRecord {
  id: number;
  fromStatus: QuotationStatus | null;
  toStatus: QuotationStatus;
  note: string;
  actorName: string | null;
  createdAt: string;
}

export interface QuotationDetail {
  id: number;
  leadId: number;
  businessName: string;
  contactName: string;
  leadStage: LeadStage;
  status: QuotationStatus;
  currency: string;
  validUntil: string;
  terms: string | null;
  subtotal: string;
  discountTotal: string;
  total: string;
  discountBps: number;
  requiresApproval: boolean;
  createdById: number;
  createdByName: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  sentAt: string | null;
  decidedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  orderId: number | null;
}

export interface QuotationDetailView {
  actorId: number;
  actorPermissions: string[];
  today: string;
  quotation: QuotationDetail;
  lines: QuoteLineRecord[];
  events: QuotationEventRecord[];
}

export interface QuotationEditorView {
  actorPermissions: string[];
  today: string;
  lead: { id: number; businessName: string; contactName: string; currency: string; stage: LeadStage };
  quotation: {
    id: number;
    version: number;
    currency: string;
    validUntil: string;
    terms: string | null;
    lines: QuoteLineRecord[];
  } | null;
  /** Active catalogue products priced in the quotation's currency. Never includes cost. */
  catalogue: CatalogueOption[];
}

export interface OrderDetailView {
  actorPermissions: string[];
  order: {
    id: number;
    quotationId: number;
    leadId: number;
    status: OrderStatus;
    currency: string;
    subtotal: string;
    discountTotal: string;
    total: string;
    businessName: string;
    contactName: string;
    phone: string | null;
    email: string | null;
    terms: string | null;
    createdByName: string | null;
    createdAt: string;
    cancelledByName: string | null;
    cancelledAt: string | null;
    cancelReason: string | null;
    version: number;
  };
  lines: QuoteLineRecord[];
  /** The live (non-void) invoice for this order, if one has been issued. */
  invoice: OrderInvoiceSummary | null;
  /** Warehouse stock reservations for this order (populated when viewer holds inventory.read). */
  inventory?: OrderInventorySummary | null;
  /** Today's Colombo calendar date, for invoice due-date bounds. */
  today: string;
}
