// Client-safe Finance DTOs and constants. Amounts are exact decimal strings.

export const FINANCE_ACCOUNT_KINDS = ['bank', 'payment_gateway', 'cash'] as const;
export type FinanceAccountKind = (typeof FINANCE_ACCOUNT_KINDS)[number];
export const FINANCE_ACCOUNT_KIND_LABELS: Record<FinanceAccountKind, string> = {
  bank: 'Bank account',
  payment_gateway: 'Payment gateway',
  cash: 'Cash',
};

export const REVIEW_STATUSES = ['pending', 'reviewed', 'exception'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = {
  pending: 'Pending review',
  reviewed: 'Reviewed',
  exception: 'Exception',
};

export const TRANSACTION_PAGE_SIZE = 50;
export const MAX_TRANSACTION_PAGE = 200;

export interface FinanceAccountRecord {
  id: number;
  code: string;
  name: string;
  kind: FinanceAccountKind;
  institution: string | null;
  accountMask: string | null;
  currency: string;
  active: boolean;
  transactionCount: number;
  pendingCount: number;
  exceptionCount: number;
  creditTotal: string;
  debitTotal: string;
  lastImportAt: string | null;
}

export interface FinanceImportRecord {
  id: number;
  accountCode: string;
  fileName: string;
  fileSha256: string;
  fileBytes: number;
  format: string;
  currency: string;
  rowCount: number;
  importedCount: number;
  duplicateCount: number;
  flaggedCount: number;
  creditTotal: string;
  debitTotal: string;
  periodStart: string;
  periodEnd: string;
  importedByName: string | null;
  createdAt: string;
}

export interface FinanceTransactionRecord {
  id: number;
  accountCode: string;
  importId: number;
  sourceLine: number;
  bookingDate: string;
  valueDate: string | null;
  description: string;
  reference: string | null;
  direction: 'credit' | 'debit';
  amount: string;
  currency: string;
  balanceAfter: string | null;
  reviewStatus: ReviewStatus;
  exceptionReason: string | null;
  version: number;
  lastReviewNote: string | null;
  lastReviewedByName: string | null;
  lastReviewedAt: string | null;
}

export interface CurrencyTotals {
  currency: string;
  creditTotal: string;
  debitTotal: string;
  transactionCount: number;
}

export interface FinanceWorkspaceView {
  actorPermissions: string[];
  today: string;
  accounts: FinanceAccountRecord[];
  imports: FinanceImportRecord[];
  transactions: FinanceTransactionRecord[];
  totals: CurrencyTotals[];
  statusCounts: Record<ReviewStatus, number>;
  filter: {
    status: ReviewStatus | 'all';
    accountId: number | null;
    page: number;
    pageCount: number;
    matching: number;
  };
}

export interface StatementRecordResult {
  importId: number;
  rowCount: number;
  importedCount: number;
  duplicateCount: number;
  flaggedCount: number;
}
