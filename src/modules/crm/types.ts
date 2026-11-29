// Client-safe CRM / Customer 360 DTOs and constants.

import type { PaymentState } from '@/modules/finance/receivables-types';
import type { LeadStage, OrderStatus } from '@/modules/sales/types';
import type { CustomerSupportSummary } from '@/modules/support/types';

export const CUSTOMER_STATUSES = ['active', 'inactive'] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];
export const CUSTOMER_STATUS_LABELS: Record<CustomerStatus, string> = {
  active: 'Active',
  inactive: 'Inactive',
};

export const CUSTOMER_PAGE_SIZE = 25;
export const MAX_CUSTOMER_PAGE = 200;

export const customerNumber = (id: number) => `CU-${String(id).padStart(5, '0')}`;

export interface CustomerRow {
  id: number;
  businessName: string;
  city: string | null;
  registrationNo: string | null;
  status: CustomerStatus;
  primaryContactName: string | null;
  primaryContactPhone: string | null;
  primaryContactEmail: string | null;
  leadCount: number;
  orderCount: number;
  licenseCount: number;
  updatedAt: string;
}

export interface LinkableLeadOption {
  id: number;
  businessName: string;
  contactName: string;
  stage: LeadStage;
}

export interface LinkableLicenseOption {
  id: number;
  maskedKey: string;
  type: string;
  customerName: string | null;
  machineId: string | null;
}

export interface CustomerListView {
  actorPermissions: string[];
  counts: { active: number; inactive: number };
  customers: CustomerRow[];
  convertibleLeads: LinkableLeadOption[];
  filter: {
    status: CustomerStatus | 'all';
    q: string;
    page: number;
    pageCount: number;
    matching: number;
  };
}

export interface CustomerContactRecord {
  id: number;
  name: string;
  roleTitle: string | null;
  phone: string | null;
  email: string | null;
  isPrimary: boolean;
  active: boolean;
  createdAt: string;
}

export interface CustomerLeadRecord {
  id: number;
  businessName: string;
  contactName: string;
  stage: LeadStage;
  estimatedValue: string | null;
  currency: string;
  updatedAt: string;
}

export interface CustomerOrderRecord {
  id: number;
  leadId: number;
  status: OrderStatus;
  currency: string;
  total: string;
  createdAt: string;
  invoiceId: number | null;
  invoiceState: PaymentState | null;
  invoiceVerified: string | null;
  invoiceBalance: string | null;
}

export interface CustomerLicenseRecord {
  id: number;
  maskedKey: string;
  type: string;
  isActive: boolean;
  installmentsPaid: number;
  expiresAt: string | null;
  machineId: string | null;
  deviceNickname: string | null;
  deviceLastSeenAt: string | null;
  isLocked: boolean;
}

export interface CustomerDetail {
  id: number;
  businessName: string;
  address: string | null;
  city: string | null;
  registrationNo: string | null;
  status: CustomerStatus;
  notes: string | null;
  version: number;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerDetailView {
  actorPermissions: string[];
  customer: CustomerDetail;
  contacts: CustomerContactRecord[];
  leads: CustomerLeadRecord[];
  orders: CustomerOrderRecord[];
  licenses: CustomerLicenseRecord[];
  linkableLeads: LinkableLeadOption[];
  linkableLicenses: LinkableLicenseOption[];
  support: CustomerSupportSummary | null;
}
