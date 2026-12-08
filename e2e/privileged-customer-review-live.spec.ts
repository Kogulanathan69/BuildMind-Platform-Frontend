import { expect, test } from '@playwright/test';
import { api, identities, open, signIn, watch } from './privileged-fixture';

/** The owner shares an exact revision by choosing a directory architect (disposable stack only). */
test.use({ viewport: { width: 1440, height: 900 }, trace: 'off' });

test('customer shares a revision with an architect chosen from the directory', async ({ page }) => {
  test.skip(
    !api || process.env['BUILDMIND_PRIV_WRITE'] !== '1',
    'Set BUILDMIND_PRIV_API and BUILDMIND_PRIV_WRITE=1.',
  );
  test.setTimeout(150_000);
  const ids = identities();
  const problems = watch(page);
  await signIn(page, ids.customer, /\/app/);
  await open(page, `/app/projects/${ids.seed['projectId']}/plans/${ids.seed['planId']}`);
  await page.getByText('Architectural Drawings, Regulatory Evidence & Architect Review').click();
  await page.getByRole('tab', { name: 'Downloads' }).click();
  await page.getByRole('button', { name: 'Generate on the server' }).click();
  await expect(page.getByText(/^\s*SUCCEEDED/)).toBeVisible({ timeout: 90_000 });
  await page.getByRole('tab', { name: 'Architect review' }).click();
  const choice = page.getByRole('combobox', { name: 'Architect' });
  await expect(choice.locator('option')).not.toHaveCount(1);
  await choice.selectOption({ index: 1 });
  await page.getByRole('checkbox', { name: /I consent to sharing revision/ }).check();
  const shared = page.waitForResponse(
    (r) => r.url().endsWith('/reviews') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Share for review' }).click();
  expect((await shared).status()).toBeLessThan(300);
  await expect(page.getByRole('listitem').filter({ hasText: 'SUBMITTED' }).first()).toBeVisible();
  await choice.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: 'docs/application-completion/evidence/privileged/customer-architect-share-1440x900.png',
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(1);
  await page.screenshot({
    path: 'docs/application-completion/evidence/privileged/customer-architect-share-390x844.png',
  });
  expect(problems).toEqual([]);
});
