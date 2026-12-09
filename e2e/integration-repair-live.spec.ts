import { APIRequestContext, APIResponse, expect, test } from '@playwright/test';
import { makeTextPdf } from './survey-pdf-fixture';

const liveApi = process.env['BUILDMIND_LIVE_API'];
const mailpit = process.env['BUILDMIND_MAILPIT'];

async function readOtp(request: APIRequestContext, email: string): Promise<string> {
  let code = '';
  await expect
    .poll(
      async () => {
        const list = await request.get(`${mailpit}/api/v1/messages`);
        const payload = (await list.json()) as {
          messages: { ID: string; To: { Address: string }[] }[];
        };
        for (const message of payload.messages.filter((item) =>
          item.To.some((target) => target.Address === email),
        )) {
          const detail = await request.get(`${mailpit}/api/v1/message/${message.ID}`);
          code =
            ((await detail.json()) as { Text?: string }).Text?.match(/\b[0-9]{6}\b/)?.[0] ?? '';
          if (code) break;
        }
        return code;
      },
      { timeout: 15_000 },
    )
    .toMatch(/^[0-9]{6}$/);
  return code;
}

/**
 * Auth endpoints sit behind a strict per-address limit (10 per minute). When a sequence of sign-ups in one run crosses it the API answers 429
 * with a retry hint; waiting for that window is the correct behaviour, the limit itself is never changed or bypassed.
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

/** Completes the sign-up email code when the backend requires it; 404 means the feature is off. */
async function verifyOtpIfEnabled(
  request: APIRequestContext,
  email: string,
  password: string,
): Promise<void> {
  const sent = await postAuth(request, `${liveApi}/api/v1/auth/send-otp`, {
    data: { email, password },
  });
  if (sent.status() === 404) return;
  expect([200, 202]).toContain(sent.status());
  const { challengeId } = (await sent.json()) as { challengeId: string };
  const verified = await postAuth(request, `${liveApi}/api/v1/auth/verify-otp`, {
    data: { email, password, challengeId, code: await readOtp(request, email) },
  });
  expect(verified.status()).toBe(200);
}

test.describe('INT-001–INT-015 live integration repairs', () => {
  test.describe.configure({ mode: 'serial' });
  test.skip(
    !liveApi || !mailpit,
    'Set BUILDMIND_LIVE_API and BUILDMIND_MAILPIT for the disposable environment.',
  );

  test('registers, verifies email, exposes notifications and changes password', async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);
    const suffix = crypto.randomUUID().replaceAll('-', '');
    const email = `integration-repair-${suffix}@example.invalid`;
    const password = `Bm!${suffix.slice(0, 8)}9a`;
    const newPassword = `Bm!${suffix.slice(8, 16)}7b`;

    await page.goto('/auth/register');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password);
    await page.getByRole('textbox', { name: 'Confirm password' }).fill(password);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/auth\/verify-code$/, { timeout: 15_000 });
    await expect(page.getByText('Your account was created')).toBeVisible();
    const signUpCode = page.getByLabel('Verification code');
    const otpRequired = await signUpCode.waitFor({ timeout: 10_000 }).then(
      () => true,
      () => false,
    );
    if (otpRequired) {
      await signUpCode.fill(await readOtp(request, email));
      await page.getByRole('button', { name: 'Verify email' }).click();
      await expect(page.getByText('Email verified')).toBeVisible();
    }

    await page.getByRole('link', { name: 'Sign in' }).first().click();
    await page.getByLabel('Email').fill(email);
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);

    // Tokens are intentionally memory-only until the backend offers an HttpOnly-cookie restoration contract.
    await page.reload();
    await expect(page).toHaveURL(/\/auth\/sign-in(?:\?|$)/);
    await page.getByLabel('Email').fill(email);
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);

    await page.getByRole('button', { name: /Account menu/ }).click();
    await page.getByRole('link', { name: 'Profile' }).click();
    await page.getByRole('tab', { name: 'Active Sessions' }).click();
    await expect(page.getByRole('heading', { name: 'Recent security activity' })).toBeVisible();
    await page.getByRole('tab', { name: 'Privacy & Security' }).click();
    // With sign-up codes on, the address is already verified; otherwise use the profile token flow.
    if (!otpRequired) {
      await page.getByRole('button', { name: 'Send verification code' }).click();
      await expect(page.getByText(/single-use verification code was sent/i)).toBeVisible();

      let code = '';
      await expect
        .poll(
          async () => {
            const list = await request.get(`${mailpit}/api/v1/messages`);
            const payload = (await list.json()) as {
              messages: { ID: string; Subject: string; To: { Address: string }[] }[];
            };
            const message = payload.messages.find(
              (item) =>
                item.Subject === 'BuildMind email verification' &&
                item.To.some((target) => target.Address === email),
            );
            if (!message) return '';
            const detail = await request.get(`${mailpit}/api/v1/message/${message.ID}`);
            const body = (await detail.json()) as { Text?: string };
            code = body.Text?.match(/\b[0-9a-fA-F]{64}\b/)?.[0] ?? '';
            return code;
          },
          { timeout: 15_000 },
        )
        .toMatch(/^[0-9a-fA-F]{64}$/);

      await page.getByLabel('Verification code').fill(code);
      await page.getByRole('button', { name: 'Confirm email' }).click();
    }
    await expect(page.getByText(/Email status:\s*Verified/)).toBeVisible();

    await page.getByRole('link', { name: 'Notifications' }).first().click();
    await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();

    await page.getByRole('button', { name: /Account menu/ }).click();
    await page.getByRole('link', { name: 'Profile' }).click();
    await page.getByRole('tab', { name: 'Privacy & Security' }).click();
    await page.getByRole('textbox', { name: 'Current password' }).fill(password);
    await page.getByRole('textbox', { name: 'New password', exact: true }).fill(newPassword);
    await page.getByRole('textbox', { name: 'Confirm new password' }).fill(newPassword);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(
      page.getByText('Password changed. Sign in again on other devices when asked.'),
    ).toBeVisible();

    const oldLogin = await postAuth(request, `${liveApi}/api/v1/auth/login`, {
      data: { email, password },
    });
    const newLogin = await postAuth(request, `${liveApi}/api/v1/auth/login`, {
      data: { email, password: newPassword },
    });
    expect(oldLogin.status()).toBe(401);
    expect(newLogin.status()).toBe(200);
  });

  test('returns nullable survey status and genuine extracted measurements from the worker', async ({
    request,
  }) => {
    test.setTimeout(90_000);
    const suffix = crypto.randomUUID().replaceAll('-', '');
    const email = `integration-survey-${suffix}@example.invalid`;
    const password = `Bm!${suffix.slice(0, 8)}9a`;
    expect(
      (
        await postAuth(request, `${liveApi}/api/v1/auth/register`, { data: { email, password } })
      ).status(),
    ).toBe(201);
    await verifyOtpIfEnabled(request, email, password);
    const login = await postAuth(request, `${liveApi}/api/v1/auth/login`, {
      data: { email, password },
    });
    expect(login.status()).toBe(200);
    const token = ((await login.json()) as { accessToken: string }).accessToken;
    const headers = { Authorization: `Bearer ${token}` };
    const projectResponse = await request.post(`${liveApi}/api/v1/projects`, {
      headers,
      data: {
        name: `Integration survey ${suffix.slice(0, 8)}`,
        projectType: 'NewBuild',
        locationReference: 'Synthetic local evidence',
      },
    });
    expect(projectResponse.status()).toBe(201);
    const projectId = ((await projectResponse.json()) as { id: string }).id;

    expect(
      (await request.get(`${liveApi}/api/v1/projects/${projectId}/land`, { headers })).status(),
    ).toBe(204);
    expect(
      (
        await request.get(`${liveApi}/api/v1/projects/${projectId}/requirements`, { headers })
      ).status(),
    ).toBe(204);

    const upload = await request.post(`${liveApi}/api/v1/projects/${projectId}/surveys`, {
      headers,
      multipart: {
        file: {
          name: 'measured-site.pdf',
          mimeType: 'application/pdf',
          buffer: makeTextPdf('North boundary length: 12 m Lot No: 42 Land area: 450 m2'),
        },
      },
    });
    expect(upload.status()).toBe(202);
    const surveyId = ((await upload.json()) as { surveyId: string }).surveyId;
    let status: {
      status: string;
      failureCode: string | null;
      completedAtUtc: string | null;
    } | null = null;
    await expect
      .poll(
        async () => {
          const response = await request.get(
            `${liveApi}/api/v1/projects/${projectId}/surveys/${surveyId}`,
            { headers },
          );
          expect(response.status()).toBe(200);
          status = await response.json();
          return status?.status;
        },
        { timeout: 45_000, intervals: [500, 1000, 2000] },
      )
      .toBe('Completed');
    expect(status?.failureCode).toBeNull();
    expect(status?.completedAtUtc).toBeTruthy();

    const extractionResponse = await request.get(
      `${liveApi}/api/v1/projects/${projectId}/surveys/${surveyId}/extraction`,
      { headers },
    );
    expect(extractionResponse.status()).toBe(200);
    const extraction = (await extractionResponse.json()) as {
      failureCode: string | null;
      extraction: null | {
        outcome: string;
        method: string;
        evidence: {
          measurements: { value: number | null; source: { page_number: number | null } }[];
          lot_reference: null | { value: string };
          reported_area: null | { value: number };
        };
      };
    };
    expect(extraction.failureCode).toBeNull();
    expect(extraction.extraction?.method).toBe('PDF_TEXT');
    expect(extraction.extraction?.evidence.measurements[0]?.value).toBe(12);
    expect(extraction.extraction?.evidence.measurements[0]?.source.page_number).toBe(1);
    expect(extraction.extraction?.evidence.lot_reference?.value).toBe('42');
    expect(extraction.extraction?.evidence.reported_area?.value).toBe(450);

    const events = await request.get(`${liveApi}/api/v1/users/me/security-events`, { headers });
    expect(events.status()).toBe(200);
    expect(Array.isArray(((await events.json()) as { items: unknown[] }).items)).toBe(true);
    expect((await request.get(`${liveApi}/api/v1/notifications`, { headers })).status()).toBe(200);
  });

  test('creates, validates and reloads a first customer-entered land revision', async ({
    request,
  }) => {
    const suffix = crypto.randomUUID().replaceAll('-', '');
    const email = `integration-land-${suffix}@example.invalid`;
    const password = `Bm!${suffix.slice(0, 8)}9a`;
    expect(
      (
        await postAuth(request, `${liveApi}/api/v1/auth/register`, { data: { email, password } })
      ).status(),
    ).toBe(201);
    await verifyOtpIfEnabled(request, email, password);
    const login = await postAuth(request, `${liveApi}/api/v1/auth/login`, {
      data: { email, password },
    });
    expect(login.status()).toBe(200);
    const token = ((await login.json()) as { accessToken: string }).accessToken;
    const headers = { Authorization: `Bearer ${token}` };
    const created = await request.post(`${liveApi}/api/v1/projects`, {
      headers,
      data: {
        name: `Land workflow ${suffix.slice(0, 8)}`,
        projectType: 'NewBuild',
        locationReference: 'Customer-entered local coordinates',
      },
    });
    expect(created.status()).toBe(201);
    const projectId = ((await created.json()) as { id: string }).id;
    const exterior = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 30 },
      { x: 0, y: 30 },
    ];

    const validation = await request.post(`${liveApi}/api/v1/projects/${projectId}/land/validate`, {
      headers,
      data: { exterior },
    });
    expect(validation.status()).toBe(200);
    expect(await validation.json()).toMatchObject({
      valid: true,
      areaM2: 600,
      edgeCount: 4,
      persisted: false,
    });

    const saved = await request.put(`${liveApi}/api/v1/projects/${projectId}/land`, {
      headers,
      data: { exterior, expectedCurrentLandRevisionId: null },
    });
    expect(saved.status()).toBe(201);
    const revision = (await saved.json()) as {
      landRevisionId: string;
      revisionNumber: number;
      areaM2: number;
      surveyId: string | null;
    };
    expect(revision).toMatchObject({ revisionNumber: 1, areaM2: 600, surveyId: null });
    const reloaded = await request.get(`${liveApi}/api/v1/projects/${projectId}/land`, { headers });
    expect(reloaded.status()).toBe(200);
    expect(await reloaded.json()).toMatchObject({
      landRevisionId: revision.landRevisionId,
      areaM2: 600,
    });
  });
});
