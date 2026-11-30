import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { generateKeyPairSync, sign as rsaSign } from 'node:crypto';
import { Client } from 'pg';
import * as oidc from 'openid-client';
import { consumeAttempt, exchange, origin } from '../src/modules/identity/google';
import { db, normalizeCaPem, stripSslQueryParams } from '../src/prisma/db';
import {
  administer,
  bootstrap,
  directory,
  repairIdentity,
  roleDirectory,
} from '../src/modules/identity/admin';
import {
  AccessError,
  InputError,
  issuer,
  verifiedGoogleIdentity,
} from '../src/modules/identity/policy';
import {
  digest,
  principal,
  revoke,
  secret,
  signIn,
} from '../src/modules/identity/store';

const testName = process.env.TEST_DATABASE_NAME;
assert.ok(
  testName &&
    /^kodernet_test_[a-f0-9]{16}$/.test(testName) &&
    new URL(process.env.DATABASE_URL!).pathname === '/' + testName,
);
after(() => db.close());

test('workforce lifecycle and authorization on migrated PostgreSQL', async (t) => {
  const first = {
    name: 'First Admin',
    email: 'first@kodernet.com',
    subject: 'fixture-first',
  };
  const result = await Promise.allSettled([
    bootstrap(first, 'fixture'),
    bootstrap(first, 'fixture'),
  ]);
  assert.equal(result.filter((r) => r.status === 'fulfilled').length, 1);
  const firstToken = await signIn(first);
  assert.ok(firstToken);
  const firstActor = await principal(db, firstToken);
  assert.ok(firstActor);
  assert.ok(firstActor.permissions.includes('roles.assign'));
  const staff = {
    name: 'Sales Employee',
    email: 'sales@kodernet.com',
    subject: 'fixture-sales',
  };
  const tokens = await Promise.all([signIn(staff), signIn(staff)]);
  assert.ok(tokens[0] && tokens[1]);
  assert.notEqual(tokens[0], tokens[1]);
  const user = await db.orm.public.User.where({
    email: staff.email,
  }).firstOrThrow();
  const employeeToken = await signIn(staff);
  assert.ok(employeeToken);
  assert.deepEqual(await principal(db, employeeToken), {
    id: user.id, name: staff.name, email: staff.email, roles: [], permissions: [],
  });
  for (const token of tokens) assert.equal((await principal(db, token!))?.id, user.id);
  const tbs = db.orm.public;
  assert.equal((await tbs.Employee.where({ userId: user.id }).all()).length, 1);
  assert.equal((await tbs.ExternalIdentity.where({ userId: user.id }).all()).length, 1);
  assert.equal((await tbs.AuditLog.where({ action: 'employee.provisioned', target: String(user.id) }).all()).length, 1);
  assert.equal(await tbs.AuditLog.where({ action: 'employee.provisioned', target: String(firstActor.id) }).first(), null);


  await t.test(
    'unknown subject using a reassigned company email cannot authenticate',
    async () => {
      assert.equal(await signIn({ ...staff, subject: 'different-person' }), null);
      assert.equal(await principal(db, secret()), null);
      await assert.rejects(directory(undefined, 1), AccessError);
      await assert.rejects(directory(employeeToken, 1), AccessError);
      assert.ok((await directory(firstToken, 1)).some((u) => u.id === user.id));
    },
  );
  await t.test(
    'cross-user changes and self changes require authority',
    async () => {
      await assert.rejects(
        administer(
          employeeToken,
          {
            kind: 'membership',
            id: user.id,
            role: 'administrator',
            grant: true,
          },
          'Attempt',
        ),
        AccessError,
      );
      await assert.rejects(
        administer(
          firstToken,
          { kind: 'status', id: firstActor.id, state: 'inactive' },
          'Attempt',
        ),
        AccessError,
      );
      await assert.rejects(
        administer(
          firstToken,
          {
            kind: 'permission',
            role: 'administrator',
            permission: 'roles.manage',
            grant: false,
          },
          'Attempt',
        ),
        AccessError,
      );
    },
  );
  await t.test(
    'multiple roles compose permissions and role changes revoke sessions',
    async () => {
      for (const role of ['sales', 'support'])
        await administer(
          firstToken,
          { kind: 'membership', id: user.id, role, grant: true },
          'Assignment',
        );
      assert.equal(await principal(db, employeeToken), null);
      await administer(
        firstToken,
        {
          kind: 'permission',
          role: 'sales',
          permission: 'users.read',
          grant: true,
        },
        'Directory access',
      );
      const token = await signIn(staff);
      assert.ok(token);
      assert.deepEqual((await principal(db, token))?.roles.sort(), [
        'sales',
        'support',
      ]);
      assert.ok((await directory(token, 1)).length);
      await assert.rejects(roleDirectory(token, 1), AccessError);
      await administer(
        firstToken,
        {
          kind: 'permission',
          role: 'sales',
          permission: 'users.read',
          grant: false,
        },
        'Remove directory access',
      );
      assert.equal(await principal(db, token), null);
    },
  );
  await t.test(
    'suspension, inactivity, logout and expiry invalidate access',
    async () => {
      for (const state of ['suspended', 'inactive'] as const) {
        await administer(
          firstToken,
          { kind: 'status', id: user.id, state },
          'Offboarding test',
        );
        assert.equal(await signIn(staff), null);
        await administer(
          firstToken,
          { kind: 'status', id: user.id, state: 'active' },
          'Return to workforce',
        );
      }
      const token = await signIn(staff);
      assert.ok(token);
      await revoke(token);
      assert.equal(await principal(db, token), null);
      const expired = await signIn(staff);
      assert.ok(expired);
      await db.orm.public.Session.where({ digest: digest(expired) }).update({
        expiresAt: new Date(0),
      });
      assert.equal(await principal(db, expired), null);
    },
  );
  await t.test(
    'competing administrator suspensions preserve one active administrator',
    async () => {
      await administer(
        firstToken,
        { kind: 'membership', id: user.id, role: 'administrator', grant: true },
        'Second administrator',
      );
      const other = await signIn(staff);
      assert.ok(other);
      const outcomes = await Promise.allSettled([
        administer(
          firstToken,
          { kind: 'status', id: user.id, state: 'suspended' },
          'Concurrent offboarding',
        ),
        administer(
          other,
          { kind: 'status', id: firstActor.id, state: 'suspended' },
          'Concurrent offboarding',
        ),
      ]);
      assert.equal(outcomes.filter((r) => r.status === 'fulfilled').length, 1);
      assert.equal(
        [await principal(db, firstToken), await principal(db, other)].filter(
          Boolean,
        ).length,
        1,
      );
      assert.ok(
        await db.orm.public.AuditLog.where({
          action: 'employee.suspended',
        }).first(),
      );
      assert.equal(
        await db.orm.public.Session.where({ digest: firstToken }).first(),
        null,
      );
    },
  );
  await t.test(
    'administrator identity repair updates subject, revokes sessions, preserves access, and audits',
    async () => {
      const activeIsFirst = Boolean(await principal(db, firstToken));
      const activeAdmin = activeIsFirst
        ? { id: firstActor.id, ...first }
        : { id: user.id, ...staff };
      const suspendedAdmin = activeIsFirst
        ? { id: user.id, ...staff }
        : { id: firstActor.id, ...first };

      const currentAdmin = await signIn(activeAdmin);
      assert.ok(currentAdmin);
      const actorBefore = await principal(db, currentAdmin);
      assert.ok(actorBefore);
      assert.equal(actorBefore.id, activeAdmin.id);

      await assert.rejects(
        repairIdentity(
          {
            id: suspendedAdmin.id,
            email: suspendedAdmin.email,
            subject: 'repaired-suspended',
            reason: 'Suspended admin should fail',
          },
          'fixture-operator',
        ),
        InputError,
      );
      await assert.rejects(
        repairIdentity(
          {
            id: activeAdmin.id,
            email: 'wrong@kodernet.com',
            subject: 'repaired-subject',
            reason: 'Mismatched email should fail',
          },
          'fixture-operator',
        ),
        InputError,
      );
      await assert.rejects(
        repairIdentity(
          {
            id: activeAdmin.id,
            email: activeAdmin.email,
            subject: suspendedAdmin.subject,
            reason: 'Duplicate subject should fail',
          },
          'fixture-operator',
        ),
        InputError,
      );
      await assert.rejects(
        repairIdentity(
          {
            id: activeAdmin.id,
            email: activeAdmin.email,
            subject: activeAdmin.subject,
            reason: 'No-op subject should fail',
          },
          'fixture-operator',
        ),
        InputError,
      );

      const nonAdmin = {
        name: 'Support Employee',
        email: 'support@kodernet.com',
        subject: 'fixture-support',
      };
      assert.ok(await signIn(nonAdmin));
      const nonAdminUser = await db.orm.public.User.where({
        email: nonAdmin.email,
      }).firstOrThrow();
      await assert.rejects(
        repairIdentity(
          {
            id: nonAdminUser.id,
            email: nonAdmin.email,
            subject: 'repaired-support',
            reason: 'Non-admin should fail',
          },
          'fixture-operator',
        ),
        AccessError,
      );

      await assert.rejects(
        repairIdentity(
          { id: activeAdmin.id, email: activeAdmin.email, subject: 'wrong-mode', reason: 'Mode check' },
          'fixture-operator', 'employee',
        ),
        AccessError,
      );

      const repairedId = await repairIdentity(
        {
          id: activeAdmin.id,
          email: activeAdmin.email,
          subject: 'repaired-admin-subject',
          reason: 'Correct wrong bootstrap Google subject',
        },
        'fixture-operator',
      );
      assert.equal(repairedId, activeAdmin.id);
      assert.equal(await principal(db, currentAdmin), null);
      assert.equal(await signIn(activeAdmin), null);

      const repairedToken = await signIn({ ...activeAdmin, subject: 'repaired-admin-subject' });
      assert.ok(repairedToken);
      const actorAfter = await principal(db, repairedToken);
      assert.ok(actorAfter);
      assert.equal(actorAfter.id, actorBefore.id);
      assert.deepEqual(actorAfter.roles.sort(), actorBefore.roles.sort());
      assert.deepEqual(
        actorAfter.permissions.sort(),
        actorBefore.permissions.sort(),
      );

      const auditEntry = await db.orm.public.AuditLog.where({
        action: 'administrator.identity.repaired',
        target: String(activeAdmin.id),
      }).first();
      assert.ok(auditEntry);
      assert.equal(auditEntry.actorId, null);
      assert.ok(auditEntry.reason.includes('fixture-operator'));
      assert.ok(auditEntry.reason.includes('Correct wrong bootstrap Google subject'));
    },
  );
});

test('legacy emails and racing subjects cannot silently bind to an existing account', async () => {
  const profile = { name: 'New hire', email: 'legacy@kodernet.com', subject: 'legacy-claim' };
  const legacy = await db.orm.public.User.create({ email: 'Legacy@Kodernet.com' });
  assert.equal(await signIn(profile), null);
  assert.equal(await db.orm.public.ExternalIdentity.where({ userId: legacy.id }).first(), null);
  assert.equal((await db.orm.public.User.where({ id: legacy.id }).first())?.approved, false);

  const repair = { ...profile, id: legacy.id, reason: 'Independently verified legacy owner' };
  await repairIdentity(repair, 'fixture-operator', 'employee');
  assert.equal(await signIn(profile), null);
  assert.equal((await db.orm.public.ExternalIdentity.where({ issuer, subject: profile.subject }).first())?.userId, legacy.id);
  assert.equal((await db.orm.public.Employee.where({ userId: legacy.id }).first())?.active, false);
  assert.ok(await db.orm.public.AuditLog.where({ action: 'employee.identity.repaired', target: String(legacy.id) }).first());

  const fresh = { ...profile, email: 'contested@kodernet.com' };
  const tokens = await Promise.all(['one', 'two'].map((subject) => signIn({ ...fresh, subject })));
  assert.equal(tokens.filter(Boolean).length, 1);
});

test('a failure issuing the session rolls back the entire first sign-in', async () => {
  const profile = { name: 'Rollback', email: 'rollback@kodernet.com', subject: 'rollback' };
  const fixture = new Client({ connectionString: process.env.DATABASE_URL });
  await fixture.connect();
  try {
    // The suite owns this isolated database. Fail the last audit write after session insertion.
    await fixture.query(`ALTER TABLE "AuditLog" ADD CONSTRAINT fixture_session_failure
      CHECK (action <> 'signin.accepted') NOT VALID`);
    const counts = () => fixture.query(`SELECT
      (SELECT count(*) FROM "User") AS users, (SELECT count(*) FROM "Employee") AS employees,
      (SELECT count(*) FROM "ExternalIdentity") AS bindings, (SELECT count(*) FROM "Session") AS sessions,
      (SELECT count(*) FROM "AuditLog") AS audits`);
    const before = await counts();
    await assert.rejects(signIn(profile));
    assert.deepEqual((await counts()).rows, before.rows);
  } finally {
    await fixture.query('ALTER TABLE "AuditLog" DROP CONSTRAINT IF EXISTS fixture_session_failure');
    await fixture.end();
  }
  assert.ok(await signIn(profile));
});

test('a browser attempt is consumed at most once and expires', async () => {
  for (const expired of [false, true]) {
    const token = secret();
    await db.orm.public.SignInAttempt.create({
      digest: digest(token),
      state: 'state',
      nonce: 'nonce',
      verifier: 'verifier',
      expiresAt: new Date(Date.now() + (expired ? -60000 : 60000)),
    });
    const claims = await Promise.all([
      consumeAttempt(token),
      consumeAttempt(token),
    ]);
    assert.equal(claims.filter(Boolean).length, expired ? 0 : 1);
  }
});

test('OIDC code exchange enforces signed claims and browser binding', async (t) => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const jwk = {
    ...publicKey.export({ format: 'jwk' }),
    kid: 'fixture',
    alg: 'RS256',
    use: 'sig',
  };
  const config = new oidc.Configuration(
    {
      issuer,
      token_endpoint: issuer + '/token',
      jwks_uri: issuer + '/keys',
      id_token_signing_alg_values_supported: ['RS256'],
    },
    'test-client',
    'fixture-secret',
  );
  oidc.enableNonRepudiationChecks(config);
  const now = Math.floor(Date.now() / 1000);
  const base = {
    iss: issuer,
    aud: 'test-client',
    sub: 'subject',
    iat: now,
    exp: now + 3600,
    nonce: 'bound-nonce',
    email: 'staff@kodernet.com',
    hd: 'kodernet.com',
    email_verified: true,
  };
  const attempt = {
    state: 'expected-state',
    nonce: base.nonce,
    verifier: oidc.randomPKCECodeVerifier(),
  };
  const callback = new URL(
    'http://localhost:3000/api/auth/google/callback?code=fixture&state=expected-state',
  );
  let claims: Record<string, unknown> = base;
  let invalidSignature = false;
  config[oidc.customFetch] = async (url, options) => {
    if (String(url).endsWith('/keys')) return Response.json({ keys: [jwk] });
    assert.ok(String(url).endsWith('/token'));
    assert.equal(
      new URLSearchParams(String(options?.body)).get('code_verifier'),
      attempt.verifier,
    );
    const part = (v: unknown) =>
      Buffer.from(JSON.stringify(v)).toString('base64url');
    const body = part({ alg: 'RS256', kid: 'fixture' }) + '.' + part(claims);
    const signature = invalidSignature
      ? 'AA'
      : rsaSign('RSA-SHA256', Buffer.from(body), privateKey).toString(
          'base64url',
        );
    return Response.json({
      token_type: 'Bearer',
      access_token: 'fixture',
      id_token: body + '.' + signature,
    });
  };
  assert.deepEqual(await exchange(config, callback, attempt), {
    subject: 'subject', email: base.email, name: base.email,
  });
  claims = { ...base, email: 'STAFF@KODERNET.COM', name: 'Staff Member' };
  assert.deepEqual(await exchange(config, callback, attempt), {
    subject: 'subject', email: base.email, name: 'Staff Member',
  });
  for (const [key, value] of Object.entries({
    iss: 'https://wrong.invalid',
    aud: 'other',
    exp: now - 3600,
    nonce: 'wrong',
    hd: 'wrong.invalid',
    email_verified: false,
    email: 'personal@gmail.com',
  })) {
    await t.test('rejects invalid ' + key, async () => {
      claims = { ...base, [key]: value };
      await assert.rejects(exchange(config, callback, attempt));
    });
  }
  claims = base;
  await assert.rejects(
    exchange(config, callback, { ...attempt, state: 'wrong' }),
  );
  invalidSignature = true;
  await assert.rejects(exchange(config, callback, attempt));
  assert.throws(() => verifiedGoogleIdentity({ ...base, hd: undefined }));
  for (const email of ['a@@kodernet.com', 'a@kodernet.com.invalid', '..@kodernet.com', 'a<b>@kodernet.com']) {
    assert.throws(() => verifiedGoogleIdentity({ ...base, email }));
  }
});

test('origin() and TLS CA helpers normalize Vercel and Aiven settings safely', () => {
  const prevOrigin = process.env.APP_ORIGIN;
  const prevVercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  try {
    process.env.APP_ORIGIN = ' https://kodernet-one.vercel.app/ ';
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    assert.equal(origin(), 'https://kodernet-one.vercel.app');

    delete process.env.APP_ORIGIN;
    process.env.VERCEL_PROJECT_PRODUCTION_URL = 'kodernet-one.vercel.app/';
    assert.equal(origin(), 'https://kodernet-one.vercel.app');

    process.env.APP_ORIGIN = 'http://kodernet-one.vercel.app';
    assert.throws(() => origin(), /Invalid APP_ORIGIN/);

    delete process.env.APP_ORIGIN;
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    assert.throws(() => origin(), /APP_ORIGIN is required/);
  } finally {
    if (prevOrigin === undefined) delete process.env.APP_ORIGIN;
    else process.env.APP_ORIGIN = prevOrigin;
    if (prevVercelProd === undefined) delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    else process.env.VERCEL_PROJECT_PRODUCTION_URL = prevVercelProd;
  }

  assert.equal(
    normalizeCaPem('-----BEGIN CERTIFICATE-----\\nABC\\n-----END CERTIFICATE-----'),
    '-----BEGIN CERTIFICATE-----\nABC\n-----END CERTIFICATE-----',
  );
  const b64 = Buffer.from('-----BEGIN CERTIFICATE-----\nXYZ\n-----END CERTIFICATE-----').toString('base64');
  assert.equal(
    normalizeCaPem(b64),
    '-----BEGIN CERTIFICATE-----\nXYZ\n-----END CERTIFICATE-----',
  );
  assert.throws(() => normalizeCaPem('not-a-cert'), /Invalid DATABASE_SSL_CA/);

  const cleaned = stripSslQueryParams(
    'postgresql://u:p@db.aivencloud.com:12345/defaultdb?sslmode=require&sslrootcert=ca.pem&application_name=app',
  );
  assert.equal(cleaned.sslDisabled, false);
  assert.equal(
    cleaned.connectionString,
    'postgresql://u:p@db.aivencloud.com:12345/defaultdb?application_name=app',
  );

  const disabled = stripSslQueryParams('postgresql://u:p@localhost:5432/db?sslmode=disable');
  assert.equal(disabled.sslDisabled, true);
});
