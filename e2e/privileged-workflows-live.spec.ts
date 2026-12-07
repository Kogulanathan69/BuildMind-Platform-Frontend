import { expect, test } from '@playwright/test';
import { api, apiToken, identities, open, signIn, watch } from './privileged-fixture';

/**
 * Live privileged WRITE workflows against the disposable stack. The architect decision and the task
 * transition are single-use, so re-seed the disposable stack before running this file again.
 */
test.use({ viewport: { width: 1440, height: 900 }, trace: 'off' });
test.describe.configure({ mode: 'serial' });

test.describe('live privileged workflows (disposable stack)', () => {
  test.skip(
    !api || process.env['BUILDMIND_PRIV_WRITE'] !== '1',
    'Set BUILDMIND_PRIV_API and BUILDMIND_PRIV_WRITE=1.',
  );
  const proposalKey = `acceptance.${Date.now()}`;

  test('admin grants a staff module and the change persists', async ({ page, request }) => {
    const ids = identities();
    const problems = watch(page);
    await signIn(page, ids.admin, /\/admin$/);
    await open(page, '/admin/staff');
    await page.getByRole('button', { name: `Edit modules for ${ids.staff.email}` }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('checkbox', { name: 'SYSTEM_POLICIES' }).check();
    const saved = page.waitForResponse(
      (r) => r.url().endsWith('/modules') && r.request().method() === 'PUT',
    );
    await dialog.getByRole('button', { name: 'Save modules' }).click();
    expect((await saved).status()).toBe(200);
    const staff = await request.get(`${api}/api/v1/staff/dashboard`, {
      headers: { Authorization: `Bearer ${await apiToken(request, ids.staff)}` },
    });
    expect(((await staff.json()) as { modules: string[] }).modules).toContain('SYSTEM_POLICIES');
    expect(problems).toEqual([]);
  });

  test('staff progresses a task, records a note and purpose, and proposes a policy', async ({
    page,
  }) => {
    const ids = identities();
    const problems = watch(page);
    await signIn(page, ids.staff, /\/staff$/);
    await open(page, `/staff/tasks/${ids.seed['taskId']}`);
    await page.getByRole('button', { name: 'Move to in progress' }).click();
    await expect(
      page.getByRole('button', { name: /Move to done|Move to completed/ }),
    ).toBeVisible();
    await page.getByRole('textbox', { name: /Add a note/ }).fill('Disposable acceptance note');
    await page.getByRole('button', { name: 'Add note' }).click();
    await expect(
      page.getByRole('listitem').filter({ hasText: 'Disposable acceptance note' }),
    ).toBeVisible();
    await page
      .getByRole('textbox', { name: /Purpose/ })
      .fill('Disposable acceptance project check');
    await page.getByRole('button', { name: 'Show project summary' }).click();
    await expect(page.getByText('Privileged acceptance residence')).toBeVisible();

    await open(page, '/staff/policies');
    await page.getByRole('button', { name: 'Propose a new policy' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Key', { exact: true }).fill(proposalKey);
    await dialog.getByLabel('Proposed value (JSON)').fill('{"enabled":true}');
    await dialog.getByRole('button', { name: 'Submit for admin approval' }).click();
    await expect(page.getByText('Proposal submitted for admin approval.')).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('admin approves the proposal, suspends and reactivates a customer, and audit verifies', async ({
    page,
    request,
  }) => {
    const ids = identities();
    const problems = watch(page);
    await signIn(page, ids.admin, /\/admin$/);
    await open(page, '/admin/proposals');
    await page
      .getByRole('button', { name: `Review proposal for ${proposalKey}` })
      .first()
      .click();
    const approved = page.waitForResponse((r) => r.url().endsWith('/approve'));
    await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
    expect((await approved).status()).toBe(200);

    const token = await apiToken(request, ids.admin);
    const headers = { Authorization: `Bearer ${token}` };
    const policies = await request.get(`${api}/api/v1/admin/policies`, { headers });
    expect(await policies.text()).toContain(proposalKey);

    const accounts = await request.get(
      `${api}/api/v1/admin/accounts?search=${encodeURIComponent(ids.customer.email)}`,
      { headers },
    );
    const customerId = ((await accounts.json()) as { items: { userId: string }[] }).items[0]!
      .userId;
    await open(page, `/admin/accounts/${customerId}`);
    for (const [action, reason, loginStatus] of [
      ['Suspend account', 'Disposable acceptance suspension', 401],
      ['Activate account', 'Disposable acceptance reactivation', 200],
    ] as const) {
      await page.getByRole('button', { name: action }).click();
      // Destructive confirmations are exposed as alert dialogs.
      const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'));
      await dialog.getByLabel('Reason (kept in the audit log)').fill(reason);
      const changed = page.waitForResponse((r) => /\/(suspend|activate)$/.test(r.url()));
      await dialog.getByRole('button', { name: action }).click();
      expect((await changed).status()).toBe(200);
      const login = await request.post(`${api}/api/v1/auth/login`, {
        data: { email: ids.customer.email, password: ids.customer.password },
      });
      expect(login.status(), `customer sign-in after ${action}`).toBe(loginStatus);
    }
    const audit = await request.get(`${api}/api/v1/admin/audit/verify`, { headers });
    expect(audit.status()).toBe(200);
    expect(await audit.json()).toMatchObject({ intact: true, firstBrokenSequence: null });
    expect(problems).toEqual([]);
  });

  test('architect accepts, downloads, comments and closes both review kinds', async ({ page }) => {
    const ids = identities();
    const problems = watch(page);
    await signIn(page, ids.architect, /\/architect$/);
    await open(page, `/architect/requests/${ids.seed['requestId']}`);
    const [report] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download exact shared report' }).click(),
    ]);
    expect(report.suggestedFilename()).toMatch(/\.pdf$/);
    await page.getByRole('textbox', { name: 'Response note' }).fill('Disposable acceptance');
    await page.getByRole('button', { name: 'Accept', exact: true }).click();
    await page.getByRole('textbox', { name: 'Feedback' }).fill('Preliminary comment only.');
    const feedback = page.waitForResponse((r) => r.url().endsWith('/feedback'));
    await page.getByRole('button', { name: 'Send feedback' }).click();
    expect((await feedback).status()).toBe(201);
    const completed = page.waitForResponse((r) => r.url().endsWith('/complete'));
    await page.getByRole('button', { name: 'Complete review' }).click();
    expect((await completed).status()).toBe(200);
    await expect(page.getByText('This review is completed.', { exact: false })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send feedback' })).toHaveCount(0);

    await open(page, '/architect/plan-reviews');
    await page.getByRole('list', { name: 'Assigned reviews' }).getByRole('button').first().click();
    const preview = page.locator('figure img[src^="blob:"]');
    await expect(preview).toBeVisible();
    await expect
      .poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
    await page.getByRole('textbox', { name: 'Text' }).fill('Check the kitchen ventilation.');
    await page.getByRole('button', { name: 'Add entry' }).click();
    await expect(page.getByText('Check the kitchen ventilation.')).toBeVisible();
    await page.getByRole('button', { name: 'Close: no further comments' }).click();
    await expect(page.getByRole('heading', { name: /No further comments/ })).toBeVisible();

    expect(problems).toEqual([]);
  });

  test('the owner sees the closed review and role boundaries hold', async ({ request }) => {
    const ids = identities();
    const owner = { Authorization: `Bearer ${await apiToken(request, ids.customer)}` };
    const reviews = await request.get(
      `${api}/api/v1/v3/projects/${ids.seed['projectId']}/reviews`,
      { headers: owner },
    );
    const shared = await reviews.text();
    expect(shared).toContain('Check the kitchen ventilation.');
    expect(shared).toContain('NO_FURTHER_COMMENTS');
    // Role boundaries hold for the live identities.
    const staff = { Authorization: `Bearer ${await apiToken(request, ids.staff)}` };
    for (const [headers, path] of [
      [owner, '/admin/dashboard'],
      [owner, '/v3/reviews/assigned'],
      [staff, '/admin/accounts'],
      [staff, '/v3/reviews/assigned'],
      [staff, `/v3/reviews/${ids.seed['v3ReviewId']}`],
    ] as const) {
      const denied = await request.get(`${api}/api/v1${path}`, { headers });
      expect([403, 404], path).toContain(denied.status());
    }
    expect((await request.get(`${api}/api/v1/admin/dashboard`)).status()).toBe(401);
  });
});
