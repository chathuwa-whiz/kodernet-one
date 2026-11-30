import { expect, test, type Page } from '@playwright/test';

async function googleSignIn(page: Page, sub: string, email: string) {
  await page.route('**/api/auth/google/start', async (route) => {
    const initiation = await route.fetch({ maxRedirects: 0 });
    expect(initiation.status()).toBe(303);
    const authorization = new URL(initiation.headers().location);
    expect(authorization.origin + authorization.pathname).toBe(
      'https://accounts.google.com/auth',
    );
    const query = authorization.searchParams;
    expect(query.get('code_challenge_method')).toBe('S256');
    const callback = new URL(query.get('redirect_uri')!);
    const grant = {
      sub,
      email,
      nonce: query.get('nonce'),
      challenge: query.get('code_challenge'),
    };
    callback.searchParams.set(
      'code',
      Buffer.from(JSON.stringify(grant)).toString('base64url'),
    );
    callback.searchParams.set('state', query.get('state')!);
    await route.fulfill({
      response: initiation,
      status: 303,
      headers: { ...initiation.headers(), location: callback.href },
    });
  });
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
}

test('unknown managed employee is denied and anonymous requests are protected', async ({
  page,
  request,
}) => {
  await page.goto('/users');
  await expect(page).toHaveURL(/\/sign-in$/);
  await googleSignIn(page, 'unlinked', 'unlinked@kodernet.com');
  await expect(
    page.getByRole('heading', { name: 'Access denied' }),
  ).toBeVisible();
  expect(
    (
      await request.post('/api/auth/logout', {
        headers: { origin: 'https://untrusted.invalid' },
      })
    ).status(),
  ).toBe(403);
});

test('administrator onboards an employee, grants a role and signs out on mobile', async ({
  page,
  browser,
}) => {
  await googleSignIn(page, 'browser-admin', 'admin@kodernet.com');
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await page.getByRole('button', { name: 'Expand sidebar' }).click();
  await page
    .getByRole('button', { name: 'Switch light or dark theme' })
    .click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.getByRole('link', { name: 'Roles', exact: true }).click();
  const createRole = page
    .locator('details')
    .filter({ has: page.locator('summary', { hasText: 'Create role' }) });
  await createRole.locator('summary').click();
  await createRole.getByLabel('Role key').fill('installer');
  await createRole.getByLabel('Display name').fill('Installer');
  await createRole.getByLabel('Reason').fill('Installation staff');
  await createRole.getByRole('button', { name: 'Create role' }).click();
  await expect(createRole.getByText('Change saved.')).toBeVisible();
  await page.getByRole('link', { name: 'Users', exact: true }).click();
  const form = page
    .locator('details')
    .filter({ has: page.locator('summary', { hasText: 'Approve employee' }) });
  await form.locator('summary').click();
  await form.getByLabel('Employee name').fill('Staff Member');
  await form.getByLabel('Company email').fill('staff@kodernet.com');
  await form.getByLabel('Verified Google subject').fill('browser-staff');
  await form.getByLabel('Reason').fill('Approved employee');
  await form.getByRole('button', { name: 'Approve employee' }).click();
  await expect(form.getByText('Change saved.')).toBeVisible();
  const row = page.getByRole('row').filter({ hasText: 'staff@kodernet.com' });
  const id = await row.getByRole('cell').first().innerText();
  const membership = page
    .locator('details')
    .filter({
      has: page.locator('summary', { hasText: 'Change role assignment' }),
    });
  await membership.locator('summary').click();
  await membership.getByLabel('User ID').fill(id);
  await membership.getByLabel('Role key').fill('installer');
  await membership.getByLabel('Reason').fill('Installation work');
  page.once('dialog', (d) => d.accept());
  await membership
    .getByRole('button', { name: 'Change role assignment' })
    .click();
  await expect(row).toContainText('installer');
  const staff = await browser.newPage({ baseURL: 'http://127.0.0.1:3187' });
  await googleSignIn(staff, 'browser-staff', 'staff@kodernet.com');
  await expect(staff.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  const staffNav = staff.getByLabel('Workspace navigation').first();
  await expect(
    staffNav.getByRole('link', { name: 'Users', exact: true }),
  ).toHaveCount(0);
  await expect(
    staffNav.getByRole('link', { name: 'Licensing', exact: true }),
  ).toHaveCount(0);
  await staff.goto('/users');
  await expect(staff).toHaveURL(/access-denied$/);
  await staff.goto('/roles');
  await expect(staff).toHaveURL(/access-denied$/);
  await staff.goto('/licensing');
  await expect(staff).toHaveURL(/access-denied$/);
  await staff.close();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page
    .getByRole('dialog')
    .getByRole('link', { name: 'Dashboard' })
    .click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  const summary = page.locator('summary[aria-label="Employee profile"]');
  await summary.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/sign-in$/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/sign-in$/);
});

test('interactive control center switches systems, probes health and fits every viewport', async ({
  page,
}) => {
  const shotDir = process.env.SCREENSHOT_DIR;
  await page.setViewportSize({ width: 1440, height: 900 });
  await googleSignIn(page, 'browser-admin', 'admin@kodernet.com');
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

  const nav = page.getByLabel('Workspace navigation').first();
  await expect(
    nav.getByRole('heading', { name: 'Administration' }),
  ).toHaveCount(0);
  await expect(
    nav.getByRole('heading', { name: 'Connected systems' }),
  ).toHaveCount(0);

  const inspector = page.getByLabel('Selected system details');
  await expect(
    inspector.getByRole('heading', { name: 'Workforce & Access' }),
  ).toBeVisible();

  await page.getByRole('button', { name: /Sales Pipeline/ }).click();
  await expect(
    inspector.getByRole('heading', { name: 'Sales Pipeline' }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    inspector.getByRole('link', { name: /Open Sales/ }),
  ).toHaveAttribute('href', '/sales');
  await expect(
    inspector.getByRole('link', { name: 'Finance', exact: true }),
  ).toHaveAttribute('href', '/finance');

  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByText(/Connected \(\d+ ms\)/)).toBeVisible();

  if (shotDir) {
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await page.waitForTimeout(450);
    await page.screenshot({
      path: `${shotDir}/dashboard-1440-light.png`,
      fullPage: true,
    });
  }

  await page.getByRole('button', { name: 'Open connected apps' }).click();
  await expect(page.getByText('Kodernet One apps')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Quick jump and search' }).click();
  await expect(
    page.getByPlaceholder('Search systems, directory, or actions…'),
  ).toBeVisible();
  await page.keyboard.press('Escape');

  const ecosystem = page.getByRole('region', { name: 'Kodernet ecosystem' });
  await ecosystem.getByRole('tab', { name: 'Live' }).click();
  await expect(
    page.getByRole('button', { name: /Sales Pipeline/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /CRM & Customers/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Inventory & Stock/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Marketing & Growth/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /People & HR/ }),
  ).toBeVisible();
  await ecosystem.getByRole('tab', { name: 'All' }).click();

  await page.getByLabel('Filter connected systems').fill('Licensing');
  await expect(
    page.getByRole('button', { name: /Licensing & Devices/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Clear system filter' }).click();

  const desktopOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(desktopOverflow).toBe(false);

  if (shotDir) {
    await page
      .getByRole('button', { name: 'Switch light or dark theme' })
      .click();
    await page.waitForTimeout(250);
    await page.screenshot({
      path: `${shotDir}/dashboard-1440-dark.png`,
      fullPage: true,
    });
    await page
      .getByRole('button', { name: 'Switch light or dark theme' })
      .click();
  }

  await page.setViewportSize({ width: 768, height: 1024 });
  const tabletOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(tabletOverflow).toBe(false);
  if (shotDir) {
    await page.waitForTimeout(250);
    await page.screenshot({
      path: `${shotDir}/dashboard-768-light.png`,
      fullPage: true,
    });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(mobileOverflow).toBe(false);
  if (shotDir) {
    await page.waitForTimeout(250);
    await page.screenshot({
      path: `${shotDir}/dashboard-390-light.png`,
      fullPage: true,
    });
  }

  await page.getByRole('button', { name: /Licensing & Devices/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(
    sheet.getByRole('heading', { name: 'Licensing & Devices' }),
  ).toBeVisible();
  if (shotDir) {
    await page.waitForTimeout(250);
    await page.screenshot({
      path: `${shotDir}/dashboard-390-sheet.png`,
    });
  }

  // Navigate directly to a connected business module page at its clean top-level URL.
  await page.getByRole('button', { name: 'Close' }).click().catch(() => {});
  await page.goto('/sales');
  await expect(page).toHaveURL(/\/sales$/);
  await expect(
    page.getByRole('heading', { name: 'Sales Pipeline' }),
  ).toBeVisible();
});

test('interactive users directory inspects, assigns roles via inspector and fits every viewport', async ({
  page,
}) => {
  const shotDir = process.env.SCREENSHOT_DIR;
  await page.setViewportSize({ width: 1440, height: 900 });
  await googleSignIn(page, 'browser-admin', 'admin@kodernet.com');
  await page.getByRole('link', { name: 'Users', exact: true }).click();
  await expect(page).toHaveURL(/\/users$/);
  await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible();

  await page.getByRole('button', { name: 'Onboard employee' }).click();
  const onboard = page
    .locator('details')
    .filter({ has: page.locator('summary', { hasText: 'Approve employee' }) });
  await expect(onboard).toHaveAttribute('open', '');
  await onboard.getByLabel('Employee name').fill('Kasun Perera');
  await onboard.getByLabel('Company email').fill('kasun@kodernet.com');
  await onboard.getByLabel('Verified Google subject').fill('browser-kasun');
  await onboard.getByLabel('Department (optional)').fill('Support');
  await onboard.getByLabel('Reason').fill('New support hire');
  await onboard.getByRole('button', { name: 'Approve employee' }).click();
  await expect(onboard.getByText('Change saved.')).toBeVisible();

  const kasunRow = page.getByRole('row').filter({ hasText: 'kasun@kodernet.com' });
  await kasunRow.click();

  const inspector = page.getByLabel('Selected employee controls');
  await expect(
    inspector.getByRole('heading', { name: 'Kasun Perera' }),
  ).toBeVisible();
  await inspector.getByLabel('Role', { exact: true }).selectOption('sales');
  await inspector.getByRole('button', { name: 'Role onboarding' }).click();
  page.once('dialog', (d) => d.accept());
  await inspector.getByRole('button', { name: 'Apply role change' }).click();
  await expect(inspector.getByText('Change saved.')).toBeVisible();
  await expect(kasunRow).toContainText('sales');

  if (shotDir) {
    await page.evaluate(() => {
      (document.activeElement as HTMLElement)?.blur();
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
    await page.waitForTimeout(300);
    await page.screenshot({
      path: `${shotDir}/users-1440-light.png`,
      fullPage: true,
    });
    await page
      .getByRole('button', { name: 'Switch light or dark theme' })
      .click();
    await page.waitForTimeout(250);
    await page.screenshot({
      path: `${shotDir}/users-1440-dark.png`,
      fullPage: true,
    });
    await page
      .getByRole('button', { name: 'Switch light or dark theme' })
      .click();
  }

  await page.getByLabel('Filter workforce accounts').fill('kasun@kodernet.com');
  await expect(kasunRow).toBeVisible();
  await page.getByRole('button', { name: 'Clear user filter' }).click();

  const desktopOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(desktopOverflow).toBe(false);

  await page.setViewportSize({ width: 768, height: 1024 });
  const tabletOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(tabletOverflow).toBe(false);
  if (shotDir) {
    await page.waitForTimeout(250);
    await page.screenshot({
      path: `${shotDir}/users-768-light.png`,
      fullPage: true,
    });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(mobileOverflow).toBe(false);
  if (shotDir) {
    await page.waitForTimeout(250);
    await page.screenshot({
      path: `${shotDir}/users-390-light.png`,
      fullPage: true,
    });
  }

  await page.getByRole('button', { name: /Kasun Perera/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(
    sheet.getByRole('heading', { name: 'Kasun Perera' }),
  ).toBeVisible();
  if (shotDir) {
    await page.waitForTimeout(250);
    await page.screenshot({
      path: `${shotDir}/users-390-sheet.png`,
    });
  }
});

test('POS endpoints, licensing control center and device console work across viewports', async ({
  page,
  request,
}) => {
  // Exercise backward-compatible POS HTTP API endpoints with CORS headers.
  const machineId = 'MACH-E2E-KANDY-01';
  const regRes = await request.post('/api/register', {
    data: {
      machine_id: machineId,
      hostname: 'KANDY-BAKERY-01',
      cpu_model: 'Intel i5-12400',
      platform: 'win32',
      os_version: '10.0.22631',
      arch: 'x64',
      total_ram_gb: 16,
      app_version: '2.0.15',
      trial_started_at: '2026-11-28T08:00:00.000Z',
    },
  });
  expect(regRes.status()).toBe(200);
  expect(regRes.headers()['access-control-allow-origin']).toBe('*');

  const hbInitial = await request.post('/api/heartbeat', {
    data: {
      machine_id: machineId,
      health: {
        db_size_mb: 34.5,
        disk_free_gb: 128.4,
        disk_total_gb: 256.0,
        ram_used_gb: 5.2,
        uptime_seconds: 93600,
        app_version: '2.0.15',
        last_backup_at: '2026-11-29T01:30:00.000Z',
      },
      stats: {
        sales_today: 28,
        revenue_today: 46500.75,
        sales_total: 842,
        revenue_total: 1420500.25,
        product_count: 215,
        customer_count: 96,
      },
      users: [
        {
          id: 1,
          username: 'cashier1',
          name: 'Ruwan Perera',
          role: 'cashier',
          active: true,
        },
      ],
      branches: [
        {
          id: 'main',
          name: 'Peradeniya Rd Branch',
          address: '124 Peradeniya Rd, Kandy',
          phone: '0812388900',
          is_default: true,
          active: true,
        },
      ],
      daily: [{ date: '2026-11-29', sales_count: 28, revenue: 46500.75 }],
    },
  });
  expect(hbInitial.status()).toBe(200);

  const logsRes = await request.post('/api/logs', {
    data: {
      machine_id: machineId,
      logs: [
        {
          level: 'warn',
          category: 'printer',
          message: 'Thermal receipt roll near end',
          meta: { port: 'USB001' },
        },
      ],
    },
  });
  expect(logsRes.status()).toBe(200);

  // Sign in as admin and navigate via sidebar Licensing link.
  await googleSignIn(page, 'browser-admin', 'admin@kodernet.com');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page
    .getByLabel('Workspace navigation')
    .first()
    .getByRole('link', { name: 'Licensing', exact: true })
    .click();
  await expect(page).toHaveURL(/\/licensing$/);
  await expect(
    page.getByRole('heading', { name: 'Licensing & Devices' }),
  ).toBeVisible();
  await expect(page.getByText('KANDY-BAKERY-01').first()).toBeVisible();

  // Generate a new 1-year key via interactive dialog.
  await page.getByRole('button', { name: 'Generate keys' }).click();
  const genDialog = page.getByRole('dialog', { name: 'Generate POS license keys' });
  await genDialog
    .getByPlaceholder('e.g. Ceylon Bakehouse - Kandy')
    .fill('Ceylon Bakehouse E2E');
  await genDialog.getByRole('button', { name: 'Generate license keys' }).click();
  const generatedCode = genDialog.locator('code').first();
  await expect(generatedCode).toHaveText(/^BAKE-/);
  const rawGeneratedKey = (await generatedCode.textContent())!.trim();
  await genDialog.getByRole('button', { name: 'Close' }).click();

  // Activate via POS HTTP endpoint on the registered machine.
  const actRes = await request.post('/api/activate', {
    data: { key: rawGeneratedKey, machine_id: machineId },
  });
  expect(actRes.status()).toBe(200);
  const actBody = await actRes.json();
  expect(actBody.success).toBe(true);

  await page.reload();

  // Switch to License keys tab, verify raw key is masked by default and reveals only on demand.
  await page.getByRole('tab', { name: /License keys/ }).click();
  expect(await page.content()).not.toContain(rawGeneratedKey);
  await expect(
    page.getByText(`BAKE-••••-••••-••••-${rawGeneratedKey.slice(-4)}`).first(),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Reveal key' }).click();
  await expect(page.getByText(rawGeneratedKey)).toBeVisible();

  // Capture desktop 1440px light & dark screenshots.
  await page.getByRole('tab', { name: /Devices/ }).click();
  await expect(page.getByText('Customer POS telemetry')).toBeVisible();

  const desktopOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(desktopOverflow).toBe(false);

  const shotDir = process.env.SCREENSHOT_DIR;
  if (shotDir) {
    await page.waitForTimeout(250);
    await page.screenshot({
      path: `${shotDir}/licensing-1440-light.png`,
      fullPage: true,
    });
    await page
      .getByRole('button', { name: 'Switch light or dark theme' })
      .click();
    await page.waitForTimeout(250);
    await page.screenshot({
      path: `${shotDir}/licensing-1440-dark.png`,
      fullPage: true,
    });
    await page
      .getByRole('button', { name: 'Switch light or dark theme' })
      .click();
  }

  // Queue a broadcast message command from the desktop device inspector and ack it via POS endpoint.
  const inspector = page.getByLabel('Selected terminal inspector');
  await inspector.getByLabel('Command').selectOption('message');
  await inspector
    .getByPlaceholder('Write instructions to show on the POS terminal...')
    .fill('Scheduled cloud check complete');
  await inspector.getByRole('button', { name: /Queue broadcast message/ }).click();
  await expect(inspector.getByText(/Queued "message" command/)).toBeVisible();

  const hbCmds = await request.post('/api/heartbeat', {
    data: { machine_id: machineId },
  });
  expect(hbCmds.status()).toBe(200);
  const hbJson = await hbCmds.json();
  expect(hbJson.commands.length).toBeGreaterThanOrEqual(1);
  const cmdId = hbJson.commands[0].id;
  const ackRes = await request.post('/api/commands/ack', {
    data: {
      machine_id: machineId,
      command_id: cmdId,
      success: true,
      result: 'Displayed OK',
    },
  });
  expect(ackRes.status()).toBe(200);

  // Navigate to dedicated device console page and verify acked status + customer telemetry framing.
  await page.getByRole('link', { name: 'Inspect', exact: true }).first().click();
  await expect(page).toHaveURL(/\/licensing\/devices\//);
  await expect(
    page.getByText('Customer shop figures, not Kodernet revenue'),
  ).toBeVisible();
  await expect(page.getByText('Acknowledged')).toBeVisible();

  await page.getByRole('tab', { name: /Daily telemetry/ }).click();
  await expect(page.getByText('2026-11-29')).toBeVisible();

  await page.getByRole('tab', { name: /POS users & branches/ }).click();
  await expect(page.getByText('Ruwan Perera')).toBeVisible();
  await expect(page.getByText('Peradeniya Rd Branch (Default)')).toBeVisible();

  // Back to /licensing to test 768px tablet & 390px mobile responsiveness + inspector sheet.
  await page.getByRole('link', { name: 'Back to Licensing & Devices' }).click();
  await expect(page).toHaveURL(/\/licensing$/);

  await page.setViewportSize({ width: 768, height: 1024 });
  const tabletOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(tabletOverflow).toBe(false);
  if (shotDir) {
    await page.waitForTimeout(250);
    await page.screenshot({
      path: `${shotDir}/licensing-768-light.png`,
      fullPage: true,
    });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(mobileOverflow).toBe(false);
  if (shotDir) {
    await page.waitForTimeout(250);
    await page.screenshot({
      path: `${shotDir}/licensing-390-light.png`,
      fullPage: true,
    });
  }

  await page.getByRole('button', { name: /KANDY-BAKERY-01/ }).first().click();
  const mobileSheet = page.getByRole('dialog');
  await expect(
    mobileSheet.getByRole('heading', { name: 'Terminal inspector' }),
  ).toBeVisible();
  if (shotDir) {
    await page.waitForTimeout(250);
    await page.screenshot({
      path: `${shotDir}/licensing-390-sheet.png`,
    });
  }
});

test('finance statement form entry, duplicate refusal and review work across viewports', async ({
  page,
}) => {
  const shotDir = process.env.SCREENSHOT_DIR;
  await googleSignIn(page, 'browser-admin', 'admin@kodernet.com');
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await page.goto('/finance');
  await expect(
    page.getByRole('heading', { name: 'Finance Management' }),
  ).toBeVisible();
  await expect(page.getByText('No source accounts yet.')).toBeVisible();

  await page.getByRole('button', { name: 'Add source account' }).click();
  const accountDialog = page.getByRole('dialog');
  await accountDialog.getByLabel('Account code').fill('e2e-sampath');
  await accountDialog.getByLabel('Display name').fill('Synthetic current account');
  await accountDialog.getByLabel('Last 4 digits').fill('4321');
  await accountDialog.getByRole('button', { name: 'Create account' }).click();
  await expect(accountDialog.getByText('Account E2E-SAMPATH created.')).toBeVisible();
  await page.keyboard.press('Escape');
  const accounts = page.locator('[data-ui="finance-accounts-table"]');
  await expect(accounts.getByText('E2E-SAMPATH')).toBeVisible();
  await expect(accounts.getByText(/••4321/)).toBeVisible();

  const entryForm = page.locator('[data-ui="statement-entry-form"]');
  await expect(entryForm.locator('input[type="file"]')).toHaveCount(0);
  await entryForm.getByLabel('Statement label (optional)').fill('E2E Nov statement');

  await entryForm.getByLabel('Entry 1 date').fill('2026-11-01');
  await entryForm.getByLabel('Entry 1 type').selectOption('credit');
  await entryForm.getByLabel('Entry 1 amount').fill('2,500.75');
  await entryForm.getByLabel('Entry 1 balance after').fill('2500.75');
  await entryForm.getByLabel('Entry 1 description').fill('Synthetic customer transfer');
  await entryForm.getByLabel('Entry 1 reference').fill('E2E-FT-1');

  await entryForm.getByRole('button', { name: 'Add row' }).click();
  await entryForm.getByLabel('Entry 2 date').fill('2026-11-02');
  await entryForm.getByLabel('Entry 2 type').selectOption('debit');
  await entryForm.getByLabel('Entry 2 amount').fill('40.25');
  await entryForm.getByLabel('Entry 2 balance after').fill('2460.50');
  await entryForm.getByLabel('Entry 2 description').fill('Synthetic bank charge');

  const preview = entryForm.locator('[data-ui="statement-entry-preview"]');
  await expect(preview.getByText('+LKR 2,500.75')).toBeVisible();
  await expect(preview.getByText('−LKR 40.25')).toBeVisible();

  await entryForm.getByRole('button', { name: 'Save statement' }).click();
  await expect(entryForm.getByText('Recorded 2 entries: 2 new.')).toBeVisible();

  const summary = page.locator('[data-ui="finance-summary"]');
  await expect(summary.getByText('LKR 2,500.75')).toBeVisible();
  await expect(summary.getByText('LKR 40.25')).toBeVisible();
  const transactions = page.locator('[data-ui="finance-transactions-table"]');
  await expect(transactions.getByText('Synthetic customer transfer')).toBeVisible();
  await expect(transactions.getByText('1 Nov 2026').filter({ visible: true })).toBeVisible();
  await expect(page.locator('[data-ui="finance-statements-table"]').getByText(/E2E Nov statement/)).toBeVisible();

  // Conflicting reference on a subsequent submission is rejected cleanly.
  await entryForm.getByLabel('Entry 1 date').fill('2026-11-01');
  await entryForm.getByLabel('Entry 1 amount').fill('999.00');
  await entryForm.getByLabel('Entry 1 description').fill('Synthetic customer transfer');
  await entryForm.getByLabel('Entry 1 reference').fill('E2E-FT-1');
  await entryForm.getByRole('button', { name: 'Save statement' }).click();
  await expect(entryForm.getByText(/already recorded with different details/)).toBeVisible();

  const chargeRow = transactions.getByRole('row').filter({ hasText: 'Synthetic bank charge' });
  await chargeRow.getByRole('button', { name: /Review transaction/ }).click();
  const reviewDialog = page.getByRole('dialog');
  await reviewDialog.getByLabel('New status').selectOption('exception');
  await reviewDialog.getByLabel(/^Note/).fill('Charge not in the agreed tariff');
  await reviewDialog.getByRole('button', { name: 'Save review' }).click();
  await expect(reviewDialog).toBeHidden();
  await page.getByRole('link', { name: /^Exceptions/ }).click();
  await expect(page).toHaveURL(/status=exception/);
  await expect(transactions.getByText('Charge not in the agreed tariff')).toBeVisible();
  await expect(transactions.getByText('Synthetic customer transfer')).toBeHidden();

  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
    if (shotDir) {
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${shotDir}/finance-${width}.png`, fullPage: true });
    }
  }
});

test('sales lead becomes a confirmed order and large discounts block self-approval', async ({
  page,
}) => {
  const shotDir = process.env.SCREENSHOT_DIR;
  await page.setViewportSize({ width: 1440, height: 900 });
  await googleSignIn(page, 'browser-admin', 'admin@kodernet.com');
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await page.goto('/sales');
  await expect(page.getByRole('heading', { name: 'Sales Pipeline' })).toBeVisible();
  await expect(page.getByText('No leads yet.')).toBeVisible();

  async function newLead(business: string) {
    await page.goto('/sales');
    await page.getByRole('button', { name: 'New lead' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Business name').fill(business);
    await dialog.getByLabel('Contact person').fill('Synthetic Contact');
    await dialog.getByLabel('Phone', { exact: true }).fill('+94 77 000 0000');
    await dialog.getByLabel(/^Estimated value/).fill('120000.00');
    await dialog.getByRole('button', { name: 'Create lead' }).click();
    await expect(page).toHaveURL(/\/sales\/leads\/\d+$/);
    await expect(page.getByRole('heading', { name: business })).toBeVisible();
  }

  async function draftQuotation(discount: string) {
    await page.getByRole('link', { name: 'New quotation' }).click();
    await expect(page).toHaveURL(/\/sales\/quotations\/new\?lead=\d+$/);
    await page.getByLabel('Line 1 description').fill('Kodernet POS licence');
    await page.getByLabel('Line 1 unit price').fill('100000.00');
    await page.getByLabel('Line 1 discount').fill(discount);
    await page.getByRole('button', { name: 'Add custom line' }).click();
    await page.getByLabel('Line 2 description').fill('On-site installation');
    await page.getByLabel('Line 2 unit price').fill('0.50');
  }

  // 5% discount: no approval step, ends in a confirmed order.
  await newLead('E2E Bakery');
  await draftQuotation('5000.00');
  const summary = page.locator('[data-ui="quote-summary"]');
  await expect(summary.getByText('LKR 100,000.50')).toBeVisible();
  await expect(summary.getByText('LKR 95,000.50')).toBeVisible();
  await expect(page.getByText(/need approval/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page).toHaveURL(/\/sales\/quotations\/\d+$/);
  await expect(page.getByRole('heading', { name: /^QT-\d+$/ })).toBeVisible();
  const actions = page.locator('[data-ui="quotation-actions"]');
  await actions.getByRole('button', { name: 'Submit' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByText('Issued', { exact: true }).first()).toBeVisible();
  await actions.getByRole('button', { name: 'Mark accepted' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mark accepted' }).click();
  await expect(actions.getByRole('button', { name: 'Confirm order' })).toBeVisible();
  await actions.getByRole('button', { name: 'Confirm order' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm order' }).click();
  await expect(page).toHaveURL(/\/sales\/orders\/\d+$/);
  await expect(page.getByRole('heading', { name: /^SO-\d+$/ })).toBeVisible();
  const totals = page.locator('[data-ui="order-totals"]');
  await expect(totals.getByText('LKR 95,000.50')).toBeVisible();
  await expect(page.locator('[data-ui="order-lines"]').getByText('On-site installation')).toBeVisible();

  // Invoice and payment claim: a claim is not money, and its author cannot verify it.
  await page.getByRole('button', { name: 'Issue invoice' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Issue invoice' }).click();
  const orderInvoice = page.locator('[data-ui="order-invoice"]');
  await expect(orderInvoice.getByText('LKR 95,000.50').first()).toBeVisible();
  await orderInvoice.getByRole('link', { name: /^Open INV-\d+$/ }).click();
  await expect(page).toHaveURL(/\/finance\/invoices\/\d+$/);
  const invoiceUrl = page.url();
  const invoiceAmounts = page.locator('[data-ui="invoice-amounts"]');
  await expect(invoiceAmounts.locator('[data-amount="balance"]')).toHaveText('LKR 95,000.50');
  await page.getByRole('button', { name: 'Record payment claim' }).click();
  const claimDialog = page.getByRole('dialog');
  await claimDialog.getByLabel(/^Amount/).fill('40000.00');
  await claimDialog.getByRole('button', { name: 'Record claim' }).click();
  await expect(page.locator('[data-ui="invoice-claims"]').getByText(/^PC-\d+$/)).toBeVisible();
  await expect(invoiceAmounts.locator('[data-amount="claimed"]')).toHaveText('LKR 40,000.00');
  await expect(invoiceAmounts.locator('[data-amount="verified"]')).toHaveText('LKR 0.00');
  await expect(invoiceAmounts.locator('[data-amount="balance"]')).toHaveText('LKR 95,000.50');
  await expect(page.getByRole('button', { name: 'Verify' })).toBeDisabled();
  await page.goto('/finance/receivables');
  await expect(page.locator('[data-ui="claims-queue"]').getByText(/PC-\d+/)).toBeVisible();
  await expect(page.locator('[data-ui="invoices-table"]').getByText('E2E Bakery')).toBeVisible();

  await page.goto('/sales');
  const pipeline = page.locator('[data-ui="sales-pipeline"]');
  await expect(pipeline.getByRole('link', { name: /Won\s*1/ })).toBeVisible();
  await page.goto('/sales?view=orders');
  await expect(page.locator('[data-ui="sales-orders-table"]').getByText('E2E Bakery')).toBeVisible();

  // 30% discount: waits for an approver and the creator cannot approve it.
  await newLead('E2E Large Discount Ltd');
  await draftQuotation('30000.00');
  await expect(page.getByText(/need approval from a different person/)).toBeVisible();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page).toHaveURL(/\/sales\/quotations\/\d+$/);
  await actions.getByRole('button', { name: 'Submit' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByText(/you cannot approve your own quotation/)).toBeVisible();
  await expect(actions.getByRole('button', { name: 'Approve discount' })).toHaveCount(0);

  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/sales', '/sales?view=quotations']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: 'Sales Pipeline' })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow, `${path} at ${width}px`).toBe(false);
      if (shotDir) {
        await page.waitForTimeout(250);
        await page.screenshot({
          path: `${shotDir}/sales-${path.includes('quotations') ? 'quotations' : 'pipeline'}-${width}.png`,
          fullPage: true,
        });
      }
    }
    for (const path of ['/finance/receivables', new URL(invoiceUrl).pathname]) {
      await page.goto(path);
      await expect(page.locator('h1').first()).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow, `${path} at ${width}px`).toBe(false);
      if (shotDir) {
        await page.waitForTimeout(250);
        await page.screenshot({
          path: `${shotDir}/${path.includes('invoices') ? 'invoice' : 'receivables'}-${width}.png`,
          fullPage: true,
        });
      }
    }
  }
});

test('product catalog manages SKUs, price history, bundles and feeds quotations across viewports', async ({
  page,
}) => {
  await googleSignIn(page, 'browser-admin', 'admin@kodernet.com');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page
    .getByLabel('Workspace navigation')
    .first()
    .getByRole('link', { name: 'Products', exact: true })
    .click();
  await expect(page).toHaveURL(/\/products$/);

  // Add standalone hardware component (redirects to /products/[id]).
  await page.locator('[data-ui="add-product"]').click();
  let dialog = page.getByRole('dialog', { name: 'Add product' });
  await dialog.getByLabel('SKU').fill('E2E-PRN-80');
  await dialog.getByLabel('Kind').selectOption('hardware');
  await dialog.getByLabel('Name').fill('E2E 80mm Thermal Printer');
  await dialog.getByLabel('Currency').fill('LKR');
  await dialog.getByLabel('List price (before tax)').fill('35000.00');
  await dialog.getByLabel('Unit cost (optional)').fill('24000.00');
  await dialog.getByRole('button', { name: 'Add product' }).click();
  await expect(page).toHaveURL(/\/products\/\d+$/);
  await expect(page.getByRole('heading', { name: 'E2E-PRN-80' })).toBeVisible();

  // Return to /products and add bundle product (redirects to /products/[id]).
  await page.goto('/products');
  await page.locator('[data-ui="add-product"]').click();
  dialog = page.getByRole('dialog', { name: 'Add product' });
  await dialog.getByLabel('SKU').fill('E2E-POS-KIT');
  await dialog.getByLabel('Kind').selectOption('software');
  await dialog.getByLabel('Name').fill('E2E Bakery Starter Kit');
  await dialog.getByLabel('Currency').fill('LKR');
  await dialog.getByLabel('List price (before tax)').fill('80000.00');
  await dialog
    .getByLabel('This is a bundle (a fixed set of other products)')
    .check();
  await dialog.getByRole('button', { name: 'Add product' }).click();
  await expect(page).toHaveURL(/\/products\/\d+$/);
  await expect(page.getByRole('heading', { name: 'E2E-POS-KIT' })).toBeVisible();
  const productUrl = page.url();

  // Add component and append price history entry on bundle detail page.
  await page.locator('[data-ui="add-component"]').click();
  dialog = page.getByRole('dialog', { name: 'Add a component' });
  const componentVal = await dialog
    .locator('select[name="componentId"] option', { hasText: 'E2E-PRN-80' })
    .getAttribute('value');
  await dialog.locator('select[name="componentId"]').selectOption(componentVal!);
  await dialog.getByLabel('Quantity per bundle').fill('2');
  await dialog.getByRole('button', { name: 'Add component' }).click();
  await expect(page.locator('[data-ui="bundle-components"]')).toContainText('E2E-PRN-80');
  if (await dialog.isVisible()) await page.keyboard.press('Escape');

  await page.locator('[data-ui="set-price"]').click();
  dialog = page.getByRole('dialog', { name: 'Set a new price' });
  await dialog.getByLabel('List price (before tax)').fill('85000.00');
  await dialog.getByLabel('Reason (shown in the price history)').fill('Q4 bundle pricing');
  await dialog.getByRole('button', { name: 'Record new price' }).click();
  await expect(page.locator('[data-amount="list-price"]')).toContainText('85,000.00');
  await expect(page.locator('[data-ui="price-history"]')).toContainText('Q4 bundle pricing');
  if (await dialog.isVisible()) await page.keyboard.press('Escape');

  // Responsive check across desktop/tablet/mobile on /products and /products/[id].
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/products', new URL(productUrl).pathname]) {
      await page.goto(path);
      await expect(page.locator('h1').first()).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow, `${path} at ${width}px`).toBe(false);
    }
  }

  // Feed catalogue bundle directly into a Sales quotation (Create lead redirects to /sales/leads/[id]).
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/sales');
  await page.getByRole('button', { name: 'New lead' }).click();
  dialog = page.getByRole('dialog', { name: 'New lead' });
  await dialog.getByLabel('Business name').fill('Colombo E2E Bistro');
  await dialog.getByLabel('Contact person').fill('Dinithi Perera');
  await dialog.getByLabel('Phone', { exact: true }).fill('+94 77 555 8899');
  await dialog.getByRole('button', { name: 'Create lead' }).click();
  await expect(page).toHaveURL(/\/sales\/leads\/\d+$/);
  await expect(page.getByRole('heading', { name: 'Colombo E2E Bistro' })).toBeVisible();

  await page.getByRole('link', { name: 'New quotation' }).click();
  await expect(page).toHaveURL(/\/sales\/quotations\/new\?lead=\d+$/);

  const kitVal = await page
    .locator('[data-ui="add-from-catalogue"] option', { hasText: 'E2E-POS-KIT' })
    .getAttribute('value');
  await page.locator('[data-ui="add-from-catalogue"]').selectOption(kitVal!);
  await page.getByRole('button', { name: 'Remove line 1' }).click();
  await expect(page.locator('[data-ui="quote-summary"]')).toContainText('85,000.00');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page).toHaveURL(/\/sales\/quotations\/\d+$/);
  await expect(page.getByText('Software · E2E-POS-KIT')).toBeVisible();
});

test('CRM Customer 360 converts leads, manages contacts, links POS licenses and fits viewports', async ({
  page,
}) => {
  await googleSignIn(page, 'browser-admin', 'admin@kodernet.com');
  await page.setViewportSize({ width: 1440, height: 900 });

  // Convert the Colombo E2E Bistro lead created in the previous test (redirects to /customers/[id]).
  await page.goto('/sales');
  await page.getByRole('link', { name: /Colombo E2E Bistro/ }).first().click();
  await expect(page).toHaveURL(/\/sales\/leads\/\d+$/);
  await page.locator('[data-ui="convert-lead"]').click();
  let dialog = page.getByRole('dialog', { name: 'Convert to customer' });
  await dialog.getByLabel('City (optional)').fill('Colombo');
  await dialog.getByRole('button', { name: 'Create customer account' }).click();
  await expect(page).toHaveURL(/\/customers\/\d+$/);
  const customerUrl = page.url();
  await expect(page.getByRole('heading', { name: 'Colombo E2E Bistro' })).toBeVisible();
  await expect(page.locator('[data-ui="customer-contacts"]')).toContainText('Dinithi Perera');
  await expect(page.locator('[data-ui="customer-leads"]')).toContainText('Colombo E2E Bistro');

  // Add second contact and swap primary.
  await page.locator('[data-ui="add-contact"]').click();
  dialog = page.getByRole('dialog', { name: 'Add contact' });
  await dialog.getByLabel('Name').fill('Sahan Silva');
  await dialog.getByLabel('Email').fill('sahan@bistro.invalid');
  await dialog.getByLabel('Make primary contact').check();
  await dialog.getByRole('button', { name: 'Add contact' }).click();
  await expect(page.locator('[data-ui="customer-contacts"]')).toContainText('Sahan Silva');
  if (await dialog.isVisible()) await page.keyboard.press('Escape');

  // Link POS license (created earlier) without exposing raw key.
  await page.locator('[data-ui="link-license"]').click();
  dialog = page.getByRole('dialog', { name: 'Link POS license' });
  const licVal = await dialog
    .locator('select[name="licenseId"] option:not([disabled])')
    .first()
    .getAttribute('value');
  await dialog.locator('select[name="licenseId"]').selectOption(licVal!);
  await dialog.getByRole('button', { name: 'Link license' }).click();
  await expect(page.locator('[data-ui="customer-licenses"]')).toContainText('BAKE-••••');
  if (await dialog.isVisible()) await page.keyboard.press('Escape');

  // Also create a direct customer on /customers (redirects to /customers/[id]) and test search filter.
  await page
    .getByLabel('Workspace navigation')
    .first()
    .getByRole('link', { name: 'Customers', exact: true })
    .click();
  await expect(page).toHaveURL(/\/customers$/);
  await page.locator('[data-ui="add-customer"]').click();
  dialog = page.getByRole('dialog', { name: 'New customer' });
  await dialog.getByLabel('Business name').fill('E2E Galle Roasters');
  await dialog.getByLabel('City (optional)').fill('Galle');
  await dialog.getByLabel('Primary contact name').fill('Thilina Gamage');
  await dialog.getByLabel('Phone').fill('+94 91 222 3344');
  await dialog.getByRole('button', { name: 'Create customer' }).click();
  await expect(page).toHaveURL(/\/customers\/\d+$/);
  await expect(page.getByRole('heading', { name: 'E2E Galle Roasters' })).toBeVisible();

  await page.goto('/customers');
  await page.getByLabel('Search customers').fill('Galle');
  await page.locator('[data-ui="customer-search"]').getByRole('button', { name: 'Search' }).click();
  await expect(page.getByText('E2E Galle Roasters')).toBeVisible();
  await expect(page.getByText('Colombo E2E Bistro')).toHaveCount(0);

  // Responsive overflow checks.
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/customers', new URL(customerUrl).pathname]) {
      await page.goto(path);
      await expect(page.locator('h1').first()).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow, `${path} at ${width}px`).toBe(false);
    }
  }
});

test('Finance Expenses enforces independent approval, matches recorded debits and fits viewports', async ({
  page,
  browser,
}) => {
  await googleSignIn(page, 'browser-admin', 'admin@kodernet.com');
  await page.setViewportSize({ width: 1440, height: 900 });

  let confirmCount = 0;
  page.on('dialog', (d) => {
    confirmCount += 1;
    return d.accept();
  });

  // Grant finance.read + finance.review to seeded finance role, and onboard reviewer Nimali.
  await page.goto('/roles');
  const permDetails = page
    .locator('details')
    .filter({ has: page.locator('summary', { hasText: 'Change role permission' }) });
  await permDetails.locator('summary').click();
  await permDetails.getByLabel('Role key').fill('finance');
  await permDetails.getByLabel('Permission').selectOption('finance.read');
  await permDetails.getByLabel('Reason').fill('Finance read for E2E reviewer');
  await permDetails.getByRole('button', { name: 'Change role permission' }).click();
  await expect(permDetails.getByText('Change saved.')).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: /\bfinance\b/ })).toContainText('finance.read');

  await permDetails.getByLabel('Role key').fill('finance');
  await permDetails.getByLabel('Permission').selectOption('finance.review');
  await permDetails.getByLabel('Reason').fill('Finance review for E2E reviewer');
  await permDetails.getByRole('button', { name: 'Change role permission' }).click();
  await expect(page.getByRole('row').filter({ hasText: /\bfinance\b/ })).toContainText('finance.review');

  await page.goto('/users');
  await page.getByRole('button', { name: 'Onboard employee' }).click();
  const onboard = page
    .locator('details')
    .filter({ has: page.locator('summary', { hasText: 'Approve employee' }) });
  await onboard.getByLabel('Employee name').fill('Nimali Costa');
  await onboard.getByLabel('Company email').fill('nimali@kodernet.com');
  await onboard.getByLabel('Verified Google subject').fill('browser-nimali');
  await onboard.getByLabel('Department (optional)').fill('Finance');
  await onboard.getByLabel('Reason').fill('E2E expense reviewer');
  await onboard.getByRole('button', { name: 'Approve employee' }).click();
  await expect(onboard.getByText('Change saved.')).toBeVisible();

  const nimaliRow = page.getByRole('row').filter({ hasText: 'nimali@kodernet.com' });
  await expect(nimaliRow).toBeVisible();
  await nimaliRow.click();
  const inspector = page.getByLabel('Selected employee controls');
  await inspector.getByLabel('Role', { exact: true }).selectOption('finance');
  await inspector.getByRole('button', { name: 'Role onboarding' }).click();
  await inspector.getByRole('button', { name: 'Apply role change' }).click();
  await expect(inspector.getByText('Change saved.')).toBeVisible();
  expect(confirmCount).toBe(3);

  // Record a bank account and outgoing statement debit on /finance.
  await page.goto('/finance');
  await page.getByRole('button', { name: 'Add source account' }).click();
  let dialog = page.getByRole('dialog', { name: 'Add source account' });
  await dialog.getByLabel('Account code').fill('E2E-OUT-BANK');
  await dialog.getByLabel('Display name').fill('E2E Outgoing Operating');
  await dialog.getByLabel('Currency').fill('LKR');
  await dialog.getByRole('button', { name: 'Create account' }).click();
  await expect(dialog.getByText('Account E2E-OUT-BANK created.')).toBeVisible();
  await page.keyboard.press('Escape');

  const stmtForm = page.locator('[data-ui="statement-entry-form"]');
  const outAccVal = await stmtForm
    .locator('select[name="accountId"] option', { hasText: 'E2E-OUT-BANK' })
    .getAttribute('value');
  await stmtForm.locator('select[name="accountId"]').selectOption(outAccVal!);
  await stmtForm.getByLabel('Entry 1 date').fill('2026-11-29');
  await stmtForm.getByLabel('Entry 1 type').selectOption('debit');
  await stmtForm.getByLabel('Entry 1 amount').fill('24500.00');
  await stmtForm.getByLabel('Entry 1 description').fill('Ceylon Printer House settlement');
  await stmtForm.getByLabel('Entry 1 reference').fill('DEBIT-EXP-1');
  await stmtForm.getByRole('button', { name: 'Save statement' }).click();
  await expect(stmtForm.getByRole('status')).toContainText(/Recorded/);

  // Submit expense as admin on /finance/expenses (redirects to /finance/expenses/[id]).
  await page.goto('/finance/expenses');
  await page.locator('[data-ui="submit-expense"]').click();
  dialog = page.getByRole('dialog', { name: 'Record expense' });
  await dialog.getByLabel('Vendor or payee').fill('Ceylon Printer House');
  await dialog.getByLabel('Category').selectOption('hardware_stock');
  await dialog.getByLabel('Description').fill('Thermal printers invoice');
  await dialog.getByLabel('Expense date').fill('2026-11-29');
  await dialog.getByLabel('Currency').fill('LKR');
  await dialog.getByLabel('Amount').fill('24500.00');
  await dialog.getByLabel('Bill or receipt reference (optional)').fill('INV-CPH-1');
  await dialog.getByRole('button', { name: 'Submit expense' }).click();
  await expect(page).toHaveURL(/\/finance\/expenses\/\d+$/);
  const expenseUrl = page.url();
  await expect(page.getByRole('heading', { name: 'Ceylon Printer House' })).toBeVisible();
  await expect(page.locator('[data-ui="approve-expense"]')).toBeDisabled();

  // Independent reviewer signs in via isolated context to approve & match bank debit.
  const reviewerCtx = await browser.newContext();
  const reviewerPage = await reviewerCtx.newPage();
  try {
    await reviewerPage.setViewportSize({ width: 1440, height: 900 });
    await googleSignIn(reviewerPage, 'browser-nimali', 'nimali@kodernet.com');
    await reviewerPage.goto(new URL(expenseUrl).pathname);

    await reviewerPage.locator('[data-ui="approve-expense"]').click();
    let rDialog = reviewerPage.getByRole('dialog');
    await rDialog.getByRole('button', { name: 'Approve expense' }).click();
    await expect(reviewerPage.getByText('Approved · unpaid')).toBeVisible();
    if (await rDialog.isVisible()) await reviewerPage.keyboard.press('Escape');

    await reviewerPage.locator('[data-ui="match-debit"]').click();
    rDialog = reviewerPage.getByRole('dialog');
    await rDialog
      .locator('label', { hasText: 'DEBIT-EXP-1' })
      .locator('input[type="radio"]')
      .check();
    await rDialog.getByRole('button', { name: 'Match bank debit' }).click();
    await expect(reviewerPage.locator('[data-amount="paid"]')).toContainText('24,500.00');
    await expect(reviewerPage.getByText('Paid', { exact: true }).first()).toBeVisible();
    if (await rDialog.isVisible()) await reviewerPage.keyboard.press('Escape');

    // Verify reversal restores unpaid balance cleanly.
    await reviewerPage.locator('[data-ui="reverse-expense-allocation"]').click();
    rDialog = reviewerPage.getByRole('dialog', { name: 'Reverse debit match' });
    await rDialog.getByLabel(/Reason/).fill('E2E reversal check');
    await rDialog.getByRole('button', { name: 'Reverse match' }).click();
    await expect(reviewerPage.getByText('Approved · unpaid')).toBeVisible();
  } finally {
    await reviewerCtx.close();
  }

  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/finance/expenses', new URL(expenseUrl).pathname]) {
      await page.goto(path);
      await expect(page.locator('h1').first()).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow, `${path} at ${width}px`).toBe(false);
    }
  }
});

test('Support & Field Ops manages tickets, PosInstallation handovers, warranties and cross-links across viewports', async ({
  page,
  request,
}) => {
  const machineId = 'MACH-E2E-SUP-01';
  const regRes = await request.post('/api/register', {
    data: {
      machine_id: machineId,
      hostname: 'E2E-SUPPORT-POS',
      platform: 'win32',
      os_version: '11.0',
      app_version: '4.3.0',
    },
  });
  expect(regRes.status()).toBe(200);

  await googleSignIn(page, 'browser-admin', 'admin@kodernet.com');
  await page.setViewportSize({ width: 1440, height: 900 });

  // Create an active customer for Support E2E (redirects to /customers/[id]).
  await page.goto('/customers');
  await page.locator('[data-ui="add-customer"]').click();
  let dialog = page.getByRole('dialog', { name: 'New customer' });
  await dialog.getByLabel('Business name').fill('E2E Kandy Mart');
  await dialog.getByLabel('City (optional)').fill('Kandy');
  await dialog.getByLabel('Primary contact name').fill('Kasun Wijeratne');
  await dialog.getByLabel('Phone').fill('+94 81 444 5566');
  await dialog.getByRole('button', { name: 'Create customer' }).click();
  await expect(page).toHaveURL(/\/customers\/\d+$/);
  const customerPath = new URL(page.url()).pathname;

  // Navigate to /support via sidebar.
  await page
    .getByLabel('Workspace navigation')
    .first()
    .getByRole('link', { name: 'Support', exact: true })
    .click();
  await expect(page).toHaveURL(/\/support$/);
  await expect(page.locator('[data-ui="support-summary"]')).toBeVisible();

  // 1. Open support ticket linked to PosInstallation, add note, and resolve with note.
  await page.locator('[data-ui="new-ticket"]').click();
  dialog = page.getByRole('dialog', { name: 'Open support ticket' });
  const custOption = await dialog
    .locator('select[name="customerId"] option', { hasText: 'E2E Kandy Mart' })
    .getAttribute('value');
  await dialog.locator('select[name="customerId"]').selectOption(custOption!);
  await dialog.locator('select[name="category"]').selectOption('hardware_fault');
  await dialog.locator('select[name="priority"]').selectOption('urgent');
  await dialog.locator('select[name="machineId"]').selectOption(machineId);
  await dialog.getByLabel('Subject').fill('Cash drawer not kicking after print');
  await dialog.getByLabel('Issue details').fill('Thermal printer fires cleanly, RJ11 kick drops.');
  await dialog.getByRole('button', { name: 'Open ticket' }).click();
  await expect(page).toHaveURL(/\/support\/tickets\/\d+$/);
  const ticketPath = new URL(page.url()).pathname;

  await expect(page.locator('[data-ui="support-device-card"]')).toContainText('E2E-SUPPORT-POS');
  const noteForm = page.locator('[data-ui="ticket-note-form"]');
  await noteForm.getByLabel('Add internal support note').fill('Checked 24V solenoid output.');
  await noteForm.getByRole('button', { name: 'Post note' }).click();
  await expect(page.locator('[data-ui="ticket-timeline"]')).toContainText('Checked 24V solenoid output.');

  await page.locator('[data-ui="ticket-status-btn"]').click();
  dialog = page.getByRole('dialog', { name: 'Update ticket status' });
  await dialog.locator('select[name="status"]').selectOption('resolved');
  await dialog.getByLabel('Resolution summary (required)').fill('Replaced RJ11 kick cable and tested 10 cycles.');
  await dialog.getByRole('button', { name: 'Save status' }).click();
  await expect(page.locator('[data-ui="ticket-timeline"]')).toContainText('Replaced RJ11 kick cable');
  if (await dialog.isVisible()) await page.keyboard.press('Escape');

  // 2. Schedule installation job -> start -> complete handover linked to PosInstallation.
  await page.goto('/support');
  await page.locator('[data-ui="new-installation"]').click();
  dialog = page.getByRole('dialog', { name: 'Schedule installation job' });
  await dialog.locator('select[name="customerId"]').selectOption(custOption!);
  await dialog.getByLabel('On-site contact name').fill('Kasun Wijeratne');
  await dialog.getByLabel('Contact phone (optional)').fill('+94 81 444 5566');
  await dialog.getByLabel('Installation site address').fill('210 Peradeniya Rd, Kandy');
  await dialog.getByRole('button', { name: 'Schedule job' }).click();
  await expect(page).toHaveURL(/\/support\/installations\/\d+$/);
  const installPath = new URL(page.url()).pathname;

  await page.locator('[data-ui="install-start-btn"]').click();
  dialog = page.getByRole('dialog', { name: 'Start installation' });
  await dialog.getByRole('button', { name: 'Start job' }).click();
  await expect(page.locator('[data-ui="install-complete-btn"]')).toBeVisible();
  if (await dialog.isVisible()) await page.keyboard.press('Escape');

  await page.locator('[data-ui="install-complete-btn"]').click();
  dialog = page.getByRole('dialog', { name: 'Complete installation handover' });
  await dialog.locator('select[name="machineId"]').selectOption(machineId);
  await dialog.getByLabel('Handover checklist & sign-off').fill('POS activated, printer & cash drawer signed off.');
  await dialog.getByRole('button', { name: 'Complete handover' }).click();
  await expect(page.locator('[data-ui="support-device-card"]')).toContainText(machineId);
  if (await dialog.isVisible()) await page.keyboard.press('Escape');

  // 3. Register warranty, confirm duplicate active serial fails, then void.
  await page.goto('/support?tab=warranties');
  await page.locator('[data-ui="new-warranty"]').click();
  dialog = page.getByRole('dialog', { name: 'Register warranty' });
  await dialog.locator('select[name="customerId"]').selectOption(custOption!);
  await dialog.getByLabel('Covered item name').fill('Kodernet E2E Terminal');
  await dialog.getByLabel('Hardware serial number (optional)').fill('SN-E2E-9001');
  await dialog.getByLabel('Warranty term (months)').fill('12');
  await dialog.locator('select[name="machineId"]').selectOption(machineId);
  await dialog.getByRole('button', { name: 'Register warranty' }).click();
  await expect(page.locator('[data-ui="support-warranties"]')).toContainText('SN-E2E-9001');
  if (await dialog.isVisible()) await page.keyboard.press('Escape');

  await page.locator('[data-ui="new-warranty"]').click();
  dialog = page.getByRole('dialog', { name: 'Register warranty' });
  await dialog.locator('select[name="customerId"]').selectOption(custOption!);
  await dialog.getByLabel('Covered item name').fill('Duplicate Attempt');
  await dialog.getByLabel('Hardware serial number (optional)').fill('SN-E2E-9001');
  await dialog.getByLabel('Warranty term (months)').fill('12');
  await dialog.getByRole('button', { name: 'Register warranty' }).click();
  await expect(dialog.getByRole('status')).toContainText(/already registered/i);
  await page.keyboard.press('Escape');

  const wRow = page.getByRole('row').filter({ hasText: 'SN-E2E-9001' });
  await wRow.getByRole('button', { name: 'Void' }).click();
  dialog = page.getByRole('dialog', { name: /Void WT-/ });
  await dialog.getByLabel('Void reason').fill('E2E replacement swap');
  await dialog.getByRole('button', { name: 'Void warranty' }).click();
  await expect(wRow).toContainText('Voided');
  if (await dialog.isVisible()) await page.keyboard.press('Escape');

  // 4. Verify Support summaries on Customer 360 & Device Console without raw key leakage.
  await page.goto(customerPath);
  const custSupport = page.locator('[data-ui="customer-support-summary"]');
  await expect(custSupport).toContainText('Cash drawer not kicking after print');
  await expect(custSupport).toContainText('210 Peradeniya Rd, Kandy');
  await expect(custSupport).toContainText('Kodernet E2E Terminal');

  await page.goto(`/licensing/devices/${machineId}`);
  const devSupport = page.locator('[data-ui="device-support-summary"]');
  await expect(devSupport).toContainText('Cash drawer not kicking after print');
  await expect(devSupport).toContainText('210 Peradeniya Rd, Kandy');

  // 5. Responsive overflow check across desktop, tablet and mobile viewports.
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/support', '/support?tab=installations', '/support?tab=warranties', ticketPath, installPath]) {
      await page.goto(path);
      await expect(page.locator('h1').first()).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow, `${path} at ${width}px`).toBe(false);
    }
  }
});

test('Inventory & Procurement manages suppliers, PO receipts, serialized stock and order reservations across viewports', async ({
  page,
}) => {
  await googleSignIn(page, 'browser-admin', 'admin@kodernet.com');
  await page.setViewportSize({ width: 1440, height: 900 });

  // 1. Add a physical hardware SKU in /products and create a confirmed Sales Order for it.
  await page.goto('/products');
  await page.locator('[data-ui="add-product"]').click();
  let dialog = page.getByRole('dialog', { name: 'Add product' });
  await dialog.getByLabel('SKU').fill('INV-E2E-TERM');
  await dialog.getByLabel('Kind').selectOption('hardware');
  await dialog.getByLabel('Name').fill('E2E Inventory Terminal');
  await dialog.getByLabel('Currency').fill('LKR');
  await dialog.getByLabel('List price (before tax)').fill('120000.00');
  await dialog.getByLabel('Unit cost (optional)').fill('85000.00');
  await dialog.getByRole('button', { name: 'Add product' }).click();
  await expect(page).toHaveURL(/\/products\/\d+$/);

  await page.goto('/sales');
  await page.getByRole('button', { name: 'New lead' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Business name').fill('E2E Inventory Store');
  await dialog.getByLabel('Contact person').fill('Dilshan Jay');
  await dialog.getByLabel('Phone', { exact: true }).fill('+94 77 888 9900');
  await dialog.getByRole('button', { name: 'Create lead' }).click();
  await expect(page).toHaveURL(/\/sales\/leads\/\d+$/);

  await page.getByRole('link', { name: 'New quotation' }).click();
  const invOpt = await page
    .locator('[data-ui="add-from-catalogue"] option', { hasText: 'INV-E2E-TERM' })
    .getAttribute('value');
  await page.locator('[data-ui="add-from-catalogue"]').selectOption(invOpt!);
  await page.getByRole('button', { name: 'Remove line 1' }).click();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page).toHaveURL(/\/sales\/quotations\/\d+$/);

  const actions = page.locator('[data-ui="quotation-actions"]');
  await actions.getByRole('button', { name: 'Submit' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Submit' }).click();
  await actions.getByRole('button', { name: 'Mark accepted' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mark accepted' }).click();
  await actions.getByRole('button', { name: 'Confirm order' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm order' }).click();
  await expect(page).toHaveURL(/\/sales\/orders\/\d+$/);
  const orderPath = new URL(page.url()).pathname;

  // 2. Navigate via sidebar Inventory link, create supplier & PO, place and receive serialized hardware.
  await page
    .getByLabel('Workspace navigation')
    .first()
    .getByRole('link', { name: 'Inventory', exact: true })
    .click();
  await expect(page).toHaveURL(/\/inventory$/);
  await expect(page.locator('[data-ui="inventory-summary"]')).toBeVisible();

  await page.locator('[data-ui="new-supplier"]').click();
  dialog = page.getByRole('dialog', { name: 'New supplier' });
  await dialog.getByLabel(/Supplier code/).fill('SUP-CEYLON');
  await dialog.getByLabel('Supplier name').fill('Ceylon E2E Imports');
  await dialog.getByLabel('Currency').fill('LKR');
  await dialog.getByRole('button', { name: 'Create supplier' }).click();
  await expect(dialog.getByRole('status')).toContainText(/Created supplier/);
  if (await dialog.isVisible()) await page.keyboard.press('Escape');

  await page.locator('[data-ui="new-po"]').click();
  dialog = page.getByRole('dialog', { name: 'New purchase order' });
  const supOpt = await dialog
    .locator('select[name="supplierId"] option', { hasText: 'SUP-CEYLON' })
    .getAttribute('value');
  await dialog.locator('select[name="supplierId"]').selectOption(supOpt!);
  const prodOpt = await dialog
    .locator('select[name="productId"] option', { hasText: 'INV-E2E-TERM' })
    .getAttribute('value');
  await dialog.locator('select[name="productId"]').selectOption(prodOpt!);
  await dialog.getByLabel('Quantity').fill('2');
  await dialog.getByLabel(/Unit cost/).fill('85000.00');
  await dialog.getByRole('button', { name: 'Create draft PO' }).click();
  await expect(page).toHaveURL(/\/inventory\/purchase-orders\/\d+$/);
  const poPath = new URL(page.url()).pathname;

  await page.locator('[data-ui="po-submit"]').click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByText('Ordered', { exact: true }).first()).toBeVisible();
  if (await dialog.isVisible()) await page.keyboard.press('Escape');

  await page.locator('[data-ui="po-lines"] button', { hasText: 'Receive' }).first().click();
  dialog = page.getByRole('dialog', { name: /Receive INV-E2E-TERM/ });
  await dialog.getByLabel('Quantity received').fill('2');
  await dialog.getByLabel(/Enable serial tracking/).check();
  await dialog.getByLabel(/Serial numbers/).fill('SN-INV-001\nSN-INV-002');
  await dialog.getByRole('button', { name: 'Confirm receipt' }).click();
  await expect(page.locator('[data-ui="po-serials"]')).toContainText('SN-INV-001');
  await expect(page.locator('[data-ui="po-serials"]')).toContainText('SN-INV-002');
  if (await dialog.isVisible()) await page.keyboard.press('Escape');

  // 3. Duplicate serial guard via Adjust stock dialog.
  await page.goto('/inventory');
  await expect(page.locator('[data-ui="inventory-stock"]')).toContainText('INV-E2E-TERM');
  await page.locator('[data-ui="adjust-stock"]').click();
  dialog = page.getByRole('dialog', { name: 'Adjust warehouse stock' });
  const adjOpt = await dialog
    .locator('select[name="productId"] option', { hasText: 'INV-E2E-TERM' })
    .getAttribute('value');
  await dialog.locator('select[name="productId"]').selectOption(adjOpt!);
  await dialog.getByLabel('Quantity').fill('1');
  await dialog.getByLabel(/Serial numbers/).fill('SN-INV-001');
  await dialog.getByLabel('Reason').fill('Duplicate test');
  await dialog.getByRole('button', { name: 'Save adjustment' }).click();
  await expect(dialog.getByRole('status')).toContainText(/already registered/i);
  await page.keyboard.press('Escape');

  // 4. Reserve stock for E2E Inventory Store, inspect on Sales Order, dispatch and process customer return.
  await page.locator('[data-ui="reserve-stock"]').click();
  dialog = page.getByRole('dialog', { name: 'Reserve stock for sales order' });
  const ordOpt = await dialog
    .locator('select[name="orderId"] option', { hasText: 'E2E Inventory Store' })
    .getAttribute('value');
  await dialog.locator('select[name="orderId"]').selectOption(ordOpt!);
  const resProdOpt = await dialog
    .locator('select[name="productId"] option', { hasText: 'INV-E2E-TERM' })
    .getAttribute('value');
  await dialog.locator('select[name="productId"]').selectOption(resProdOpt!);
  await dialog.locator('input[name="quantity"]').fill('1');
  await dialog.getByLabel(/Pre-assign serial numbers/).fill('SN-INV-001');
  await dialog.getByRole('button', { name: 'Reserve stock' }).click();
  await expect(dialog).toBeHidden();

  await page.goto(orderPath);
  const orderInv = page.locator('[data-ui="order-inventory"]');
  await expect(orderInv).toContainText('INV-E2E-TERM');
  await expect(orderInv).toContainText('SN-INV-001');

  await page.goto('/inventory?tab=reservations');
  await page.locator('[data-ui^="res-fulfill-"]').first().click();
  dialog = page.getByRole('dialog', { name: /Dispatch RES-/ });
  await dialog.getByRole('button', { name: 'Dispatch stock' }).click();
  await expect(page.locator('[data-ui="inventory-reservations"]')).toContainText('Fulfilled');
  if (await dialog.isVisible()) await page.keyboard.press('Escape');

  await page.goto('/inventory?tab=serials');
  const sRow = page.getByRole('row').filter({ hasText: 'SN-INV-001' });
  await expect(sRow).toContainText('Dispatched');
  await sRow.getByRole('button', { name: 'Return' }).click();
  dialog = page.getByRole('dialog', { name: /Process return: SN-INV-001/ });
  await dialog.getByLabel(/Return reason/).fill('Customer upgraded unit');
  await dialog.getByRole('button', { name: 'Process return' }).click();
  await expect(sRow).toContainText('In stock');
  if (await dialog.isVisible()) await page.keyboard.press('Escape');

  // 5. Responsive overflow check across desktop, tablet and mobile viewports.
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of [
      '/inventory',
      '/inventory?tab=purchase_orders',
      '/inventory?tab=reservations',
      '/inventory?tab=serials',
      '/inventory?tab=suppliers',
      '/inventory?tab=movements',
      poPath,
    ]) {
      await page.goto(path);
      await expect(page.locator('h1').first()).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow, `${path} at ${width}px`).toBe(false);
    }
  }
});

test('Marketing & Growth: campaign lifecycle, spend log, tasks, explicit lead attribution and ROI viewports', async ({
  page,
}) => {
  await googleSignIn(page, 'browser-admin', 'admin@kodernet.com');

  // 1. Create a prospect lead in Sales with an estimated pipeline value.
  await page.goto('/sales');
  await page.getByRole('button', { name: 'New lead' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Business name').fill('E2E Growth Cafe');
  await dialog.getByLabel('Contact person').fill('Amila Perera');
  await dialog.getByLabel('Phone', { exact: true }).fill('+94 77 456 7890');
  await dialog.getByLabel(/Estimated value/).fill('180000.00');
  await dialog.getByRole('button', { name: 'Create lead' }).click();
  await expect(page).toHaveURL(/\/sales\/leads\/\d+$/);
  const leadPath = new URL(page.url()).pathname;

  // 2. Navigate via sidebar Marketing link and create a QR campaign.
  await page
    .getByLabel('Workspace navigation')
    .first()
    .getByRole('link', { name: 'Marketing', exact: true })
    .click();
  await expect(page).toHaveURL(/\/marketing$/);

  await page.locator('[data-ui="new-campaign"]').click();
  dialog = page.getByRole('dialog', { name: 'New campaign' });
  await dialog.getByLabel(/Campaign code/).fill('E2E-QR-CAMP');
  await dialog.getByLabel('Campaign name').fill('Colombo QR Table Promo');
  await dialog.getByLabel(/Budget/).fill('50000.00');
  await dialog.getByLabel(/Referral \/ QR code/).fill('QR-CMB-01');
  await dialog.getByRole('button', { name: 'Create campaign' }).click();
  await expect(page).toHaveURL(/\/marketing\/campaigns\/\d+$/);
  const campPath = new URL(page.url()).pathname;

  // 3. Activate campaign, log spend, complete a task, and explicitly attribute the lead.
  await page.locator('[data-ui="transition-campaign"]').click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Next status').selectOption('active');
  await dialog.getByRole('button', { name: 'Update status' }).click();
  await expect(dialog).toBeHidden();

  await page.locator('[data-ui="record-spend"]').first().click();
  dialog = page.getByRole('dialog', { name: /Log spend/ });
  await dialog.getByLabel(/Amount \(LKR\)/).fill('12000.00');
  await dialog.getByLabel(/Vendor/).fill('Colombo Print Ltd');
  await dialog.getByRole('button', { name: 'Record spend' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Colombo Print Ltd')).toBeVisible();

  await page.locator('[data-ui="new-marketing-task"]').click();
  dialog = page.getByRole('dialog', { name: 'New campaign task' });
  await dialog.getByLabel('Title').fill('Design QR table cards');
  await dialog.getByRole('button', { name: 'Create task' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Design QR table cards')).toBeVisible();

  await page
    .getByRole('row')
    .filter({ hasText: 'Design QR table cards' })
    .getByRole('button', { name: 'Update' })
    .click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Status').selectOption('done');
  await dialog.getByRole('button', { name: 'Save task' }).click();
  await expect(dialog).toBeHidden();

  await page.locator('[data-ui="attribute-lead"]').click();
  dialog = page.getByRole('dialog', { name: 'Attribute lead to campaign' });
  const leadOpt = await dialog
    .locator('select[name="leadId"] option', { hasText: 'E2E Growth Cafe' })
    .getAttribute('value');
  await dialog.locator('select[name="leadId"]').selectOption(leadOpt!);
  await dialog.getByLabel(/Attribution evidence/).fill('Scanned QR-CMB-01 flyer');
  await dialog.getByRole('button', { name: 'Save attribution' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('link', { name: /E2E Growth Cafe/ })).toBeVisible();

  // Verify ROI card distinguishes measured collected cash (0.00) from pipeline estimate (180,000.00).
  await expect(page.getByText('Unconfirmed estimate, excluded from ROI')).toBeVisible();
  await expect(page.getByText('LKR 180,000.00').first()).toBeVisible();

  // Verify Sales Lead Detail displays campaign link.
  await page.goto(leadPath);
  await expect(page.getByText('E2E-QR-CAMP · Colombo QR Table Promo')).toBeVisible();

  // Responsive overflow checks across viewports.
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of [
      '/marketing',
      '/marketing?tab=tasks',
      '/marketing?tab=attribution',
      campPath,
    ]) {
      await page.goto(path);
      await expect(page.locator('h1').first()).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow, `${path} at ${width}px`).toBe(false);
    }
  }
});

test('People & HR: strict isolation, profile, leave, goals, review/appeal and four-eyes incentive flow', async ({
  page,
  browser,
}) => {
  await googleSignIn(page, 'browser-admin', 'admin@kodernet.com');

  // 1. Grant HR permissions onto role hr_e2e_dir, onboard restricted staff and independent HR director.
  await page.goto('/roles');
  const createRole = page
    .locator('details')
    .filter({ has: page.locator('summary', { hasText: 'Create role' }) });
  await createRole.locator('summary').click();
  await createRole.getByLabel('Role key').fill('hr_e2e_dir');
  await createRole.getByLabel('Display name').fill('HR E2E Director');
  await createRole.getByLabel('Reason').fill('Independent HR approver role');
  await createRole.getByRole('button', { name: 'Create role' }).click();
  await expect(createRole.getByText('Change saved.')).toBeVisible();

  const permForm = page
    .locator('details')
    .filter({ has: page.locator('summary', { hasText: 'Change role permission' }) });
  await permForm.locator('summary').click();
  const roleDirRow = page.getByRole('row').filter({ hasText: 'hr_e2e_dir' });
  for (const perm of ['people.read', 'people.manage', 'people.approve']) {
    await permForm.getByLabel('Role key').fill('hr_e2e_dir');
    await permForm.getByLabel('Permission').selectOption(perm);
    await permForm.getByLabel('Reason').fill(`Grant ${perm}`);
    const confirmPromise = page.waitForEvent('dialog').then((d) => d.accept());
    await permForm.getByRole('button', { name: 'Change role permission' }).click();
    await confirmPromise;
    await expect(roleDirRow).toContainText(perm);
  }

  await page.goto('/users');
  const approveBox = page
    .locator('details')
    .filter({ has: page.locator('summary', { hasText: 'Approve employee' }) });
  await approveBox.locator('summary').click();

  await approveBox.getByLabel('Employee name').fill('HR Restricted Staff');
  await approveBox.getByLabel('Company email').fill('restricted.hr@kodernet.com');
  await approveBox.getByLabel('Verified Google subject').fill('sub-e2e-restricted-hr');
  await approveBox.getByLabel('Reason').fill('Restricted field staff');
  await approveBox.getByRole('button', { name: 'Approve employee' }).click();
  const staffRow = page.getByRole('row').filter({ hasText: 'restricted.hr@kodernet.com' });
  await expect(staffRow).toBeVisible();
  const staffId = (await staffRow.getByRole('cell').first().innerText()).trim();

  await approveBox.getByLabel('Employee name').fill('HR Director Two');
  await approveBox.getByLabel('Company email').fill('hr.dir.two@kodernet.com');
  await approveBox.getByLabel('Verified Google subject').fill('sub-e2e-hr-dir');
  await approveBox.getByLabel('Reason').fill('Independent HR director');
  await approveBox.getByRole('button', { name: 'Approve employee' }).click();
  const dirRow = page.getByRole('row').filter({ hasText: 'hr.dir.two@kodernet.com' });
  await expect(dirRow).toBeVisible();

  await dirRow.click();
  const inspector = page.getByRole('complementary', {
    name: 'Selected employee controls',
  });
  await expect(inspector.getByRole('heading', { name: 'HR Director Two' })).toBeVisible();
  await inspector.getByLabel('Role', { exact: true }).selectOption('hr_e2e_dir');
  await inspector.getByRole('button', { name: 'Role onboarding' }).click();
  const assignConfirm = page.waitForEvent('dialog').then((d) => d.accept());
  await inspector.getByRole('button', { name: 'Apply role change' }).click();
  await assignConfirm;
  await expect(dirRow).toContainText('hr_e2e_dir');

  // Verify restricted staff (without HR permissions) is strictly denied on /people and lacks sidebar link.
  const isolatedPage = await browser.newPage({ baseURL: 'http://127.0.0.1:3187' });
  await googleSignIn(isolatedPage, 'sub-e2e-restricted-hr', 'restricted.hr@kodernet.com');
  await expect(isolatedPage.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(
    isolatedPage
      .getByLabel('Workspace navigation')
      .first()
      .getByRole('link', { name: 'People', exact: true }),
  ).toHaveCount(0);
  await isolatedPage.goto('/people');
  await expect(isolatedPage).toHaveURL(/access-denied$/);
  await isolatedPage.goto(`/people/${staffId}`);
  await expect(isolatedPage).toHaveURL(/access-denied$/);
  await isolatedPage.close();

  // 2. Navigate via sidebar People link, create department, open staff HR 360 profile, leave, goals, logs, review & appeal.
  await page
    .getByLabel('Workspace navigation')
    .first()
    .getByRole('link', { name: 'People', exact: true })
    .click();
  await expect(page).toHaveURL(/\/people$/);

  await page.locator('[data-ui="new-department"]').click();
  let dialog = page.getByRole('dialog', { name: 'New department' });
  await dialog.getByLabel('Department name').fill('Field Delivery');
  await dialog.getByRole('button', { name: 'Create department' }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('link', { name: 'HR Restricted Staff' }).click();
  const personPath = `/people/${staffId}`;
  await expect(page).toHaveURL(new RegExp(`/people/${staffId}$`));

  await page.locator('[data-ui="save-hr-profile"]').click();
  dialog = page.getByRole('dialog', { name: /HR profile/ });
  await dialog.getByLabel(/Employee code/).fill('EMP-E2E-09');
  await dialog.getByLabel('Job title').fill('POS Deployment Specialist');
  await dialog.getByRole('button', { name: 'Save HR profile' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('POS Deployment Specialist')).toBeVisible();

  const personActions = page.locator('[data-ui="person-actions"]');

  await personActions.locator('[data-ui="submit-leave"]').click();
  dialog = page.getByRole('dialog', { name: 'Submit leave request' });
  await dialog.getByLabel('Reason').fill('E2E medical appointment');
  await dialog.getByRole('button', { name: 'Submit leave' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('E2E medical appointment')).toBeVisible();

  await page.getByRole('button', { name: 'Approve' }).filter({ visible: true }).first().click();
  dialog = page.getByRole('dialog', { name: /Approve HR-LV-/ });
  await dialog.getByRole('button', { name: 'Approve' }).click();
  await expect(dialog).toBeHidden();

  await personActions.locator('[data-ui="new-goal"]').click();
  dialog = page.getByRole('dialog', { name: 'New role goal' });
  await dialog.getByLabel('Goal title').fill('Zero handover defects');
  await dialog
    .getByLabel(/Transparent success/)
    .fill('Complete all POS checkouts with zero callbacks.');
  await dialog.getByRole('button', { name: 'Create goal' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Zero handover defects')).toBeVisible();

  await personActions.locator('[data-ui="record-worklog"]').click();
  dialog = page.getByRole('dialog', { name: 'Record work log' });
  await dialog.getByLabel(/Hours/).fill('3.50');
  await dialog.getByLabel('Summary of work').fill('On-site merchant cashier orientation.');
  await dialog.getByRole('button', { name: 'Save work log' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('3.50 h')).toBeVisible();

  await personActions.locator('[data-ui="new-review"]').click();
  dialog = page.getByRole('dialog', { name: 'New quality-aware review' });
  await dialog.getByLabel(/Cycle label/).fill('2026-Q4');
  await dialog.getByLabel('Role expectations reviewed').fill('Deliver on-time terminal setups.');
  await dialog.getByLabel('Strengths observed').fill('Clear customer documentation.');
  await dialog.getByLabel(/Growth areas/).fill('Pre-check printer cables before dispatch.');
  await dialog.getByLabel(/Quality & outcome summary/).fill('Strong Q4 site launch record.');
  await dialog.getByRole('button', { name: 'Save draft review' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Strong Q4 site launch record.')).toBeVisible();

  await page.getByRole('button', { name: 'Share with staff' }).filter({ visible: true }).first().click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Share with staff' }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'Appeal' }).filter({ visible: true }).first().click();
  dialog = page.getByRole('dialog', { name: /Appeal HR-RV-/ });
  await dialog.getByLabel(/Appeal reason/).fill('Cabling check completed on site checklist.');
  await dialog.getByRole('button', { name: 'Submit appeal' }).click();
  await expect(dialog).toBeHidden();

  await personActions.locator('[data-ui="propose-incentive"]').click();
  dialog = page.getByRole('dialog', { name: 'Propose incentive' });
  await dialog.getByLabel(/Period label/).fill('2026-Q4');
  await dialog.getByLabel('Title').fill('Q4 Handover Quality Bonus');
  await dialog.getByLabel('Amount').fill('10000.00');
  await dialog.getByLabel(/Transparent basis/).fill('Zero reopened site tickets in Q4.');
  await dialog.getByRole('button', { name: 'Propose incentive' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Q4 Handover Quality Bonus')).toBeVisible();

  // 3. Independent HR director resolves the appeal, closes the review, and approves + marks incentive paid.
  const dirPage = await browser.newPage({ baseURL: 'http://127.0.0.1:3187' });
  await googleSignIn(dirPage, 'sub-e2e-hr-dir', 'hr.dir.two@kodernet.com');
  await dirPage.goto(personPath);
  await dirPage.getByRole('button', { name: 'Uphold' }).first().click();
  let dirDialog = dirPage.getByRole('dialog');
  await dirDialog.getByLabel('Resolution note').fill('Verified site checklist attachment.');
  await dirDialog.getByRole('button', { name: 'Uphold appeal' }).click();
  await expect(dirDialog).toBeHidden();

  await dirPage.getByRole('button', { name: 'Close review' }).first().click();
  dirDialog = dirPage.getByRole('dialog');
  await dirDialog.getByRole('button', { name: 'Close review' }).click();
  await expect(dirDialog).toBeHidden();
  await expect(dirPage.getByText('Closed', { exact: true }).first()).toBeVisible();

  await dirPage.getByRole('button', { name: 'Approve' }).first().click();
  dirDialog = dirPage.getByRole('dialog');
  await dirDialog.getByRole('button', { name: 'Approve' }).click();
  await expect(dirDialog).toBeHidden();

  await dirPage.getByRole('button', { name: 'Mark paid' }).first().click();
  dirDialog = dirPage.getByRole('dialog');
  await dirDialog.getByLabel(/Payout reference/).fill('PAYROLL-E2E-01');
  await dirDialog.getByRole('button', { name: 'Mark paid' }).click();
  await expect(dirDialog).toBeHidden();
  await expect(dirPage.getByText('Paid', { exact: true }).first()).toBeVisible();
  await dirPage.close();

  // 4. Responsive overflow check across viewports on /people tabs and detail page.
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of [
      '/people',
      '/people?tab=leave',
      '/people?tab=goals',
      '/people?tab=reviews',
      '/people?tab=incentives',
      personPath,
    ]) {
      await page.goto(path);
      await expect(page.locator('h1').first()).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow, `${path} at ${width}px`).toBe(false);
    }
  }
});
