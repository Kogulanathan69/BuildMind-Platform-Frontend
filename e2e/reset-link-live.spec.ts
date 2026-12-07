import { APIRequestContext, expect, test } from '@playwright/test';

/** The reset email of the running stack must carry a link that works as it is. */
const api = process.env['BUILDMIND_LIVE_API'];
const mail = process.env['BUILDMIND_MAILPIT_API'];
test.use({ trace: 'off' });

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
      { timeout: 30_000 },
    )
    .not.toBe('');
  return found;
}

const secret = () => `Bm!${crypto.randomUUID().slice(0, 8)}Aa9`;

test('the emailed reset link opens the app and changes the password', async ({ page, request }) => {
  test.skip(!api || !mail, 'Set BUILDMIND_LIVE_API and BUILDMIND_MAILPIT_API.');
  test.setTimeout(90_000);
  const email = `reset-link-${crypto.randomUUID().slice(0, 12)}@example.invalid`;
  const [first, second] = [secret(), secret()];
  const data = { email, password: first };
  expect((await request.post(`${api}/api/v1/auth/register`, { data })).status()).toBe(201);
  const sent = await request.post(`${api}/api/v1/auth/send-otp`, { data });
  if (sent.status() !== 404) {
    const { challengeId } = (await sent.json()) as { challengeId: string };
    const code = await mailText(request, email, /(?<!\d)(\d{6})(?!\d)/);
    const verified = await request.post(`${api}/api/v1/auth/verify-otp`, {
      data: { ...data, challengeId, code },
    });
    expect(verified.status()).toBe(200);
  }

  await page.goto('/auth/forgot-password');
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByText('Check your email')).toBeVisible();
  const link = await mailText(request, email, /Link: (\S+)/);
  expect(link.startsWith('http://localhost:4310/auth/reset-password?')).toBe(true);

  await page.goto(link);
  await expect(page).not.toHaveURL(/token=/);
  await page.locator('bm-password-input input').first().fill(second);
  await page.locator('bm-password-input input').nth(1).fill(second);
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByRole('heading', { name: /Password updated/ })).toBeVisible();

  const login = (password: string) =>
    request.post(`${api}/api/v1/auth/login`, { data: { email, password } });
  expect((await login(first)).status(), 'the replaced password').toBe(401);
  expect((await login(second)).status()).toBe(200);
});
