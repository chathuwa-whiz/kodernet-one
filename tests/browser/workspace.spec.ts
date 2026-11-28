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
  await page.goto('/administration/users');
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
  await expect(
    staff.getByRole('link', { name: 'Users', exact: true }),
  ).toHaveCount(0);
  await staff.goto('/administration/users');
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
