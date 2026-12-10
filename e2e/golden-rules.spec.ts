import { Page, expect, test } from '@playwright/test';

/**
 * Golden-rule journeys, on the mock build with its demo accounts. Every one starts at the same single
 * sign-in page, and where a person lands comes from the server's access answer, not from the page used.
 * A full page reload ends the in-memory demo session, so navigation inside the app is done in the app.
 */

const DEMO_PASSWORD = 'DemoPassword-12345';

async function openSignIn(page: Page): Promise<void> {
  await page.goto('/auth/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  test.skip((await page.getByText('Demo data').count()) === 0, 'Needs the mock build.');
  // One login page: no admin, staff or architect variants.
  await expect(page.getByRole('tab')).toHaveCount(0);
}

async function signIn(page: Page, email: string, password = DEMO_PASSWORD): Promise<void> {
  await page.getByLabel('Email').fill(email);
  await page.locator('bm-password-input input').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

async function goTo(page: Page, path: string): Promise<void> {
  await page.evaluate((p) => {
    history.pushState({}, '', p);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

async function navLinks(page: Page, navName: string, openLabel: string): Promise<string[]> {
  // Below 1024px the sidebar is a drawer.
  if (
    (await page.getByRole('navigation', { name: navName }).first().getByRole('link').count()) === 0
  )
    await page.getByRole('button', { name: openLabel }).click();
  const names = await page
    .getByRole('navigation', { name: navName })
    .first()
    .getByRole('link')
    .allInnerTexts();
  return names.map((n) => n.trim());
}

test('a customer signs in on the one sign-in page and lands in the customer area', async ({
  page,
}) => {
  await openSignIn(page);
  await signIn(page, 'customer@demo.test');
  await expect(page).toHaveURL(/\/app\/dashboard$|\/app$/);
  await expect(page.locator('main')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Accounts', exact: true })).toHaveCount(0);
});

test('an admin signs in, lands on /admin and creates a staff member by email invitation', async ({
  page,
}) => {
  await openSignIn(page);
  await signIn(page, 'admin@demo.test');
  await expect(page).toHaveURL(/\/admin$/);

  const link = page.getByRole('link', { name: 'Staff', exact: true });
  if ((await link.count()) === 0)
    await page.getByRole('button', { name: 'Open admin navigation' }).click();
  await link.first().click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.getByLabel('Email').fill('new.staff@demo.test');
  await page.getByLabel('Full name').fill('New Staff');
  await page.getByRole('button', { name: 'Send invitation', exact: true }).click();
  await expect(page.getByText('An invitation was emailed to new.staff@demo.test.')).toBeVisible();
  await expect(page.getByText('new.staff@demo.test').first()).toBeVisible();
});

test('staff with a temporary password are made to choose a new one, then land on /staff with only their modules', async ({
  page,
}) => {
  await openSignIn(page);
  await signIn(page, 'staff-temp@demo.test', 'Temporary-Pass-12345');
  await expect(page).toHaveURL(/\/auth\/change-password$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Choose a new password');

  // Nothing else is reachable first: a staff page sends them straight back.
  await goTo(page, '/staff');
  await expect(page).toHaveURL(/\/auth\/change-password$/);

  await page.locator('bm-password-input input').nth(0).fill('Temporary-Pass-12345');
  await page.locator('bm-password-input input').nth(1).fill('Chosen-Pass-987');
  await page.locator('bm-password-input input').nth(2).fill('Chosen-Pass-987');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page).toHaveURL(/\/auth\/sign-in/);

  await signIn(page, 'staff-temp@demo.test', 'Chosen-Pass-987');
  await expect(page).toHaveURL(/\/staff$/);

  // Only the PROJECTS module was assigned: no policies, regulations or catalogue, and nothing from /admin.
  const names = await navLinks(page, 'Staff', 'Open staff navigation');
  expect(names).toEqual(['Dashboard', 'Tasks', 'Proposals', 'Projects', 'Generation jobs']);
  for (const forbidden of [
    'Accounts',
    'Customers',
    'Staff',
    'Audit log',
    'Policies',
    'Regulatory constraints',
  ])
    expect(names).not.toContain(forbidden);
});

test('a customer who opens /admin or /staff is sent to /forbidden', async ({ page }) => {
  await openSignIn(page);
  await signIn(page, 'customer@demo.test');
  await expect(page).toHaveURL(/\/app/);
  for (const area of ['/admin', '/staff']) {
    await goTo(page, area);
    await expect(page).toHaveURL(/\/forbidden$/);
    await goTo(page, '/app');
    await expect(page).toHaveURL(/\/app/);
  }
});

test('staff cannot open the admin area', async ({ page }) => {
  await openSignIn(page);
  await signIn(page, 'staff@demo.test');
  await expect(page).toHaveURL(/\/staff$/);
  await goTo(page, '/admin');
  await expect(page).toHaveURL(/\/forbidden$/);
});
