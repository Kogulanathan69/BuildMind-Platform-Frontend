import AxeBuilder from '@axe-core/playwright';
import { Page, expect, test } from '@playwright/test';

/**
 * The survey plan experience in the MOCK (demo) build, with an invented sample plan: upload, analysis workspace,
 * location check, drawing candidates and confirmation, at every width the directive lists. Every screen carries
 * the "Demo data" banner; these are not evidence of the live backend. Run:
 *   npm run build:mock && SCREENSHOT_DIR=... npx playwright test e2e/survey-intelligence --project=desktop-1280
 */
const DIR = process.env['SCREENSHOT_DIR'] ?? 'test-results/survey-screens';
const PROJECT = '00000000-0000-4000-8000-000000000001';
const PASSWORD = 'DemoPassword-12345';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const SIZES = [
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1366x768', width: 1366, height: 768 },
  { name: '1024x768', width: 1024, height: 768 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '390x844', width: 390, height: 844 },
  { name: '360x780', width: 360, height: 780 },
] as const;

async function signIn(page: Page): Promise<void> {
  await page.goto('/auth/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  test.skip((await page.getByText('Demo data').count()) === 0, 'Needs the mock build.');
  await page.getByLabel('Email').fill('customer@demo.test');
  await page.locator('bm-password-input input').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/app/);
}

async function goTo(page: Page, path: string): Promise<void> {
  await page.evaluate((p) => {
    history.pushState({}, '', p);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

async function noHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(overflow.scroll, 'the page scrolls sideways').toBeLessThanOrEqual(overflow.client);
}

test('survey plan upload and analysis workspace at every width (demo build)', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await goTo(page, `/app/projects/${PROJECT}/survey`);
  await expect(page.getByRole('heading', { name: 'Survey plan', level: 1 })).toBeVisible();

  // Upload an invented sample file; the status moves from the server's own word, not a percentage.
  await page.locator('input[type="file"]').setInputFiles({
    name: 'sample-plan.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 sample'),
  });
  await expect(page.getByText(/Selected: sample-plan.pdf/)).toBeVisible();
  await page.getByRole('button', { name: 'Upload survey' }).click();
  await expect(page.getByText('Survey accepted for processing.')).toBeVisible();
  await expect(page.getByText('Completed', { exact: true }).first()).toBeVisible({
    timeout: 15_000,
  });

  for (const size of SIZES) {
    await page.setViewportSize({ width: size.width, height: size.height });
    await goTo(page, `/app/projects/${PROJECT}/survey`);
    await expect(page.getByRole('link', { name: 'Review results & continue' })).toBeVisible();
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${DIR}/upload-${size.name}.png`, fullPage: true });
  }

  await page.getByRole('link', { name: 'Review results & continue' }).click();
  await expect(page.getByRole('heading', { name: 'Survey plan analysis', level: 1 })).toBeVisible();
  await expect(page.getByText('Page 1 of 1')).toBeVisible();
  // The workspace opens on the Overview tab; the editable evidence lives on the Evidence tab.
  await page.getByRole('tab', { name: 'Evidence' }).click();
  await expect(page.locator('[data-field="lot_number"]')).toBeVisible();

  for (const size of SIZES) {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.waitForTimeout(300);
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${DIR}/workspace-${size.name}.png`, fullPage: true });
  }

  // Keyboard: every action on a value can be reached and used without a pointer.
  await page.setViewportSize({ width: 1440, height: 900 });
  const confirm = page
    .locator('[data-field="lot_number"]')
    .getByRole('button', { name: 'Confirm' });
  await confirm.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /Save 1 decision/ })).toBeEnabled();
  await page.screenshot({ path: `${DIR}/workspace-confirm-pending-1440x900.png`, fullPage: true });
  await page.getByRole('button', { name: /Save 1 decision/ }).click();
  await expect(page.getByText(/recorded as a new revision/i)).toBeVisible();
  await expect(page.locator('[data-field="lot_number"]').getByText('Confirmed')).toBeVisible();

  const violations = (await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations;
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
  ).toEqual([]);
});
