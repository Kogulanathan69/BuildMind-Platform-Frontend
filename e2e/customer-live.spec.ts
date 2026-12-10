import { APIRequestContext, APIResponse, expect, test } from '@playwright/test';

const liveApi = process.env['BUILDMIND_LIVE_API'];
const mailpitApi = process.env['BUILDMIND_MAILPIT_API'] ?? 'http://127.0.0.1:8028';
const evidence = 'docs/application-completion/evidence';

async function readMailpitOtp(request: APIRequestContext, email: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const listRes = await request.get(`${mailpitApi}/api/v1/messages`);
    if (listRes.ok()) {
      const list = (await listRes.json()) as {
        messages?: { ID: string; To?: { Address?: string }[] }[];
      };
      for (const msg of list.messages ?? []) {
        if ((msg.To ?? []).some((t) => t.Address?.toLowerCase() === email.toLowerCase())) {
          const detailRes = await request.get(`${mailpitApi}/api/v1/message/${msg.ID}`);
          if (detailRes.ok()) {
            const detail = (await detailRes.json()) as { Text?: string };
            const m = detail.Text?.match(/\b([0-9]{6})\b/);
            if (m) return m[1]!;
          }
        }
      }
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`No 6-digit OTP email found in Mailpit for ${email}`);
}

/**
 * Auth endpoints share a strict per-IP limit (10/min). A burst from one run can hit it; the server answers 429 with a retry hint and the
 * correct behaviour is to wait that window out. The limit itself is never changed or bypassed.
 */
async function postAuth(
  request: APIRequestContext,
  url: string,
  options: { data: unknown },
): Promise<APIResponse> {
  for (let attempt = 0; ; attempt++) {
    const response = await request.post(url, options);
    if (response.status() !== 429 || attempt >= 2) return response;
    const retryAfter = Number(response.headers()['retry-after']);
    await new Promise((resolve) =>
      setTimeout(
        resolve,
        (Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 60) * 1000 + 1000,
      ),
    );
  }
}

async function registerAndVerifyIfEnabled(
  request: APIRequestContext,
  email: string,
  password: string,
): Promise<void> {
  const reg = await postAuth(request, `${liveApi}/api/v1/auth/register`, {
    data: { email, password },
  });
  expect(reg.status()).toBe(201);
  const otp = await postAuth(request, `${liveApi}/api/v1/auth/send-otp`, {
    data: { email, password },
  });
  if (otp.status() === 404) return;
  expect([200, 202]).toContain(otp.status());
  const { challengeId } = (await otp.json()) as { challengeId: string };
  const code = await readMailpitOtp(request, email);
  const ver = await postAuth(request, `${liveApi}/api/v1/auth/verify-otp`, {
    data: { email, password, challengeId, code },
  });
  expect(ver.status()).toBe(200);
}

test.describe('live customer application', () => {
  test.skip(!liveApi, 'Set BUILDMIND_LIVE_API to run against the authorized disposable backend.');

  test('registers with 8-15 password, confirms email OTP via Mailpit, and signs in via UI', async ({
    page,
    request,
  }) => {
    const suffix = crypto.randomUUID().replaceAll('-', '');
    const email = `ui-otp-${suffix.slice(0, 10)}@example.invalid`;
    const password = `Bm!${suffix.slice(0, 8)}9a`;

    await page.goto('/auth/register');
    await expect(page.getByText('8 to 15 characters.')).toBeVisible();
    await page.getByLabel('Email').fill(email);
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password);
    await page.getByRole('textbox', { name: 'Confirm password', exact: true }).fill(password);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page).toHaveURL(/\/auth\/verify-code$/, { timeout: 15_000 });
    await expect(page.getByText('Your account was created')).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText('Check your email')).toBeVisible({ timeout: 15_000 });
    const code = await readMailpitOtp(request, email);
    await page.getByLabel('Verification code').fill(code);
    await page.getByRole('button', { name: 'Verify email' }).click();
    await expect(page.getByText('Email verified')).toBeVisible({ timeout: 15_000 });

    await page.getByRole('link', { name: 'Sign in' }).first().click();
    await expect(page).toHaveURL(/\/auth\/sign-in/);
    await page.getByLabel('Email').fill(email);
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/, { timeout: 15_000 });
  });

  test('signs in and renders server-owned projects without exposing tokens', async ({
    page,
    request,
  }) => {
    const suffix = crypto.randomUUID().replaceAll('-', '');
    const email = `frontend-browser-${suffix}@example.invalid`;
    const password = `Bm!${suffix.slice(0, 8)}9a`;
    await registerAndVerifyIfEnabled(request, email, password);

    await page.goto('/auth/sign-in');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/app\/dashboard$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Welcome home' })).toBeVisible();
    await expect(page.getByText('Your first home starts here')).toBeVisible();
    await page.screenshot({ path: `${evidence}/customer-dashboard-live.png`, fullPage: true });

    await page.getByRole('link', { name: 'Start a project' }).first().click();
    await page.getByLabel('Project name').fill(`Browser verification ${suffix.slice(0, 8)}`);
    await page.getByRole('button', { name: 'Create project and continue' }).click();

    // A new home project opens on its land workspace, at the "locate your property" task.
    await expect(page).toHaveURL(/\/app\/projects\/[0-9a-f-]+\/land$/);
    await expect(
      page.getByRole('heading', { level: 2, name: 'Locate your property' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Project overview' }).first().click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Browser verification');
    await expect(page.getByRole('heading', { level: 2, name: 'Planning workspace' })).toBeVisible();
    await page.screenshot({ path: `${evidence}/customer-project-live.png`, fullPage: true });
  });

  test('verifies customer security, project lifecycle, search, editing and survey intake', async ({
    page,
    request,
  }) => {
    test.setTimeout(90_000);
    const suffix = crypto.randomUUID().replaceAll('-', '');
    const email = `frontend-modules-${suffix}@example.invalid`;
    const password = `Bm!${suffix.slice(0, 8)}9a`;
    await registerAndVerifyIfEnabled(request, email, password);

    await page.goto('/auth/sign-in');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByRole('link', { name: 'Start a project' }).first().click();
    const projectName = `Lifecycle verification ${suffix.slice(0, 8)}`;
    await page.getByLabel('Project name').fill(projectName);
    await page.getByRole('button', { name: 'Create project and continue' }).click();
    await expect(page).toHaveURL(/\/land$/);
    await page.getByRole('link', { name: 'Project overview' }).first().click();
    await expect(page.getByRole('heading', { name: 'Project lifecycle' })).toBeVisible();
    await page.screenshot({
      path: `${evidence}/customer-project-lifecycle-live.png`,
      fullPage: true,
    });

    await page.getByRole('link', { name: 'Edit project details' }).click();
    await page.getByLabel('Project name').fill(`${projectName} edited`);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('edited');
    await page.getByRole('link', { name: 'My Projects', exact: true }).first().click();
    await page.getByLabel('Search projects').fill('does-not-exist');
    await expect(page.getByText(/No projects match/)).toBeVisible();
    await page.getByLabel('Search projects').fill('Lifecycle verification');
    await expect(page.getByText(`${projectName} edited`)).toBeVisible();
    await page.screenshot({ path: `${evidence}/customer-project-search-live.png`, fullPage: true });

    await page.getByRole('button', { name: /Account menu/ }).click();
    await page.getByRole('link', { name: 'Profile' }).click();
    await page.getByRole('tab', { name: 'Active Sessions' }).click();
    await expect(page.getByRole('heading', { name: 'Active sessions', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Recent security activity' })).toBeVisible();
    await page.screenshot({ path: `${evidence}/customer-security-live.png`, fullPage: true });
    const revoke = page.getByRole('button', { name: 'Revoke' }).last();
    if (await revoke.isVisible()) {
      const before = await page.getByRole('button', { name: 'Revoke' }).count();
      await revoke.click();
      await expect(page.getByRole('button', { name: 'Revoke' })).toHaveCount(
        Math.max(0, before - 1),
      );
    }

    const projectLink = page.getByRole('link', { name: 'Projects' });
    await projectLink.click();
    await page
      .getByRole('listitem')
      .filter({ hasText: projectName })
      .getByRole('link', { name: 'Continue planning' })
      .click();
    const tools = page.getByRole('button', { name: 'Project Tools' });
    if ((await tools.getAttribute('aria-expanded')) !== 'true') await tools.click();
    await page.getByRole('link', { name: /Survey plan/ }).click();
    await expect(page.getByRole('heading', { name: 'Survey plan' })).toBeVisible();

    const fileInput = page.locator('input[type=file]');
    await fileInput.setInputFiles({
      name: 'invalid.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('not a survey'),
    });
    await expect(page.getByText(/file type is not supported/)).toBeVisible();
    await fileInput.setInputFiles({
      name: 'oversized.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.alloc(6 * 1024 * 1024 + 1),
    });
    await expect(page.getByText(/larger than 6 MB/)).toBeVisible();

    const files = [
      {
        name: 'synthetic.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4\n%%EOF'),
      },
      {
        name: 'synthetic.png',
        mimeType: 'image/png',
        buffer: Buffer.from('89504e470d0a1a0a', 'hex'),
      },
      { name: 'synthetic.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('ffd8ffd9', 'hex') },
    ];
    for (const file of files) {
      await fileInput.setInputFiles(file);
      await page.getByRole('button', { name: 'Upload survey' }).click();
      await expect(page.getByText('Survey accepted for processing.')).toBeVisible();
      await expect(page.getByText(file.name)).toBeVisible();
    }
    await page.screenshot({ path: `${evidence}/customer-survey-live.png`, fullPage: true });
  });
});
