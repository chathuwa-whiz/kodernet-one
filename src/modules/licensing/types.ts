import type { CustomerSupportSummary } from '@/modules/support/types';

export const LICENSE_PLAN_TYPES = ['lifetime', '1year', '6month'] as const;
export type LicensePlanType = (typeof LICENSE_PLAN_TYPES)[number];

export const LICENSE_PLANS: Record<
  LicensePlanType,
  {
    label: string;
    shortLabel: string;
    totalInstallments: number;
    cycleDays: number | null;
  }
> = {
  lifetime: {
    label: 'Lifetime entitlement',
    shortLabel: 'Lifetime',
    totalInstallments: 0,
    cycleDays: null,
  },
  '1year': {
    label: '1 Year installment plan (12 months)',
    shortLabel: '1 Year (12 mo)',
    totalInstallments: 12,
    cycleDays: 30,
  },
  '6month': {
    label: '6 Month installment plan (6 months)',
    shortLabel: '6 Months (6 mo)',
    totalInstallments: 6,
    cycleDays: 30,
  },
};

export const POS_LOG_LEVELS = [
  'debug',
  'info',
  'warn',
  'error',
  'critical',
] as const;
export type PosLogLevel = (typeof POS_LOG_LEVELS)[number];

export const DEVICE_COMMAND_TYPES = [
  'lock',
  'unlock',
  'message',
  'force_sync',
  'request_logs',
  'extend_trial',
  'reset_trial',
  'deactivate_license',
] as const;
export type DeviceCommandType = (typeof DEVICE_COMMAND_TYPES)[number];

export interface CommandDefinition {
  type: DeviceCommandType;
  label: string;
  description: string;
  destructive: boolean;
  requiresReason: boolean;
}

export const COMMAND_DEFINITIONS: Record<DeviceCommandType, CommandDefinition> =
  {
    lock: {
      type: 'lock',
      label: 'Lock terminal',
      description:
        'Blocks POS transactions remotely via heartbeat & validation checks.',
      destructive: true,
      requiresReason: true,
    },
    unlock: {
      type: 'unlock',
      label: 'Unlock terminal',
      description: 'Clears the remote lock flag and sends an unlock command.',
      destructive: false,
      requiresReason: true,
    },
    message: {
      type: 'message',
      label: 'Broadcast message',
      description: 'Displays an operator alert banner on the POS terminal.',
      destructive: false,
      requiresReason: false,
    },
    force_sync: {
      type: 'force_sync',
      label: 'Request heartbeat sync',
      description:
        'Asks the terminal to immediately report fresh stats and diagnostics.',
      destructive: false,
      requiresReason: false,
    },
    request_logs: {
      type: 'request_logs',
      label: 'Collect POS logs',
      description: 'Instructs the POS agent to upload recent diagnostic logs.',
      destructive: false,
      requiresReason: false,
    },
    extend_trial: {
      type: 'extend_trial',
      label: 'Extend trial window',
      description: 'Adds trial days on an unlicensed POS terminal.',
      destructive: false,
      requiresReason: true,
    },
    reset_trial: {
      type: 'reset_trial',
      label: 'Reset local trial',
      description: 'Resets the terminal local trial start timestamp.',
      destructive: true,
      requiresReason: true,
    },
    deactivate_license: {
      type: 'deactivate_license',
      label: 'Clear device license',
      description:
        'Removes the cached activation state on the remote POS terminal.',
      destructive: true,
      requiresReason: true,
    },
  };

/** A terminal is treated as online if it has phoned in within 10 minutes. */
export const ONLINE_THRESHOLD_MS = 10 * 60 * 1000;

export type DeviceConnectionStatus = 'online' | 'offline' | 'locked';

export interface DeviceSummaryRecord {
  machineId: string;
  nickname: string | null;
  hostname: string | null;
  platform: string | null;
  osVersion: string | null;
  arch: string | null;
  cpuModel: string | null;
  totalRamGb: string | null;
  appVersion: string | null;
  ipAddress: string | null;
  isLocked: boolean;
  lockReason: string | null;
  connectionStatus: DeviceConnectionStatus;
  lastSeenAt: string;
  lastHeartbeatAt: string | null;
  trialStartedAt: string | null;
  createdAt: string;
  licenseId: number | null;
  licenseKeyMasked: string | null;
  licenseKeyLast4: string | null;
  licenseType: string | null;
  licenseCustomerName: string | null;
  licenseExpiresAt: string | null;
  licenseIsActive: boolean | null;
  salesToday: number;
  revenueToday: string;
  salesTotal: number;
  revenueTotal: string;
  productCount: number;
  customerCount: number;
  posUserCount: number;
  branchCount: number;
  diskFreeGb: string | null;
  diskTotalGb: string | null;
  ramUsedGb: string | null;
  dbSizeMb: string | null;
  uptimeSeconds: number | null;
  lastBackupAt: string | null;
  pendingCommandsCount: number;
  errorLogs24hCount: number;
}

export interface LicenseRecord {
  id: number;
  keyMasked: string;
  keyLast4: string;
  type: LicensePlanType;
  customerName: string | null;
  notes: string | null;
  machineId: string | null;
  deviceNickname: string | null;
  deviceHostname: string | null;
  isActive: boolean;
  activatedAt: string | null;
  expiresAt: string | null;
  expired: boolean;
  expiringSoon: boolean;
  installmentsPaid: number;
  totalInstallments: number;
  createdAt: string;
  createdByName: string | null;
}

export interface LogEntryRecord {
  id: number;
  machineId: string;
  deviceLabel: string | null;
  level: string;
  category: string;
  message: string;
  meta: string | null;
  posCreatedAt: string | null;
  createdAt: string;
}

export interface DeviceCommandRecord {
  id: number;
  machineId: string;
  type: string;
  payload: string | null;
  status: string;
  result: string | null;
  createdByName: string | null;
  createdAt: string;
  deliveredAt: string | null;
  ackedAt: string | null;
}

export interface DeviceUserRecord {
  id: number;
  posUserId: string;
  username: string;
  name: string | null;
  role: string | null;
  active: boolean;
  lastLoginAt: string | null;
  syncedAt: string;
}

export interface DeviceBranchRecord {
  id: number;
  posBranchId: string;
  name: string | null;
  address: string | null;
  phone: string | null;
  isDefault: boolean;
  active: boolean;
  syncedAt: string;
}

export interface DailyTelemetryPoint {
  date: string;
  salesCount: number;
  revenue: string;
}

export interface LicensingAuditRecord {
  id: number;
  actorName: string | null;
  action: string;
  target: string;
  reason: string;
  createdAt: string;
}

export interface LicensingSummaryStats {
  totalDevices: number;
  onlineDevices: number;
  lockedDevices: number;
  totalLicenses: number;
  activeLicenses: number;
  unusedLicenses: number;
  expiredLicenses: number;
  expiringSoonLicenses: number;
  pendingCommands: number;
  errorLogs24h: number;
}

export interface LicensingWorkspaceView {
  actorPermissions: string[];
  summary: LicensingSummaryStats;
  devices: DeviceSummaryRecord[];
  licenses: LicenseRecord[];
  logs: LogEntryRecord[];
  audit: LicensingAuditRecord[];
}

export interface DeviceDetailView {
  actorPermissions: string[];
  device: DeviceSummaryRecord;
  license: LicenseRecord | null;
  posUsers: DeviceUserRecord[];
  posBranches: DeviceBranchRecord[];
  dailyTelemetry: DailyTelemetryPoint[];
  commands: DeviceCommandRecord[];
  logs: LogEntryRecord[];
  audit: LicensingAuditRecord[];
  support?: CustomerSupportSummary | null;
}
