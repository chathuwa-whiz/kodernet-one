import 'server-only';
import { audit, type Tx } from '@/modules/identity/store';
import { db } from '@/prisma/db';
import {
  addDaysUtc,
  cleanText,
  isLicenseExpired,
  parseIsoDate,
  parseIsoDayString,
  safeBigIntNumber,
  safeDecimal,
  safeNonNegInt,
  sanitizeJsonValue,
  stringifyJsonCompact,
} from './helpers';
import { normalizeLicenseKey } from './keygen';
import { LICENSE_PLANS, POS_LOG_LEVELS, type LicensePlanType } from './types';

interface RegistrationUpsertFields {
  hostname?: string | null;
  cpuModel?: string | null;
  platform?: string | null;
  osVersion?: string | null;
  arch?: string | null;
  totalRamGb?: string | null;
  appVersion?: string | null;
  trialStartedAt?: Date | null;
  licenseKey?: string | null;
  ipAddress?: string | null;
  touchHeartbeat?: boolean;
}

async function upsertInstallation(
  tx: Pick<Tx, 'execute' | 'raw'>,
  machineId: string,
  fields: RegistrationUpsertFields = {},
) {
  const trialIso = fields.trialStartedAt ? fields.trialStartedAt.toISOString() : '';
  const touchHb = Boolean(fields.touchHeartbeat);

  await tx.execute(
    tx.raw.sql`
      INSERT INTO "PosInstallation" (
        "machineId",
        "hostname",
        "cpuModel",
        "platform",
        "osVersion",
        "arch",
        "totalRamGb",
        "appVersion",
        "trialStartedAt",
        "licenseKey",
        "ipAddress",
        "lastSeenAt",
        "lastHeartbeatAt",
        "createdAt"
      )
      VALUES (
        ${machineId},
        NULLIF(${fields.hostname ?? ''}, ''),
        NULLIF(${fields.cpuModel ?? ''}, ''),
        NULLIF(${fields.platform ?? ''}, ''),
        NULLIF(${fields.osVersion ?? ''}, ''),
        NULLIF(${fields.arch ?? ''}, ''),
        NULLIF(${fields.totalRamGb ?? ''}, '')::numeric(6,2),
        NULLIF(${fields.appVersion ?? ''}, ''),
        NULLIF(${trialIso}, '')::timestamptz,
        NULLIF(${fields.licenseKey ?? ''}, ''),
        NULLIF(${fields.ipAddress ?? ''}, ''),
        now(),
        CASE WHEN ${touchHb}::boolean THEN now() ELSE NULL::timestamptz END,
        now()
      )
      ON CONFLICT ("machineId") DO UPDATE SET
        "hostname" = COALESCE(EXCLUDED."hostname", "PosInstallation"."hostname"),
        "cpuModel" = COALESCE(EXCLUDED."cpuModel", "PosInstallation"."cpuModel"),
        "platform" = COALESCE(EXCLUDED."platform", "PosInstallation"."platform"),
        "osVersion" = COALESCE(EXCLUDED."osVersion", "PosInstallation"."osVersion"),
        "arch" = COALESCE(EXCLUDED."arch", "PosInstallation"."arch"),
        "totalRamGb" = COALESCE(EXCLUDED."totalRamGb", "PosInstallation"."totalRamGb"),
        "appVersion" = COALESCE(EXCLUDED."appVersion", "PosInstallation"."appVersion"),
        "trialStartedAt" = COALESCE("PosInstallation"."trialStartedAt", EXCLUDED."trialStartedAt"),
        "licenseKey" = COALESCE(EXCLUDED."licenseKey", "PosInstallation"."licenseKey"),
        "ipAddress" = COALESCE(EXCLUDED."ipAddress", "PosInstallation"."ipAddress"),
        "lastSeenAt" = now(),
        "lastHeartbeatAt" = COALESCE(EXCLUDED."lastHeartbeatAt", "PosInstallation"."lastHeartbeatAt")
    `
      .affectedCount()
      .build(),
  );
}

export async function registerPosDevice(
  payload: Record<string, unknown>,
  ipAddress: string | null,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const machineId = cleanText(payload.machine_id, 200);
  if (!machineId) {
    return { status: 400, body: { error: 'machine_id is required.' } };
  }
  const licenseKey = normalizeLicenseKey(payload.license_key) || null;
  const trialStartedAt = parseIsoDate(payload.trial_started_at);

  await db.transaction(async (tx) => {
    await upsertInstallation(tx, machineId, {
      hostname: cleanText(payload.hostname, 200),
      cpuModel: cleanText(payload.cpu_model, 200),
      platform: cleanText(payload.platform, 80),
      osVersion: cleanText(payload.os_version, 120),
      arch: cleanText(payload.arch, 40),
      totalRamGb: safeDecimal(payload.total_ram_gb, 2, 9999),
      appVersion: cleanText(payload.app_version, 64),
      trialStartedAt,
      licenseKey,
      ipAddress,
    });
  });

  return { status: 200, body: { ok: true } };
}

export async function activatePosLicense(
  payload: Record<string, unknown>,
  ipAddress: string | null,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const key = normalizeLicenseKey(payload.key);
  const machineId = cleanText(payload.machine_id, 200);
  const legacyMachineId = cleanText(payload.legacy_machine_id, 200);

  if (!key || !machineId) {
    return {
      status: 400,
      body: { error: 'License key and machine_id are required.' },
    };
  }

  return db.transaction(async (tx) => {
    const [license] = await tx.query(
      tx.raw.sql`
        SELECT id, key, type, "machineId", "isActive", "activatedAt", "expiresAt", "installmentsPaid"
        FROM "PosLicense"
        WHERE key = ${key}
        FOR UPDATE
      `
        .returnsRow({
          id: 'pg/int4@1',
          key: 'pg/text@1',
          type: 'pg/text@1',
          machineId: 'pg/text@1',
          isActive: 'pg/bool@1',
          activatedAt: 'pg/timestamptz-date@1',
          expiresAt: 'pg/timestamptz-date@1',
          installmentsPaid: 'pg/int4@1',
        })
        .build(),
    );

    if (!license) {
      return { status: 404, body: { error: 'Invalid license key.' } };
    }
    if (!license.isActive) {
      return {
        status: 403,
        body: { error: 'License key has been deactivated. Contact support.' },
      };
    }

    const now = new Date();
    const planType = (
      license.type in LICENSE_PLANS ? license.type : '1year'
    ) as LicensePlanType;
    const plan = LICENSE_PLANS[planType];

    // Path 1: Unbound key -> bind atomically; only set initial term if never activated before.
    if (!license.machineId) {
      const firstActivation = license.activatedAt === null;
      const expiresAt = firstActivation
        ? plan.cycleDays !== null
          ? addDaysUtc(now, plan.cycleDays)
          : null
        : license.expiresAt;
      const installmentsPaid = firstActivation
        ? plan.cycleDays !== null
          ? 1
          : 0
        : license.installmentsPaid;

      await upsertInstallation(tx, machineId, {
        licenseKey: license.key,
        ipAddress,
      });

      await tx.orm.public.PosLicense.where({ id: license.id }).updateAndCount({
        machineId,
        activatedAt: license.activatedAt ?? now,
        expiresAt,
        installmentsPaid,
      });

      await audit(
        tx,
        null,
        firstActivation ? 'license.activated' : 'license.rebound',
        `license:${license.id}/machine:${machineId}`,
        firstActivation
          ? `Initial POS activation on ${planType} plan`
          : `Re-activated unbound license on hardware ${machineId}`,
      );

      return {
        status: 200,
        body: {
          success: true,
          message: 'License activated successfully.',
          type: license.type,
          expires_at: expiresAt ? expiresAt.toISOString() : null,
        },
      };
    }

    // Path 2: Reinstall / idempotent retry on the already bound machine.
    if (license.machineId === machineId) {
      await upsertInstallation(tx, machineId, {
        licenseKey: license.key,
        ipAddress,
      });
      return {
        status: 200,
        body: {
          success: true,
          message: 'License verified on this device.',
          type: license.type,
          expires_at: license.expiresAt
            ? license.expiresAt.toISOString()
            : null,
        },
      };
    }

    // Path 3: Hardware ID format migration (legacy_machine_id -> machine_id).
    if (legacyMachineId && license.machineId === legacyMachineId) {
      await tx.orm.public.PosInstallation.where({
        machineId: legacyMachineId,
        licenseKey: license.key,
      }).updateAndCount({ licenseKey: null });

      await upsertInstallation(tx, machineId, {
        licenseKey: license.key,
        ipAddress,
      });

      await tx.orm.public.PosLicense.where({ id: license.id }).updateAndCount({
        machineId,
      });

      await audit(
        tx,
        null,
        'license.rebound_legacy',
        `license:${license.id}/machine:${machineId}`,
        `Migrated hardware binding from legacy machine ID ${legacyMachineId}`,
      );

      return {
        status: 200,
        body: {
          success: true,
          message: 'License transferred to updated device hardware ID.',
          type: license.type,
          expires_at: license.expiresAt
            ? license.expiresAt.toISOString()
            : null,
        },
      };
    }

    return {
      status: 409,
      body: { error: 'License key is already activated on another device.' },
    };
  });
}

export async function validatePosLicense(
  payload: Record<string, unknown>,
  ipAddress: string | null,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const key = normalizeLicenseKey(payload.key);
  const machineId = cleanText(payload.machine_id, 200);
  const legacyMachineId = cleanText(payload.legacy_machine_id, 200);

  if (!key || !machineId) {
    return {
      status: 400,
      body: { valid: false, error: 'License key and machine_id are required.' },
    };
  }

  return db.transaction(async (tx) => {
    const [license] = await tx.query(
      tx.raw.sql`
        SELECT id, key, type, "machineId", "isActive", "expiresAt"
        FROM "PosLicense"
        WHERE key = ${key}
        FOR UPDATE
      `
        .returnsRow({
          id: 'pg/int4@1',
          key: 'pg/text@1',
          type: 'pg/text@1',
          machineId: 'pg/text@1',
          isActive: 'pg/bool@1',
          expiresAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );

    if (!license) {
      return {
        status: 200,
        body: { valid: false, error: 'License key not found.' },
      };
    }

    if (!license.isActive) {
      return {
        status: 200,
        body: { valid: false, error: 'License key has been deactivated.' },
      };
    }

    if (!license.machineId) {
      return {
        status: 200,
        body: { valid: false, error: 'License key has not been activated.' },
      };
    }

    if (license.machineId !== machineId) {
      if (legacyMachineId && license.machineId === legacyMachineId) {
        await tx.orm.public.PosInstallation.where({
          machineId: legacyMachineId,
          licenseKey: license.key,
        }).updateAndCount({ licenseKey: null });

        await upsertInstallation(tx, machineId, {
          licenseKey: license.key,
          ipAddress,
        });

        await tx.orm.public.PosLicense.where({ id: license.id }).updateAndCount(
          { machineId },
        );

        await audit(
          tx,
          null,
          'license.rebound_legacy',
          `license:${license.id}/machine:${machineId}`,
          `Validation auto-migrated binding from legacy ID ${legacyMachineId}`,
        );
      } else {
        return {
          status: 200,
          body: {
            valid: false,
            error: 'License is bound to another device.',
          },
        };
      }
    } else {
      await upsertInstallation(tx, machineId, {
        licenseKey: license.key,
        ipAddress,
      });
    }

    const inst = await tx.orm.public.PosInstallation.select(
      'isLocked',
      'lockReason',
    )
      .where({ machineId })
      .first();

    const locked = inst?.isLocked ?? false;
    const lockReason = inst?.lockReason ?? null;
    const expiresAtIso = license.expiresAt
      ? license.expiresAt.toISOString()
      : null;

    if (isLicenseExpired(license)) {
      return {
        status: 200,
        body: {
          valid: false,
          expired: true,
          type: license.type,
          expires_at: expiresAtIso,
          locked,
          lock_reason: lockReason,
        },
      };
    }

    return {
      status: 200,
      body: {
        valid: true,
        type: license.type,
        expires_at: expiresAtIso,
        locked,
        lock_reason: lockReason,
      },
    };
  });
}

async function persistHeartbeatTelemetry(
  machineId: string,
  payload: Record<string, unknown>,
  ipAddress: string | null,
) {
  const health =
    payload.health && typeof payload.health === 'object'
      ? (payload.health as Record<string, unknown>)
      : {};
  const stats =
    payload.stats && typeof payload.stats === 'object'
      ? (payload.stats as Record<string, unknown>)
      : null;
  const usersInput = Array.isArray(payload.users) ? payload.users : null;
  const branchesInput = Array.isArray(payload.branches)
    ? payload.branches
    : null;
  const dailyInput = Array.isArray(payload.daily) ? payload.daily : null;

  await db.transaction(async (tx) => {
    const appVersion = cleanText(health.app_version, 64);
    await upsertInstallation(tx, machineId, {
      appVersion,
      ipAddress,
      touchHeartbeat: true,
    });

    let syncedUserCount: number | null = null;
    if (usersInput) {
      const normalizedUsers = new Map<
        string,
        {
          posUserId: string;
          username: string;
          name: string | null;
          role: string | null;
          active: boolean;
          lastLoginAt: Date | null;
        }
      >();
      for (const rawUser of usersInput.slice(0, 200)) {
        if (!rawUser || typeof rawUser !== 'object') continue;
        const u = rawUser as Record<string, unknown>;
        const posUserId = cleanText(
          typeof u.id === 'number' ? String(u.id) : (u.id ?? u.username),
          120,
        );
        const username = cleanText(u.username ?? posUserId, 120);
        if (!posUserId || !username) continue;
        normalizedUsers.set(posUserId, {
          posUserId,
          username,
          name: cleanText(u.name, 160),
          role: cleanText(u.role, 80),
          active: u.active === undefined ? true : Boolean(u.active),
          lastLoginAt: parseIsoDate(u.last_login_at),
        });
      }

      const existing = await tx.orm.public.PosDeviceUser.select(
        'id',
        'posUserId',
      )
        .where({ machineId })
        .all()
        .toArray();
      const staleIds = existing
        .filter((row) => !normalizedUsers.has(row.posUserId))
        .map((row) => row.id);
      if (staleIds.length > 0) {
        await tx.orm.public.PosDeviceUser.where((row) =>
          row.id.in(staleIds),
        ).deleteAndCount();
      }

      for (const u of normalizedUsers.values()) {
        const lastLoginIso = u.lastLoginAt ? u.lastLoginAt.toISOString() : '';
        await tx.execute(
          tx.raw.sql`
            INSERT INTO "PosDeviceUser" (
              "machineId", "posUserId", "username", "name", "role", "active", "lastLoginAt", "syncedAt"
            ) VALUES (
              ${machineId},
              ${u.posUserId},
              ${u.username},
              NULLIF(${u.name ?? ''}, ''),
              NULLIF(${u.role ?? ''}, ''),
              ${u.active}::boolean,
              NULLIF(${lastLoginIso}, '')::timestamptz,
              now()
            )
            ON CONFLICT ("machineId", "posUserId") DO UPDATE SET
              "username" = EXCLUDED."username",
              "name" = EXCLUDED."name",
              "role" = EXCLUDED."role",
              "active" = EXCLUDED."active",
              "lastLoginAt" = COALESCE(EXCLUDED."lastLoginAt", "PosDeviceUser"."lastLoginAt"),
              "syncedAt" = now()
          `
            .affectedCount()
            .build(),
        );
      }
      syncedUserCount = normalizedUsers.size;
    }

    let syncedBranchCount: number | null = null;
    if (branchesInput) {
      const normalizedBranches = new Map<
        string,
        {
          posBranchId: string;
          name: string | null;
          address: string | null;
          phone: string | null;
          isDefault: boolean;
          active: boolean;
        }
      >();
      for (const rawBranch of branchesInput.slice(0, 100)) {
        if (!rawBranch || typeof rawBranch !== 'object') continue;
        const b = rawBranch as Record<string, unknown>;
        const posBranchId = cleanText(
          typeof b.id === 'number' ? String(b.id) : (b.id ?? b.name),
          120,
        );
        if (!posBranchId) continue;
        normalizedBranches.set(posBranchId, {
          posBranchId,
          name: cleanText(b.name, 160),
          address: cleanText(b.address, 300),
          phone: cleanText(b.phone, 64),
          isDefault: Boolean(b.is_default),
          active: b.active === undefined ? true : Boolean(b.active),
        });
      }

      const existing = await tx.orm.public.PosDeviceBranch.select(
        'id',
        'posBranchId',
      )
        .where({ machineId })
        .all()
        .toArray();
      const staleIds = existing
        .filter((row) => !normalizedBranches.has(row.posBranchId))
        .map((row) => row.id);
      if (staleIds.length > 0) {
        await tx.orm.public.PosDeviceBranch.where((row) =>
          row.id.in(staleIds),
        ).deleteAndCount();
      }

      for (const b of normalizedBranches.values()) {
        await tx.execute(
          tx.raw.sql`
            INSERT INTO "PosDeviceBranch" (
              "machineId", "posBranchId", "name", "address", "phone", "isDefault", "active", "syncedAt"
            ) VALUES (
              ${machineId},
              ${b.posBranchId},
              NULLIF(${b.name ?? ''}, ''),
              NULLIF(${b.address ?? ''}, ''),
              NULLIF(${b.phone ?? ''}, ''),
              ${b.isDefault}::boolean,
              ${b.active}::boolean,
              now()
            )
            ON CONFLICT ("machineId", "posBranchId") DO UPDATE SET
              "name" = EXCLUDED."name",
              "address" = EXCLUDED."address",
              "phone" = EXCLUDED."phone",
              "isDefault" = EXCLUDED."isDefault",
              "active" = EXCLUDED."active",
              "syncedAt" = now()
          `
            .affectedCount()
            .build(),
        );
      }
      syncedBranchCount = normalizedBranches.size;
    }

    if (dailyInput) {
      for (const rawDay of dailyInput.slice(0, 90)) {
        if (!rawDay || typeof rawDay !== 'object') continue;
        const d = rawDay as Record<string, unknown>;
        const day = parseIsoDayString(d.date);
        if (!day) continue;
        const salesCount = safeNonNegInt(d.sales_count);
        const revenue = safeDecimal(d.revenue, 2) ?? '0.00';
        await tx.execute(
          tx.raw.sql`
            INSERT INTO "PosDailyStat" ("machineId", "date", "salesCount", "revenue", "updatedAt")
            VALUES (${machineId}, ${day}::date, ${salesCount}, ${revenue}::numeric(14,2), now())
            ON CONFLICT ("machineId", "date") DO UPDATE SET
              "salesCount" = EXCLUDED."salesCount",
              "revenue" = EXCLUDED."revenue",
              "updatedAt" = now()
          `
            .affectedCount()
            .build(),
        );
      }
    }

    const hasHealth = Object.keys(health).length > 0;
    if (
      hasHealth ||
      stats !== null ||
      syncedUserCount !== null ||
      syncedBranchCount !== null
    ) {
      const dbSizeMb = safeDecimal(health.db_size_mb, 2, 99999999);
      const diskFreeGb = safeDecimal(health.disk_free_gb, 2, 99999999);
      const diskTotalGb = safeDecimal(health.disk_total_gb, 2, 99999999);
      const ramUsedGb = safeDecimal(health.ram_used_gb, 2, 99999);
      const uptimeSeconds = safeBigIntNumber(health.uptime_seconds);
      const lastBackupAt = parseIsoDate(health.last_backup_at);

      const salesToday = stats ? safeNonNegInt(stats.sales_today) : 0;
      const revenueToday = stats
        ? (safeDecimal(stats.revenue_today, 2) ?? '0.00')
        : '0.00';
      const salesTotal = stats ? safeNonNegInt(stats.sales_total) : 0;
      const revenueTotal = stats
        ? (safeDecimal(stats.revenue_total, 2) ?? '0.00')
        : '0.00';
      const productCount = stats ? safeNonNegInt(stats.product_count) : 0;
      const customerCount = stats ? safeNonNegInt(stats.customer_count) : 0;
      const statsProvided = stats !== null;

      await tx.execute(
        tx.raw.sql`
          INSERT INTO "PosInstallationStats" (
            "machineId",
            "dbSizeMb", "diskFreeGb", "diskTotalGb", "ramUsedGb", "uptimeSeconds", "appVersion", "lastBackupAt",
            "salesToday", "revenueToday", "salesTotal", "revenueTotal", "productCount", "customerCount",
            "posUserCount", "branchCount", "updatedAt"
          ) VALUES (
            ${machineId},
            NULLIF(${dbSizeMb ?? ''}, '')::numeric(10,2),
            NULLIF(${diskFreeGb ?? ''}, '')::numeric(10,2),
            NULLIF(${diskTotalGb ?? ''}, '')::numeric(10,2),
            NULLIF(${ramUsedGb ?? ''}, '')::numeric(8,2),
            CASE WHEN ${uptimeSeconds !== null}::boolean THEN ${uptimeSeconds ?? 0}::bigint ELSE NULL::bigint END,
            NULLIF(${appVersion ?? ''}, ''),
            NULLIF(${lastBackupAt ? lastBackupAt.toISOString() : ''}, '')::timestamptz,
            ${salesToday},
            ${revenueToday}::numeric(14,2),
            ${salesTotal},
            ${revenueTotal}::numeric(14,2),
            ${productCount},
            ${customerCount},
            ${syncedUserCount ?? 0},
            ${syncedBranchCount ?? 0},
            now()
          )
          ON CONFLICT ("machineId") DO UPDATE SET
            "dbSizeMb" = COALESCE(EXCLUDED."dbSizeMb", "PosInstallationStats"."dbSizeMb"),
            "diskFreeGb" = COALESCE(EXCLUDED."diskFreeGb", "PosInstallationStats"."diskFreeGb"),
            "diskTotalGb" = COALESCE(EXCLUDED."diskTotalGb", "PosInstallationStats"."diskTotalGb"),
            "ramUsedGb" = COALESCE(EXCLUDED."ramUsedGb", "PosInstallationStats"."ramUsedGb"),
            "uptimeSeconds" = COALESCE(EXCLUDED."uptimeSeconds", "PosInstallationStats"."uptimeSeconds"),
            "appVersion" = COALESCE(EXCLUDED."appVersion", "PosInstallationStats"."appVersion"),
            "lastBackupAt" = COALESCE(EXCLUDED."lastBackupAt", "PosInstallationStats"."lastBackupAt"),
            "salesToday" = CASE WHEN ${statsProvided}::boolean THEN EXCLUDED."salesToday" ELSE "PosInstallationStats"."salesToday" END,
            "revenueToday" = CASE WHEN ${statsProvided}::boolean THEN EXCLUDED."revenueToday" ELSE "PosInstallationStats"."revenueToday" END,
            "salesTotal" = CASE WHEN ${statsProvided}::boolean THEN EXCLUDED."salesTotal" ELSE "PosInstallationStats"."salesTotal" END,
            "revenueTotal" = CASE WHEN ${statsProvided}::boolean THEN EXCLUDED."revenueTotal" ELSE "PosInstallationStats"."revenueTotal" END,
            "productCount" = CASE WHEN ${statsProvided}::boolean THEN EXCLUDED."productCount" ELSE "PosInstallationStats"."productCount" END,
            "customerCount" = CASE WHEN ${statsProvided}::boolean THEN EXCLUDED."customerCount" ELSE "PosInstallationStats"."customerCount" END,
            "posUserCount" = CASE WHEN ${syncedUserCount !== null}::boolean THEN ${syncedUserCount ?? 0}::int ELSE "PosInstallationStats"."posUserCount" END,
            "branchCount" = CASE WHEN ${syncedBranchCount !== null}::boolean THEN ${syncedBranchCount ?? 0}::int ELSE "PosInstallationStats"."branchCount" END,
            "updatedAt" = now()
        `
          .affectedCount()
          .build(),
      );
    }
  });
}

export async function ingestPosHeartbeat(
  payload: Record<string, unknown>,
  ipAddress: string | null,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const machineId = cleanText(payload.machine_id, 200);
  if (!machineId) {
    return { status: 400, body: { error: 'machine_id is required.' } };
  }

  let telemetryWarning: string | undefined;
  try {
    await persistHeartbeatTelemetry(machineId, payload, ipAddress);
  } catch (err) {
    // Heartbeat must ALWAYS still report lock status and pending commands even if telemetry payload fails.
    telemetryWarning =
      err instanceof Error ? err.message : 'Telemetry ingest skipped.';
  }

  const delivery = await db.transaction(async (tx) => {
    await upsertInstallation(tx, machineId, {
      ipAddress,
      touchHeartbeat: true,
    });

    const inst = await tx.orm.public.PosInstallation.select(
      'isLocked',
      'lockReason',
    )
      .where({ machineId })
      .first();

    const commands = await tx.query(
      tx.raw.sql`
        UPDATE "PosDeviceCommand"
        SET status = 'delivered', "deliveredAt" = now()
        WHERE id IN (
          SELECT id FROM "PosDeviceCommand"
          WHERE "machineId" = ${machineId} AND status = 'pending'
          ORDER BY id ASC
          LIMIT 20
          FOR UPDATE SKIP LOCKED
        )
        RETURNING id, type, payload
      `
        .returnsRow({
          id: 'pg/int4@1',
          type: 'pg/text@1',
          payload: 'pg/jsonb@1',
        })
        .build(),
    );

    return {
      locked: inst?.isLocked ?? false,
      lockReason: inst?.lockReason ?? null,
      commands: commands
        .sort((a, b) => a.id - b.id)
        .map((c) => ({
          id: c.id,
          type: c.type,
          payload:
            c.payload && typeof c.payload === 'object' && !Array.isArray(c.payload)
              ? c.payload
              : {},
        })),
    };
  });

  return {
    status: 200,
    body: {
      ok: true,
      locked: delivery.locked,
      lock_reason: delivery.lockReason,
      commands: delivery.commands,
      ...(telemetryWarning ? { telemetry_warning: telemetryWarning } : {}),
    },
  };
}

export async function ackPosCommand(
  payload: Record<string, unknown>,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const machineId = cleanText(payload.machine_id, 200);
  const rawCommandId = payload.command_id;
  const commandId =
    typeof rawCommandId === 'number'
      ? rawCommandId
      : typeof rawCommandId === 'string'
        ? Number(rawCommandId.trim())
        : Number.NaN;

  if (!machineId || !Number.isInteger(commandId) || commandId <= 0) {
    return {
      status: 400,
      body: { error: 'machine_id and positive integer command_id are required.' },
    };
  }

  const nextStatus = payload.success === false ? 'failed' : 'acked';
  const resultText = stringifyJsonCompact(payload.result, 4000);

  const updated = await db.transaction((tx) =>
    tx.orm.public.PosDeviceCommand.where({
      id: commandId,
      machineId,
    }).updateAndCount({
      status: nextStatus,
      result: resultText,
      ackedAt: new Date(),
    }),
  );

  return { status: 200, body: { ok: true, updated } };
}

export async function ingestPosLogs(
  payload: Record<string, unknown>,
  ipAddress: string | null,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const machineId = cleanText(payload.machine_id, 200);
  if (!machineId) {
    return { status: 400, body: { error: 'machine_id is required.' } };
  }
  const rawLogs = Array.isArray(payload.logs) ? payload.logs.slice(0, 200) : [];

  const sanitized = rawLogs
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return null;
      const item = entry as Record<string, unknown>;
      const message = cleanText(item.message, 4000);
      if (!message) return null;
      const rawLevel = cleanText(item.level, 16)?.toLowerCase() ?? 'info';
      const level = (POS_LOG_LEVELS as readonly string[]).includes(rawLevel)
        ? rawLevel
        : 'info';
      const category = cleanText(item.category, 80) ?? 'app';
      const meta = sanitizeJsonValue(item.meta);
      const posCreatedAt = parseIsoDate(item.created_at);
      return { level, category, message, meta, posCreatedAt };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  await db.transaction(async (tx) => {
    await upsertInstallation(tx, machineId, { ipAddress });

    for (const log of sanitized) {
      await tx.orm.public.PosRemoteLog.create({
        machineId,
        level: log.level,
        category: log.category,
        message: log.message,
        meta: log.meta,
        posCreatedAt: log.posCreatedAt,
      });
    }

    // Periodic 30-day retention pruning matching legacy server behavior.
    if (Math.random() < 0.05) {
      const cutoff = addDaysUtc(new Date(), -30);
      await tx.orm.public.PosRemoteLog.where((row) =>
        row.createdAt.lt(cutoff),
      ).deleteAndCount();
    }
  });

  return { status: 200, body: { ok: true, inserted: sanitized.length } };
}
