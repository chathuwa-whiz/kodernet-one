// Client-safe Finance Expenses DTOs, constants and derived payment state.
// Amounts are exact decimal strings; arithmetic uses integer minor units (cents).

import { decimalToCents } from '@/lib/money';

export const EXPENSE_CATEGORIES = [
  'software_cloud',
  'hardware_stock',
  'marketing',
  'payroll_benefits',
  'office_utilities',
  'travel_field',
  'bank_fees',
  'taxes_statutory',
  'other',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  software_cloud: 'Cloud & software',
  hardware_stock: 'Hardware & stock',
  marketing: 'Marketing',
  payroll_benefits: 'Payroll & benefits',
  office_utilities: 'Office & utilities',
  travel_field: 'Travel & field ops',
  bank_fees: 'Bank & gateway fees',
  taxes_statutory: 'Taxes & statutory',
  other: 'Other',
};

export const EXPENSE_STATUSES = [
  'submitted',
  'approved',
  'rejected',
  'withdrawn',
  'cancelled',
] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

export const EXPENSE_PAYMENT_STATES = [
  'submitted',
  'unpaid',
  'partial',
  'paid',
  'rejected',
  'withdrawn',
  'cancelled',
] as const;
export type ExpensePaymentState = (typeof EXPENSE_PAYMENT_STATES)[number];

export const EXPENSE_STATE_LABELS: Record<ExpensePaymentState, string> = {
  submitted: 'Awaiting approval',
  unpaid: 'Approved · unpaid',
  partial: 'Partially paid',
  paid: 'Paid',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
  cancelled: 'Cancelled',
};

export const EXPENSE_PAGE_SIZE = 25;
export const MAX_EXPENSE_PAGE = 200;

export const expenseNumber = (id: number) => `EXP-${String(id).padStart(5, '0')}`;

export function expenseState(
  row: { status: ExpenseStatus; amount: string; paid: string },
): ExpensePaymentState {
  if (row.status !== 'approved') return row.status;
  const paid = decimalToCents(row.paid);
  if (paid <= BigInt(0)) return 'unpaid';
  if (paid >= decimalToCents(row.amount)) return 'paid';
  return 'partial';
}

export interface ExpenseCurrencyTotals {
  currency: string;
  pendingApproval: string;
  approvedUnpaid: string;
  paid: string;
}

export interface ExpenseRow {
  id: number;
  vendorName: string;
  category: ExpenseCategory;
  description: string;
  expenseDate: string;
  currency: string;
  amount: string;
  paid: string;
  remaining: string;
  status: ExpenseStatus;
  state: ExpensePaymentState;
  reference: string | null;
  submittedByName: string | null;
  createdAt: string;
}

export interface ExpensesWorkspaceView {
  actorPermissions: string[];
  today: string;
  totals: ExpenseCurrencyTotals[];
  stateCounts: Record<ExpensePaymentState, number>;
  expenses: ExpenseRow[];
  queue: ExpenseRow[];
  filter: {
    state: ExpensePaymentState | 'all';
    category: ExpenseCategory | 'all';
    page: number;
    pageCount: number;
    matching: number;
  };
}

export interface CandidateDebitTransaction {
  id: number;
  accountCode: string;
  bookingDate: string;
  description: string;
  reference: string | null;
  currency: string;
  amount: string;
  remaining: string;
}

export interface ExpenseAllocationRecord {
  id: number;
  transactionId: number;
  accountCode: string;
  bookingDate: string;
  reference: string | null;
  description: string;
  amount: string;
  allocatedByName: string | null;
  createdAt: string;
  reversedAt: string | null;
  reversedByName: string | null;
  reverseReason: string | null;
}

export interface ExpenseDetail {
  id: number;
  vendorName: string;
  category: ExpenseCategory;
  description: string;
  expenseDate: string;
  currency: string;
  amount: string;
  paid: string;
  remaining: string;
  status: ExpenseStatus;
  state: ExpensePaymentState;
  reference: string | null;
  notes: string | null;
  submittedById: number;
  submittedByName: string | null;
  createdAt: string;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  version: number;
}

export interface ExpenseDetailView {
  actorId: number;
  actorPermissions: string[];
  expense: ExpenseDetail;
  allocations: ExpenseAllocationRecord[];
  candidates: CandidateDebitTransaction[];
}
