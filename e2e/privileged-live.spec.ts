import { expect, Page, test } from '@playwright/test';
import { api, identities, open, signIn, watch } from './privileged-fixture';

/**
 * Live Admin / Staff / Architect acceptance against the DISPOSABLE privileged stack only
 * (compose project bm-v3-priv). Test identities are read at run time from the stack's protected
 * state directory in WSL; no credential is stored in the repository or in test output.
 */
const evidence = 'docs/application-completion/evidence';
const viewports = [
  [1920, 1080],
  [1440, 900],
  [1366, 768],
  [768, 1024],
  [390, 844],
] as const;

async function overflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

async function capture(page: Page, screen: string, failures: string[]): Promise<void> {
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(250);
    const extra = await overflow(page);
    if (extra > 1) failures.push(`${screen} overflows by ${extra}px at ${width}x${height}`);
    await page.screenshot({ path: `${evidence}/${screen}-${width}x${height}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function sweep(
  page: Page,
  routes: readonly (readonly [string, string])[],
  failures: string[],
): Promise<void> {
  for (const [path, name] of routes) {
    await test.step(path, async () => {
      await open(page, path);
      if (name.startsWith('DR-')) await capture(page, name, failures);
      else {
        for (const [width, height] of [
          [1440, 900],
          [390, 844],
        ] as const) {
          await page.setViewportSize({ width, height });
          await page.waitForTimeout(150);
          const extra = await overflow(page);
          if (extra > 1) failures.push(`${name} overflows by ${extra}px at ${width}x${height}`);
          await page.screenshot({ path: `${evidence}/privileged/${name}-${width}x${height}.png` });
        }
        await page.setViewportSize({ width: 1440, height: 900 });
      }
    });
  }
}

// Traces would record the test identities' sign-in requests.
test.use({ viewport: { width: 1440, height: 900 }, trace: 'off' });

test.describe('live privileged portals (disposable stack)', () => {
  test.skip(!api, 'Set BUILDMIND_PRIV_API to the disposable privileged stack.');

  test.beforeAll(() => {
    expect(api, 'privileged tests run only against the disposable stack').toBe(
      'http://127.0.0.1:5482',
    );
  });

  test('admin routes render live data without failed requests', async ({ page }) => {
    test.setTimeout(180_000);
    const ids = identities();
    const problems = watch(page);
    const failures: string[] = [];
    await signIn(page, ids.admin, /\/admin$/);
    await sweep(
      page,
      [
        ['/admin', 'DR-10-admin-dashboard'],
        ['/admin/accounts', 'admin-accounts'],
        [`/admin/accounts/${ids.staff.userId}`, 'admin-account-detail'],
        ['/admin/customers', 'admin-customers'],
        ['/admin/staff', 'admin-staff'],
        ['/admin/proposals', 'admin-proposals'],
        ['/admin/tasks', 'admin-tasks'],
        [`/admin/tasks/${ids.seed['taskId']}`, 'admin-task-detail'],
        ['/admin/policies', 'admin-policies'],
        ['/admin/catalogue', 'admin-catalogue'],
        ['/admin/architects', 'admin-architects'],
        ['/admin/regulations', 'admin-regulations'],
        ['/admin/regulations/rules-v3', 'admin-rules-v3'],
        ['/admin/regulations/candidates', 'admin-candidates'],
        ['/admin/audit', 'admin-audit'],
        ['/admin/monitoring/projects', 'admin-monitoring-projects'],
        ['/admin/monitoring/surveys', 'admin-monitoring-surveys'],
        ['/admin/monitoring/generation-jobs', 'admin-monitoring-jobs'],
        ['/admin/monitoring/reports', 'admin-monitoring-reports'],
        ['/admin/roles', 'admin-roles'],
        ['/admin/system-health', 'admin-system-health'],
        ['/admin/ai-monitoring', 'admin-ai-monitoring'],
        ['/admin/profile', 'admin-profile'],
        ['/admin/notifications', 'admin-notifications'],
      ],
      failures,
    );
    expect(problems).toEqual([]);
    expect(failures).toEqual([]);
  });

  test('staff routes render live data without failed requests', async ({ page }) => {
    test.setTimeout(150_000);
    const ids = identities();
    const problems = watch(page);
    const failures: string[] = [];
    await signIn(page, ids.staff, /\/staff$/);
    await sweep(
      page,
      [
        ['/staff', 'staff-dashboard'],
        ['/staff/monitoring/projects', 'DR-14-staff-projects'],
        [`/staff/projects/${ids.seed['projectId']}`, 'staff-project-detail'],
        ['/staff/tasks', 'staff-tasks'],
        [`/staff/tasks/${ids.seed['taskId']}`, 'staff-task-detail'],
        ['/staff/proposals', 'staff-proposals'],
        ['/staff/monitoring/surveys', 'staff-monitoring-surveys'],
        ['/staff/monitoring/reports', 'staff-monitoring-reports'],
        ['/staff/regulatory-constraints', 'staff-constraints'],
        ['/staff/rule-candidates', 'staff-candidates'],
        ['/staff/profile', 'staff-profile'],
        ['/staff/notifications', 'staff-notifications'],
      ],
      failures,
    );
    expect(problems).toEqual([]);
    expect(failures).toEqual([]);
  });

  test('architect routes render live data without failed requests', async ({ page }) => {
    test.setTimeout(150_000);
    const ids = identities();
    const problems = watch(page);
    const failures: string[] = [];
    await signIn(page, ids.architect, /\/architect$/);
    await sweep(
      page,
      [
        ['/architect', 'DR-13-architect-dashboard'],
        ['/architect/requests', 'architect-requests'],
        [`/architect/requests/${ids.seed['requestId']}`, 'architect-request-detail'],
        ['/architect/plan-reviews', 'architect-plan-reviews'],
      ],
      failures,
    );
    await open(page, '/architect/plan-reviews');
    await page.getByRole('list', { name: 'Assigned reviews' }).getByRole('button').first().click();
    await expect(page.getByRole('heading', { name: 'Drawing package' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await capture(page, 'DR-09-architect-plan-reviews', failures);
    expect(problems).toEqual([]);
    expect(failures).toEqual([]);
  });
});
