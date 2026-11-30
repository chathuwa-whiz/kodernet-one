import 'server-only';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { PostgresTransactionContext } from '@prisma/orm-postgres/runtime';
import type { Contract } from '@/prisma/contract.d';
import { db } from '@/prisma/db';
import {
  AccessError,
  issuer,
  permissions,
  sessionSeconds,
  type Permission,
  type verifiedGoogleIdentity,
} from './policy';

export type Tx = PostgresTransactionContext<Contract>;
export const secret = () => randomBytes(32).toString('base64url');
export const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');
export function audit(
  tx: Tx,
  actorId: number | null,
  action: string,
  target: string,
  reason: string,
) {
  return tx.orm.public.AuditLog.create({
    actorId,
    action,
    target,
    reason,
    correlationId: randomUUID(),
  });
}

// Serialize infrequent identity changes, including initial bootstrap before any roles exist.
// Ordinary session reads use a single statement and never acquire this lock.
export function identityWrite<T>(work: (tx: Tx) => Promise<T>) {
  return db.transaction(async (tx) => {
    await tx.query(
      tx.raw.sql`SELECT 1 AS locked FROM pg_advisory_xact_lock(593874021)`
        .returnsRow({ locked: 'pg/int4@1' })
        .build(),
    );
    return work(tx);
  });
}

export async function principal(
  tx: Pick<Tx, 'query' | 'raw'>,
  token: string | undefined,
) {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const rows = await tx.query(
    tx.raw.sql`
    SELECT u.id, COALESCE(u.name,u.email) AS name, u.email,
      COALESCE(ur."roleKey",'') AS role, COALESCE(rp."permissionKey",'') AS permission
    FROM "Session" s JOIN "User" u ON u.id=s."userId"
    JOIN "Employee" e ON e."userId"=u.id
    LEFT JOIN "UserRole" ur ON ur."userId"=u.id
    LEFT JOIN "RolePermission" rp ON rp."roleKey"=ur."roleKey"
    WHERE s.digest=${digest(token)} AND s."revokedAt" IS NULL AND s."expiresAt">now()
      AND u.approved AND e.active
  `
      .returnsRow({
        id: 'pg/int4@1',
        name: 'pg/text@1',
        email: 'pg/text@1',
        role: 'pg/text@1',
        permission: 'pg/text@1',
      })
      .build(),
  );
  if (!rows.length) return null;
  const { id, name, email } = rows[0];
  const roles = [...new Set(rows.map((r) => r.role).filter(Boolean))];
  const dbPermissions = [
    ...new Set(rows.map((r) => r.permission).filter(Boolean)),
  ];
  return {
    id,
    name,
    email,
    roles,
    permissions: roles.includes('administrator')
      ? [...new Set([...dbPermissions, ...permissions])]
      : dbPermissions,
  };
}
export async function authorize(
  tx: Pick<Tx, 'query' | 'raw'>,
  token: string | undefined,
  permission: Permission,
) {
  const actor = await principal(tx, token);
  if (!actor?.permissions.includes(permission))
    throw new AccessError('Access denied.');
  return actor;
}
// Compare legacy addresses with their original casing intact.
export async function emailInUse(tx: Tx, email: string) {
  const rows = await tx.query(
    tx.raw.sql`SELECT id FROM "User" WHERE lower(email) = ${email} LIMIT 1`
      .returnsRow({ id: 'pg/int4@1' })
      .build(),
  );
  return rows.length > 0;
}

export async function signIn(profile: ReturnType<typeof verifiedGoogleIdentity>) {
  return identityWrite(async (tx) => {
    const { User, Employee, ExternalIdentity } = tx.orm.public;
    const { subject, email, name } = profile;
    const binding = await ExternalIdentity.where({ issuer, subject }).first();
    let userId: number;
    if (binding) {
      const account = await User.where({ id: binding.userId }).include('employee').first();
      if (!account?.approved || !account.employee?.active) {
        await audit(tx, null, 'signin.denied', 'workforce', 'Restricted local account');
        return null;
      }
      userId = binding.userId;
    } else {
      if (await emailInUse(tx, email)) {
        await audit(tx, null, 'signin.denied', 'workforce', 'Email conflict requires identity review');
        return null;
      }
      const user = await User.create({ email, name, approved: true });
      userId = user.id;
      await Employee.create({ userId, active: true });
      await ExternalIdentity.create({ userId, issuer, subject });
      await audit(tx, userId, 'employee.provisioned', String(userId), 'First verified Google sign-in');
    }
    const token = secret();
    await tx.orm.public.Session.create({
      userId,
      digest: digest(token),
      expiresAt: new Date(Date.now() + sessionSeconds * 1000),
    });
    await audit(
      tx,
      userId,
      'signin.accepted',
      String(userId),
      'Verified managed account',
    );
    return token;
  });
}
export async function revoke(token: string | undefined) {
  if (!token || token.length !== 43) return;
  await identityWrite(async (tx) => {
    const session = await tx.orm.public.Session.where({
      digest: digest(token),
    }).first();
    if (!session || session.revokedAt) return;
    await tx.orm.public.Session.where({ digest: session.digest }).update({
      revokedAt: new Date(),
    });
    await audit(
      tx,
      session.userId,
      'session.logout',
      String(session.userId),
      'Employee signed out',
    );
  });
}
