import 'server-only';
import { InputError } from '@/modules/identity/policy';
import { audit, authorize, type Tx } from '@/modules/identity/store';
import { db } from '@/prisma/db';
import { deviceSupportSummary } from '@/modules/support/service';
import {
  addDaysUtc,
  clampPositiveInt,
  cleanText,
  isLicenseExpired,
  normalizePlanTypeOrFallback,
  parseLicensePlanType,
  requiredText,
  sanitizeJsonValue,
  stringifyJsonCompact,
  type PlainJsonValue,
} from './helpers';
import { generateLicenseKey, maskLicenseKey } from './keygen';
import {
  COMMAND_DEFINITIONS,
  DEVICE_COMMAND_TYPES,
  LICENSE_PLANS,
  ONLINE_THRESHOLD_MS,
  type DailyTelemetryPoint,
  type DeviceBranchRecord,
  type DeviceCommandRecord,
  type DeviceCommandType,
  type DeviceDetailView,
  type DeviceSummaryRecord,
  type DeviceUserRecord,
  type LicensingAuditRecord,
  type LicensingWorkspaceView,
  type LicenseRecord,
  type LogEntryRecord,
} from './types';

function computeConnectionStatus(
  isLocked: boolean,
  lastSeenAt: Date,
  now: Date,
): DeviceSummaryRecord['connectionStatus'] {
  if (isLocked) return 'locked';
  return now.getTime() - lastSeenAt.getTime() <= ONLINE_THRESHOLD_MS
    ? 'online'
    : 'offline';
}

function isExpiringSoon(expiresAt: Date | null, type: string, now: Date): boolean {
  if (type === 'lifetime' || !expiresAt) return false;
  const diff = expiresAt.getTime() - now.getTime();
  return diff >= 0 && diff <= 7 * 24 * 60 * 60 * 1000;
}

function parseCommandType(value: unknown): DeviceCommandType {
  if (typeof value !== 'string') {
    throw new InputError('Command type is required.');
  }
  const normalized = value.trim();
  if ((DEVICE_COMMAND_TYPES as readonly string[]).includes(normalized)) {
    return normalized as DeviceCommandType;
  }
  throw new InputError(`Unsupported command type "${value}".`);
}

function sanitizeCommandPayload(
  type: DeviceCommandType,
  rawPayload: Record<string, unknown>,
  reason: string | null,
): Record<string, PlainJsonValue> {
  if (type === 'lock') {
    const lockReason =
      cleanText(rawPayload.reason, 400) ??
      reason ??
      'Remote lock enforced by Kodernet Support.';
    return { reason: lockReason };
  }
  if (type === 'unlock') {
    return {};
  }
  if (type === 'message') {
    const body = requiredText(rawPayload.body, 'message body', 2000);
    const title = cleanText(rawPayload.title, 120) ?? 'Notice from Kodernet';
    const rawSeverity = cleanText(rawPayload.severity, 20) ?? 'info';
    const severity =
      rawSeverity === 'warning' || rawSeverity === 'critical'
        ? rawSeverity
        : 'info';
    return { title, body, severity };
  }
  if (type === 'extend_trial') {
    const days = clampPositiveInt(rawPayload.days, 1, 365, 'Trial extension days');
    return { days };
  }
  return {};
}

async function queryDeviceRows(tx: Pick<Tx, 'query' | 'raw'>, machineIdFilter?: string) {
  const hasFilter = Boolean(machineIdFilter);
  const filterId = machineIdFilter ?? '';
  return tx.query(
    tx.raw.sql`
      SELECT
        i."machineId",
        i.nickname,
        i.hostname,
        i.platform,
        i."osVersion",
        i.arch,
        i."cpuModel",
        i."totalRamGb"::text AS "totalRamGb",
        i."appVersion",
        i."ipAddress",
        i."isLocked",
        i."lockReason",
        i."lastSeenAt",
        i."lastHeartbeatAt",
        i."trialStartedAt",
        i."createdAt",
        l.id AS "licenseId",
        l.key AS "licenseKeyRaw",
        l.type AS "licenseType",
        l."customerName" AS "licenseCustomerName",
        l."expiresAt" AS "licenseExpiresAt",
        l."isActive" AS "licenseIsActive",
        COALESCE(s."salesToday", 0)::int AS "salesToday",
        COALESCE(s."revenueToday", 0)::text AS "revenueToday",
        COALESCE(s."salesTotal", 0)::int AS "salesTotal",
        COALESCE(s."revenueTotal", 0)::text AS "revenueTotal",
        COALESCE(s."productCount", 0)::int AS "productCount",
        COALESCE(s."customerCount", 0)::int AS "customerCount",
        COALESCE(s."posUserCount", 0)::int AS "posUserCount",
        COALESCE(s."branchCount", 0)::int AS "branchCount",
        s."diskFreeGb"::text AS "diskFreeGb",
        s."diskTotalGb"::text AS "diskTotalGb",
        s."ramUsedGb"::text AS "ramUsedGb",
        s."dbSizeMb"::text AS "dbSizeMb",
        s."uptimeSeconds"::float8 AS "uptimeSeconds",
        s."lastBackupAt",
        COALESCE(pc.cnt, 0)::int AS "pendingCommandsCount",
        COALESCE(el.cnt, 0)::int AS "errorLogs24hCount"
      FROM "PosInstallation" i
      LEFT JOIN LATERAL (
        SELECT id, key, type, "customerName", "expiresAt", "isActive"
        FROM "PosLicense"
        WHERE "machineId" = i."machineId" OR key = i."licenseKey"
        ORDER BY ("machineId" = i."machineId") DESC, id DESC
        LIMIT 1
      ) l ON true
      LEFT JOIN "PosInstallationStats" s ON s."machineId" = i."machineId"
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS cnt
        FROM "PosDeviceCommand"
        WHERE "machineId" = i."machineId" AND status IN ('pending', 'delivered')
      ) pc ON true
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS cnt
        FROM "PosRemoteLog"
        WHERE "machineId" = i."machineId"
          AND level IN ('error', 'critical')
          AND "createdAt" >= now() - interval '24 hours'
      ) el ON true
      WHERE (NOT ${hasFilter}::boolean OR i."machineId" = ${filterId})
      ORDER BY i."lastSeenAt" DESC, i.id DESC
      LIMIT 200
    `
      .returnsRow({
        machineId: 'pg/text@1',
        nickname: 'pg/text@1',
        hostname: 'pg/text@1',
        platform: 'pg/text@1',
        osVersion: 'pg/text@1',
        arch: 'pg/text@1',
        cpuModel: 'pg/text@1',
        totalRamGb: 'pg/text@1',
        appVersion: 'pg/text@1',
        ipAddress: 'pg/text@1',
        isLocked: 'pg/bool@1',
        lockReason: 'pg/text@1',
        lastSeenAt: 'pg/timestamptz-date@1',
        lastHeartbeatAt: 'pg/timestamptz-date@1',
        trialStartedAt: 'pg/timestamptz-date@1',
        createdAt: 'pg/timestamptz-date@1',
        licenseId: 'pg/int4@1',
        licenseKeyRaw: 'pg/text@1',
        licenseType: 'pg/text@1',
        licenseCustomerName: 'pg/text@1',
        licenseExpiresAt: 'pg/timestamptz-date@1',
        licenseIsActive: 'pg/bool@1',
        salesToday: 'pg/int4@1',
        revenueToday: 'pg/text@1',
        salesTotal: 'pg/int4@1',
        revenueTotal: 'pg/text@1',
        productCount: 'pg/int4@1',
        customerCount: 'pg/int4@1',
        posUserCount: 'pg/int4@1',
        branchCount: 'pg/int4@1',
        diskFreeGb: 'pg/text@1',
        diskTotalGb: 'pg/text@1',
        ramUsedGb: 'pg/text@1',
        dbSizeMb: 'pg/text@1',
        uptimeSeconds: 'pg/float8@1',
        lastBackupAt: 'pg/timestamptz-date@1',
        pendingCommandsCount: 'pg/int4@1',
        errorLogs24hCount: 'pg/int4@1',
      })
      .build(),
  );
}

type DeviceRow = Awaited<ReturnType<typeof queryDeviceRows>>[number];

function mapDeviceRow(row: DeviceRow, now: Date): DeviceSummaryRecord {
  const masked = row.licenseKeyRaw ? maskLicenseKey(row.licenseKeyRaw) : null;
  return {
    machineId: row.machineId,
    nickname: row.nickname,
    hostname: row.hostname,
    platform: row.platform,
    osVersion: row.osVersion,
    arch: row.arch,
    cpuModel: row.cpuModel,
    totalRamGb: row.totalRamGb,
    appVersion: row.appVersion,
    ipAddress: row.ipAddress,
    isLocked: row.isLocked,
    lockReason: row.lockReason,
    connectionStatus: computeConnectionStatus(row.isLocked, row.lastSeenAt, now),
    lastSeenAt: row.lastSeenAt.toISOString(),
    lastHeartbeatAt: row.lastHeartbeatAt ? row.lastHeartbeatAt.toISOString() : null,
    trialStartedAt: row.trialStartedAt ? row.trialStartedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    licenseId: row.licenseId,
    licenseKeyMasked: masked?.masked ?? null,
    licenseKeyLast4: masked?.last4 ?? null,
    licenseType: row.licenseType,
    licenseCustomerName: row.licenseCustomerName,
    licenseExpiresAt: row.licenseExpiresAt
      ? row.licenseExpiresAt.toISOString()
      : null,
    licenseIsActive: row.licenseIsActive,
    salesToday: row.salesToday,
    revenueToday: row.revenueToday,
    salesTotal: row.salesTotal,
    revenueTotal: row.revenueTotal,
    productCount: row.productCount,
    customerCount: row.customerCount,
    posUserCount: row.posUserCount,
    branchCount: row.branchCount,
    diskFreeGb: row.diskFreeGb,
    diskTotalGb: row.diskTotalGb,
    ramUsedGb: row.ramUsedGb,
    dbSizeMb: row.dbSizeMb,
    uptimeSeconds:
      row.uptimeSeconds !== null ? Math.floor(row.uptimeSeconds) : null,
    lastBackupAt: row.lastBackupAt ? row.lastBackupAt.toISOString() : null,
    pendingCommandsCount: row.pendingCommandsCount,
    errorLogs24hCount: row.errorLogs24hCount,
  };
}

function mapLicenseRow(
  row: {
    id: number;
    key: string;
    type: string;
    customerName: string | null;
    notes: string | null;
    machineId: string | null;
    deviceNickname: string | null;
    deviceHostname: string | null;
    isActive: boolean;
    activatedAt: Date | null;
    expiresAt: Date | null;
    installmentsPaid: number;
    createdAt: Date;
    createdByName: string | null;
  },
  now: Date,
): LicenseRecord {
  const planType = normalizePlanTypeOrFallback(row.type);
  const { masked, last4 } = maskLicenseKey(row.key);
  return {
    id: row.id,
    keyMasked: masked,
    keyLast4: last4,
    type: planType,
    customerName: row.customerName,
    notes: row.notes,
    machineId: row.machineId,
    deviceNickname: row.deviceNickname,
    deviceHostname: row.deviceHostname,
    isActive: row.isActive,
    activatedAt: row.activatedAt ? row.activatedAt.toISOString() : null,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    expired: isLicenseExpired(row, now),
    expiringSoon: isExpiringSoon(row.expiresAt, planType, now),
    installmentsPaid: row.installmentsPaid,
    totalInstallments: LICENSE_PLANS[planType].totalInstallments,
    createdAt: row.createdAt.toISOString(),
    createdByName: row.createdByName,
  };
}

export async function getLicensingWorkspace(
  token: string | undefined,
): Promise<LicensingWorkspaceView> {
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'licensing.read');
    const now = new Date();

    const [summaryRow] = await tx.query(
      tx.raw.sql`
        SELECT
          (SELECT COUNT(*)::int FROM "PosInstallation") AS "totalDevices",
          (SELECT COUNT(*)::int FROM "PosInstallation" WHERE NOT "isLocked" AND "lastSeenAt" >= now() - interval '10 minutes') AS "onlineDevices",
          (SELECT COUNT(*)::int FROM "PosInstallation" WHERE "isLocked") AS "lockedDevices",
          (SELECT COUNT(*)::int FROM "PosLicense") AS "totalLicenses",
          (SELECT COUNT(*)::int FROM "PosLicense" WHERE "isActive" AND "machineId" IS NOT NULL AND (type = 'lifetime' OR "expiresAt" IS NULL OR "expiresAt" >= now())) AS "activeLicenses",
          (SELECT COUNT(*)::int FROM "PosLicense" WHERE "isActive" AND "machineId" IS NULL) AS "unusedLicenses",
          (SELECT COUNT(*)::int FROM "PosLicense" WHERE "isActive" AND type <> 'lifetime' AND "expiresAt" IS NOT NULL AND "expiresAt" < now()) AS "expiredLicenses",
          (SELECT COUNT(*)::int FROM "PosLicense" WHERE "isActive" AND type <> 'lifetime' AND "expiresAt" IS NOT NULL AND "expiresAt" >= now() AND "expiresAt" <= now() + interval '7 days') AS "expiringSoonLicenses",
          (SELECT COUNT(*)::int FROM "PosDeviceCommand" WHERE status IN ('pending', 'delivered')) AS "pendingCommands",
          (SELECT COUNT(*)::int FROM "PosRemoteLog" WHERE level IN ('error', 'critical') AND "createdAt" >= now() - interval '24 hours') AS "errorLogs24h"
      `
        .returnsRow({
          totalDevices: 'pg/int4@1',
          onlineDevices: 'pg/int4@1',
          lockedDevices: 'pg/int4@1',
          totalLicenses: 'pg/int4@1',
          activeLicenses: 'pg/int4@1',
          unusedLicenses: 'pg/int4@1',
          expiredLicenses: 'pg/int4@1',
          expiringSoonLicenses: 'pg/int4@1',
          pendingCommands: 'pg/int4@1',
          errorLogs24h: 'pg/int4@1',
        })
        .build(),
    );

    const deviceRows = await queryDeviceRows(tx);
    const devices = deviceRows.map((row) => mapDeviceRow(row, now));

    const licenseRows = await tx.query(
      tx.raw.sql`
        SELECT
          l.id,
          l.key,
          l.type,
          l."customerName",
          l.notes,
          l."machineId",
          i.nickname AS "deviceNickname",
          i.hostname AS "deviceHostname",
          l."isActive",
          l."activatedAt",
          l."expiresAt",
          l."installmentsPaid",
          l."createdAt",
          COALESCE(u.name, u.email) AS "createdByName"
        FROM "PosLicense" l
        LEFT JOIN "PosInstallation" i ON i."machineId" = l."machineId"
        LEFT JOIN "User" u ON u.id = l."createdById"
        ORDER BY l."createdAt" DESC, l.id DESC
        LIMIT 250
      `
        .returnsRow({
          id: 'pg/int4@1',
          key: 'pg/text@1',
          type: 'pg/text@1',
          customerName: 'pg/text@1',
          notes: 'pg/text@1',
          machineId: 'pg/text@1',
          deviceNickname: 'pg/text@1',
          deviceHostname: 'pg/text@1',
          isActive: 'pg/bool@1',
          activatedAt: 'pg/timestamptz-date@1',
          expiresAt: 'pg/timestamptz-date@1',
          installmentsPaid: 'pg/int4@1',
          createdAt: 'pg/timestamptz-date@1',
          createdByName: 'pg/text@1',
        })
        .build(),
    );
    const licenses = licenseRows.map((row) => mapLicenseRow(row, now));

    const logRows = await tx.query(
      tx.raw.sql`
        SELECT
          rl.id,
          rl."machineId",
          COALESCE(i.nickname, i.hostname, rl."machineId") AS "deviceLabel",
          rl.level,
          rl.category,
          rl.message,
          rl.meta,
          rl."posCreatedAt",
          rl."createdAt"
        FROM "PosRemoteLog" rl
        LEFT JOIN "PosInstallation" i ON i."machineId" = rl."machineId"
        ORDER BY rl."createdAt" DESC, rl.id DESC
        LIMIT 150
      `
        .returnsRow({
          id: 'pg/int4@1',
          machineId: 'pg/text@1',
          deviceLabel: 'pg/text@1',
          level: 'pg/text@1',
          category: 'pg/text@1',
          message: 'pg/text@1',
          meta: 'pg/jsonb@1',
          posCreatedAt: 'pg/timestamptz-date@1',
          createdAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );
    const logs: LogEntryRecord[] = logRows.map((l) => ({
      id: l.id,
      machineId: l.machineId,
      deviceLabel: l.deviceLabel,
      level: l.level,
      category: l.category,
      message: l.message,
      meta: stringifyJsonCompact(l.meta, 1000),
      posCreatedAt: l.posCreatedAt ? l.posCreatedAt.toISOString() : null,
      createdAt: l.createdAt.toISOString(),
    }));

    const auditRows = await tx.query(
      tx.raw.sql`
        SELECT
          a.id,
          COALESCE(u.name, u.email) AS "actorName",
          a.action,
          a.target,
          a.reason,
          a."createdAt"
        FROM "AuditLog" a
        LEFT JOIN "User" u ON u.id = a."actorId"
        WHERE a.action LIKE 'license.%' OR a.action LIKE 'device.%'
        ORDER BY a."createdAt" DESC, a.id DESC
        LIMIT 40
      `
        .returnsRow({
          id: 'pg/int4@1',
          actorName: 'pg/text@1',
          action: 'pg/text@1',
          target: 'pg/text@1',
          reason: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );
    const auditLogs: LicensingAuditRecord[] = auditRows.map((a) => ({
      id: a.id,
      actorName: a.actorName,
      action: a.action,
      target: a.target,
      reason: a.reason,
      createdAt: a.createdAt.toISOString(),
    }));

    return {
      actorPermissions: actor.permissions,
      summary: summaryRow ?? {
        totalDevices: 0,
        onlineDevices: 0,
        lockedDevices: 0,
        totalLicenses: 0,
        activeLicenses: 0,
        unusedLicenses: 0,
        expiredLicenses: 0,
        expiringSoonLicenses: 0,
        pendingCommands: 0,
        errorLogs24h: 0,
      },
      devices,
      licenses,
      logs,
      audit: auditLogs,
    };
  });
}

export async function getDeviceDetail(
  token: string | undefined,
  machineId: string,
): Promise<DeviceDetailView | null> {
  const cleanId = cleanText(machineId, 200);
  if (!cleanId) return null;

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'licensing.read');
    const canSupport = actor.permissions.includes('support.read');
    const now = new Date();

    const rows = await queryDeviceRows(tx, cleanId);
    if (rows.length === 0) return null;
    const device = mapDeviceRow(rows[0], now);

    const licenseRows = await tx.query(
      tx.raw.sql`
        SELECT
          l.id,
          l.key,
          l.type,
          l."customerName",
          l.notes,
          l."machineId",
          i.nickname AS "deviceNickname",
          i.hostname AS "deviceHostname",
          l."isActive",
          l."activatedAt",
          l."expiresAt",
          l."installmentsPaid",
          l."createdAt",
          COALESCE(u.name, u.email) AS "createdByName"
        FROM "PosLicense" l
        LEFT JOIN "PosInstallation" i ON i."machineId" = l."machineId"
        LEFT JOIN "User" u ON u.id = l."createdById"
        WHERE l."machineId" = ${cleanId} OR l.key = NULLIF(${rows[0].licenseKeyRaw ?? ''}, '')
        ORDER BY (l."machineId" = ${cleanId}) DESC, l.id DESC
        LIMIT 1
      `
        .returnsRow({
          id: 'pg/int4@1',
          key: 'pg/text@1',
          type: 'pg/text@1',
          customerName: 'pg/text@1',
          notes: 'pg/text@1',
          machineId: 'pg/text@1',
          deviceNickname: 'pg/text@1',
          deviceHostname: 'pg/text@1',
          isActive: 'pg/bool@1',
          activatedAt: 'pg/timestamptz-date@1',
          expiresAt: 'pg/timestamptz-date@1',
          installmentsPaid: 'pg/int4@1',
          createdAt: 'pg/timestamptz-date@1',
          createdByName: 'pg/text@1',
        })
        .build(),
    );
    const license = licenseRows[0] ? mapLicenseRow(licenseRows[0], now) : null;

    const usersRaw = await tx.orm.public.PosDeviceUser.where({
      machineId: cleanId,
    })
      .orderBy((u) => u.username.asc())
      .all()
      .toArray();
    const posUsers: DeviceUserRecord[] = usersRaw.map((u) => ({
      id: u.id,
      posUserId: u.posUserId,
      username: u.username ?? u.posUserId,
      name: u.name,
      role: u.role,
      active: u.active,
      lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
      syncedAt: u.syncedAt.toISOString(),
    }));

    const branchesRaw = await tx.orm.public.PosDeviceBranch.where({
      machineId: cleanId,
    })
      .orderBy([(b) => b.name.asc(), (b) => b.id.asc()])
      .all()
      .toArray();
    const posBranches: DeviceBranchRecord[] = branchesRaw
      .map((b) => ({
        id: b.id,
        posBranchId: b.posBranchId,
        name: b.name,
        address: b.address,
        phone: b.phone,
        isDefault: b.isDefault,
        active: b.active,
        syncedAt: b.syncedAt.toISOString(),
      }))
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));

    const dailyRaw = await tx.orm.public.PosDailyStat.where({
      machineId: cleanId,
    })
      .orderBy((d) => d.date.desc())
      .limit(30)
      .all()
      .toArray();
    const dailyTelemetry: DailyTelemetryPoint[] = dailyRaw
      .reverse()
      .map((d) => ({
        date: d.date,
        salesCount: d.salesCount,
        revenue: d.revenue,
      }));

    const cmdRows = await tx.query(
      tx.raw.sql`
        SELECT
          c.id,
          c."machineId",
          c.type,
          c.payload,
          c.status,
          c.result,
          COALESCE(u.name, u.email) AS "createdByName",
          c."createdAt",
          c."deliveredAt",
          c."ackedAt"
        FROM "PosDeviceCommand" c
        LEFT JOIN "User" u ON u.id = c."createdById"
        WHERE c."machineId" = ${cleanId}
        ORDER BY c.id DESC
        LIMIT 50
      `
        .returnsRow({
          id: 'pg/int4@1',
          machineId: 'pg/text@1',
          type: 'pg/text@1',
          payload: 'pg/jsonb@1',
          status: 'pg/text@1',
          result: 'pg/text@1',
          createdByName: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
          deliveredAt: 'pg/timestamptz-date@1',
          ackedAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );
    const commands: DeviceCommandRecord[] = cmdRows.map((c) => ({
      id: c.id,
      machineId: c.machineId,
      type: c.type,
      payload: stringifyJsonCompact(c.payload, 800),
      status: c.status,
      result: c.result,
      createdByName: c.createdByName,
      createdAt: c.createdAt.toISOString(),
      deliveredAt: c.deliveredAt ? c.deliveredAt.toISOString() : null,
      ackedAt: c.ackedAt ? c.ackedAt.toISOString() : null,
    }));

    const logRows = await tx.orm.public.PosRemoteLog.where({
      machineId: cleanId,
    })
      .orderBy([(l) => l.createdAt.desc(), (l) => l.id.desc()])
      .limit(100)
      .all()
      .toArray();
    const logs: LogEntryRecord[] = logRows.map((l) => ({
      id: l.id,
      machineId: l.machineId,
      deviceLabel: device.nickname ?? device.hostname ?? device.machineId,
      level: l.level,
      category: l.category ?? 'app',
      message: l.message,
      meta: stringifyJsonCompact(l.meta, 1000),
      posCreatedAt: l.posCreatedAt ? l.posCreatedAt.toISOString() : null,
      createdAt: l.createdAt.toISOString(),
    }));

    const machinePattern = `%machine:${cleanId}%`;
    const licenseTarget = license ? `license:${license.id}` : '__none__';
    const licensePrefix = license ? `license:${license.id}/%` : '__none__';
    const auditRows = await tx.query(
      tx.raw.sql`
        SELECT
          a.id,
          COALESCE(u.name, u.email) AS "actorName",
          a.action,
          a.target,
          a.reason,
          a."createdAt"
        FROM "AuditLog" a
        LEFT JOIN "User" u ON u.id = a."actorId"
        WHERE (a.action LIKE 'license.%' OR a.action LIKE 'device.%')
          AND (
            a.target LIKE ${machinePattern}
            OR a.target = ${licenseTarget}
            OR a.target LIKE ${licensePrefix}
          )
        ORDER BY a."createdAt" DESC, a.id DESC
        LIMIT 30
      `
        .returnsRow({
          id: 'pg/int4@1',
          actorName: 'pg/text@1',
          action: 'pg/text@1',
          target: 'pg/text@1',
          reason: 'pg/text@1',
          createdAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );
    const auditLogs: LicensingAuditRecord[] = auditRows.map((a) => ({
      id: a.id,
      actorName: a.actorName,
      action: a.action,
      target: a.target,
      reason: a.reason,
      createdAt: a.createdAt.toISOString(),
    }));

    return {
      actorPermissions: actor.permissions,
      device,
      license,
      posUsers,
      posBranches,
      dailyTelemetry,
      commands,
      logs,
      audit: auditLogs,
      support: canSupport ? await deviceSupportSummary(tx, cleanId) : null,
    };
  });
}

export async function generateLicenses(
  token: string | undefined,
  input: {
    type: unknown;
    count: unknown;
    customerName?: unknown;
    notes?: unknown;
  },
): Promise<{ keys: { id: number; key: string; type: string; customerName: string | null }[] }> {
  const planType = parseLicensePlanType(input.type);
  const count = clampPositiveInt(input.count ?? 1, 1, 50, 'Key count');
  const customerName = cleanText(input.customerName, 160);
  const notes = cleanText(input.notes, 500);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'licensing.manage');
    const created: { id: number; key: string; type: string; customerName: string | null }[] = [];

    for (let i = 0; i < count; i += 1) {
      let generatedKey = '';
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const candidate = generateLicenseKey();
        const exists = await tx.orm.public.PosLicense.select('id')
          .where({ key: candidate })
          .first();
        if (!exists) {
          generatedKey = candidate;
          break;
        }
      }
      if (!generatedKey) {
        throw new Error('Could not generate a unique license key.');
      }

      const row = await tx.orm.public.PosLicense.create({
        key: generatedKey,
        type: planType,
        customerName,
        notes,
        createdById: actor.id,
      });

      created.push({
        id: row.id,
        key: row.key,
        type: row.type,
        customerName: row.customerName,
      });
    }

    await audit(
      tx,
      actor.id,
      'license.batch_generated',
      `license_ids:${created.map((c) => c.id).join(',')}`.slice(0, 120),
      `Generated ${count} ${planType} key(s)${customerName ? ` for ${customerName}` : ''}`,
    );

    return { keys: created };
  });
}

export async function revealLicenseKey(
  token: string | undefined,
  licenseId: unknown,
): Promise<{ id: number; key: string }> {
  const id = clampPositiveInt(licenseId, 1, 2_147_483_647, 'License ID');
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'licensing.manage');
    const row = await tx.orm.public.PosLicense.select('id', 'key')
      .where({ id })
      .first();
    if (!row) throw new InputError('License key not found.');

    await audit(
      tx,
      actor.id,
      'license.key_revealed',
      `license:${row.id}`,
      'Staff revealed full activation key for customer support',
    );

    return { id: row.id, key: row.key };
  });
}

export async function extendLicenseInstallment(
  token: string | undefined,
  input: {
    licenseId: unknown;
    count?: unknown;
    expectedInstallmentsPaid?: unknown;
    reason: unknown;
  },
): Promise<{
  id: number;
  type: string;
  installmentsPaid: number;
  expiresAt: string | null;
  upgradedToLifetime: boolean;
}> {
  const id = clampPositiveInt(input.licenseId, 1, 2_147_483_647, 'License ID');
  const count = clampPositiveInt(input.count ?? 1, 1, 12, 'Installment cycles');
  const reason = requiredText(input.reason, 'entitlement extension reason', 400);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'licensing.manage');
    const [license] = await tx.query(
      tx.raw.sql`
        SELECT id, type, "isActive", "expiresAt", "installmentsPaid", "machineId"
        FROM "PosLicense"
        WHERE id = ${id}
        FOR UPDATE
      `
        .returnsRow({
          id: 'pg/int4@1',
          type: 'pg/text@1',
          isActive: 'pg/bool@1',
          expiresAt: 'pg/timestamptz-date@1',
          installmentsPaid: 'pg/int4@1',
          machineId: 'pg/text@1',
        })
        .build(),
    );

    if (!license) throw new InputError('License not found.');
    if (!license.isActive) {
      throw new InputError('Deactivated licenses cannot be extended.');
    }
    if (license.type === 'lifetime') {
      throw new InputError('Lifetime licenses do not use installment cycles.');
    }

    if (
      input.expectedInstallmentsPaid !== undefined &&
      input.expectedInstallmentsPaid !== '' &&
      Number(input.expectedInstallmentsPaid) !== license.installmentsPaid
    ) {
      throw new InputError(
        'License installment count changed concurrently. Reload and try again.',
      );
    }

    const planType = normalizePlanTypeOrFallback(license.type);
    const plan = LICENSE_PLANS[planType];
    const now = new Date();
    const nextPaid = license.installmentsPaid + count;
    const upgradedToLifetime =
      plan.totalInstallments > 0 && nextPaid >= plan.totalInstallments;

    const nextType = upgradedToLifetime ? 'lifetime' : planType;
    const nextExpiresAt = upgradedToLifetime
      ? null
      : addDaysUtc(
          license.expiresAt && license.expiresAt.getTime() > now.getTime()
            ? license.expiresAt
            : now,
          (plan.cycleDays ?? 30) * count,
        );

    await tx.orm.public.PosLicense.where({ id }).updateAndCount({
      type: nextType,
      installmentsPaid: nextPaid,
      expiresAt: nextExpiresAt,
    });

    await audit(
      tx,
      actor.id,
      'license.installment_extended',
      license.machineId
        ? `license:${id}/machine:${license.machineId}`
        : `license:${id}`,
      `Entitlement +${count} cycle(s) (${license.installmentsPaid} -> ${nextPaid}${
        upgradedToLifetime ? ', converted to lifetime' : ''
      }; non-ledger entitlement update): ${reason}`.slice(0, 400),
    );

    return {
      id,
      type: nextType,
      installmentsPaid: nextPaid,
      expiresAt: nextExpiresAt ? nextExpiresAt.toISOString() : null,
      upgradedToLifetime,
    };
  });
}

export async function updateLicenseDetails(
  token: string | undefined,
  input: {
    licenseId: unknown;
    customerName?: unknown;
    notes?: unknown;
  },
) {
  const id = clampPositiveInt(input.licenseId, 1, 2_147_483_647, 'License ID');
  const customerName = cleanText(input.customerName, 160);
  const notes = cleanText(input.notes, 500);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'licensing.manage');
    const existing = await tx.orm.public.PosLicense.select('id', 'machineId')
      .where({ id })
      .first();
    if (!existing) throw new InputError('License not found.');

    await tx.orm.public.PosLicense.where({ id }).updateAndCount({
      customerName,
      notes,
    });

    await audit(
      tx,
      actor.id,
      'license.updated',
      existing.machineId ? `license:${id}/machine:${existing.machineId}` : `license:${id}`,
      `Updated license metadata${customerName ? ` for ${customerName}` : ''}`,
    );
  });
}

export async function setLicenseActive(
  token: string | undefined,
  input: { licenseId: unknown; isActive: boolean; reason: unknown },
) {
  const id = clampPositiveInt(input.licenseId, 1, 2_147_483_647, 'License ID');
  const reason = requiredText(input.reason, 'status change reason', 400);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'licensing.manage');
    const existing = await tx.orm.public.PosLicense.select(
      'id',
      'isActive',
      'machineId',
    )
      .where({ id })
      .first();
    if (!existing) throw new InputError('License not found.');

    await tx.orm.public.PosLicense.where({ id }).updateAndCount({
      isActive: input.isActive,
    });

    await audit(
      tx,
      actor.id,
      input.isActive ? 'license.reactivated' : 'license.deactivated',
      existing.machineId ? `license:${id}/machine:${existing.machineId}` : `license:${id}`,
      reason,
    );
  });
}

export async function unbindLicense(
  token: string | undefined,
  input: { licenseId: unknown; reason: unknown },
) {
  const id = clampPositiveInt(input.licenseId, 1, 2_147_483_647, 'License ID');
  const reason = requiredText(input.reason, 'unbind reason', 400);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'licensing.manage');
    const [license] = await tx.query(
      tx.raw.sql`
        SELECT id, key, "machineId"
        FROM "PosLicense"
        WHERE id = ${id}
        FOR UPDATE
      `
        .returnsRow({
          id: 'pg/int4@1',
          key: 'pg/text@1',
          machineId: 'pg/text@1',
        })
        .build(),
    );

    if (!license) throw new InputError('License not found.');
    if (!license.machineId) {
      throw new InputError('License is not currently bound to any device.');
    }

    const oldMachineId = license.machineId;
    await tx.orm.public.PosLicense.where({ id }).updateAndCount({
      machineId: null,
    });
    await tx.orm.public.PosInstallation.where({
      machineId: oldMachineId,
      licenseKey: license.key,
    }).updateAndCount({ licenseKey: null });

    await audit(
      tx,
      actor.id,
      'license.unbound',
      `license:${id}/machine:${oldMachineId}`,
      reason,
    );
  });
}

export async function deleteUnusedLicense(
  token: string | undefined,
  input: { licenseId: unknown; reason: unknown },
) {
  const id = clampPositiveInt(input.licenseId, 1, 2_147_483_647, 'License ID');
  const reason = requiredText(input.reason, 'deletion reason', 400);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'licensing.manage');
    const [license] = await tx.query(
      tx.raw.sql`
        SELECT id, "machineId", "activatedAt"
        FROM "PosLicense"
        WHERE id = ${id}
        FOR UPDATE
      `
        .returnsRow({
          id: 'pg/int4@1',
          machineId: 'pg/text@1',
          activatedAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );

    if (!license) throw new InputError('License not found.');
    if (license.machineId !== null || license.activatedAt !== null) {
      throw new InputError(
        'Activated licenses cannot be deleted. Deactivate or unbind instead.',
      );
    }

    await tx.orm.public.PosLicense.where({ id }).deleteAndCount();
    await audit(tx, actor.id, 'license.deleted', `license:${id}`, reason);
  });
}

export async function renameDevice(
  token: string | undefined,
  input: { machineId: unknown; nickname: unknown },
) {
  const machineId = requiredText(input.machineId, 'machine ID', 200);
  const nickname = cleanText(input.nickname, 120);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'licensing.manage');
    const existing = await tx.orm.public.PosInstallation.select('id')
      .where({ machineId })
      .first();
    if (!existing) throw new InputError('Device not found.');

    await tx.orm.public.PosInstallation.where({ machineId }).updateAndCount({
      nickname,
    });

    await audit(
      tx,
      actor.id,
      'device.renamed',
      `machine:${machineId}`,
      nickname ? `Renamed device to "${nickname}"` : 'Cleared device nickname',
    );
  });
}

export async function dispatchDeviceCommands(
  token: string | undefined,
  input: {
    machineIds: string[];
    type: unknown;
    payload?: Record<string, unknown>;
    reason?: unknown;
  },
): Promise<{ queued: number; type: DeviceCommandType }> {
  const type = parseCommandType(input.type);
  const definition = COMMAND_DEFINITIONS[type];
  const reason = cleanText(input.reason, 400);

  if (definition.requiresReason && !reason) {
    throw new InputError(
      `A clear operator reason is required for "${definition.label}".`,
    );
  }

  const machineIds = [
    ...new Set(
      (Array.isArray(input.machineIds) ? input.machineIds : [])
        .map((id) => cleanText(id, 200))
        .filter((id): id is string => id !== null),
    ),
  ].slice(0, 200);

  if (machineIds.length === 0) {
    throw new InputError('Select at least one target device.');
  }

  const commandPayload = sanitizeCommandPayload(
    type,
    input.payload ?? {},
    reason,
  );
  const safePayloadJson = sanitizeJsonValue(commandPayload);

  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'devices.command');

    const knownDevices = await tx.orm.public.PosInstallation.select(
      'machineId',
    )
      .where((d) => d.machineId.in(machineIds))
      .all()
      .toArray();
    const knownSet = new Set(knownDevices.map((d) => d.machineId));
    const missing = machineIds.filter((id) => !knownSet.has(id));
    if (missing.length > 0) {
      throw new InputError(`Unknown device ID: ${missing[0]}`);
    }

    if (type === 'lock') {
      const lockReason =
        typeof commandPayload.reason === 'string'
          ? commandPayload.reason
          : (reason ?? 'Remote lock enforced.');
      await tx.orm.public.PosInstallation.where((d) =>
        d.machineId.in(machineIds),
      ).updateAndCount({
        isLocked: true,
        lockReason,
      });
    } else if (type === 'unlock') {
      await tx.orm.public.PosInstallation.where((d) =>
        d.machineId.in(machineIds),
      ).updateAndCount({
        isLocked: false,
        lockReason: null,
      });
    }

    for (const machineId of machineIds) {
      await tx.orm.public.PosDeviceCommand.create({
        machineId,
        type,
        payload: safePayloadJson,
        status: 'pending',
        createdById: actor.id,
      });
    }

    await audit(
      tx,
      actor.id,
      `device.command_${type}`,
      machineIds.length === 1
        ? `machine:${machineIds[0]}`
        : `machines:${machineIds.length}`,
      reason ??
        `Queued ${definition.label} for ${machineIds.length} device(s)`,
    );

    return { queued: machineIds.length, type };
  });
}
