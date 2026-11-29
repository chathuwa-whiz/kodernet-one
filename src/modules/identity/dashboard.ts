import 'server-only';
import { db } from '@/prisma/db';
import { AccessError } from './policy';
import { audit, digest, identityWrite, principal } from './store';

export interface DashboardAuditEntry {
  id: number;
  action: string;
  target: string;
  reason: string;
  actorName: string;
  createdAtIso: string;
}

export interface DashboardAdminSummary {
  counts: {
    approvedActiveStaff: number | null;
    pendingOrInactive: number | null;
    departments: number | null;
    activeSessions: number | null;
    roles: number | null;
  };
  recentAudit: DashboardAuditEntry[];
}

export interface DashboardSnapshot {
  employee: {
    id: number;
    name: string;
    email: string;
    departmentName: string | null;
    roles: string[];
    permissions: string[];
  };
  security: {
    activeSessionCount: number;
    currentSessionIssuedAtIso: string | null;
    currentSessionExpiresAtIso: string | null;
  };
  health: {
    status: 'connected';
    latencyMs: number;
    checkedAtIso: string;
  };
  admin: DashboardAdminSummary | null;
}

export async function getDashboardSnapshot(
  token: string | undefined,
): Promise<DashboardSnapshot> {
  const startedAt = performance.now();
  const currentDigest = token ? digest(token) : null;

  return db.transaction(async (tx) => {
    const actor = await principal(tx, token);
    if (!actor) throw new AccessError('Access denied.');

    const employeeRow = await tx.orm.public.Employee.where({ userId: actor.id })
      .select('id', 'departmentId')
      .include('department', (d) => d.select('name'))
      .first();

    const activeSessions = await tx.orm.public.Session.where({
      userId: actor.id,
    })
      .where((s) => s.revokedAt.isNull())
      .where((s) => s.expiresAt.gt(new Date()))
      .select('digest', 'issuedAt', 'expiresAt')
      .orderBy((s) => s.issuedAt.desc())
      .all();

    const currentSession = currentDigest
      ? activeSessions.find((s) => s.digest === currentDigest)
      : undefined;

    const canReadUsers = actor.permissions.includes('users.read');
    const canReadRoles = actor.permissions.includes('roles.read');

    let admin: DashboardAdminSummary | null = null;

    if (canReadUsers || canReadRoles) {
      let approvedActiveStaff: number | null = null;
      let pendingOrInactive: number | null = null;
      let departments: number | null = null;
      let activeSessionTotal: number | null = null;
      let rolesCount: number | null = null;
      let recentAudit: DashboardAuditEntry[] = [];

      if (canReadUsers) {
        const [summaryRow] = await tx.query(
          tx.raw.sql`
            SELECT
              COUNT(*) FILTER (WHERE u.approved AND COALESCE(e.active, false))::int AS "approvedActiveStaff",
              COUNT(*) FILTER (WHERE NOT u.approved OR NOT COALESCE(e.active, false))::int AS "pendingOrInactive",
              (SELECT COUNT(*)::int FROM "Department") AS "departments",
              (SELECT COUNT(*)::int FROM "Session" WHERE "revokedAt" IS NULL AND "expiresAt" > now()) AS "activeSessions"
            FROM "User" u
            LEFT JOIN "Employee" e ON e."userId" = u.id
          `
            .returnsRow({
              approvedActiveStaff: 'pg/int4@1',
              pendingOrInactive: 'pg/int4@1',
              departments: 'pg/int4@1',
              activeSessions: 'pg/int4@1',
            })
            .build(),
        );

        if (summaryRow) {
          approvedActiveStaff = summaryRow.approvedActiveStaff;
          pendingOrInactive = summaryRow.pendingOrInactive;
          departments = summaryRow.departments;
          activeSessionTotal = summaryRow.activeSessions;
        }

        const logs = await tx.orm.public.AuditLog.select(
          'id',
          'action',
          'target',
          'reason',
          'createdAt',
        )
          .include('actor', (u) => u.select('name', 'email'))
          .orderBy((a) => a.id.desc())
          .limit(8)
          .all();

        recentAudit = logs.map((entry) => ({
          id: entry.id,
          action: entry.action,
          target: entry.target,
          reason: entry.reason,
          actorName:
            entry.actor?.name?.trim() || entry.actor?.email || 'System',
          createdAtIso: entry.createdAt.toISOString(),
        }));
      }

      if (canReadRoles) {
        const [roleRow] = await tx.query(
          tx.raw.sql`SELECT COUNT(*)::int AS "roles" FROM "Role"`
            .returnsRow({ roles: 'pg/int4@1' })
            .build(),
        );
        rolesCount = roleRow?.roles ?? 0;
      }

      admin = {
        counts: {
          approvedActiveStaff,
          pendingOrInactive,
          departments,
          activeSessions: activeSessionTotal,
          roles: rolesCount,
        },
        recentAudit,
      };
    }

    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));

    return {
      employee: {
        id: actor.id,
        name: actor.name,
        email: actor.email,
        departmentName: employeeRow?.department?.name ?? null,
        roles: actor.roles,
        permissions: actor.permissions,
      },
      security: {
        activeSessionCount: activeSessions.length,
        currentSessionIssuedAtIso:
          currentSession?.issuedAt.toISOString() ?? null,
        currentSessionExpiresAtIso:
          currentSession?.expiresAt.toISOString() ?? null,
      },
      health: {
        status: 'connected',
        latencyMs,
        checkedAtIso: new Date().toISOString(),
      },
      admin,
    };
  });
}

export async function revokeOtherEmployeeSessions(
  token: string | undefined,
): Promise<number> {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new AccessError('Access denied.');
  }
  const currentDigest = digest(token);
  return identityWrite(async (tx) => {
    const actor = await principal(tx, token);
    if (!actor) throw new AccessError('Access denied.');

    const updated = await tx.execute(
      tx.raw.sql`
        UPDATE "Session"
        SET "revokedAt" = now()
        WHERE "userId" = ${actor.id}
          AND "digest" <> ${currentDigest}
          AND "revokedAt" IS NULL
          AND "expiresAt" > now()
      `
        .affectedCount()
        .build(),
    );

    if (updated.affectedRows > 0) {
      await audit(
        tx,
        actor.id,
        'session.revoked_others',
        String(actor.id),
        `Revoked ${updated.affectedRows} other active session(s)`,
      );
    }

    return updated.affectedRows;
  });
}
