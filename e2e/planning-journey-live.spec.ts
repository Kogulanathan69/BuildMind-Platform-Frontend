import { execFileSync } from 'node:child_process';
import { APIRequestContext, expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { makeTextPdf } from './survey-pdf-fixture';

const liveApi = process.env['BUILDMIND_LIVE_API'];
const mailpitApi = process.env['BUILDMIND_MAILPIT_API'] ?? 'http://127.0.0.1:8028';
const evidence = 'docs/application-completion/evidence';

async function verifyOtpIfEnabled(
  request: APIRequestContext,
  email: string,
  password: string,
): Promise<void> {
  const otp = await request.post(`${liveApi}/api/v1/auth/send-otp`, { data: { email, password } });
  if (otp.status() === 404) return;
  expect([200, 202]).toContain(otp.status());
  const { challengeId } = (await otp.json()) as { challengeId: string };
  let code = '';
  for (let i = 0; i < 20 && !code; i++) {
    const res = await request.get(`${mailpitApi}/api/v1/messages`);
    if (res.ok()) {
      const list = (await res.json()) as {
        messages?: { ID: string; To?: { Address?: string }[] }[];
      };
      for (const m of list.messages ?? []) {
        if ((m.To ?? []).some((t) => t.Address?.toLowerCase() === email.toLowerCase())) {
          const detail = (await (
            await request.get(`${mailpitApi}/api/v1/message/${m.ID}`)
          ).json()) as {
            Text?: string;
          };
          code = detail.Text?.match(/\b([0-9]{6})\b/)?.[1] ?? '';
          if (code) break;
        }
      }
    }
    if (!code) await new Promise((r) => setTimeout(r, 400));
  }
  expect(code).toMatch(/^[0-9]{6}$/);
  const ver = await request.post(`${liveApi}/api/v1/auth/verify-otp`, {
    data: { email, password, challengeId, code },
  });
  expect(ver.status()).toBe(200);
}

test.describe('live planning journey', () => {
  test.skip(!liveApi, 'Set BUILDMIND_LIVE_API to run against the disposable backend.');

  test('creates requirements, generates and selects a layout, confirms it and downloads its report', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(240_000);
    const suffix = crypto.randomUUID().replaceAll('-', '');
    const email = `planning-${suffix}@example.invalid`,
      password = `Bm!${suffix.slice(0, 8)}9a`;
    expect(
      (
        await request.post(`${liveApi}/api/v1/auth/register`, { data: { email, password } })
      ).status(),
    ).toBe(201);
    await verifyOtpIfEnabled(request, email, password);
    const login = await request.post(`${liveApi}/api/v1/auth/login`, { data: { email, password } });
    expect(login.status()).toBe(200);
    const token = ((await login.json()) as { accessToken: string }).accessToken,
      headers = { Authorization: `Bearer ${token}` };
    const created = await request.post(`${liveApi}/api/v1/projects`, {
      headers,
      data: {
        name: `Planning journey ${suffix.slice(0, 8)}`,
        projectType: 'NewBuild',
        locationReference: 'Disposable local evidence',
      },
    });
    expect(created.status()).toBe(201);
    const projectId = ((await created.json()) as { id: string }).id;
    const exterior = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 30 },
      { x: 0, y: 30 },
    ];
    const landResponse = await request.put(`${liveApi}/api/v1/projects/${projectId}/land`, {
      headers,
      data: { exterior, expectedCurrentLandRevisionId: null },
    });
    expect(landResponse.status()).toBe(201);
    const land = (await landResponse.json()) as {
      landRevisionId: string;
      exterior: { x: number; y: number }[];
      surveyId: null;
    };
    const confirmLand = await request.post(`${liveApi}/api/v1/projects/${projectId}/land/confirm`, {
      headers,
      data: { exterior: land.exterior, expectedCurrentLandRevisionId: land.landRevisionId },
    });
    expect(confirmLand.status()).toBe(201);
    const confirmedLand = (await confirmLand.json()) as { landRevisionId: string };
    const landEdgesUrl = `${liveApi}/api/v1/projects/${projectId}/land/edges`;
    const edgeResponse = await request.get(landEdgesUrl, { headers });
    expect(edgeResponse.status()).toBe(200);
    const { edges } = (await edgeResponse.json()) as { edges: { edgeId: string; role: string }[] };
    expect(edges).toHaveLength(4);
    const roles = ['ROAD_FRONTAGE', 'SIDE', 'REAR', 'SIDE'];
    for (const [index, edge] of edges.entries()) {
      const result = await request.put(`${landEdgesUrl}/${edge.edgeId}/role`, {
        headers,
        data: { expectedLandRevisionId: confirmedLand.landRevisionId, role: roles[index] },
      });
      expect(result.status()).toBe(200);
    }
    const catalogueResponse = await request.get(
      `${liveApi}/api/v1/projects/${projectId}/requirements/catalogue`,
      { headers },
    );
    expect(catalogueResponse.status()).toBe(200);
    const catalogue = (await catalogueResponse.json()) as {
      version: string;
      floorCountBounds: { minimum: number; maximum: number };
      rooms: { roomType: string; bounds: { minimum: number }; required: boolean }[];
    };
    const multiStorey = process.env['BUILDMIND_E2E_MULTISTOREY'] === '1';
    const floors = multiStorey ? 2 : catalogue.floorCountBounds.minimum;
    expect(catalogue.floorCountBounds.maximum).toBeGreaterThanOrEqual(floors);
    const requirementsResponse = await request.put(
      `${liveApi}/api/v1/projects/${projectId}/requirements`,
      {
        headers,
        data: {
          expectedRevisionId: null,
          catalogueVersion: catalogue.version,
          floorCount: floors,
          groundFloorRooms: catalogue.rooms.map((room) => ({
            roomType: room.roomType,
            count: Math.max(room.bounds.minimum, room.required ? 1 : 0),
          })),
          additionalSpaces: [],
          relationships: [],
          designMethod: null,
        },
      },
    );
    expect(requirementsResponse.status()).toBe(200);
    const requirements = (await requirementsResponse.json()) as { revisionId: string };
    await page.goto('/auth/sign-in');
    const signInEmail = page.getByRole('textbox', { name: 'Email', exact: true });
    await expect(async () => {
      await signInEmail.fill('');
      await signInEmail.fill(email);
      await expect(signInEmail).toHaveClass(/\bng-dirty\b/, { timeout: 500 });
    }).toPass({ timeout: 15_000 });
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);
    if (process.env['BUILDMIND_E2E_CUSTOMER_ROLE_BOUNDARY'] === '1') {
      for (const [route, endpoint] of [
        ['/admin', '/admin/dashboard'],
        ['/staff', '/staff/dashboard'],
        ['/architect', '/v3/reviews/assigned'],
      ] as const) {
        const denied = await request.get(`${liveApi}/api/v1${endpoint}`, { headers });
        expect([403, 404], `Customer must be denied ${endpoint}`).toContain(denied.status());
        const forbidden = new URL('/forbidden', page.url());
        // Drive the Angular guard without reloading its in-memory authenticated session.
        await page.evaluate((path) => {
          window.history.pushState(null, '', path);
          window.dispatchEvent(new PopStateEvent('popstate'));
        }, route);
        await expect(page).toHaveURL(forbidden.toString());
      }
      return;
    }
    const responsiveBatch = process.env['BUILDMIND_E2E_RESPONSIVE_CUSTOMER_BATCH'] === '1';
    const responsiveOnly = process.env['BUILDMIND_E2E_RESPONSIVE_CUSTOMER_ONLY'] === '1';
    const projectListOnly = process.env['BUILDMIND_E2E_RESPONSIVE_PROJECT_LIST'] === '1';
    const captureResponsive = async (screen: string, fromTop = false) => {
      for (const [width, height] of [
        [1920, 1080],
        [1440, 900],
        [1366, 768],
        [768, 1024],
        [390, 844],
      ]) {
        await page.setViewportSize({ width, height });
        await expect
          .poll(
            () =>
              page.evaluate(
                () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
              ),
            { message: `${screen} horizontal overflow at ${width} × ${height}` },
          )
          .toBeLessThanOrEqual(1);
        // Evidence must show loaded data, not placeholders.
        await expect(page.locator('bm-skeleton:visible')).toHaveCount(0, { timeout: 30_000 });
        await expect(
          page.getByText(/^\s*Loading\b[^…]*…\s*$/).filter({ visible: true }),
        ).toHaveCount(0, { timeout: 30_000 });
        // The browser's PDF viewer paints after the frame loads and again after a resize.
        if (await page.locator('iframe[title="Uploaded survey document"]').count())
          await page.waitForTimeout(3000);
        if (fromTop) await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        await page.screenshot({ path: testInfo.outputPath(`${screen}-${width}x${height}.png`) });
      }
      await page.setViewportSize({ width: 1440, height: 900 });
    };
    if (process.env['BUILDMIND_E2E_NOTIFICATION_PREFERENCE'] === '1') {
      const endpoint = '/api/v1/users/me/notification-preferences';
      const notifications = page.locator('a[href="/app/notifications"]:visible').first();
      await notifications.click();
      const checkbox = page.getByRole('checkbox', { name: 'Email notifications' });
      await expect(checkbox).toBeEnabled();
      const before = await checkbox.isChecked();
      const saved = page.waitForResponse(
        (response) => response.url().endsWith(endpoint) && response.request().method() === 'PUT',
      );
      await checkbox.setChecked(!before);
      expect((await saved).status()).toBe(200);
      const persisted = await request.get(`${liveApi}${endpoint}`, { headers });
      expect(persisted.status()).toBe(200);
      expect(await persisted.json()).toMatchObject({ emailEnabled: !before });
      await page.locator('a[href="/app/dashboard"]:visible').first().click();
      await expect(page).toHaveURL(/\/app\/dashboard$/);
      await notifications.click();
      await expect(checkbox).toBeEnabled();
      await expect(checkbox).toBeChecked({ checked: !before });
      await captureResponsive('DR-11-saved-preference');
      return;
    }
    if (process.env['BUILDMIND_E2E_PROFILE_SAVE'] === '1') {
      const settings = page.locator('a[href="/app/profile"]:visible').first();
      await settings.click();
      const emailField = page.getByRole('textbox', { name: /email address/i });
      await expect(emailField).toHaveValue(email);
      await expect(emailField).toBeDisabled();
      const fullName = 'V3 Disposable Customer';
      const nameField = page.getByRole('textbox', { name: /full name/i });
      await nameField.fill(fullName);
      const saved = page.waitForResponse(
        (response) =>
          response.url().endsWith('/api/v1/users/me') && response.request().method() === 'PUT',
      );
      await page.getByRole('button', { name: 'Save profile' }).click();
      expect((await saved).status()).toBe(200);
      await expect(page.getByText('Profile details saved.')).toBeVisible();
      const persisted = await request.get(`${liveApi}/api/v1/users/me`, { headers });
      expect(persisted.status()).toBe(200);
      expect(await persisted.json()).toMatchObject({ fullName, email });
      await page.locator('a[href="/app/dashboard"]:visible').first().click();
      await expect(page).toHaveURL(/\/app\/dashboard$/);
      await settings.click();
      await expect(nameField).toHaveValue(fullName);
      await captureResponsive('DR-06-saved-profile');
      return;
    }
    if (process.env['BUILDMIND_E2E_RESPONSIVE_ACCOUNT'] === '1') {
      await page.setViewportSize({ width: 1440, height: 900 });
      for (const [path, screen, heading] of [
        ['/app/plans', 'DR-05-plans-and-credits', /plans and report credits/i],
        ['/app/profile', 'DR-06-settings', /settings|profile/i],
        ['/app/notifications', 'DR-11-notifications', /notifications/i],
      ] as const) {
        await page.locator(`a[href="${path}"]:visible`).first().click({ timeout: 10_000 });
        await expect(page).toHaveURL(new RegExp(`${path}$`));
        await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
        await captureResponsive(screen);
      }
      return;
    }
    if (projectListOnly || responsiveBatch) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.locator('a[href="/app/projects"]:visible').first().click();
      await expect(page).toHaveURL(/\/app\/projects$/);
      await expect(page.getByRole('heading', { name: /my projects/i, level: 1 })).toBeVisible();
      if (process.env['BUILDMIND_E2E_PROJECT_SEARCH'] === '1') {
        const search = page.getByRole('searchbox', { name: 'Search projects' });
        const project = page.getByRole('heading', {
          name: `Planning journey ${suffix.slice(0, 8)}`,
        });
        await expect(project).toBeVisible();
        await search.fill('unmatched fixture');
        await expect(page.getByText(/No projects match/)).toBeVisible();
        await expect(project).toBeHidden();
        await search.fill(suffix.slice(0, 8));
        await expect(project).toBeVisible();
        await page.getByRole('tab', { name: /archived/i }).click();
        await expect(project).toBeHidden();
        await page.getByRole('tab', { name: /in progress/i }).click();
        await expect(project).toBeVisible();
        await search.clear();
        await page.getByRole('tab', { name: /all projects/i }).click();
        await expect(page.getByRole('img', { name: 'Saved plot boundary' })).toBeVisible();
        await expect(page.getByText('600 m² plot')).toBeVisible();
      }
      await captureResponsive('DR-16-my-projects');
      await page.locator('a[href="/app/start"]:visible').first().click();
      await expect(page).toHaveURL(/\/app\/start$/);
      await expect(page.getByRole('textbox', { name: /project name/i })).toBeVisible();
      await captureResponsive('DR-17-create-project');
      if (process.env['BUILDMIND_E2E_CREATE_PROJECT'] === '1') {
        const name = 'Browser-created ' + suffix.slice(0, 8);
        const locationReference = 'Kandy, Peradeniya Road';
        await page.getByRole('textbox', { name: /project name/i }).fill(name);
        await page.getByRole('textbox', { name: /area or locality/i }).fill(locationReference);
        const createdFromForm = page.waitForResponse(
          (response) =>
            response.url().endsWith('/api/v1/projects') && response.request().method() === 'POST',
        );
        await page.getByRole('button', { name: 'Create project and continue' }).click();
        const response = await createdFromForm;
        expect(response.status()).toBe(201);
        const result = (await response.json()) as { id: string };
        await expect(page).toHaveURL(new RegExp(`/app/projects/${result.id}/land$`));
        const persisted = await request.get(`${liveApi}/api/v1/projects/${result.id}`, { headers });
        expect(persisted.status()).toBe(200);
        expect(await persisted.json()).toMatchObject({
          name,
          locationReference,
          projectType: 'NewBuild',
        });
        return;
      }
      if (!responsiveBatch) return;
      await page.locator('a[href="/app/dashboard"]:visible').first().click();
      await expect(page).toHaveURL(/\/app\/dashboard$/);
    }
    if (responsiveOnly || responsiveBatch) {
      await expect(
        page
          .getByRole('link', { name: 'Continue planning', exact: true })
          .and(page.locator(`a[href^="/app/projects/${projectId}"]`)),
      ).toBeVisible();
      await captureResponsive('DR-15-dashboard');
    }
    await page
      .getByRole('link', { name: 'Continue planning', exact: true })
      .and(page.locator(`a[href^="/app/projects/${projectId}"]`))
      .click({ timeout: 10_000 });
    // Continue resumes at the saved next step, so the project path may carry a step segment.
    await expect(page).toHaveURL(new RegExp(`/app/projects/${projectId}(/[a-z-]+)?$`));
    if (process.env['BUILDMIND_E2E_SURVEY_UPLOAD'] === '1') {
      await page.setViewportSize({ width: 1440, height: 900 });
      const path = `/app/projects/${projectId}/survey`;
      const link = page.locator(`a[href="${path}"]:visible`).first();
      await link.click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await page.locator('input[type=file]').setInputFiles({
        name: 'measured-site.pdf',
        mimeType: 'application/pdf',
        buffer: makeTextPdf('North boundary length: 12 m Lot No: 42 Land area: 450 m2'),
      });
      const upload = page.waitForResponse(
        (response) => response.url().endsWith('/surveys') && response.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Upload survey' }).click();
      const accepted = await upload;
      expect(accepted.status()).toBe(202);
      const { surveyId } = (await accepted.json()) as { surveyId: string };
      const endpoint = `${liveApi}/api/v1/projects/${projectId}/surveys/${surveyId}`;
      await expect
        .poll(
          async () => {
            const response = await request.get(endpoint, { headers });
            expect(response.status()).toBe(200);
            const { status, failureCode } = (await response.json()) as {
              status: string;
              failureCode: string | null;
            };
            expect(failureCode).toBeNull();
            return status;
          },
          { timeout: 60_000, intervals: [500, 1000, 2000] },
        )
        .toBe('Completed');
      await expect(page.getByText('measured-site.pdf', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Preview', exact: true }).click();
      await expect(page.locator('iframe[title="Uploaded survey document"]')).toBeVisible();
      await captureResponsive('DR-04-uploaded-survey');
      await page.getByRole('link', { name: 'Review evidence' }).click();
      await expect(page.getByRole('heading', { name: 'Extracted measurements' })).toBeVisible();
      await expect(page.getByText(/12(?:[.,]0+)? m/).first()).toBeVisible();
      await captureResponsive('DR-04-extracted-survey');
      const reviewPath = '/extraction/reviews';
      const submitted = page.waitForResponse(
        (response) => response.url().endsWith(reviewPath) && response.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Record review' }).click();
      const saved = await submitted;
      expect(saved.status()).toBe(201);
      await expect(page.getByText('Review recorded as a new immutable revision.')).toBeVisible();
      const history = await request.get(`${endpoint}${reviewPath}`, { headers });
      expect(history.status()).toBe(200);
      expect(await history.json()).toMatchObject({
        reviews: [
          {
            version: 1,
            measurements: expect.arrayContaining([
              expect.objectContaining({ action: 'CONFIRMED', valueMetres: 12 }),
            ]),
          },
        ],
      });
      await page.getByRole('link', { name: 'Back to survey plans' }).click();
      await page.getByRole('link', { name: 'Review evidence' }).click();
      const revised = page.waitForResponse(
        (response) => response.url().endsWith(reviewPath) && response.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Record review' }).click();
      const second = await revised;
      expect(second.status()).toBe(201);
      expect(await second.json()).toMatchObject({ review: { version: 2 } });
      return;
    }
    const remainingCustomer =
      responsiveBatch || process.env['BUILDMIND_E2E_RESPONSIVE_REMAINING_CUSTOMER'] === '1';
    if (process.env['BUILDMIND_E2E_RESPONSIVE_BOUNDARY_REVIEW'] === '1') {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.locator(`a[href="/app/projects/${projectId}/land"]:visible`).first().click();
      await page
        .getByRole('navigation', { name: 'Land tasks' })
        .getByRole('button', { name: /Review and confirm/ })
        .click({ timeout: 10_000 });
      await expect(page.getByText('Interactive Land Canvas & Boundary Roles')).toBeVisible();
      await captureResponsive('DR-20-boundary-review');
      return;
    }
    if (responsiveBatch) {
      await captureResponsive('DR-18-project-overview');
    }
    if (remainingCustomer) {
      await page.setViewportSize({ width: 1440, height: 900 });
      const projectPath = `/app/projects/${projectId}`;
      await page.locator(`a[href="${projectPath}/land"]:visible`).first().click();
      if (responsiveBatch) {
        const tasks = page.getByRole('navigation', { name: 'Land tasks' });
        await tasks.getByRole('button', { name: /Review and confirm/ }).click();
        await expect(page.getByText('Interactive Land Canvas & Boundary Roles')).toBeVisible();
        await captureResponsive('DR-20-boundary-review');
        await tasks.getByRole('button', { name: /Locate your property/ }).click();
        await expect(page.getByRole('heading', { name: 'Locate your property' })).toBeVisible();
        await captureResponsive('DR-19-land-location');
      }
      await page
        .getByRole('navigation', { name: 'Land tasks' })
        .getByRole('button', { name: /Define the boundary/ })
        .click({ timeout: 10_000 });
      await expect(page.getByText('Enter measurements', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: /Enter measurements/ }).click();
      await expect(
        page.getByRole('heading', { name: 'Enter your plot measurements' }),
      ).toBeVisible();
      await captureResponsive('DR-20-boundary-measurements');
      await page.locator(`a[href="${projectPath}/manual-plan"]:visible`).first().click();
      await expect(
        page.getByRole('heading', { name: /Manual Plan Editor/, level: 1 }),
      ).toBeVisible();
      if (responsiveBatch) {
        await page.getByRole('button', { name: 'Auto-arrange 2D' }).click();
        const room = page
          .locator('svg[aria-label="Draft of your layout"] [aria-label^="Room "]')
          .first();
        await expect(room).toBeVisible();
        await expect(room).toBeInViewport({ ratio: 0.9 });
      }
      await captureResponsive('DR-07-manual-plan');
    }
    if (responsiveBatch || process.env['BUILDMIND_E2E_RESPONSIVE_PROJECT_TOOLS'] === '1') {
      await page.setViewportSize({ width: 1440, height: 900 });
      for (const [route, screen, heading] of [
        ['review', 'DR-02-architect-review', /architect review/i],
        ['regulations', 'DR-03-regulation-evidence', /regulation evidence/i],
        ['survey', 'DR-04-survey-plan', /survey plan/i],
        ['completion', 'DR-08-project-summary', /project summary/i],
        ['gallery', 'DR-12-project-gallery', /project gallery/i],
        ['requirements', 'DR-21-home-requirements', /home requirements|design your dream home/i],
        ['generation', 'DR-22-ai-layout-generation', /layout generation|generate.*layout/i],
      ] as const) {
        const path = `/app/projects/${projectId}/${route}`;
        const link = page.locator(`a[href="${path}"]:visible`).first();
        await link.click({ timeout: 10_000 });
        await expect(page).toHaveURL(new RegExp(`${path}$`));
        await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
        if (!responsiveBatch || route !== 'generation') await captureResponsive(screen);
      }
      if (!responsiveBatch) return;
    }
    if (responsiveOnly) {
      await expect(page.getByRole('img', { name: 'Saved project parcel' })).toBeVisible();
      await expect(page.getByText('600 m² saved land area')).toBeVisible();
      await captureResponsive('DR-18-project-overview');
      await page.locator(`a[href="/app/projects/${projectId}/land"]:visible`).first().click();
      await expect(page).toHaveURL(new RegExp(`/app/projects/${projectId}/land$`));
      await captureResponsive('DR-19-land-location');
      return;
    }
    await page.locator(`a[href="/app/projects/${projectId}/generation"]`).first().click({
      timeout: 10_000,
    });
    const generationResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/projects/${projectId}/generation-jobs`) &&
        response.request().method() === 'POST',
      { timeout: 70_000 },
    );
    await page.getByRole('button', { name: 'Generate layout alternatives' }).click({
      timeout: 10_000,
    });
    const generation = await generationResponse;
    expect(generation.ok(), 'Generation API status').toBe(true);
    expect(await generation.json()).toMatchObject({
      requirementsRevisionId: requirements.revisionId,
      landRevisionId: confirmedLand.landRevisionId,
    });
    const selectionButtons = page
      .locator('#generated-alternatives')
      .getByRole('button', { name: 'Open in Studio' });
    await expect(selectionButtons.first()).toBeVisible({ timeout: 30_000 });
    if (remainingCustomer) {
      if (responsiveBatch) {
        // The locked screen shows the summary row above the alternatives.
        await captureResponsive('DR-22-ai-layout-generation', true);
      }
      await page.getByRole('button', { name: 'Compare alternatives' }).click();
      const comparison = page.getByRole('heading', { name: 'Layout Comparison', level: 1 });
      await expect(comparison).toBeVisible();
      await expect(page.getByRole('table').filter({ hasText: '2D plan preview' })).toBeVisible();
      await comparison.scrollIntoViewIfNeeded();
      await captureResponsive('DR-23-layout-comparison');
    }
    expect(await selectionButtons.count()).toBeGreaterThan(0);
    let selected = false;
    for (let index = 0; index < (await selectionButtons.count()); index++) {
      const button = selectionButtons.nth(index);
      if (await button.isEnabled()) {
        await button.click();
        selected = true;
        break;
      }
    }
    expect(selected).toBe(true);
    await expect(page).toHaveURL(new RegExp(`/app/projects/${projectId}/plans/[^/]+$`));
    if (remainingCustomer) {
      await expect(page.getByRole('heading', { name: /Design Studio/, level: 1 })).toBeVisible();
      await captureResponsive('DR-24-design-studio');
      await page.locator(`a[href="/app/projects/${projectId}/reports"]:visible`).first().click();
      await expect(
        page.getByRole('heading', { name: 'Reports & Drawings', level: 1 }),
      ).toBeVisible();
      await captureResponsive('DR-01-reports-and-drawings');
      return;
    }
    const planId = new URL(page.url()).pathname.split('/').at(-1)!;
    const initialPlanResponse = await request.get(
      `${liveApi}/api/v1/projects/${projectId}/plans/${planId}`,
      { headers },
    );
    expect(initialPlanResponse.status()).toBe(200);
    const initialPlan = (await initialPlanResponse.json()) as {
      revisionId: string;
      geometryHash: string;
      geometry: {
        schemaVersion: string;
        floors: {
          id: string;
          rooms: {
            id: string;
            name: string;
            type: string;
            polygon: { x: number; y: number }[];
          }[];
        }[];
      };
    };
    const floor = initialPlan.geometry.floors[0];
    if (multiStorey) expect(initialPlan.geometry.floors).toHaveLength(floors);
    expect(floor?.rooms.length).toBeGreaterThan(0);
    if (process.env['BUILDMIND_E2E_DRAWING_ZIP_ONLY'] === '1') {
      await page
        .locator('summary')
        .filter({ hasText: 'Architectural Drawings, Regulatory Evidence' })
        .click();
      const studio = page.locator('bm-v3-studio');
      await studio.getByRole('tab', { name: 'Downloads' }).click();
      for (const kind of ['PDF A3', 'PDF A1', 'DXF', 'SVG']) {
        await studio.getByRole('checkbox', { name: kind, exact: true }).check();
      }
      const [created] = await Promise.all([
        page.waitForResponse(
          (r) => r.url().endsWith('/artifact-jobs') && r.request().method() === 'POST',
        ),
        studio.getByRole('button', { name: 'Generate on the server' }).click(),
      ]);
      expect(created.status()).toBe(202);
      const job = (await created.json()) as { id: string; revision: number; geometryHash: string };
      const downloadButton = studio.getByRole('button', {
        name: 'Download generated drawings (ZIP)',
      });
      await expect(downloadButton).toBeVisible({ timeout: 120_000 });
      const [download] = await Promise.all([page.waitForEvent('download'), downloadButton.click()]);
      const response = await request.get(`${liveApi}/api/v1/v3/artifact-jobs/${job.id}`, {
        headers,
      });
      expect(response.status()).toBe(200);
      const completed = (await response.json()) as {
        revision: number;
        geometryHash: string;
        state: string;
        artifacts: {
          fileName: string;
          kind: string;
          revision: number;
          geometryHash: string;
          sha256: string;
        }[];
      };
      expect(completed).toMatchObject({
        state: 'SUCCEEDED',
        revision: job.revision,
        geometryHash: job.geometryHash,
      });
      expect(new Set(completed.artifacts.map((file) => file.kind))).toEqual(
        new Set(['PDF_A3', 'PDF_A1', 'DXF', 'SVG']),
      );
      const archive = testInfo.outputPath('architectural-drawings.zip');
      await download.saveAs(archive);
      const bytes = await readFile(archive);
      const files = new Map<string, string>();
      let offset = 0;
      while (bytes.readUInt32LE(offset) === 0x04034b50) {
        expect(bytes.readUInt16LE(offset + 8)).toBe(0);
        const size = bytes.readUInt32LE(offset + 18);
        const nameLength = bytes.readUInt16LE(offset + 26);
        const name = bytes.toString('utf8', offset + 30, offset + 30 + nameLength);
        const start = offset + 30 + nameLength + bytes.readUInt16LE(offset + 28);
        expect(files.has(name)).toBe(false);
        files.set(
          name,
          createHash('sha256')
            .update(bytes.subarray(start, start + size))
            .digest('hex'),
        );
        offset = start + size;
      }
      expect(bytes.readUInt32LE(offset)).toBe(0x02014b50);
      expect(files.size).toBe(completed.artifacts.length);
      for (const file of completed.artifacts) {
        expect(file).toMatchObject({ revision: job.revision, geometryHash: job.geometryHash });
        expect(files.get(file.fileName.replace(/[^a-zA-Z0-9._-]/g, '_'))).toBe(
          file.sha256.replace(/^sha256:/i, '').toLowerCase(),
        );
      }
      return;
    }
    if (process.env['BUILDMIND_E2E_GALLERY_ONLY'] === '1') {
      const projectUrl = `${liveApi}/api/v1/v3/projects/${projectId}`;
      const planUrl = `${projectUrl}/plans/${planId}`;
      const revisionsResponse = await request.get(`${planUrl}/revisions`, { headers });
      expect(revisionsResponse.status()).toBe(200);
      const revisions = (await revisionsResponse.json()) as {
        revision: number;
        integrityHash: string;
      }[];
      expect(revisions.length).toBeGreaterThan(0);
      const latest = revisions.reduce((a, b) => (a.revision > b.revision ? a : b));
      const createdJob = await request.post(`${planUrl}/artifact-jobs`, {
        headers,
        data: { revision: latest.revision, kinds: ['SVG'], idempotencyKey: crypto.randomUUID() },
      });
      expect(createdJob.status()).toBe(202);
      const { id: drawingJobId } = (await createdJob.json()) as { id: string };
      const packagesUrl = `${projectUrl}/drawing-packages`;
      const anonymous = await request.get(packagesUrl);
      expect(anonymous.status()).toBe(401);
      await expect
        .poll(
          async () => {
            const response = await request.get(packagesUrl, { headers });
            expect(response.status()).toBe(200);
            return ((await response.json()) as { id: string }[]).find(
              (job) => job.id === drawingJobId,
            );
          },
          { timeout: 90_000 },
        )
        .toMatchObject({
          projectId,
          planId,
          revision: latest.revision,
          geometryHash: latest.integrityHash,
          artifacts: expect.arrayContaining([
            expect.objectContaining({
              kind: 'SVG',
              revision: latest.revision,
              geometryHash: latest.integrityHash,
            }),
          ]),
        });
      if (process.env['BUILDMIND_E2E_GALLERY_EXPIRE_FIXTURE'] === '1') {
        expect(liveApi).toBe('http://127.0.0.1:5382');
        for (const id of [projectId, drawingJobId]) {
          expect(id).toMatch(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i);
        }
        // Only the SVG sheets generated by this disposable test may be aged.
        const before = await request.get(packagesUrl, { headers });
        expect(before.status()).toBe(200);
        const packages = (await before.json()) as { id: string; artifacts: unknown[] }[];
        const sheetCount = packages.find((job) => job.id === drawingJobId)?.artifacts.length ?? 0;
        expect(sheetCount).toBeGreaterThan(0);
        const sql = `UPDATE artifacts_v3 SET expires_at_utc = UTC_TIMESTAMP(6) - INTERVAL 1 SECOND
          WHERE project_id = '${projectId}' AND job_id = '${drawingJobId}' AND kind = 'SVG'
          AND expires_at_utc > UTC_TIMESTAMP(6);
          SELECT ROW_COUNT();`;
        const result = execFileSync(
          'wsl.exe',
          ['-d', 'Ubuntu-24.04', '--', 'docker', 'exec', '-i', 'bm-v3-int-mysql-1', 'sh', '-s'],
          {
            input: `set -eu
export MYSQL_PWD="$(cat "$MYSQL_ROOT_PASSWORD_FILE")"
schema=$(mysql -Nse "SELECT table_schema FROM information_schema.tables WHERE table_name = 'artifacts_v3'")
case "$schema" in ''|*[!a-zA-Z0-9_]*) exit 1 ;; esac
mysql --batch --skip-column-names "$schema" <<'SQL'
${sql}
SQL
`,
            encoding: 'utf8',
            timeout: 15_000,
          },
        );
        expect(Number(result.trim())).toBe(sheetCount);
        const listed = await request.get(packagesUrl, { headers });
        expect(listed.status()).toBe(200);
        expect(await listed.json()).not.toEqual(
          expect.arrayContaining([expect.objectContaining({ id: drawingJobId })]),
        );
        return;
      }
      if (process.env['BUILDMIND_E2E_REPORT_DRAWING_PREVIEWS'] === '1') {
        await page.locator(`a[href="/app/projects/${projectId}/reports"]:visible`).first().click();
        await expect(
          page.getByText(`Generated drawing sheets · Revision ${latest.revision}`),
        ).toBeVisible();
        const previews = page.locator('main figure img[src^="blob:"]');
        await expect(previews).toHaveCount(4);
        await expect
          .poll(() =>
            previews.evaluateAll((images) =>
              images.every((image) => (image as HTMLImageElement).naturalWidth > 0),
            ),
          )
          .toBe(true);
        await expect(page.getByRole('link', { name: 'Open plan studio' })).toHaveAttribute(
          'href',
          `/app/projects/${projectId}/plans/${planId}`,
        );
        await captureResponsive('DR-01-generated-drawing-previews');
        const [exported] = await Promise.all([
          page.waitForEvent('download'),
          page.getByRole('button', { name: 'Vector (SVG)' }).click(),
        ]);
        expect(exported.suggestedFilename()).toMatch(/\.(svg|zip)$/);
        await page.getByRole('link', { name: 'Preview generated sheets' }).click();
      } else {
        const tools = page.getByRole('button', { name: 'Project Tools' });
        if ((await tools.getAttribute('aria-expanded')) !== 'true') await tools.click();
        await page.getByRole('link', { name: 'Project Gallery', exact: true }).click();
      }
      await expect(page).toHaveURL(new RegExp(`/app/projects/${projectId}/gallery$`));
      const drawing = page.locator('figure img[src^="blob:"]');
      await expect(drawing).toBeVisible();
      await expect
        .poll(() => drawing.evaluate((image: HTMLImageElement) => image.naturalWidth))
        .toBeGreaterThan(0);
      await page.screenshot({ path: testInfo.outputPath('gallery-live.png') });
      if (process.env['BUILDMIND_E2E_REPORT_DRAWING_PREVIEWS'] === '1')
        await captureResponsive('DR-12-gallery-drawings');
      await page.reload();
      const signIn = page.getByRole('button', { name: 'Sign in', exact: true });
      await expect(drawing.or(signIn).first()).toBeVisible({ timeout: 25_000 });
      if (await signIn.isVisible()) {
        await page.getByLabel('Email').fill(email);
        await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password);
        await signIn.click();
      }
      await expect(page).toHaveURL(new RegExp(`/app/projects/${projectId}/gallery$`));
      await expect(drawing).toBeVisible();
      await expect
        .poll(() => drawing.evaluate((image: HTMLImageElement) => image.naturalWidth))
        .toBeGreaterThan(0);

      const outsider = `gallery-outsider-${suffix}@example.invalid`;
      expect(
        (
          await request.post(`${liveApi}/api/v1/auth/register`, {
            data: { email: outsider, password },
          })
        ).status(),
      ).toBe(201);
      await verifyOtpIfEnabled(request, outsider, password);
      const outsiderLogin = await request.post(`${liveApi}/api/v1/auth/login`, {
        data: { email: outsider, password },
      });
      expect(outsiderLogin.status()).toBe(200);
      const outsiderToken = ((await outsiderLogin.json()) as { accessToken: string }).accessToken;
      expect(
        (
          await request.get(packagesUrl, {
            headers: { Authorization: `Bearer ${outsiderToken}` },
          })
        ).status(),
      ).toBe(404);
      return;
    }
    if (process.env['BUILDMIND_E2E_GENERATION_ONLY'] === '1') return;
    const diagnoseResize = process.env['BUILDMIND_E2E_RESIZE_DIAGNOSTIC'] === '1';
    const confirmOriginal = process.env['BUILDMIND_E2E_CONFIRM_ORIGINAL'] === '1';
    if (diagnoseResize) {
      const room = floor.rooms[0];
      const payload = { scaleX: 1.05, scaleY: 1, anchorX: 0.5, anchorY: 0.5 };
      const response = await request.post(
        `${liveApi}/api/v1/projects/${projectId}/plans/${planId}/candidates`,
        {
          headers,
          data: {
            schemaVersion: initialPlan.geometry.schemaVersion,
            projectId,
            planId,
            baseRevisionId: initialPlan.revisionId,
            command: {
              commandId: crypto.randomUUID(),
              commandType: 'resizeRoom',
              floorId: floor.id,
              targetId: room.id,
              payload,
            },
          },
        },
      );
      const result = await response.json();
      if (process.env['BUILDMIND_E2E_RESIZE_ISOLATION'] === '1') {
        expect(response.status()).toBe(422);
        expect(result.diagnosticCodes).toContain('UNSUPPORTED_TOPOLOGY');
        const unchanged = await request.get(
          `${liveApi}/api/v1/projects/${projectId}/plans/${planId}`,
          { headers },
        );
        expect(unchanged.status()).toBe(200);
        expect(await unchanged.json()).toMatchObject({
          revisionId: initialPlan.revisionId,
          geometryHash: initialPlan.geometryHash,
        });
      }
      console.warn(
        'Resize diagnostic',
        JSON.stringify({
          status: response.status(),
          revisionId: initialPlan.revisionId,
          floorId: floor.id,
          room,
          payload,
          code: result.code,
          title: result.title,
          detail: result.detail,
          errors: result.errors,
          diagnosticCodes: result.diagnosticCodes,
          validation: result.validation,
        }),
      );
      if (response.status() === 201) {
        const rejected = await request.post(
          `${liveApi}/api/v1/projects/${projectId}/plans/${planId}/candidates/${result.candidateId}/reject`,
          { headers, data: null },
        );
        expect(rejected.ok()).toBe(true);
      }
    }
    if (process.env['BUILDMIND_E2E_GEOMETRIC_RESIZE_ONLY'] === '1') {
      const room = floor.rooms.find((space) => space.type === 'bedroom');
      expect(room, 'Disposable plan has a bedroom').toBeTruthy();
      const original = room!.polygon;
      const anchorX = Math.min(...original.map((point) => point.x));
      const anchorY = Math.min(...original.map((point) => point.y));
      const width = Math.max(...original.map((point) => point.x)) - anchorX;
      expect(width).toBeGreaterThan(0);
      const planUrl = `${liveApi}/api/v1/projects/${projectId}/plans/${planId}`;
      const payload = {
        scaleX: 1.01,
        scaleY: 1,
        anchorX,
        anchorY,
        neighborPolicy: 'adjustAdjacent',
      };
      const preview = await request.post(`${planUrl}/candidates`, {
        headers,
        data: {
          schemaVersion: initialPlan.geometry.schemaVersion,
          projectId,
          planId,
          baseRevisionId: initialPlan.revisionId,
          command: {
            commandId: crypto.randomUUID(),
            commandType: 'resizeRoom',
            floorId: floor.id,
            targetId: room!.id,
            payload,
          },
        },
      });
      const result = await preview.json();
      expect(
        preview.status(),
        JSON.stringify({
          code: result.code,
          diagnosticCodes: result.diagnosticCodes,
          revision: initialPlan.revisionId,
          width,
          payload,
        }),
      ).toBe(201);
      expect(result.validation).toMatchObject({ geometryValid: true, hasBlockingIssues: false });
      expect(result.baseRevisionId).toBe(initialPlan.revisionId);
      const candidateRoom = result.candidateGeometry.floors
        .find((item: { id: string }) => item.id === floor.id)
        .rooms.find((item: { id: string }) => item.id === room!.id);
      const xs = candidateRoom.polygon.map((point: { x: number }) => point.x);
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(width * payload.scaleX, 3);
      const apply = await request.post(`${planUrl}/candidates/${result.candidateId}/apply`, {
        headers,
        data: { acknowledgedWarnings: true },
      });
      expect(apply.ok()).toBe(true);
      const persisted = await request.get(planUrl, { headers });
      expect(persisted.status()).toBe(200);
      const saved = await persisted.json();
      expect(saved.revisionId).not.toBe(initialPlan.revisionId);
      expect(saved.geometryHash).toBe(result.geometryHash);
      expect(
        saved.geometry.floors
          .find((item: { id: string }) => item.id === floor.id)
          .rooms.find((item: { id: string }) => item.id === room!.id).polygon,
      ).toEqual(candidateRoom.polygon);
      if (process.env['BUILDMIND_E2E_RESIZE_ISOLATION'] === '1') {
        const stale = await request.post(`${planUrl}/candidates`, {
          headers,
          data: {
            schemaVersion: initialPlan.geometry.schemaVersion,
            projectId,
            planId,
            baseRevisionId: initialPlan.revisionId,
            command: {
              commandId: crypto.randomUUID(),
              commandType: 'resizeRoom',
              floorId: floor.id,
              targetId: room!.id,
              payload,
            },
          },
        });
        expect(stale.status()).toBe(409);
        expect(await stale.json()).toMatchObject({ code: 'REVISION_CONFLICT' });
        const head = await request.get(planUrl, { headers });
        expect(head.status()).toBe(200);
        expect(await head.json()).toMatchObject({
          revisionId: saved.revisionId,
          geometryHash: saved.geometryHash,
        });
      }
      return;
    }
    const verifyV3Edit = process.env['BUILDMIND_E2E_V3_EDIT_ONLY'] === '1';
    if (verifyV3Edit) {
      const planUrl = `${liveApi}/api/v1/v3/projects/${projectId}/plans/${planId}`;
      const current = await request.get(`${planUrl}/revisions/1`, { headers });
      expect(current.status()).toBe(200);
      const base = (await current.json()) as {
        geometry: { floors: { level: number; spaces: { id: string; category: string }[] }[] };
      };
      const firstFloor = base.geometry.floors[0];
      const room = firstFloor.spaces.find((space) => space.category === 'ROOM');
      expect(room).toBeTruthy();
      const edit = await request.post(`${planUrl}/edits`, {
        headers,
        data: {
          expectedRevision: 1,
          operations: [
            { op: 'RENAME_ROOM', level: firstFloor.level, spaceId: room!.id, name: 'Family room' },
          ],
        },
      });
      expect(edit.status()).toBe(200);
      expect(await edit.json()).toMatchObject({ status: 'ACCEPTED', revision: { revision: 2 } });
      const saved = await request.get(`${planUrl}/revisions/2`, { headers });
      expect(saved.status()).toBe(200);
      expect(await saved.json()).toMatchObject({
        revision: 2,
        geometry: {
          floors: expect.arrayContaining([
            expect.objectContaining({
              spaces: expect.arrayContaining([
                expect.objectContaining({ id: room!.id, name: 'Family room' }),
              ]),
            }),
          ]),
        },
      });
      return;
    }
    if (
      process.env['BUILDMIND_E2E_LEGACY_REFINEMENT'] === '1' &&
      !confirmOriginal &&
      !diagnoseResize
    ) {
      let editableRoomIndex = -1;
      for (let index = 0; index < floor.rooms.length; index++) {
        const room = floor.rooms[index];
        const candidateResponse = await request.post(
          `${liveApi}/api/v1/projects/${projectId}/plans/${planId}/candidates`,
          {
            headers,
            data: {
              schemaVersion: initialPlan.geometry.schemaVersion,
              projectId,
              planId,
              baseRevisionId: initialPlan.revisionId,
              command: {
                commandId: crypto.randomUUID(),
                commandType: 'resizeRoom',
                floorId: floor.id,
                targetId: room.id,
                payload: { scaleX: 1.05, scaleY: 1, anchorX: 0.5, anchorY: 0.5 },
              },
            },
          },
        );
        if (candidateResponse.status() !== 201) continue;
        const candidate = (await candidateResponse.json()) as {
          candidateId: string;
          validation: { hasBlockingIssues: boolean };
        };
        await request.post(
          `${liveApi}/api/v1/projects/${projectId}/plans/${planId}/candidates/${candidate.candidateId}/reject`,
          { headers, data: null },
        );
        if (!candidate.validation.hasBlockingIssues) {
          editableRoomIndex = index;
          break;
        }
      }
      expect(editableRoomIndex).toBeGreaterThanOrEqual(0);
      await page.locator('svg[aria-label="Saved plan"] polygon').nth(editableRoomIndex).click();
      await page.getByLabel('Width (%)').fill('105');
      await page.getByRole('button', { name: 'Preview resize' }).click();
      await expect(page.getByText(/Checked:\s*geometry valid/)).toBeVisible();
      await page.getByLabel('Acknowledge edit warnings').check();
      await expect(page.getByRole('button', { name: 'Apply this change' })).toBeEnabled();
      await page.getByRole('button', { name: 'Apply this change' }).click();
      await expect
        .poll(async () => {
          const response = await request.get(
            `${liveApi}/api/v1/projects/${projectId}/plans/${planId}`,
            { headers },
          );
          return ((await response.json()) as { revisionId: string }).revisionId;
        })
        .not.toBe(initialPlan.revisionId);
      const resizedPlanResponse = await request.get(
        `${liveApi}/api/v1/projects/${projectId}/plans/${planId}`,
        { headers },
      );
      const resizedPlan = (await resizedPlanResponse.json()) as {
        revisionId: string;
        geometry: { floors: { rooms: { name: string }[] }[] };
      };
      let refinementInstruction = '';
      for (const room of resizedPlan.geometry.floors[0].rooms) {
        const instruction = `make the ${room.name} larger by 5%`;
        const proposalResponse = await request.post(
          `${liveApi}/api/v1/projects/${projectId}/plans/${planId}/ai-edit/proposals`,
          { headers, data: { expectedBaseRevisionId: resizedPlan.revisionId, instruction } },
        );
        if (proposalResponse.status() !== 201) continue;
        const proposal = (await proposalResponse.json()) as {
          candidate: { candidateId: string };
          proposalSource: string;
        };
        expect(proposal.proposalSource).toBe('RULE_BASED_LOCAL');
        await request.post(
          `${liveApi}/api/v1/projects/${projectId}/plans/${planId}/candidates/${proposal.candidate.candidateId}/reject`,
          { headers, data: null },
        );
        refinementInstruction = instruction;
        break;
      }
      expect(refinementInstruction).not.toBe('');
      await page.getByTestId('open-assistant').click();
      const assistant = page.getByTestId('design-assistant');
      await assistant.locator('textarea').fill(refinementInstruction);
      await assistant.locator('textarea').press('Enter');
      await expect(assistant.getByText(/Source: rule-based parser/)).toBeVisible({
        timeout: 30_000,
      });
      const applyProposal = assistant.getByRole('button', { name: 'Apply change' });
      const proposalAcknowledgement = assistant.getByRole('checkbox');
      if (await proposalAcknowledgement.isVisible()) await proposalAcknowledgement.check();
      if (await applyProposal.isEnabled()) {
        await applyProposal.click();
        await expect
          .poll(async () => {
            const response = await request.get(
              `${liveApi}/api/v1/projects/${projectId}/plans/${planId}`,
              { headers },
            );
            return ((await response.json()) as { revisionId: string }).revisionId;
          })
          .not.toBe(resizedPlan.revisionId);
      }
    }
    const acknowledgement = page.getByRole('checkbox', {
      name: /I understand that regulatory evidence is not verified/,
    });
    await acknowledgement.check();
    await expect(acknowledgement).toBeChecked();
    await expect(page.getByRole('button', { name: 'Confirm this revision' })).toBeEnabled();
    await page.getByRole('button', { name: 'Confirm this revision' }).click();
    await expect(page.getByRole('button', { name: 'Create preliminary PDF report' })).toBeVisible();
    await page.getByRole('button', { name: 'Create preliminary PDF report' }).click();
    await expect(page.getByRole('heading', { name: 'Reports & Drawings', level: 1 })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText('Ready', { exact: false }).first()).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByRole('button', { name: 'Download PDF' })).toBeEnabled();
    if (process.env['BUILDMIND_E2E_POPULATED_SUMMARY'] === '1') {
      await page.locator('#main-content').getByRole('link', { name: 'Project Summary' }).click();
      await expect(page.getByText(/Confirmed floor plan · Revision/)).toBeVisible();
      if (process.env['BUILDMIND_E2E_OVERVIEW_METRICS'] === '1') {
        await page.locator(`a[href="/app/projects/${projectId}"]:visible`).first().click();
        const metrics = page.getByRole('region', { name: 'Live project metrics' });
        await expect(metrics.getByText('600 m²', { exact: true })).toBeVisible();
        await expect(metrics.getByText(/1 floor · 4 ground-floor rooms/)).toBeVisible();
        await expect(metrics.getByRole('link', { name: 'Revision 1' })).toHaveAttribute(
          'href',
          `/app/projects/${projectId}/plans/${planId}`,
        );
        await captureResponsive('DR-18-populated-metrics');
        return;
      }
      if (process.env['BUILDMIND_E2E_CONFIRMED_PROJECT_TILE'] === '1') {
        await page.locator('a[href="/app/projects"]:visible').first().click();
        await expect(
          page.getByRole('group', { name: 'Confirmed floor plan thumbnail' }),
        ).toBeVisible();
        await expect(page.getByText('Confirmed plan · Revision 1', { exact: true })).toBeVisible();
        await captureResponsive('DR-16-confirmed-project');
        return;
      }
      await captureResponsive('DR-08-confirmed-plan');
      return;
    }
    if (process.env['BUILDMIND_E2E_POPULATED_REPORTS'] === '1') {
      await captureResponsive('DR-01-ready-report');
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Download Planning Reports (ZIP)' }).click(),
      ]);
      const archive = testInfo.outputPath('planning-reports.zip');
      await download.saveAs(archive);
      const bytes = await readFile(archive);
      expect(bytes.readUInt32LE(0)).toBe(0x04034b50);
      const start = 30 + bytes.readUInt16LE(26) + bytes.readUInt16LE(28);
      expect(bytes.toString('ascii', start, start + 5)).toBe('%PDF-');
      const footer = bytes.length - 22;
      expect(bytes.readUInt32LE(footer)).toBe(0x06054b50);
      expect(bytes.readUInt16LE(footer + 10)).toBe(1);
      await page.locator('#main-content').getByRole('link', { name: 'Project Summary' }).click();
      await expect(page.getByText(/Confirmed floor plan · Revision/)).toBeVisible();
      await captureResponsive('DR-08-confirmed-plan');
      return;
    }
    await page.screenshot({
      path: `${evidence}/planning-report-live-${testInfo.project.name}.png`,
      fullPage: true,
    });
    const reportsResponse = await request.get(`${liveApi}/api/v1/projects/${projectId}/reports`, {
      headers,
    });
    expect(reportsResponse.status()).toBe(200);
    const reports = (await reportsResponse.json()) as {
      reports: { reportId: string; status: string }[];
    };
    const report = reports.reports.find((item) => item.status === 'Ready');
    expect(report).toBeTruthy();
    const pdf = await request.get(
      `${liveApi}/api/v1/projects/${projectId}/reports/${report!.reportId}/download`,
      { headers },
    );
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()['content-type']).toContain('application/pdf');
    expect((await pdf.body()).length).toBeGreaterThan(1000);
  });
});
