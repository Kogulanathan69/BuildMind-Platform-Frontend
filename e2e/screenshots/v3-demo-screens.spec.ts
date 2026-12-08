import { Page, expect, test } from '@playwright/test';

/**
 * Captures application screenshots from the MOCK (demo) build for the delivery package. Every screen shows the
 * labelled DEMO DATA; these are not evidence of live backend integration. Run:
 *   npm run build:mock && SCREENSHOT_DIR=... npx playwright test e2e/screenshots --project=desktop-1280
 */
const DIR = process.env['SCREENSHOT_DIR'] ?? 'test-results/screenshots';
const PASSWORD = 'DemoPassword-12345';
const PLAN =
  '/app/projects/00000000-0000-4000-8000-000000000001/plans/00000000-0000-4000-8000-000000000002';

async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/auth/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  test.skip((await page.getByText('Demo data').count()) === 0, 'Needs the mock build.');
  await page.getByLabel('Email').fill(email);
  await page.locator('bm-password-input input').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

async function goTo(page: Page, path: string): Promise<void> {
  await page.evaluate((p) => {
    history.pushState({}, '', p);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

async function shot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${DIR}/${name}.png`, fullPage: true });
}

test('customer V3 studio screens (demo build)', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, 'customer@demo.test');
  await expect(page).toHaveURL(/\/app/);
  await shot(page, '01-customer-dashboard');
  await goTo(page, '/app/projects/00000000-0000-4000-8000-000000000001/requirements');
  await shot(page, '02-requirements');
  await goTo(page, PLAN);
  await page.getByText('Architectural Drawings, Regulatory Evidence & Architect Review').click();
  const studio = page.locator('bm-v3-studio');
  await studio.scrollIntoViewIfNeeded();
  await expect(studio.getByRole('tab', { name: 'Drawings' })).toBeVisible();
  await shot(page, '03-plan-page-with-v3-studio');
  await studio.screenshot({ path: `${DIR}/03b-studio-drawings.png` });
  for (const [tab, file] of [
    ['Edit', '04-studio-edit'],
    ['Refine', '05-studio-refine'],
    ['History', '06-studio-history'],
    ['Evidence', '07-studio-regulation-evidence'],
    ['Downloads', '08-studio-downloads'],
  ] as const) {
    await studio.getByRole('tab', { name: tab }).click();
    if (tab === 'Downloads') {
      await studio.getByRole('button', { name: 'Generate on the server' }).click();
      await expect(studio.getByText(/SUCCEEDED/)).toBeVisible();
    }
    if (tab === 'Evidence') await expect(studio.getByText('Overall:')).toBeVisible();
    if (tab === 'Refine') {
      await studio.getByRole('textbox').first().fill('make the kitchen a little larger');
      await studio.getByRole('button', { name: 'Propose' }).click();
      await expect(studio.getByText(/Interpreter:/)).toBeVisible();
    }
    await expect(studio.getByText('Working…')).toHaveCount(0);
    await studio.screenshot({ path: `${DIR}/${file}.png` });
  }
  await studio.getByRole('tab', { name: 'Architect review' }).click();
  await studio.getByRole('combobox', { name: 'Architect' }).selectOption({ index: 1 });
  await studio.getByLabel(/I consent/).check();
  await studio.getByRole('button', { name: 'Share for review' }).click();
  await expect(studio.getByText('SUBMITTED')).toBeVisible();
  await studio.screenshot({ path: `${DIR}/09-studio-architect-review-shared.png` });
});

test('V3 envelope and alternatives on the generation page (demo build)', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, 'customer@demo.test');
  await goTo(page, '/app/projects/00000000-0000-4000-8000-000000000001/generation');
  const envelope = page.locator('bm-envelope-viewer');
  await expect(envelope).toBeVisible();
  await shot(page, '12-buildable-envelope');
  await envelope.screenshot({ path: `${DIR}/12b-envelope-viewer.png` });
  const alternatives = page.locator('bm-v3-alternatives');
  if (await alternatives.count()) {
    await alternatives.scrollIntoViewIfNeeded();
    await alternatives.screenshot({ path: `${DIR}/13-v3-alternatives.png` });
  }
});

/** WP12: the evidence panel has to stay readable, with its outcome column, at every supported width. */
for (const width of [360, 390, 768, 1024, 1440, 1920]) {
  test(`regulation evidence at ${width} px (demo build)`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 900 }); // a known start, whatever the previous test left
    // Load at the default width, then resize: the layout is CSS-driven, so this exercises the same breakpoints
    // without re-running the app bootstrap at every width.
    await signIn(page, 'customer@demo.test');
    await goTo(page, PLAN);
    await page.getByText('Architectural Drawings, Regulatory Evidence & Architect Review').click();
    const studio = page.locator('bm-v3-studio');
    await expect(studio).toBeAttached({ timeout: 20_000 });
    await expect(studio.getByRole('tab', { name: 'Drawings' })).toBeVisible({ timeout: 20_000 });
    await page.setViewportSize({ width, height: width < 768 ? 820 : 900 });
    await studio.scrollIntoViewIfNeeded();
    const panel = studio.locator('bm-evidence-panel');
    // The tab row wraps at narrow widths; click until the panel is up rather than assuming the first click landed.
    await expect(async () => {
      await studio.getByRole('tab', { name: 'Evidence' }).click();
      await expect(panel.getByText('Overall:')).toBeVisible({ timeout: 4_000 });
    }).toPass({ timeout: 30_000 });
    // No horizontal overflow, and every outcome is on screen.
    const overflow = await panel.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await expect(panel.locator('.ev__badge').first()).toBeVisible();
    await panel.screenshot({ path: `${DIR}/14-evidence-${width}.png` });
  });
}

test('architect plan review screen (demo build)', async ({ page }) => {
  await signIn(page, 'architect@demo.test');
  await expect(page).toHaveURL(/\/architect/);
  await goTo(page, '/architect/plan-reviews');
  await expect(page.getByRole('heading', { name: 'Plan revision reviews' })).toBeVisible();
  await shot(page, '10-architect-plan-reviews');
  const first = page.getByRole('list', { name: 'Assigned reviews' }).getByRole('button').first();
  if (await first.count()) {
    await first.click();
    await shot(page, '10b-architect-review-detail');
  }
});

test('admin V3 rule versions screen (demo build)', async ({ page }) => {
  await signIn(page, 'admin@demo.test');
  await expect(page).toHaveURL(/\/admin/);
  await goTo(page, '/admin/regulations/rules-v3');
  await expect(page.getByRole('heading', { name: 'Rule versions (V3)' })).toBeVisible();
  await shot(page, '11-admin-rule-versions-v3');
  const form = page.locator('bm-rule-form');
  await form.scrollIntoViewIfNeeded();
  await form.getByLabel('Uploaded regulatory document').selectOption({ index: 1 });
  await expect(form.getByText('indexed sections')).toBeVisible();
  await form.screenshot({ path: `${DIR}/15-admin-structured-rule-form.png` });
});
