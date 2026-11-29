// Client-safe Receivables DTOs, labels and derived-state rules. Amounts are exact decimal strings.
//
// Three different things are kept apart on purpose (AGENTS.md section 8):
//   invoiced  - what the customer owes (FinanceInvoice.total)
//   claimed   - what staff say the customer paid (FinancePaymentClaim, status "submitted")
//   verified  - claims matched to an observed bank credit (FinanceAllocation, not reversed)
// Only "verified" reduces the balance due.

import { decimalToCents } from '@/lib/money';

export const INVOICE_STATUSES = ['issued', 'void'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const CLAIM_METHODS = ['bank_transfer', 'cash_deposit', 'cheque', 'card', 'other'] as const;
export type ClaimMethod = (typeof CLAIM_METHODS)[number];
export const CLAIM_METHOD_LABELS: Record<ClaimMethod, string> = {
  bank_transfer: 'Bank transfer',
  cash_deposit: 'Cash deposit',
  cheque: 'Cheque',
  card: 'Card',
  other: 'Other',
};

export const CLAIM_STATUSES = ['submitted', 'verified', 'rejected', 'withdrawn', 'reversed'] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];
export const CLAIM_STATUS_LABELS: Record<ClaimStatus, string> = {
  submitted: 'Awaiting verification',
  verified: 'Verified',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
  reversed: 'Reversed',
};

export const PAYMENT_STATES = ['unpaid', 'partial', 'paid', 'overdue', 'void'] as const;
export type PaymentState = (typeof PAYMENT_STATES)[number];
export const PAYMENT_STATE_LABELS: Record<PaymentState, string> = {
  unpaid: 'Unpaid',
  partial: 'Partly paid',
  paid: 'Paid',
  overdue: 'Overdue',
  void: 'Void',
};

export const RECEIVABLES_PAGE_SIZE = 25;
export const MAX_RECEIVABLES_PAGE = 200;
export const DEFAULT_DUE_DAYS = 14;
export const MAX_DUE_DAYS = 365;

export const invoiceNumber = (id: number) => `INV-${String(id).padStart(5, '0')}`;
export const claimNumber = (id: number) => `PC-${String(id).padStart(5, '0')}`;

/**
 * Derived, never stored: a paid invoice is one whose verified collections cover the total.
 * Overdue wins over partly paid so a late balance is never hidden. Mirrors the SQL CASE in
 * the receivables service; both use the Colombo calendar date passed in as `today`.
 */
export function paymentState(
  invoice: { status: InvoiceStatus; total: string; verified: string; dueDate: string },
  today: string,
): PaymentState {
  if (invoice.status === 'void') return 'void';
  const verified = decimalToCents(invoice.verified);
  if (verified >= decimalToCents(invoice.total)) return 'paid';
  if (invoice.dueDate < today) return 'overdue';
  return verified > BigInt(0) ? 'partial' : 'unpaid';
}

export interface InvoiceRow {
  id: number;
  orderId: number;
  status: InvoiceStatus;
  state: PaymentState;
  currency: string;
  total: string;
  verified: string;
  pending: string;
  balance: string;
  businessName: string;
  issueDate: string;
  dueDate: string;
}

export interface OrderInvoiceSummary {
  id: number;
  status: InvoiceStatus;
  state: PaymentState;
  currency: string;
  total: string;
  verified: string;
  pending: string;
  balance: string;
  dueDate: string;
}

export interface QueuedClaim {
  id: number;
  invoiceId: number;
  businessName: string;
  currency: string;
  amount: string;
  method: ClaimMethod;
  paidOn: string;
  claimedByName: string | null;
  createdAt: string;
}

export interface ReceivablesTotals {
  currency: string;
  outstanding: string;
  overdue: string;
  pendingClaims: string;
  verified: string;
}

export interface ReceivablesWorkspaceView {
  actorPermissions: string[];
  today: string;
  totals: ReceivablesTotals[];
  stateCounts: Record<PaymentState, number>;
  invoices: InvoiceRow[];
  queue: QueuedClaim[];
  filter: { state: PaymentState | 'all'; page: number; pageCount: number; matching: number };
}

export interface ClaimAllocation {
  transactionId: number;
  accountCode: string;
  bookingDate: string;
  reference: string | null;
  description: string;
  amount: string;
  allocatedByName: string | null;
  createdAt: string;
  reversedAt: string | null;
}

export interface ClaimRecord {
  id: number;
  amount: string;
  method: ClaimMethod;
  paidOn: string;
  payerReference: string | null;
  note: string | null;
  status: ClaimStatus;
  claimedById: number;
  claimedByName: string | null;
  createdAt: string;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  version: number;
  allocation: ClaimAllocation | null;
}

export interface CandidateTransaction {
  id: number;
  accountCode: string;
  bookingDate: string;
  description: string;
  reference: string | null;
  amount: string;
  remaining: string;
  currency: string;
  reviewStatus: string;
}

export interface InvoiceDetailView {
  actorId: number;
  actorPermissions: string[];
  today: string;
  invoice: {
    id: number;
    orderId: number;
    status: InvoiceStatus;
    state: PaymentState;
    currency: string;
    subtotal: string;
    discountTotal: string;
    total: string;
    verified: string;
    pending: string;
    balance: string;
    businessName: string;
    contactName: string;
    phone: string | null;
    email: string | null;
    terms: string | null;
    notes: string | null;
    issueDate: string;
    dueDate: string;
    issuedByName: string | null;
    createdAt: string;
    voidedByName: string | null;
    voidedAt: string | null;
    voidReason: string | null;
    version: number;
  };
  lines: {
    position: number;
    kind: string;
    description: string;
    quantity: number;
    unitPrice: string;
    discount: string;
    lineTotal: string;
    sku: string | null;
  }[];
  claims: ClaimRecord[];
  candidates: CandidateTransaction[];
}
