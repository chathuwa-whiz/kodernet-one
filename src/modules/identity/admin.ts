import 'server-only';
import { db } from '@/prisma/db';
import { audit, authorize, identityWrite, type Tx } from './store';
import {
  AccessError,
  emailAddress,
  field,
  initialRoles,
  InputError,
  issuer,
  permissions,
  subjectId,
  userId,
  type Permission,
} from './policy';

export interface Enrollment {
  name: string;
  email: string;
  subject: string;
  legacyId?: string;
  department?: string;
}

export interface IdentityRepair {
  id: number | string;
  email: string;
  subject: string;
  reason: string;
}

async function enroll(tx: Tx, input: Enrollment) {
  const name = field(input.name, 'employee name');
  const email = emailAddress(input.email);
  const subject = subjectId(input.subject);
  const tables = tx.orm.public;
  if (await tables.ExternalIdentity.where({ issuer, subject }).first())
    throw new InputError('This identity is already linked.');
  let account;
  if (input.legacyId) {
    const id = userId(input.legacyId);
    const existing = await tables.User.where({ id }).first();
    if (
      !existing ||
      existing.email.toLowerCase() !== email ||
      existing.approved ||
      (await tables.Employee.where({ userId: id }).first()) ||
      (await tables.ExternalIdentity.where({ userId: id }).first())
    ) {
      throw new InputError(
        'Select an unlinked legacy account with the matching company email.',
      );
    }
    account = await tables.User.where({ id }).update({ approved: true, name });
  } else {
    if (await tables.User.where({ email }).first())
      throw new InputError(
        'Select the existing account by its ID to approve it.',
      );
    account = await tables.User.create({ name, email, approved: true });
  }
  if (!account) throw new InputError('Account unavailable.');
  let departmentId: number | null = null;
  if (input.department) {
    const department = field(input.department, 'department', 80);
    departmentId = (
      (await tables.Department.where({ name: department }).first()) ??
      (await tables.Department.create({ name: department }))
    ).id;
  }
  await tables.Employee.create({
    userId: account.id,
    active: true,
    departmentId,
  });
  await tables.ExternalIdentity.create({ userId: account.id, issuer, subject });
  return account.id;
}

export function bootstrap(input: Enrollment, operator: string) {
  return identityWrite(async (tx) => {
    if (
      await tx.orm.public.AuditLog.where({
        action: 'administrator.bootstrap',
      }).first()
    )
      throw new InputError('Bootstrap already completed.');
    const id = await enroll(tx, input);
    for (const [key, name] of Object.entries(initialRoles))
      await tx.orm.public.Role.create({ key, name });
    for (const key of permissions) {
      if (!(await tx.orm.public.Permission.where({ key }).first())) {
        await tx.orm.public.Permission.create({ key });
      }
      if (
        !(await tx.orm.public.RolePermission.where({
          roleKey: 'administrator',
          permissionKey: key,
        }).first())
      ) {
        await tx.orm.public.RolePermission.create({
          roleKey: 'administrator',
          permissionKey: key,
        });
      }
    }
    await tx.orm.public.UserRole.create({
      userId: id,
      roleKey: 'administrator',
    });
    await audit(
      tx,
      null,
      'administrator.bootstrap',
      String(id),
      'Operator: ' + field(operator, 'operator'),
    );
    return id;
  });
}

export function repairAdministratorSubject(
  input: IdentityRepair,
  operator: string,
) {
  return identityWrite(async (tx) => {
    const t = tx.orm.public;
    if (!(await t.AuditLog.where({ action: 'administrator.bootstrap' }).first()))
      throw new InputError('Bootstrap has not been completed.');
    const id = userId(input.id);
    const email = emailAddress(input.email);
    const subject = subjectId(input.subject);
    const reason = field(input.reason, 'reason', 240);
    const actor = field(operator, 'operator');

    const user = await t.User.where({ id }).first();
    if (!user || !user.approved || user.email.toLowerCase() !== email) {
      throw new InputError(
        'Select an approved administrator account matching this company email.',
      );
    }
    const employee = await t.Employee.where({ userId: id }).first();
    if (!employee || !employee.active) {
      throw new InputError(
        'Target administrator must have an active employee profile.',
      );
    }
    if (
      !(await t.UserRole.where({ userId: id, roleKey: 'administrator' }).first())
    ) {
      throw new AccessError('Target account is not an administrator.');
    }
    const current = await t.ExternalIdentity.where({ userId: id }).first();
    if (!current || current.issuer !== issuer) {
      throw new InputError(
        'No managed Google identity is linked to this administrator.',
      );
    }
    if (current.subject === subject) {
      throw new InputError(
        'This Google subject is already linked to the administrator.',
      );
    }
    if (await t.ExternalIdentity.where({ issuer, subject }).first()) {
      throw new InputError(
        'This Google subject is already linked to another account.',
      );
    }

    await t.ExternalIdentity.where({ id: current.id }).update({ subject });
    await t.Session.where({ userId: id })
      .where((s) => s.revokedAt.isNull())
      .updateAndCount({ revokedAt: new Date() });
    await audit(
      tx,
      null,
      'administrator.identity.repaired',
      String(id),
      `Operator: ${actor}; ${reason}`,
    );
    return id;
  });
}

type Command =
  | { kind: 'approve'; input: Enrollment }
  | { kind: 'status'; id: number; state: 'active' | 'suspended' | 'inactive' }
  | { kind: 'membership'; id: number; role: string; grant: boolean }
  | { kind: 'role'; role: string; name: string }
  | { kind: 'permission'; role: string; permission: string; grant: boolean };
const required: Record<Command['kind'], Permission> = {
  approve: 'users.approve',
  status: 'users.suspend',
  membership: 'roles.assign',
  role: 'roles.manage',
  permission: 'roles.manage',
};

export function administer(
  token: string | undefined,
  command: Command,
  explanation: string,
) {
  return identityWrite(async (tx) => {
    const actor = await authorize(tx, token, required[command.kind]);
    const reason = field(explanation, 'reason', 240);
    const t = tx.orm.public;
    const admin = actor.roles.includes('administrator');
    let target: string;
    let action: string = command.kind;
    if (command.kind === 'approve') {
      target = String(await enroll(tx, command.input));
    } else if (command.kind === 'status' || command.kind === 'membership') {
      const id = userId(command.id);
      const employee = await t.Employee.where({ userId: id }).first();
      if (!employee) throw new InputError('Approve the employee first.');
      // Self changes are prohibited. With serialized writes, the last administrator
      // cannot suspend themself or remove their own protected role.
      if (id === actor.id)
        throw new AccessError('Self-modification is restricted.');
      const targetRoles = await t.UserRole.where({ userId: id }).all();
      if (!admin && targetRoles.length) {
        const sensitive = await t.RolePermission.where((p) =>
          p.roleKey.in(targetRoles.map((r) => r.roleKey)),
        ).first();
        if (sensitive || targetRoles.some((r) => r.roleKey === 'administrator'))
          throw new AccessError('Protected employee.');
      }
      target = String(id);
      if (command.kind === 'status') {
        if (command.state !== 'inactive')
          await t.User.where({ id }).update({
            approved: command.state === 'active',
          });
        if (command.state !== 'suspended')
          await t.Employee.where({ userId: id }).update({
            active: command.state === 'active',
          });
        action = 'employee.' + command.state;
      } else {
        const roleKey = field(command.role, 'role key', 48);
        if (!(await t.Role.where({ key: roleKey }).first()))
          throw new InputError('Unknown role.');
        if (
          !admin &&
          (roleKey === 'administrator' ||
            (await t.RolePermission.where({ roleKey }).first()))
        )
          throw new AccessError('Protected role.');
        const member = t.UserRole.where({ userId: id, roleKey });
        if (command.grant && !(await member.first()))
          await t.UserRole.create({ userId: id, roleKey });
        if (!command.grant) await member.deleteAndCount();
        action = command.grant ? 'membership.granted' : 'membership.removed';
        target += '/' + roleKey;
      }
      await t.Session.where({ userId: id })
        .where((s) => s.revokedAt.isNull())
        .updateAndCount({ revokedAt: new Date() });
    } else {
      const roleKey = field(command.role, 'role key', 48);
      if (!/^[a-z][a-z0-9_-]*$/.test(roleKey))
        throw new InputError('Use a lowercase role key.');
      if (roleKey === 'administrator' || actor.roles.includes(roleKey))
        throw new AccessError('Protected role.');
      target = roleKey;
      if (command.kind === 'role') {
        if (await t.Role.where({ key: roleKey }).first())
          throw new InputError('Role key already exists.');
        await t.Role.create({
          key: roleKey,
          name: field(command.name, 'role name', 80),
        });
        action = 'role.created';
      } else {
        if (!admin)
          throw new AccessError(
            'Only administrators may delegate administration permissions.',
          );
        const permissionKey = command.permission;
        if (
          !permissions.some((p) => p === permissionKey) ||
          !(await t.Role.where({ key: roleKey }).first())
        )
          throw new InputError('Unknown role or permission.');
        if (!(await t.Permission.where({ key: permissionKey }).first()))
          await t.Permission.create({ key: permissionKey });
        const grant = t.RolePermission.where({ roleKey, permissionKey });
        if (command.grant && !(await grant.first()))
          await t.RolePermission.create({ roleKey, permissionKey });
        if (!command.grant) await grant.deleteAndCount();
        await tx.execute(
          tx.raw
            .sql`UPDATE "Session" SET "revokedAt"=now() WHERE "revokedAt" IS NULL
          AND "userId" IN (SELECT "userId" FROM "UserRole" WHERE "roleKey"=${roleKey})`
            .affectedCount()
            .build(),
        );
        action = command.grant ? 'permission.granted' : 'permission.removed';
        target += '/' + permissionKey;
      }
    }
    await audit(tx, actor.id, action, target, reason);
  });
}

export const pageSize = 20;
export function pageNumber(value: unknown) {
  const n = Number(value ?? 1);
  return Number.isSafeInteger(n) && n > 0 && n <= 100000 ? n : 1;
}
export function directory(token: string | undefined, page: number) {
  return db.transaction(async (tx) => {
    await authorize(tx, token, 'users.read');
    return tx.orm.public.User.select('id', 'name', 'email', 'approved')
      .include('employee', (e) => e.select('active'))
      .include('roles', (r) => r.select('roleKey'))
      .orderBy((u) => u.id.asc())
      .offset((pageNumber(page) - 1) * pageSize)
      .limit(pageSize + 1)
      .all()
      .toArray();
  });
}
export function roleDirectory(token: string | undefined, page: number) {
  return db.transaction(async (tx) => {
    await authorize(tx, token, 'roles.read');
    return tx.orm.public.Role.include('grants', (g) =>
      g.select('permissionKey'),
    )
      .orderBy((r) => r.key.asc())
      .offset((pageNumber(page) - 1) * pageSize)
      .limit(pageSize + 1)
      .all()
      .toArray();
  });
}

export interface DirectoryUserRecord {
  id: number;
  name: string | null;
  email: string;
  approved: boolean;
  status: 'pending' | 'suspended' | 'inactive' | 'active';
  department: string | null;
  roles: string[];
  activeSessions: number;
}

export interface UsersWorkspaceView {
  users: DirectoryUserRecord[];
  hasMore: boolean;
  counts: {
    totalUsers: number;
    approvedActiveStaff: number;
    pendingOrRestricted: number;
    departmentsCount: number;
  };
  roleOptions: { key: string; name: string }[];
  departmentNames: string[];
}

export function usersWorkspaceView(
  token: string | undefined,
  page: number,
): Promise<UsersWorkspaceView> {
  return db.transaction(async (tx) => {
    const actor = await authorize(tx, token, 'users.read');
    const safePage = pageNumber(page);

    const rawUsers = await tx.orm.public.User.select(
      'id',
      'name',
      'email',
      'approved',
    )
      .include('employee', (e) =>
        e.select('active').include('department', (d) => d.select('name')),
      )
      .include('roles', (r) => r.select('roleKey'))
      .orderBy((u) => u.id.asc())
      .offset((safePage - 1) * pageSize)
      .limit(pageSize + 1)
      .all()
      .toArray();

    const hasMore = rawUsers.length > pageSize;
    const pageRows = rawUsers.slice(0, pageSize);
    const pageIds = pageRows.map((u) => u.id);

    const sessionCounts = new Map<number, number>();
    if (pageIds.length > 0) {
      const sessions = await tx.orm.public.Session.where((s) =>
        s.userId.in(pageIds),
      )
        .where((s) => s.revokedAt.isNull())
        .where((s) => s.expiresAt.gt(new Date()))
        .select('userId')
        .all();
      for (const s of sessions) {
        sessionCounts.set(s.userId, (sessionCounts.get(s.userId) ?? 0) + 1);
      }
    }

    const [summaryRow] = await tx.query(
      tx.raw.sql`
        SELECT
          COUNT(*)::int AS "totalUsers",
          COUNT(*) FILTER (WHERE u.approved AND COALESCE(e.active, false))::int AS "approvedActiveStaff",
          COUNT(*) FILTER (WHERE NOT u.approved OR NOT COALESCE(e.active, false))::int AS "pendingOrRestricted",
          (SELECT COUNT(*)::int FROM "Department") AS "departmentsCount"
        FROM "User" u
        LEFT JOIN "Employee" e ON e."userId" = u.id
      `
        .returnsRow({
          totalUsers: 'pg/int4@1',
          approvedActiveStaff: 'pg/int4@1',
          pendingOrRestricted: 'pg/int4@1',
          departmentsCount: 'pg/int4@1',
        })
        .build(),
    );

    const roleOptions =
      actor.permissions.includes('roles.assign') ||
      actor.permissions.includes('roles.read')
        ? await tx.orm.public.Role.select('key', 'name')
            .orderBy((r) => r.name.asc())
            .all()
            .toArray()
        : [];

    const departmentNames = actor.permissions.includes('users.approve')
      ? (
          await tx.orm.public.Department.select('name')
            .orderBy((d) => d.name.asc())
            .all()
            .toArray()
        ).map((d) => d.name)
      : [];

    const users: DirectoryUserRecord[] = pageRows.map((u) => {
      const status: DirectoryUserRecord['status'] = !u.employee
        ? 'pending'
        : !u.approved
          ? 'suspended'
          : !u.employee.active
            ? 'inactive'
            : 'active';
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        approved: u.approved,
        status,
        department: u.employee?.department?.name ?? null,
        roles: u.roles.map((r) => r.roleKey),
        activeSessions: sessionCounts.get(u.id) ?? 0,
      };
    });

    return {
      users,
      hasMore,
      counts: summaryRow ?? {
        totalUsers: 0,
        approvedActiveStaff: 0,
        pendingOrRestricted: 0,
        departmentsCount: 0,
      },
      roleOptions,
      departmentNames,
    };
  });
}
