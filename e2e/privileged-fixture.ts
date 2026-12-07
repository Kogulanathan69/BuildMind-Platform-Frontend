import { execFileSync } from 'node:child_process';
import { APIRequestContext, expect, Page } from '@playwright/test';

/** Shared helpers for the disposable privileged stack (compose project bm-v3-priv). */
export const api = process.env['BUILDMIND_PRIV_API'];

export interface Identity {
  email: string;
  password: string;
  userId?: string;
  recipientId?: string;
}
interface Identities {
  admin: Identity;
  staff: Identity;
  architect: Identity;
  customer: Identity;
  other: Identity;
  seed: Record<string, string>;
}

export function identities(): Identities {
  return JSON.parse(
    execFileSync(
      'wsl.exe',
      [
        '-d',
        'Ubuntu-24.04',
        '--',
        'cat',
        '/home/buildmind/.local/share/buildmind-v3-priv/secrets/test-identities.json',
      ],
      { encoding: 'utf8', timeout: 20_000, env: { ...process.env, MSYS_NO_PATHCONV: '1' } },
    ),
  ) as Identities;
}

/** Points the served application at the disposable stack without touching any source file. */
export async function useStack(page: Page): Promise<void> {
  await page.route('**/config.json', async (route) => {
    const original = await route.fetch();
    const config = (await original.json()) as { api: { mainBaseUrl: string } };
    config.api.mainBaseUrl = api!;
    await route.fulfill({ json: config });
  });
}

export async function signIn(page: Page, who: Identity, landing: RegExp): Promise<void> {
  await useStack(page);
  await page.goto('/auth/sign-in');
  const email = page.getByRole('textbox', { name: 'Email', exact: true });
  await expect(async () => {
    await email.fill('');
    await email.fill(who.email);
    await expect(email).toHaveClass(/\bng-dirty\b/, { timeout: 500 });
  }).toPass({ timeout: 15_000 });
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill(who.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(landing);
}

/** In-app navigation: the access token is held in memory, so a reload would end the session. */
export async function open(page: Page, path: string): Promise<void> {
  await page.evaluate((target) => {
    window.history.pushState(null, '', target);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
}

export function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('response', (response) => {
    // The regulation corpus is on hold (STEP 8B): that one endpoint answers 503 by design.
    const heldCorpus =
      response.status() === 503 && response.url().endsWith('/admin/regulations/documents');
    if (response.url().startsWith(api!) && response.status() >= 400 && !heldCorpus) {
      problems.push(`${response.status()} ${new URL(response.url()).pathname} on ${page.url()}`);
    }
  });
  page.on('pageerror', (error) => problems.push(`pageerror ${error.message} on ${page.url()}`));
  return problems;
}

export async function apiToken(request: APIRequestContext, who: Identity): Promise<string> {
  const login = await request.post(`${api}/api/v1/auth/login`, {
    data: { email: who.email, password: who.password },
  });
  expect(login.status()).toBe(200);
  return ((await login.json()) as { accessToken: string }).accessToken;
}
