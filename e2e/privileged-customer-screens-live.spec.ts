import { expect, Page, test } from '@playwright/test';
import { api, identities, open, signIn, watch } from './privileged-fixture';

/** Populated customer screens on the disposable stack: request history and real notifications. */
const evidence = 'docs/application-completion/evidence';
const viewports = [
  [1920, 1080],
  [1440, 900],
  [1366, 768],
  [768, 1024],
  [390, 844],
] as const;

test.use({ viewport: { width: 1440, height: 900 }, trace: 'off' });

async function capture(page: Page, screen: string, failures: string[]): Promise<void> {
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(250);
    const extra = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    if (extra > 1) failures.push(`${screen} overflows by ${extra}px at ${width}x${height}`);
    await page.screenshot({ path: `${evidence}/${screen}-${width}x${height}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

test('customer sees populated review history and can mark a notification read', async ({
  page,
}) => {
  test.skip(
    !api || process.env['BUILDMIND_PRIV_WRITE'] !== '1',
    'Set BUILDMIND_PRIV_API and BUILDMIND_PRIV_WRITE=1.',
  );
  test.setTimeout(120_000);
  const ids = identities();
  const problems = watch(page);
  const failures: string[] = [];
  await signIn(page, ids.customer, /\/app/);

  await open(page, `/app/projects/${ids.seed['projectId']}/review`);
  await expect(page.getByText(/Revision 1 review/).first()).toBeVisible();
  await capture(page, 'DR-02-populated-history', failures);
  const history = page.getByText(/Revision 1 review/);
  const shares = await history.count();
  await page.getByRole('radio').first().check();
  await page.getByRole('checkbox', { name: /I explicitly consent/ }).check();
  const sent = page.waitForResponse(
    (r) => r.url().endsWith('/reviews') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Submit review request' }).click();
  expect((await sent).status()).toBeLessThan(300);
  await expect(history).toHaveCount(shares + 1);

  await open(page, '/app/notifications');
  const unread = page.getByRole('button', { name: 'Mark read', exact: true });
  await expect(unread.first()).toBeVisible();
  const before = await unread.count();
  await capture(page, 'DR-11-populated-notifications', failures);
  const marked = page.waitForResponse(
    (r) => r.request().method() !== 'GET' && /notification/.test(r.url()),
  );
  await unread.first().click();
  expect((await marked).status()).toBeLessThan(300);
  await expect(unread).toHaveCount(before - 1);
  // The read state is server state: it survives leaving and returning.
  await open(page, '/app/dashboard');
  await open(page, '/app/notifications');
  await expect(unread).toHaveCount(before - 1);

  expect(problems).toEqual([]);
  expect(failures).toEqual([]);
});
