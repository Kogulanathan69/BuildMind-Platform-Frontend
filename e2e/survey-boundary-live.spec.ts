import AxeBuilder from '@axe-core/playwright';
import { Page, expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * Survey boundary journey against the LIVE integration stack (web 4310, API 5382). It needs a throw-away customer
 * with a completed survey; point BOUNDARY_E2E_FIXTURE at a JSON file shaped { email, password, project, survey }
 * (the fixture is created outside the repo and holds credentials, so it is never committed). Skipped otherwise.
 *   BUILDMIND_E2E_BASE_URL=http://127.0.0.1:4310 BOUNDARY_E2E_FIXTURE=... npx playwright test e2e/survey-boundary-live --project=desktop-1280
 */
const fixturePath = process.env['BOUNDARY_E2E_FIXTURE'];
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

interface Fixture {
  email: string;
  password: string;
  project: string;
  survey: string;
}

async function signIn(page: Page, who: Fixture, returnUrl: string): Promise<void> {
  await page.goto(`/auth/sign-in?returnUrl=${encodeURIComponent(returnUrl)}`);
  await page.getByPlaceholder('Enter your email').fill(who.email);
  await page.locator('input[type=password]').fill(who.password);
  for (let attempt = 0; attempt < 6; attempt++) {
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    try {
      await page.waitForURL((u) => !u.pathname.includes('/auth/'), { timeout: 8000 });
      return;
    } catch {
      await page.waitForTimeout(20_000);
    }
  }
  throw new Error('could not sign in');
}

// The session lives in memory, so a full page load would sign the customer out: navigate inside the app.
async function goTo(page: Page, path: string): Promise<void> {
  await page.evaluate((p) => {
    history.pushState({}, '', p);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

async function docToScreen(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ([px, py]) => {
      const g = document.querySelector('svg.plan g') as SVGGElement;
      const m = g.getScreenCTM()!;
      return { x: m.a * px! + m.c * py! + m.e, y: m.b * px! + m.d * py! + m.f };
    },
    [x, y],
  );
}

async function expectNoAxeViolations(page: Page, label: string): Promise<void> {
  const result = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const summary = result.violations.map((v) => `${v.id}: ${v.nodes.length}`).join(', ');
  expect(result.violations, `${label} accessibility violations: ${summary}`).toEqual([]);
}

test.describe('survey boundary journey (live integration stack)', () => {
  test.skip(!fixturePath, 'Set BOUNDARY_E2E_FIXTURE to run against the integration stack.');

  test('land offers the survey boundary, the editor draws, saves, resumes after sign-in and is accessible', async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const who = JSON.parse(readFileSync(fixturePath!, 'utf8')) as Fixture;
    const land = `/app/projects/${who.project}/land`;
    const editor = `/app/projects/${who.project}/survey/${who.survey}/boundary`;

    await signIn(page, who, land);
    // The boundary choices sit on the second step; skipping the pin keeps the page free of map content.
    await page.getByRole('button', { name: /Skip for now/ }).click({ timeout: 30_000 });
    await expect(page.getByText('Create boundary from survey').first()).toBeVisible({
      timeout: 30_000,
    });
    await expectNoAxeViolations(page, 'land');

    await goTo(page, `/app/projects/${who.project}/survey/${who.survey}`);
    await expect(page.getByRole('tab', { name: 'Overview' })).toBeVisible({ timeout: 30_000 });
    await expectNoAxeViolations(page, 'survey overview');

    await goTo(page, editor);
    await page.locator('svg.plan image').waitFor({ state: 'attached', timeout: 30_000 });
    await page.waitForFunction(() => {
      const i = document.querySelector('svg.plan image');
      return !!i && i.getBoundingClientRect().width > 50;
    });
    await expectNoAxeViolations(page, 'boundary editor');
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(sideways, 'the editor scrolls sideways').toBeLessThanOrEqual(0);

    // Draw four corners and close on the first; nothing about metres may appear without a scale.
    const square: [number, number][] = [
      [150, 150],
      [350, 150],
      [350, 350],
      [150, 350],
    ];
    for (const [x, y] of square) {
      await page.locator('svg.plan').scrollIntoViewIfNeeded();
      const p = await docToScreen(page, x, y);
      await page.mouse.click(p.x, p.y);
    }
    const first = await docToScreen(page, 150, 150);
    await page.mouse.click(first.x, first.y);
    await expect(page.locator('circle.corner')).toHaveCount(4);
    await expect(page.getByRole('button', { name: /Review & confirm/ })).toBeDisabled();

    // Save the draft, sign out by dropping the session (reload), sign in, and the draft comes back.
    await page.getByRole('button', { name: /Save draft/ }).click();
    await expect(page.getByText(/Draft saved/i).first()).toBeVisible({ timeout: 15_000 });
    await page.context().clearCookies();
    await page.evaluate(() => {
      sessionStorage.clear();
      localStorage.clear();
    });
    await signIn(page, who, editor);
    await page.locator('svg.plan image').waitFor({ state: 'attached', timeout: 30_000 });
    await expect(page.locator('circle.corner')).toHaveCount(4, { timeout: 30_000 });
    await expectNoAxeViolations(page, 'resumed boundary editor');
  });
});
