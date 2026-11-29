import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { administer, bootstrap } from '@/modules/identity/admin';
import { AccessError, InputError } from '@/modules/identity/policy';
import { principal, signIn } from '@/modules/identity/store';
import {
  ackPosCommand,
  activatePosLicense,
  ingestPosHeartbeat,
  ingestPosLogs,
  registerPosDevice,
  validatePosLicense,
} from '@/modules/licensing/pos-protocol';
import {
  deleteUnusedLicense,
  dispatchDeviceCommands,
  extendLicenseInstallment,
  generateLicenses,
  getDeviceDetail,
  getLicensingWorkspace,
  revealLicenseKey,
  setLicenseActive,
  unbindLicense,
} from '@/modules/licensing/service';
import { db } from '@/prisma/db';

async function createSessionForSubject(subject: string): Promise<string> {
  const token = await signIn(subject);
  assert.ok(token, `Could not sign in subject ${subject}`);
  return token;
}

after(() => db.close());

test('licensing lifecycle, POS wire protocol compatibility, concurrency and RBAC', async (t) => {
  const adminInput = {
    name: 'Licensing Admin',
    email: 'lic-admin@kodernet.com',
    subject: 'sub-lic-admin',
    department: 'Management',
  };
  await bootstrap(adminInput, 'licensing-fixture');
  const adminToken = await createSessionForSubject(adminInput.subject);
  const adminActor = await principal(db, adminToken);
  assert.ok(adminActor);
  assert.ok(adminActor.permissions.includes('licensing.read'));
  assert.ok(adminActor.permissions.includes('licensing.manage'));
  assert.ok(adminActor.permissions.includes('devices.command'));

  // Create viewer (licensing.read only), commander (licensing.read + devices.command), and unprivileged user
  await administer(
    adminToken,
    {
      kind: 'role',
      role: 'lic-viewer',
      name: 'License Viewer',
    },
    'Create viewer role',
  );
  await administer(
    adminToken,
    {
      kind: 'permission',
      role: 'lic-viewer',
      permission: 'licensing.read',
      grant: true,
    },
    'Grant read permission',
  );

  await administer(
    adminToken,
    {
      kind: 'role',
      role: 'device-operator',
      name: 'Device Operator',
    },
    'Create operator role',
  );
  await administer(
    adminToken,
    {
      kind: 'permission',
      role: 'device-operator',
      permission: 'licensing.read',
      grant: true,
    },
    'Grant read permission',
  );
  await administer(
    adminToken,
    {
      kind: 'permission',
      role: 'device-operator',
      permission: 'devices.command',
      grant: true,
    },
    'Grant command permission',
  );

  await administer(
    adminToken,
    {
      kind: 'approve',
      input: {
        name: 'Support Viewer',
        email: 'lic-viewer@kodernet.com',
        subject: 'sub-lic-viewer',
        department: 'Support',
      },
    },
    'Onboard viewer',
  );
  const viewerUser = await db.orm.public.User.where({
    email: 'lic-viewer@kodernet.com',
  }).first();
  assert.ok(viewerUser);
  await administer(
    adminToken,
    {
      kind: 'membership',
      id: viewerUser.id,
      role: 'lic-viewer',
      grant: true,
    },
    'Assign viewer role',
  );

  await administer(
    adminToken,
    {
      kind: 'approve',
      input: {
        name: 'Device Commander',
        email: 'lic-commander@kodernet.com',
        subject: 'sub-lic-commander',
        department: 'Support',
      },
    },
    'Onboard commander',
  );
  const commanderUser = await db.orm.public.User.where({
    email: 'lic-commander@kodernet.com',
  }).first();
  assert.ok(commanderUser);
  await administer(
    adminToken,
    {
      kind: 'membership',
      id: commanderUser.id,
      role: 'device-operator',
      grant: true,
    },
    'Assign commander role',
  );

  await administer(
    adminToken,
    {
      kind: 'approve',
      input: {
        name: 'No Licensing Access',
        email: 'no-lic@kodernet.com',
        subject: 'sub-no-lic',
        department: 'Sales',
      },
    },
    'Onboard unprivileged user',
  );

  const viewerToken = await createSessionForSubject('sub-lic-viewer');
  const commanderToken = await createSessionForSubject('sub-lic-commander');
  const noAccessToken = await createSessionForSubject('sub-no-lic');

  let oneYearKey = '';
  let oneYearId = 0;
  let sixMonthKey = '';
  let sixMonthId = 0;
  let unusedKeyId = 0;

  await t.test('RBAC boundaries and key masking in SSR workspace view', async () => {
    await assert.rejects(
      getLicensingWorkspace(noAccessToken),
      AccessError,
    );
    await assert.rejects(
      generateLicenses(viewerToken, { type: '1year', count: 1 }),
      AccessError,
    );
    await assert.rejects(
      generateLicenses(commanderToken, { type: '1year', count: 1 }),
      AccessError,
    );

    const gen1 = await generateLicenses(adminToken, {
      type: '1year',
      count: 2,
      customerName: 'Ceylon Bakehouse',
      notes: 'POS bundle',
    });
    assert.equal(gen1.keys.length, 2);
    for (const k of gen1.keys) {
      assert.match(k.key, /^BAKE-[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){3}$/);
    }
    oneYearId = gen1.keys[0].id;
    oneYearKey = gen1.keys[0].key;
    unusedKeyId = gen1.keys[1].id;

    const gen6 = await generateLicenses(adminToken, {
      type: '6month',
      count: 1,
      customerName: 'Kandy Pastries',
    });
    sixMonthId = gen6.keys[0].id;
    sixMonthKey = gen6.keys[0].key;

    // SSR workspace view MUST NEVER contain unmasked activation keys.
    const view = await getLicensingWorkspace(viewerToken);
    const serialized = JSON.stringify(view);
    assert.equal(serialized.includes(oneYearKey), false);
    assert.equal(serialized.includes(sixMonthKey), false);
    assert.equal(view.summary.unusedLicenses, 3);

    // Reveal key requires licensing.manage and does not log the secret string in AuditLog.
    await assert.rejects(revealLicenseKey(viewerToken, oneYearId), AccessError);
    await assert.rejects(revealLicenseKey(commanderToken, oneYearId), AccessError);
    const revealed = await revealLicenseKey(adminToken, oneYearId);
    assert.equal(revealed.key, oneYearKey);

    const revealAudit = await db.orm.public.AuditLog.where({
      action: 'license.key_revealed',
    }).first();
    assert.ok(revealAudit);
    assert.equal(revealAudit.reason.includes(oneYearKey), false);
    assert.equal(revealAudit.target.includes(oneYearKey), false);
  });

  await t.test('atomic POS key activation, duplicate guard, and legacy_machine_id migration', async () => {
    const reg = await registerPosDevice(
      {
        machine_id: 'MACH-WIN-001',
        hostname: 'BAKERY-POS-1',
        cpu_model: 'Intel Core i5',
        platform: 'win32',
        os_version: '10.0.22631',
        arch: 'x64',
        total_ram_gb: 16,
        app_version: '2.0.14',
        trial_started_at: '2026-11-28T10:00:00.000Z',
      },
      '127.0.0.1',
    );
    assert.equal(reg.status, 200);

    // Concurrent activation race on the same unused key -> exactly one wins, one gets 409.
    const [a1, a2] = await Promise.all([
      activatePosLicense({ key: oneYearKey, machine_id: 'MACH-WIN-001' }, '10.0.0.1'),
      activatePosLicense({ key: oneYearKey, machine_id: 'MACH-WIN-002' }, '10.0.0.2'),
    ]);
    const statuses = [a1.status, a2.status].sort((x, y) => x - y);
    assert.deepEqual(statuses, [200, 409]);

    const winnerMachineId = a1.status === 200 ? 'MACH-WIN-001' : 'MACH-WIN-002';
    const winnerBody = a1.status === 200 ? a1.body : a2.body;
    assert.equal(winnerBody.success, true);
    assert.equal(winnerBody.type, '1year');
    assert.ok(typeof winnerBody.expires_at === 'string');

    // Same-machine reinstall activation is idempotent.
    const sameRes = await activatePosLicense(
      { key: oneYearKey, machine_id: winnerMachineId },
      '10.0.0.5',
    );
    assert.equal(sameRes.status, 200);
    assert.equal(sameRes.body.success, true);

    // Unknown key -> 404
    const badRes = await activatePosLicense(
      { key: 'BAKE-2222-3333-4444-5555', machine_id: 'MACH-WIN-001' },
      null,
    );
    assert.equal(badRes.status, 404);

    // Legacy hardware ID rebind migrates license binding cleanly.
    const rebindRes = await activatePosLicense(
      {
        key: oneYearKey,
        machine_id: 'MACH-SHA256-001',
        legacy_machine_id: winnerMachineId,
      },
      '10.0.0.9',
    );
    assert.equal(rebindRes.status, 200);
    assert.equal(rebindRes.body.success, true);

    const boundLicense = await db.orm.public.PosLicense.where({
      id: oneYearId,
    }).first();
    assert.equal(boundLicense?.machineId, 'MACH-SHA256-001');
  });

  await t.test('validation, lock/unlock kill-switch, deactivation and expiry', async () => {
    const okVal = await validatePosLicense(
      { key: oneYearKey, machine_id: 'MACH-SHA256-001' },
      '10.0.0.9',
    );
    assert.equal(okVal.body.valid, true);
    assert.equal(okVal.body.locked, false);

    // Non-commander rejected; commander allowed.
    await assert.rejects(
      dispatchDeviceCommands(viewerToken, {
        machineIds: ['MACH-SHA256-001'],
        type: 'lock',
        reason: 'Not permitted',
      }),
      AccessError,
    );

    // Destructive lock requires explicit reason.
    await assert.rejects(
      dispatchDeviceCommands(commanderToken, {
        machineIds: ['MACH-SHA256-001'],
        type: 'lock',
      }),
      InputError,
    );

    await dispatchDeviceCommands(commanderToken, {
      machineIds: ['MACH-SHA256-001'],
      type: 'lock',
      payload: { reason: 'Overdue invoice INV-88' },
      reason: 'Finance lock request',
    });

    const lockedVal = await validatePosLicense(
      { key: oneYearKey, machine_id: 'MACH-SHA256-001' },
      null,
    );
    assert.equal(lockedVal.body.valid, true);
    assert.equal(lockedVal.body.locked, true);
    assert.equal(lockedVal.body.lock_reason, 'Overdue invoice INV-88');

    // Unlock clears installation lock flag and enqueues unlock command.
    await dispatchDeviceCommands(commanderToken, {
      machineIds: ['MACH-SHA256-001'],
      type: 'unlock',
      reason: 'Payment confirmed',
    });

    const unlockedVal = await validatePosLicense(
      { key: oneYearKey, machine_id: 'MACH-SHA256-001' },
      null,
    );
    assert.equal(unlockedVal.body.valid, true);
    assert.equal(unlockedVal.body.locked, false);

    // Deactivated license rejects activation (403) and validation (valid: false).
    await setLicenseActive(adminToken, {
      licenseId: oneYearId,
      isActive: false,
      reason: 'Refunded order',
    });
    const deactAct = await activatePosLicense(
      { key: oneYearKey, machine_id: 'MACH-SHA256-001' },
      null,
    );
    assert.equal(deactAct.status, 403);
    const deactVal = await validatePosLicense(
      { key: oneYearKey, machine_id: 'MACH-SHA256-001' },
      null,
    );
    assert.equal(deactVal.body.valid, false);

    await setLicenseActive(adminToken, {
      licenseId: oneYearId,
      isActive: true,
      reason: 'Restored after resolution',
    });

    // Expired check
    await db.orm.public.PosLicense.where({ id: oneYearId }).updateAndCount({
      expiresAt: new Date(Date.now() - 3600_000),
    });
    const expVal = await validatePosLicense(
      { key: oneYearKey, machine_id: 'MACH-SHA256-001' },
      null,
    );
    assert.equal(expVal.body.valid, false);
    assert.equal(expVal.body.expired, true);
  });

  await t.test('installment extension, lifetime auto-upgrade, unbind re-activation guard and delete guard', async () => {
    const act6 = await activatePosLicense(
      { key: sixMonthKey, machine_id: 'MACH-6MO-001' },
      '10.0.0.20',
    );
    assert.equal(act6.status, 200);
    const beforeLic = await db.orm.public.PosLicense.where({
      id: sixMonthId,
    }).first();
    assert.equal(beforeLic?.installmentsPaid, 1);

    // Stale concurrency token rejected
    await assert.rejects(
      extendLicenseInstallment(adminToken, {
        licenseId: sixMonthId,
        count: 1,
        expectedInstallmentsPaid: 99,
        reason: 'Mismatch check',
      }),
      InputError,
    );

    // Missing reason rejected
    await assert.rejects(
      extendLicenseInstallment(adminToken, {
        licenseId: sixMonthId,
        count: 1,
        reason: '   ',
      }),
      InputError,
    );

    // Unbind preserves prior activatedAt/expiresAt/installmentsPaid when re-activated on replacement device!
    const origExpiry = beforeLic!.expiresAt!.toISOString();
    await unbindLicense(adminToken, {
      licenseId: sixMonthId,
      reason: 'Motherboard replacement',
    });
    const reAct = await activatePosLicense(
      { key: sixMonthKey, machine_id: 'MACH-6MO-REPLACED' },
      '10.0.0.21',
    );
    assert.equal(reAct.status, 200);
    assert.equal(reAct.body.expires_at, origExpiry);

    // Extend remaining 5 cycles -> reaches 6/6 -> auto-converts to lifetime (expiresAt = null)
    const ext = await extendLicenseInstallment(adminToken, {
      licenseId: sixMonthId,
      count: 5,
      expectedInstallmentsPaid: 1,
      reason: 'Full settlement verified on bank slip #9021',
    });
    assert.equal(ext.upgradedToLifetime, true);
    assert.equal(ext.type, 'lifetime');
    assert.equal(ext.expiresAt, null);
    assert.equal(ext.installmentsPaid, 6);

    // Delete guard: activated key fails, unused key succeeds.
    await assert.rejects(
      deleteUnusedLicense(adminToken, {
        licenseId: sixMonthId,
        reason: 'Should fail on activated license',
      }),
      InputError,
    );
    await deleteUnusedLicense(adminToken, {
      licenseId: unusedKeyId,
      reason: 'Cancelled duplicate order',
    });
    assert.equal(
      await db.orm.public.PosLicense.where({ id: unusedKeyId }).first(),
      null,
    );
  });

  await t.test('heartbeat resilience, telemetry storage, concurrent command skip-locked delivery & ack', async () => {
    // Out-of-order log push on an unregistered machineId auto-upserts installation cleanly.
    const logRes = await ingestPosLogs(
      {
        machine_id: 'MACH-OOR-001',
        logs: [
          {
            level: 'error',
            category: 'sync',
            message: 'Cloud sync socket timed out',
            meta: { retry: 2 },
            created_at: '2026-11-29T06:00:00.000Z',
          },
          {
            level: 'BOGUS_LEVEL',
            category: 'pos',
            message: 'Drawer opened',
          },
        ],
      },
      '10.0.0.55',
    );
    assert.equal(logRes.status, 200);
    assert.equal(logRes.body.inserted, 2);

    // Queue commands on MACH-SHA256-001 (from earlier, lock + unlock already exist; queue another message)
    await dispatchDeviceCommands(commanderToken, {
      machineIds: ['MACH-SHA256-001'],
      type: 'message',
      payload: { title: 'Support note', body: 'Backup completed', severity: 'info' },
      reason: 'Notify cashier',
    });

    // Full rich heartbeat payload
    const hbRes = await ingestPosHeartbeat(
      {
        machine_id: 'MACH-SHA256-001',
        health: {
          db_size_mb: 48.25,
          disk_free_gb: 112.5,
          disk_total_gb: 256,
          ram_used_gb: 6.4,
          uptime_seconds: 86415,
          app_version: '2.0.15',
          last_backup_at: '2026-11-29T02:00:00.000Z',
        },
        stats: {
          sales_today: 42,
          revenue_today: 84520.5,
          sales_total: 1940,
          revenue_total: 3920410.75,
          product_count: 318,
          customer_count: 145,
        },
        users: [
          { id: 1, username: 'cashier1', name: 'Nimali Perera', role: 'cashier', active: true },
          { id: 'uuid-mgr-2', username: 'manager', name: 'Kasun Silva', role: 'manager', active: true },
        ],
        branches: [
          { id: 'b-main', name: 'Main Bakery', address: 'Dalada Veediya, Kandy', phone: '0812223344', is_default: true, active: true },
        ],
        daily: [
          { date: '2026-11-28', sales_count: 39, revenue: 72100 },
          { date: '2026-11-29', sales_count: 42, revenue: 84520.5 },
        ],
      },
      '10.0.0.10',
    );
    assert.equal(hbRes.status, 200);
    assert.equal(hbRes.body.ok, true);
    const cmds = hbRes.body.commands as { id: number; type: string }[];
    assert.equal(cmds.length, 3); // lock, unlock, message

    // Second heartbeat on same device delivers 0 duplicate commands; also handles corrupt telemetry without dropping command delivery!
    await dispatchDeviceCommands(commanderToken, {
      machineIds: ['MACH-SHA256-001'],
      type: 'force_sync',
      reason: 'Verify command delivery under corrupt telemetry',
    });

    const [pollA, pollB] = await Promise.all([
      ingestPosHeartbeat(
        {
          machine_id: 'MACH-SHA256-001',
          health: { uptime_seconds: 'not-a-number' },
          daily: [{ date: '9999-99-99', sales_count: -1, revenue: 'NaN' }],
        },
        null,
      ),
      ingestPosHeartbeat(
        {
          machine_id: 'MACH-SHA256-001',
        },
        null,
      ),
    ]);
    const deliveredTotal =
      (pollA.body.commands as unknown[]).length +
      (pollB.body.commands as unknown[]).length;
    assert.equal(deliveredTotal, 1);

    // Ack delivered command with ownership enforcement (wrong machine_id updates 0 rows)
    const msgCmd = cmds.find((c) => c.type === 'message')!;
    const wrongAck = await ackPosCommand({
      machine_id: 'MACH-OOR-001',
      command_id: msgCmd.id,
      success: true,
      result: 'spoof attempt',
    });
    assert.equal(wrongAck.body.updated, 0);

    const validAck = await ackPosCommand({
      machine_id: 'MACH-SHA256-001',
      command_id: msgCmd.id,
      success: true,
      result: { displayed: true },
    });
    assert.equal(validAck.body.updated, 1);

    // Verify DeviceDetailView projection (masked license, exact numeric decimals, synced users/branches/daily)
    const detail = await getDeviceDetail(viewerToken, 'MACH-SHA256-001');
    assert.ok(detail);
    assert.equal(detail.device.salesToday, 42);
    assert.equal(detail.device.revenueToday, '84520.50');
    assert.equal(detail.posUsers.length, 2);
    assert.equal(detail.posBranches.length, 1);
    assert.equal(detail.dailyTelemetry.length, 2);
    assert.equal(JSON.stringify(detail).includes(oneYearKey), false);
    const ackedCmd = detail.commands.find((c) => c.id === msgCmd.id);
    assert.equal(ackedCmd?.status, 'acked');

    // Heartbeat removing one POS user prunes stale PosDeviceUser row cleanly
    await ingestPosHeartbeat(
      {
        machine_id: 'MACH-SHA256-001',
        users: [{ id: 1, username: 'cashier1', name: 'Nimali Perera', role: 'cashier', active: true }],
      },
      null,
    );
    const detailAfterPrune = await getDeviceDetail(viewerToken, 'MACH-SHA256-001');
    assert.equal(detailAfterPrune?.posUsers.length, 1);
    assert.equal(detailAfterPrune?.device.posUserCount, 1);
  });

  await t.test('administrator role retains full permissions even before RolePermission rows are backfilled', async () => {
    await db.orm.public.RolePermission.where({
      roleKey: 'administrator',
      permissionKey: 'licensing.read',
    }).deleteAndCount();

    const restoredActor = await principal(db, adminToken);
    assert.ok(restoredActor);
    assert.ok(restoredActor.roles.includes('administrator'));
    assert.ok(restoredActor.permissions.includes('licensing.read'));
    assert.ok(restoredActor.permissions.includes('licensing.manage'));
    assert.ok(restoredActor.permissions.includes('devices.command'));

    const view = await getLicensingWorkspace(adminToken);
    assert.ok(view.summary.totalDevices >= 1);
  });
});
