import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { api, open, signIn, useStack, watch } from './privileged-fixture';

/** Password recovery and password change through the real screens, with a throwaway account. */
const mail = 'http://127.0.0.1:8327';
test.use({ viewport: { width: 1440, height: 900 }, trace: 'off' });

async function mailText(request: APIRequestContext, to: string, wanted: RegExp): Promise<string> {
  let found = '';
  await expect
    .poll(
      async () => {
        const list = (await (await request.get(`${mail}/api/v1/messages?limit=100`)).json()) as {
          messages?: { ID: string; To?: { Address: string }[] }[];
        };
        for (const message of list.messages ?? []) {
          if (!message.To?.some((t) => t.Address.toLowerCase() === to.toLowerCase())) continue;
          const detail = (await (
            await request.get(`${mail}/api/v1/message/${message.ID}`)
          ).json()) as { Text?: string };
          found = wanted.exec(detail.Text ?? '')?.[1] ?? '';
          if (found) break;
        }
        return found;
      },
      { timeout: 20_000 },
    )
    .not.toBe('');
  return found;
}

const secret = () => `Bm!${crypto.randomUUID().slice(0, 8)}Aa9`;

async function fillNew(page: Page, labels: readonly string[], values: readonly string[]) {
  for (const [index, label] of labels.entries())
    await page.getByRole('textbox', { name: label, exact: true }).fill(values[index]!);
}

test('a customer recovers and then changes their password through the app', async ({
  page,
  request,
}) => {
  test.skip(
    !api || process.env['BUILDMIND_PRIV_WRITE'] !== '1',
    'Set BUILDMIND_PRIV_API and BUILDMIND_PRIV_WRITE=1.',
  );
  test.setTimeout(150_000);
  const email = `v3-priv-recovery-${crypto.randomUUID().slice(0, 8)}@example.invalid`;
  const [first, second, third] = [secret(), secret(), secret()];
  const created = await request.post(`${api}/api/v1/auth/register`, {
    data: { email, password: first },
  });
  expect(created.status()).toBe(201);
  const sent = await request.post(`${api}/api/v1/auth/send-otp`, {
    data: { email, password: first },
  });
  if (sent.status() !== 404) {
    const { challengeId } = (await sent.json()) as { challengeId: string };
    const code = await mailText(request, email, /(?<!\d)(\d{6})(?!\d)/);
    const verified = await request.post(`${api}/api/v1/auth/verify-otp`, {
      data: { email, password: first, challengeId, code },
    });
    expect(verified.status()).toBe(200);
  }

  await useStack(page);
  await page.goto('/auth/forgot-password');
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByText('Check your email')).toBeVisible();
  const query = await mailText(request, email, /reset-password\?(\S*token=\S+)/);
  await page.goto(`/auth/reset-password?${query.replaceAll('&amp;', '&')}`);
  await expect(page).not.toHaveURL(/token=/);
  await page.locator('bm-password-input input').first().fill(second);
  await page.locator('bm-password-input input').nth(1).fill(second);
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByRole('heading', { name: /Password updated/ })).toBeVisible();

  const login = (password: string) =>
    request.post(`${api}/api/v1/auth/login`, { data: { email, password } });
  expect((await login(first)).status(), 'the replaced password').toBe(401);

  const problems = watch(page);
  await signIn(page, { email, password: second }, /\/app/);
  await open(page, '/app/profile');
  await page.getByRole('tab', { name: 'Privacy & Security' }).click();
  await fillNew(
    page,
    ['Current password', 'New password', 'Confirm new password'],
    [second, third, third],
  );
  const changed = page.waitForResponse((r) => r.url().endsWith('/users/me/password'));
  await page.getByRole('button', { name: 'Change password' }).click();
  expect((await changed).status()).toBeLessThan(300);
  expect((await login(second)).status(), 'the replaced password').toBe(401);
  expect((await login(third)).status()).toBe(200);
  expect(problems.filter((p) => !p.includes('/auth/refresh'))).toEqual([]);
});
