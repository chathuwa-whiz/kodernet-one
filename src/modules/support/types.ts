// Client-safe Support & Field Ops DTOs, constants, SLA helpers and state machines.

import { addCalendarDays } from '@/lib/format';

export const TICKET_STATUSES = [
  'open',
  'in_progress',
  'waiting_customer',
  'resolved',
  'closed',
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const ACTIVE_TICKET_STATUSES: readonly TicketStatus[] = [
  'open',
  'in_progress',
  'waiting_customer',
];

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  waiting_customer: 'Waiting customer',
  resolved: 'Resolved',
  closed: 'Closed',
};

export const TICKET_TRANSITIONS: Record<TicketStatus, readonly TicketStatus[]> = {
  open: ['in_progress', 'waiting_customer', 'resolved', 'closed'],
  in_progress: ['waiting_customer', 'resolved', 'closed', 'open'],
  waiting_customer: ['in_progress', 'resolved', 'closed'],
  resolved: ['closed', 'in_progress'],
  closed: ['open'],
};

export const TICKET_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const TICKET_PRIORITY_LABELS: Record<TicketPriority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
};

export const SLA_HOURS_BY_PRIORITY: Record<TicketPriority, number> = {
  urgent: 4,
  high: 12,
  normal: 24,
  low: 72,
};

export const TICKET_CATEGORIES = [
  'pos_software',
  'hardware_fault',
  'license_sync',
  'installation_setup',
  'billing_account',
  'other',
] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const TICKET_CATEGORY_LABELS: Record<TicketCategory, string> = {
  pos_software: 'POS software',
  hardware_fault: 'Hardware fault',
  license_sync: 'License & sync',
  installation_setup: 'Installation setup',
  billing_account: 'Billing & account',
  other: 'Other',
};

export const TICKET_EVENT_KINDS = [
  'created',
  'status_changed',
  'assigned',
  'priority_changed',
  'note',
  'installation_linked',
  'warranty_linked',
] as const;
export type TicketEventKind = (typeof TICKET_EVENT_KINDS)[number];

export const INSTALLATION_STATUSES = [
  'scheduled',
  'in_progress',
  'completed',
  'cancelled',
] as const;
export type InstallationStatus = (typeof INSTALLATION_STATUSES)[number];

export const INSTALLATION_STATUS_LABELS: Record<InstallationStatus, string> = {
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const INSTALLATION_TRANSITIONS: Record<InstallationStatus, readonly InstallationStatus[]> = {
  scheduled: ['in_progress', 'cancelled'],
  in_progress: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

export const WARRANTY_STATUSES = ['active', 'void'] as const;
export type WarrantyStatus = (typeof WARRANTY_STATUSES)[number];

export const WARRANTY_DERIVED_STATES = ['active', 'expiring_soon', 'expired', 'void'] as const;
export type WarrantyDerivedState = (typeof WARRANTY_DERIVED_STATES)[number];

export const WARRANTY_STATE_LABELS: Record<WarrantyDerivedState, string> = {
  active: 'Active',
  expiring_soon: 'Expiring soon',
  expired: 'Expired',
  void: 'Voided',
};

export const SUPPORT_PAGE_SIZE = 25;
export const MAX_SUPPORT_PAGE = 200;

export const ticketNumber = (id: number) => `TK-${String(id).padStart(5, '0')}`;
export const installationNumber = (id: number) => `JOB-${String(id).padStart(5, '0')}`;
export const warrantyNumber = (id: number) => `WT-${String(id).padStart(5, '0')}`;

export function deviceOptionLabel(d: {
  machineId: string;
  nickname: string | null;
  hostname: string | null;
  maskedLicenseKey: string | null;
}) {
  const title = d.nickname ?? d.hostname;
  const parts = [title ? `${title} (${d.machineId})` : d.machineId];
  if (d.maskedLicenseKey) parts.push(d.maskedLicenseKey);
  return parts.join(' · ');
}

/** Adds whole calendar months to a YYYY-MM-DD date, clamping day-of-month cleanly (e.g. Jan 31 + 1m -> Feb 28/29). */
export function computeWarrantyEndDate(startDate: string, months: number): string {
  const [y, m, d] = startDate.split('-').map(Number);
  const totalMonths = (m - 1) + months;
  const targetYear = y + Math.floor(totalMonths / 12);
  const targetMonth = totalMonths % 12;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const day = Math.min(d, lastDayOfTargetMonth);
  return new Date(Date.UTC(targetYear, targetMonth, day)).toISOString().slice(0, 10);
}

export function computeSlaDueAt(priority: TicketPriority, from: Date = new Date()): Date {
  return new Date(from.getTime() + SLA_HOURS_BY_PRIORITY[priority] * 60 * 60 * 1000);
}

export function isTicketSlaBreached(
  ticket: { status: TicketStatus; slaDueAt: string },
  now: Date = new Date(),
): boolean {
  if (!ACTIVE_TICKET_STATUSES.includes(ticket.status)) return false;
  return new Date(ticket.slaDueAt).getTime() < now.getTime();
}

export function warrantyDerivedState(
  warranty: { status: WarrantyStatus; endDate: string },
  today: string,
): WarrantyDerivedState {
  if (warranty.status === 'void') return 'void';
  if (warranty.endDate < today) return 'expired';
  if (warranty.endDate <= addCalendarDays(today, 30)) return 'expiring_soon';
  return 'active';
}

export interface SupportCustomerOption {
  id: number;
  businessName: string;
}

export interface SupportDeviceOption {
  machineId: string;
  hostname: string | null;
  nickname: string | null;
  appVersion: string | null;
  isLocked: boolean;
  lastSeenAt: string;
  customerId: number | null;
  maskedLicenseKey: string | null;
}

export interface SupportProductOption {
  id: number;
  sku: string;
  name: string;
  warrantyMonths: number | null;
}

export interface SupportOrderOption {
  id: number;
  businessName: string;
  customerId: number | null;
}

export interface SupportStaffOption {
  id: number;
  name: string;
}

export interface SupportTicketRow {
  id: number;
  customerId: number;
  customerName: string;
  machineId: string | null;
  deviceLabel: string | null;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  subject: string;
  slaDueAt: string;
  slaBreached: boolean;
  assignedToName: string | null;
  updatedAt: string;
}

export interface SupportInstallationRow {
  id: number;
  customerId: number;
  customerName: string;
  orderId: number | null;
  machineId: string | null;
  deviceLabel: string | null;
  siteAddress: string;
  contactName: string;
  scheduledDate: string;
  status: InstallationStatus;
  assignedToName: string | null;
  completedAt: string | null;
}

export interface SupportWarrantyRow {
  id: number;
  customerId: number;
  customerName: string;
  machineId: string | null;
  deviceLabel: string | null;
  productSku: string | null;
  itemName: string;
  serialNumber: string | null;
  warrantyMonths: number;
  startDate: string;
  endDate: string;
  status: WarrantyStatus;
  derivedState: WarrantyDerivedState;
  version: number;
}

export interface SupportWorkspaceView {
  actorPermissions: string[];
  today: string;
  tab: 'tickets' | 'installations' | 'warranties';
  counts: {
    openTickets: number;
    slaBreached: number;
    activeInstallations: number;
    expiringOrActiveWarranties: number;
  };
  ticketCounts: Record<TicketStatus, number>;
  installCounts: Record<InstallationStatus, number>;
  warrantyCounts: Record<WarrantyDerivedState, number>;
  tickets: SupportTicketRow[];
  installations: SupportInstallationRow[];
  warranties: SupportWarrantyRow[];
  customers: SupportCustomerOption[];
  devices: SupportDeviceOption[];
  products: SupportProductOption[];
  orders: SupportOrderOption[];
  staff: SupportStaffOption[];
  filter: {
    status: string;
    q: string;
    page: number;
    pageCount: number;
    matching: number;
  };
}

export interface CustomerSupportSummary {
  tickets: SupportTicketRow[];
  installations: SupportInstallationRow[];
  warranties: SupportWarrantyRow[];
}

export interface SupportTicketEventRecord {
  id: number;
  kind: TicketEventKind;
  fromStatus: TicketStatus | null;
  toStatus: TicketStatus | null;
  note: string;
  actorName: string | null;
  createdAt: string;
}

export interface SupportDeviceDiagnostics {
  machineId: string;
  hostname: string | null;
  nickname: string | null;
  platform: string | null;
  osVersion: string | null;
  appVersion: string | null;
  lastSeenAt: string;
  lastHeartbeatAt: string | null;
  isLocked: boolean;
  lockReason: string | null;
  maskedLicenseKey: string | null;
  licenseType: string | null;
  licenseExpiresAt: string | null;
}

export interface SupportTicketDetailView {
  actorPermissions: string[];
  today: string;
  ticket: {
    id: number;
    customerId: number;
    customerName: string;
    machineId: string | null;
    installationJobId: number | null;
    warrantyId: number | null;
    category: TicketCategory;
    priority: TicketPriority;
    status: TicketStatus;
    subject: string;
    description: string;
    slaDueAt: string;
    slaBreached: boolean;
    assignedToId: number | null;
    assignedToName: string | null;
    resolutionNote: string | null;
    resolvedAt: string | null;
    closedAt: string | null;
    createdByName: string | null;
    createdAt: string;
    updatedAt: string;
    version: number;
  };
  device: SupportDeviceDiagnostics | null;
  events: SupportTicketEventRecord[];
  staff: SupportStaffOption[];
  devices: SupportDeviceOption[];
  customerJobs: { id: number; siteAddress: string; status: InstallationStatus }[];
  customerWarranties: { id: number; itemName: string; derivedState: WarrantyDerivedState }[];
}

export interface SupportInstallationDetailView {
  actorPermissions: string[];
  today: string;
  job: {
    id: number;
    customerId: number;
    customerName: string;
    orderId: number | null;
    machineId: string | null;
    siteAddress: string;
    contactName: string;
    contactPhone: string | null;
    scheduledDate: string;
    status: InstallationStatus;
    assignedToId: number | null;
    assignedToName: string | null;
    startedAt: string | null;
    completedAt: string | null;
    completedByName: string | null;
    handoverNote: string | null;
    cancelledAt: string | null;
    cancelledByName: string | null;
    cancelReason: string | null;
    notes: string | null;
    createdByName: string | null;
    createdAt: string;
    updatedAt: string;
    version: number;
  };
  device: SupportDeviceDiagnostics | null;
  tickets: SupportTicketRow[];
  staff: SupportStaffOption[];
  devices: SupportDeviceOption[];
}
