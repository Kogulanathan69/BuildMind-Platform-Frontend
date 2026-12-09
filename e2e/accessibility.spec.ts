import AxeBuilder from '@axe-core/playwright';
import { Page, expect, test } from '@playwright/test';

for (const route of ['/', '/about', '/contact', '/auth/sign-in', '/auth/register']) {
  test(`has no automatically detectable WCAG A/AA violations: ${route}`, async ({ page }) => {
    await page.goto(route);
    await expect(page.locator('main')).toBeVisible();
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(result.violations).toEqual([]);
  });
}

/** The change-password page needs a session, so this signs in as the demo account with a temporary password. */
test('has no automatically detectable WCAG A/AA violations: /auth/change-password (mock build)', async ({
  page,
}) => {
  await page.goto('/auth/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  test.skip(
    (await page.getByText('Demo data').count()) === 0,
    'Needs the mock build (demo accounts); the live build has no temporary-password account.',
  );
  await page.getByLabel('Email').fill('staff-temp@demo.test');
  await page.locator('bm-password-input input').fill('Temporary-Pass-12345');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/auth\/change-password$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Choose a new password');
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(result.violations).toEqual([]);
});

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Admin pages need an ADMIN session, so they run against the mock build (demo accounts). */
async function signInAsAdmin(page: Page): Promise<void> {
  await page.goto('/auth/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  test.skip((await page.getByText('Demo data').count()) === 0, 'Needs the mock build.');
  await page.getByLabel('Email').fill('admin@demo.test');
  await page.locator('bm-password-input input').fill('DemoPassword-12345');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

/** A full reload would end the in-memory session, so move with the in-app router. */
async function openAdminPage(page: Page, name: string): Promise<void> {
  const link = page.getByRole('link', { name, exact: true });
  // Below 1024px the sidebar is a drawer.
  if ((await link.count()) === 0)
    await page.getByRole('button', { name: 'Open admin navigation' }).click();
  await link.first().click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Loading' })).toHaveCount(0);
}

const ADMIN_PAGES: Record<string, string> = {
  '/admin': 'Dashboard',
  '/admin/accounts': 'Accounts',
  '/admin/customers': 'Customers',
  '/admin/staff': 'Staff',
  '/admin/proposals': 'Proposals',
  '/admin/tasks': 'Tasks',
  '/admin/policies': 'Policies',
  '/admin/catalogue': 'Requirement catalogue',
  '/admin/architects': 'Architects',
  '/admin/regulations': 'Regulations review',
};

for (const [route, name] of Object.entries(ADMIN_PAGES)) {
  test(`has no automatically detectable WCAG A/AA violations: ${route} (mock build, admin)`, async ({
    page,
  }) => {
    await signInAsAdmin(page);
    if (route !== '/admin') await openAdminPage(page, name);
    const result = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(result.violations).toEqual([]);
  });
}

test('has no automatically detectable WCAG A/AA violations: proposal review dialog (mock build, admin)', async ({
  page,
}) => {
  await signInAsAdmin(page);
  await openAdminPage(page, 'Proposals');
  await page.getByRole('button', { name: /Review proposal for support.contact/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const result = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(result.violations).toEqual([]);
});

test('has no automatically detectable WCAG A/AA violations: policy dialog and task detail (mock build, admin)', async ({
  page,
}) => {
  await signInAsAdmin(page);
  await openAdminPage(page, 'Policies');
  await page.getByRole('button', { name: 'Add a policy' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const dialog = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(dialog.violations).toEqual([]);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await openAdminPage(page, 'Tasks');
  await page.getByRole('link', { name: 'Review survey batch 1' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Review survey batch 1' }),
  ).toBeVisible();
  const detail = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(detail.violations).toEqual([]);
});

test('has no automatically detectable WCAG A/AA violations: catalogue and architect dialogs (mock build, admin)', async ({
  page,
}) => {
  await signInAsAdmin(page);
  await openAdminPage(page, 'Requirement catalogue');
  await page.getByRole('button', { name: 'New draft' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const draft = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(draft.violations).toEqual([]);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await openAdminPage(page, 'Architects');
  await page.getByRole('button', { name: /Set verification for Demo Architect/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const verification = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(verification.violations).toEqual([]);
});

test('has no automatically detectable WCAG A/AA violations: regulation candidate and verify dialog (mock build, admin)', async ({
  page,
}) => {
  await signInAsAdmin(page);
  await openAdminPage(page, 'Regulations review');
  await page.getByRole('link', { name: 'All rule candidates' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Rule candidates' })).toBeVisible();
  const list = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(list.violations).toEqual([]);
  await page.getByRole('link', { name: 'rule.1' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'rule.1' })).toBeVisible();
  await expect(
    page.getByText('Unreviewed drafts only: nothing here is an approved regulation'),
  ).toBeVisible();
  const detail = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(detail.violations).toEqual([]);
  await page.getByRole('button', { name: 'Verify', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const dialog = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(dialog.violations).toEqual([]);
});

test('has no automatically detectable WCAG A/AA violations: account detail with the entitlement grant (mock build, admin)', async ({
  page,
}) => {
  await signInAsAdmin(page);
  await openAdminPage(page, 'Accounts');
  await page.getByRole('link', { name: 'Open customer@demo.test' }).click();
  await expect(page.getByRole('heading', { name: 'Plan and report credits' })).toBeVisible();
  const result = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(result.violations).toEqual([]);
});

/** Staff pages run against the mock build with the demo staff account (modules PROJECTS, SYSTEM_POLICIES, ...). */
async function signInAsStaff(page: Page): Promise<void> {
  await page.goto('/auth/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  test.skip((await page.getByText('Demo data').count()) === 0, 'Needs the mock build.');
  await page.getByLabel('Email').fill('staff@demo.test');
  await page.locator('bm-password-input input').fill('DemoPassword-12345');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/staff$/);
}

async function openStaffPage(page: Page, name: string): Promise<void> {
  const link = page.getByRole('link', { name, exact: true });
  if ((await link.count()) === 0)
    await page.getByRole('button', { name: 'Open staff navigation' }).click();
  await link.first().click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Loading' })).toHaveCount(0);
}

const STAFF_PAGES: Record<string, string> = {
  '/staff': 'Dashboard',
  '/staff/tasks': 'Tasks',
  '/staff/proposals': 'Proposals',
  '/staff/monitoring/projects': 'Projects',
  '/staff/policies': 'Policies',
  '/staff/regulatory-constraints': 'Regulatory constraints',
  '/staff/rule-candidates': 'Rule candidates',
};

for (const [route, name] of Object.entries(STAFF_PAGES)) {
  test(`has no automatically detectable WCAG A/AA violations: ${route} (mock build, staff)`, async ({
    page,
  }) => {
    await signInAsStaff(page);
    if (route !== '/staff') await openStaffPage(page, name);
    const result = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(result.violations).toEqual([]);
  });
}

test('has no automatically detectable WCAG A/AA violations: staff task detail and proposal dialog (mock build, staff)', async ({
  page,
}) => {
  await signInAsStaff(page);
  await openStaffPage(page, 'Tasks');
  await page.getByRole('link', { name: 'Review survey batch 2' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Review survey batch 2' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Project review' })).toBeVisible();
  const detail = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(detail.violations).toEqual([]);
  await openStaffPage(page, 'Proposals');
  await page.getByRole('button', { name: 'New proposal' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const dialog = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(dialog.violations).toEqual([]);
});

test('staff see only their modules in the sidebar and cannot open admin pages (mock build)', async ({
  page,
}) => {
  await signInAsStaff(page);
  if ((await page.getByRole('link', { name: 'Tasks', exact: true }).count()) === 0)
    await page.getByRole('button', { name: 'Open staff navigation' }).click();
  const names = await page
    .getByRole('navigation', { name: 'Staff' })
    .first()
    .getByRole('link')
    .allInnerTexts();
  expect(names.map((n) => n.trim())).toEqual([
    'Dashboard',
    'Tasks',
    'Proposals',
    'Projects',
    'Generation jobs',
    'Policies',
    'Regulatory constraints',
    'Rule candidates',
  ]);
  for (const forbidden of ['Accounts', 'Customers', 'Staff', 'Audit log'])
    expect(names.map((n) => n.trim())).not.toContain(forbidden);
  await page.evaluate(() => {
    history.pushState({}, '', '/admin');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page).toHaveURL(/\/forbidden$/);
});

/** The plan editor runs against the mock build with the demo customer and the demo plan. */
async function openPlanEditor(page: Page): Promise<void> {
  await page.goto('/auth/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  test.skip((await page.getByText('Demo data').count()) === 0, 'Needs the mock build.');
  await page.getByLabel('Email').fill('customer@demo.test');
  await page.locator('bm-password-input input').fill('DemoPassword-12345');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/app/);
  await page.evaluate(() => {
    history.pushState(
      {},
      '',
      '/app/projects/00000000-0000-4000-8000-000000000001/plans/00000000-0000-4000-8000-000000000002',
    );
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.getByRole('heading', { level: 1, name: /Design Studio/ })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Saved plan' })).toBeVisible();
}

/** Selecting scrolls the page; content parked under the sticky header would be reported as obscured. */
async function violationsFromTop(page: Page) {
  await page.evaluate(() => window.scrollTo(0, 0));
  return (await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations;
}

test('has no automatically detectable WCAG A/AA violations: plan editor with every selection and the review step (mock build, customer)', async ({
  page,
}) => {
  await openPlanEditor(page);
  expect(await violationsFromTop(page)).toEqual([]);

  await page.getByRole('button', { name: /^Room Bedroom/ }).focus();
  await page.keyboard.press('Enter');
  await page.locator('summary').filter({ hasText: 'Edit the plan' }).click();
  await expect(page.getByText('Room: Bedroom')).toBeVisible();
  expect(await violationsFromTop(page)).toEqual([]);

  await page
    .getByRole('button', { name: /^Wall, 4 metres long/ })
    .first()
    .focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText(/^Wall, [0-9.]+ m long/)).toBeVisible();
  expect(await violationsFromTop(page)).toEqual([]);

  await page
    .getByRole('button', { name: 'Door, 0.9 metres wide, in Living room', exact: true })
    .focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('group', { name: 'Door, 0.9 m wide' })).toBeVisible();
  expect(await violationsFromTop(page)).toEqual([]);

  await page.getByRole('button', { name: /^Room Bedroom/ }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { name: 'Review this change' })).toBeVisible();
  expect(await violationsFromTop(page)).toEqual([]);

  await page.getByRole('button', { name: 'Reject' }).first().click();
  await expect(page.locator('summary').filter({ hasText: 'Edit the plan' })).toBeVisible();
});

const DEMO_PROJECT = '/app/projects/00000000-0000-4000-8000-000000000001';

async function signInAsCustomer(page: Page): Promise<void> {
  await page.goto('/auth/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  test.skip((await page.getByText('Demo data').count()) === 0, 'Needs the mock build.');
  await page.getByLabel('Email').fill('customer@demo.test');
  await page.locator('bm-password-input input').fill('DemoPassword-12345');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/app/);
}

async function openCustomerPath(page: Page, path: string): Promise<void> {
  await page.evaluate((p) => {
    history.pushState({}, '', p);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

test('has no automatically detectable WCAG A/AA violations: design method, comparison and manual plan (mock build, customer)', async ({
  page,
}) => {
  await signInAsCustomer(page);

  await openCustomerPath(page, `${DEMO_PROJECT}/requirements`);
  await expect(page.getByRole('group', { name: /How should the layout be made/ })).toBeVisible();
  await expect(page.getByRole('radio', { name: /AI-assisted layouts/ })).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);

  await openCustomerPath(page, `${DEMO_PROJECT}/generation`);
  await page.getByRole('button', { name: 'Generate layout alternatives' }).click();
  await expect(page.getByRole('heading', { name: 'Compare side by side' })).toBeVisible();
  await page.getByRole('button', { name: 'Compare alternatives' }).click();
  await expect(page.getByRole('list', { name: 'Alternatives side by side' })).toBeVisible();
  await expect(page.getByText('Total floor area').first()).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);

  await openCustomerPath(page, `${DEMO_PROJECT}/manual-plan`);
  await expect(page.getByRole('heading', { level: 1, name: /Manual Plan Editor/ })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Draft of your layout' })).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Check and open in the editor' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Design Studio/ })).toBeVisible();
});

test('has no automatically detectable WCAG A/AA violations: plans and credits, project actions, area feasibility, survey (customer extras, mock build)', async ({
  page,
}) => {
  await signInAsCustomer(page);

  await openCustomerPath(page, '/app/plans');
  await expect(page.getByRole('heading', { name: 'Plans and report credits' })).toBeVisible();
  await page.getByRole('button', { name: 'Choose Pro Monthly Unlimited' }).click();
  await expect(page.getByLabel('Test payment reference')).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  await page.getByLabel('Test payment reference').fill('test-ref-0001');
  await page.getByRole('button', { name: 'Activate in test mode' }).click();
  await expect(page.getByText('Pro Monthly Unlimited is active (test mode).')).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);

  await openCustomerPath(page, DEMO_PROJECT);
  await page.locator('#manage > summary').click();
  await expect(page.getByRole('heading', { name: 'Project actions' })).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Archive project' }).click();
  await expect(page.getByRole('alertdialog').or(page.getByRole('dialog'))).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(page.getByText('Project archived.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Restore project' })).toBeVisible();

  await openCustomerPath(page, `${DEMO_PROJECT}/generation`);
  await page.getByText(/^\s*Advanced Details/).click();
  await page.getByRole('button', { name: 'Check area feasibility' }).click();
  await expect(page.getByText('Enough area (layout not checked)')).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);

  await openCustomerPath(page, `${DEMO_PROJECT}/survey`);
  await expect(page.getByText(/TIFF or WebP/).first()).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
});

test('has no automatically detectable WCAG A/AA violations: verify email with a code (customer extras, mock build)', async ({
  page,
}) => {
  await page.goto('/auth/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  test.skip((await page.getByText('Demo data').count()) === 0, 'Needs the mock build.');
  await page.getByRole('link', { name: 'Verify with a code' }).click();
  await expect(page.getByRole('heading', { name: 'Verify your email' })).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  await page.getByLabel('Email').fill('unverified@demo.test');
  await page.locator('bm-password-input input').fill('DemoPassword-12345');
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByLabel('Verification code')).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  await page.getByLabel('Verification code').fill('000000');
  await page.getByRole('button', { name: 'Verify email' }).click();
  await expect(page.getByText('That code did not work')).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  await page.getByLabel('Verification code').fill('123456');
  await page.getByRole('button', { name: 'Verify email' }).click();
  await expect(
    page
      .getByRole('heading', { name: 'Email verified' })
      .or(page.getByText('Email verified').first()),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
});

test('has no automatically detectable WCAG A/AA violations: register step 2 with an email code (slice 7 gaps, mock build)', async ({
  page,
}) => {
  await page.goto('/auth/register');
  await expect(page.getByRole('button', { name: 'Create account' })).toBeVisible();
  test.skip((await page.getByText('Demo data').count()) === 0, 'Needs the mock build.');
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  await page.getByLabel('Email').fill('unverified@demo.test');
  await page.locator('bm-password-input input').first().fill('DemoPass-12345');
  await page.locator('bm-password-input input').nth(1).fill('DemoPass-12345');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/auth\/verify-code$/);
  await expect(page.getByText('Your account was created')).toBeVisible();
  await expect(page.getByLabel('Verification code')).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  await page.getByLabel('Verification code').fill('000000');
  await page.getByRole('button', { name: 'Verify email' }).click();
  await expect(page.getByText('That code did not work')).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  await page.getByLabel('Verification code').fill('123456');
  await page.getByRole('button', { name: 'Verify email' }).click();
  await expect(page.getByText('Email verified').first()).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
});

test('has no automatically detectable WCAG A/AA violations: reports page and the plans link on a 402 (slice 7 gaps, mock build, customer)', async ({
  page,
}) => {
  await signInAsCustomer(page);
  await openCustomerPath(page, `${DEMO_PROJECT}/reports`);
  await expect(page.getByRole('heading', { name: 'Reports & Drawings' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download PDF' })).toBeEnabled();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Download PDF' }).click();
  await expect(page.getByText('A plan with report credits is needed')).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  await page.getByRole('link', { name: 'See plans and credits' }).click();
  await expect(page.getByRole('heading', { name: 'Plans and report credits' })).toBeVisible();
});

test('has no automatically detectable WCAG A/AA violations: customer studio overview, projects, create, project and requirements (mock build)', async ({
  page,
}) => {
  await page.goto('/auth/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  test.skip((await page.getByText('Demo data').count()) === 0, 'Needs the mock build.');
  await page.getByLabel('Email').fill('customer@demo.test');
  await page.locator('bm-password-input input').fill('DemoPassword-12345');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome home' })).toBeVisible();
  const project = '/app/projects/00000000-0000-4000-8000-000000000001';
  const pages: [string, string][] = [
    ['/app/dashboard', 'Welcome home'],
    ['/app/projects', 'My projects'],
    ['/app/start', 'Create New Project'],
    [project, 'Demo home, Kandy'],
    [`${project}/requirements`, 'Home Requirements'],
  ];
  for (const [url, heading] of pages) {
    await page.evaluate((u) => {
      history.pushState({}, '', u);
      dispatchEvent(new PopStateEvent('popstate'));
    }, url);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await expect(page.locator('bm-skeleton')).toHaveCount(0);
    const result = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(result.violations, url).toEqual([]);
  }
});

test('has no automatically detectable WCAG A/AA violations: land workspace tasks and the BuildMind AI panel (mock build)', async ({
  page,
}) => {
  await page.goto('/auth/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  test.skip((await page.getByText('Demo data').count()) === 0, 'Needs the mock build.');
  await page.getByLabel('Email').fill('customer@demo.test');
  await page.locator('bm-password-input input').fill('DemoPassword-12345');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome home' })).toBeVisible();
  const open = async (url: string) =>
    page.evaluate((u) => {
      history.pushState({}, '', u);
      dispatchEvent(new PopStateEvent('popstate'));
    }, url);
  const axe = async (label: string) => {
    const result = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(result.violations, label).toEqual([]);
  };

  // A project without land opens on "locate your property".
  await open('/app/projects/00000000-0000-4000-8000-0000000000aa/land');
  await expect(page.getByRole('heading', { level: 2, name: 'Locate your property' })).toBeVisible();
  await axe('locate');

  await open('/app/projects/00000000-0000-4000-8000-000000000001/land');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Interactive Land Canvas & Boundary Roles' }),
  ).toBeVisible();
  await axe('review');
  await page.getByRole('button', { name: /Define the boundary/ }).click();
  await page.getByRole('button', { name: /Advanced coordinates/ }).click();
  await expect(page.getByText('Advanced boundary coordinates')).toBeVisible();
  await axe('advanced coordinates');
  await page.getByRole('button', { name: /Enter measurements/ }).click();
  await axe('measurements');

  await page.getByRole('button', { name: 'BuildMind AI Agent' }).click();
  await expect(page.getByRole('dialog', { name: 'BuildMind AI' })).toBeVisible();
  await page.locator('[aria-label="Suggested questions"] button').first().click();
  await expect(
    page.getByRole('log', { name: 'Conversation with BuildMind AI' }).getByText(/^Assistant:/),
  ).toBeVisible();
  await axe('assistant');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'BuildMind AI' })).toHaveCount(0);
});
