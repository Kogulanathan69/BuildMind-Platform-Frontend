import { APIRequestContext, Page, expect, test } from '@playwright/test';

/**
 * Live Mapbox verification. Needs an authorized public token in the git-ignored
 * public/config.local.json and the disposable V3 backend. Tracing stays off and every
 * recorded URL drops its query string, so the token never reaches evidence files.
 */
const liveApi = process.env['BUILDMIND_LIVE_API'];
const mailpitApi = process.env['BUILDMIND_MAILPIT_API'] ?? 'http://127.0.0.1:8028';
const enabled = process.env['BUILDMIND_E2E_MAPBOX'] === '1';

test.use({ trace: 'off' });

const redact = (text: string) =>
  text.replace(/[ps]k\.[A-Za-z0-9_.-]{20,}/g, '[token]').replace(/\?[^\s'"]+/g, '?[query]');

const mapbox: { path: string; status: number }[] = [];
const errors: string[] = [];

/** What Mapbox answered and what the page reported, for a failed run as well as a passed one. */
function report() {
  const summary = new Map<string, number>();
  for (const r of mapbox) {
    const kind = r.path.split('/').slice(1, 4).join('/');
    summary.set(`${kind} ${r.status}`, (summary.get(`${kind} ${r.status}`) ?? 0) + 1);
  }
  console.warn([...summary].map(([k, n]) => `mapbox ${k} x${n}`).join('; ') || 'no mapbox calls');
  console.warn(`console errors: ${errors.length ? errors.join(' | ') : 'none'}`);
}

async function verifyEmail(request: APIRequestContext, email: string, password: string) {
  const otp = await request.post(`${liveApi}/api/v1/auth/send-otp`, { data: { email, password } });
  if (otp.status() === 404) return;
  expect([200, 202]).toContain(otp.status());
  const { challengeId } = (await otp.json()) as { challengeId: string };
  let code = '';
  await expect
    .poll(
      async () => {
        const list = (await (await request.get(`${mailpitApi}/api/v1/messages`)).json()) as {
          messages?: { ID: string; To?: { Address?: string }[] }[];
        };
        for (const m of list.messages ?? []) {
          if (!(m.To ?? []).some((t) => t.Address?.toLowerCase() === email)) continue;
          const detail = (await (
            await request.get(`${mailpitApi}/api/v1/message/${m.ID}`)
          ).json()) as { Text?: string };
          code = detail.Text?.match(/\b([0-9]{6})\b/)?.[1] ?? '';
          if (code) break;
        }
        return code;
      },
      { timeout: 15_000 },
    )
    .toMatch(/^[0-9]{6}$/);
  const verified = await request.post(`${liveApi}/api/v1/auth/verify-otp`, {
    data: { email, password, challengeId, code },
  });
  expect(verified.status()).toBe(200);
}

async function mapIsDrawn(page: Page) {
  const map = page.getByRole('region', { name: /Satellite map/ });
  await expect(map.locator('canvas')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Loading the map…')).toHaveCount(0, { timeout: 45_000 });
  await expect(page.getByText(/The map could not be loaded/)).toHaveCount(0, { timeout: 45_000 });
  await page.waitForTimeout(4000); // let tiles paint before any evidence is taken
  return map;
}

test.describe('live Mapbox', () => {
  test.skip(!liveApi || !enabled, 'Set BUILDMIND_LIVE_API and BUILDMIND_E2E_MAPBOX=1.');

  test.afterEach(report);

  test('renders the map, searches, places and saves a pin, and draws a boundary', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(240_000);
    const suffix = crypto.randomUUID().replaceAll('-', '');
    const email = `mapbox-${suffix}@example.invalid`;
    const password = `Bm!${suffix.slice(0, 8)}9a`;
    const registered = await request.post(`${liveApi}/api/v1/auth/register`, {
      data: { email, password },
    });
    expect(registered.status()).toBe(201);
    await verifyEmail(request, email, password);
    const login = await request.post(`${liveApi}/api/v1/auth/login`, { data: { email, password } });
    expect(login.status()).toBe(200);
    const { accessToken } = (await login.json()) as { accessToken: string };
    const headers = { Authorization: `Bearer ${accessToken}` };
    const created = await request.post(`${liveApi}/api/v1/projects`, {
      headers,
      data: {
        name: `Map check ${suffix.slice(0, 8)}`,
        projectType: 'NewBuild',
        locationReference: 'Disposable local evidence',
      },
    });
    expect(created.status()).toBe(201);
    const projectId = ((await created.json()) as { id: string }).id;
    const landUrl = `${liveApi}/api/v1/projects/${projectId}/land`;
    const put = await request.put(landUrl, {
      headers,
      data: {
        exterior: [
          { x: 0, y: 0 },
          { x: 20, y: 0 },
          { x: 20, y: 30 },
          { x: 0, y: 30 },
        ],
        expectedCurrentLandRevisionId: null,
      },
    });
    expect(put.status()).toBe(201);

    page.on('response', (response) => {
      const url = new URL(response.url());
      if (url.hostname.endsWith('mapbox.com'))
        mapbox.push({ path: url.pathname, status: response.status() });
    });
    page.on('requestfailed', (r) => {
      const url = new URL(r.url());
      if (url.hostname.endsWith('mapbox.com'))
        errors.push(`request failed ${url.pathname} ${r.failure()?.errorText}`);
    });
    page.on('pageerror', (error) => errors.push(redact(error.message)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(redact(message.text()));
    });
    const seen = (pattern: RegExp) => mapbox.filter((r) => pattern.test(r.path));

    await page.goto('/auth/sign-in');
    const emailBox = page.getByRole('textbox', { name: 'Email', exact: true });
    await expect(async () => {
      await emailBox.fill('');
      await emailBox.fill(email);
      await expect(emailBox).toHaveClass(/\bng-dirty\b/, { timeout: 500 });
    }).toPass({ timeout: 15_000 });
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page
      .getByRole('link', { name: 'Continue planning', exact: true })
      .and(page.locator(`a[href="/app/projects/${projectId}"]`))
      .click();
    await page.locator(`a[href="/app/projects/${projectId}/land"]:visible`).first().click();
    const tasks = page.getByRole('navigation', { name: 'Land tasks' });
    // The page picks its opening task once the saved land arrives; choose after that.
    await expect(page.getByText('Interactive Land Canvas & Boundary Roles')).toBeVisible();
    await tasks.getByRole('button', { name: /Locate your property/ }).click();

    // Map rendering: the satellite style first, as the page opens.
    const map = await mapIsDrawn(page);
    expect(seen(/\/styles\/v1\/mapbox\/satellite-streets-v12$/).some((r) => r.status === 200)).toBe(
      true,
    );
    // Soft: refused imagery is reported as a failure without hiding what else works.
    const imagery = seen(/\/mapbox\.satellite\//);
    expect.soft(imagery.length, 'satellite tiles requested').toBeGreaterThan(0);
    expect
      .soft(
        imagery.filter((r) => r.status !== 200).map((r) => r.status),
        'satellite tiles refused by Mapbox',
      )
      .toEqual([]);

    // Street view renders fully.
    await page.getByRole('button', { name: 'Map', exact: true }).click();
    await expect
      .poll(() => seen(/\/styles\/v1\/mapbox\/streets-v12$/).some((r) => r.status === 200), {
        timeout: 30_000,
      })
      .toBe(true);
    await page.waitForTimeout(5000);
    await expect(page.getByText(/map imagery could not be loaded/)).toHaveCount(0);

    // Search moves the map and never places the pin.
    await page.getByRole('searchbox', { name: 'Find the area' }).fill('Kandy');
    const results = page.getByRole('list', { name: 'Search results' }).getByRole('button');
    await expect(results.first()).toBeVisible({ timeout: 20_000 });
    await results.first().click();
    await expect(page.getByText(/Map moved to .+ Now place the pin/)).toBeVisible({
      timeout: 20_000,
    });
    const latitude = page.getByRole('spinbutton', { name: 'Latitude' });
    const longitude = page.getByRole('spinbutton', { name: 'Longitude' });
    await expect(latitude).toHaveValue('');
    await expect(page.locator('.mapboxgl-marker')).toHaveCount(0);

    // Clicking the map places the pin.
    await page.waitForTimeout(5000);
    await map.scrollIntoViewIfNeeded();
    const box = (await map.boundingBox())!;
    await map.click({ position: { x: box.width / 2, y: box.height / 2 } });
    await expect(page.locator('.mapboxgl-marker')).toHaveCount(1);
    await expect(latitude).not.toHaveValue('');
    const placed = {
      lat: Number(await latitude.inputValue()),
      lng: Number(await longitude.inputValue()),
    };
    expect(placed.lat).toBeGreaterThan(5.8);
    expect(placed.lat).toBeLessThan(10);
    expect(placed.lng).toBeGreaterThan(79.4);
    expect(placed.lng).toBeLessThan(82);

    // Saving needs the customer's own confirmation and persists on the server.
    const locality = page.getByRole('textbox', { name: 'Village, town or area name' });
    if (!(await locality.inputValue())) await locality.fill('Kandy');
    const save = page.getByRole('button', { name: 'Save land location' });
    await expect(save).toBeDisabled();
    await page.getByRole('checkbox', { name: /I placed this pin/ }).check();
    await save.click();
    await expect(page.getByTestId('saved-location')).toContainText('Saved:');
    const stored = (await (await request.get(landUrl, { headers })).json()) as {
      location: { latitude: number; longitude: number };
    };
    expect(stored.location.latitude).toBeCloseTo(placed.lat, 5);
    expect(stored.location.longitude).toBeCloseTo(placed.lng, 5);

    // Switching the view keeps the pin.
    await page.getByRole('button', { name: 'Satellite', exact: true }).click();
    await expect(page.locator('.mapboxgl-marker')).toHaveCount(1);
    await page.waitForTimeout(3000);
    await page.screenshot({ path: testInfo.outputPath('DR-19-satellite-view-1440x900.png') });
    await page.getByRole('button', { name: 'Map', exact: true }).click();
    await page.waitForTimeout(4000);

    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
      [1366, 768],
      [768, 1024],
      [390, 844],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        )
        .toBeLessThanOrEqual(1);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.waitForTimeout(2500);
      await page.screenshot({
        path: testInfo.outputPath(`DR-19-land-location-${width}x${height}.png`),
      });
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // Drawing a boundary on the map: the server projects the corners, then the customer saves.
    await tasks
      .getByRole('button', { name: /boundary/i })
      .first()
      .click();
    await page.getByRole('button', { name: /Draw on the map/ }).click();
    const drawMap = await mapIsDrawn(page);
    await drawMap.scrollIntoViewIfNeeded();
    const area = (await drawMap.boundingBox())!;
    const cx = area.width / 2;
    const cy = area.height / 2;
    for (const [dx, dy] of [
      [-40, -50],
      [40, -50],
      [40, 50],
      [-40, 50],
    ] as const) {
      await drawMap.click({ position: { x: cx + dx, y: cy + dy } });
      await page.waitForTimeout(600); // a quick second click is read as a zoom gesture
    }
    await expect(page.getByText(/4 corners\s+placed/)).toBeVisible();
    await page.getByRole('button', { name: 'Check boundary' }).click();
    await expect(page.getByText(/server\s+projected/)).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: testInfo.outputPath('DR-19-map-boundary-1440x900.png') });
    const savedBoundary = page.waitForResponse(
      (r) => r.url().includes(`/projects/${projectId}/land`) && r.request().method() === 'PUT',
    );
    await page.getByRole('button', { name: 'Save boundary' }).click();
    expect((await savedBoundary).ok()).toBe(true);

    expect(mapbox.filter((r) => r.status === 401 || r.status === 403)).toEqual([]);
  });
});
