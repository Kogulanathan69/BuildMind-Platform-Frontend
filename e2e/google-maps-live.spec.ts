import { APIRequestContext, Page, expect, test } from '@playwright/test';

/**
 * Live Google Maps verification. Needs the key and Map ID in the git-ignored public/config.local.json
 * with provider "google", and the disposable V3 backend. Run it deliberately: it makes billed requests
 * (a few map loads and one search). Tracing and video stay off, and every recorded address drops its
 * query string, so the key never reaches evidence files.
 */
const liveApi = process.env['BUILDMIND_LIVE_API'];
const mailpitApi = process.env['BUILDMIND_MAILPIT_API'] ?? 'http://127.0.0.1:8028';
const enabled = process.env['BUILDMIND_E2E_GOOGLE'] === '1';

test.use({ trace: 'off', video: 'off', screenshot: 'off' });

const redact = (text: string) =>
  text.replace(/AIza[0-9A-Za-z_-]+/g, '[key]').replace(/\?[^\s'"]+/g, '?[query]');

const calls: { host: string; path: string; status: number }[] = [];
const problems: string[] = [];

function report() {
  const summary = new Map<string, number>();
  for (const r of calls) {
    const kind = `${r.host}${r.path.split('/').slice(0, 4).join('/')} ${r.status}`;
    summary.set(kind, (summary.get(kind) ?? 0) + 1);
  }
  console.warn([...summary].map(([k, n]) => `${k} x${n}`).join('\n') || 'no Google calls');
  console.warn(`console messages: ${problems.length ? problems.join(' | ') : 'none'}`);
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
  await expect(page.getByText('Loading the map…')).toHaveCount(0, { timeout: 45_000 });
  await expect(page.locator('bm-google-land-map [role="alert"]')).toHaveCount(0);
  await expect(map.locator('.gm-style')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(4000); // let tiles paint before any evidence is taken
  await expect(page.locator('bm-google-land-map [role="alert"]')).toHaveCount(0);
  await expect(map.locator('.gm-err-container')).toHaveCount(0);
  return map;
}

async function signIn(page: Page, email: string, password: string) {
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
}

async function openLand(page: Page, projectId: string) {
  await page
    .getByRole('link', { name: 'Continue planning', exact: true })
    .and(page.locator(`a[href="/app/projects/${projectId}"]`))
    .click();
  await page.locator(`a[href="/app/projects/${projectId}/land"]:visible`).first().click();
  await expect(page.getByText('Interactive Land Canvas & Boundary Roles')).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Land tasks' })
    .getByRole('button', { name: /Locate your property/ })
    .click();
}

test.describe('live Google Maps', () => {
  test.skip(!liveApi || !enabled, 'Set BUILDMIND_LIVE_API and BUILDMIND_E2E_GOOGLE=1.');

  test.afterEach(report);

  test('shows satellite and streets, searches Sri Lanka, saves a dragged pin and draws nothing', async ({
    page,
    request,
    context,
  }, testInfo) => {
    test.setTimeout(240_000);
    const suffix = crypto.randomUUID().replaceAll('-', '');
    const email = `gmaps-${suffix}@example.invalid`;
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
        name: `Google map check ${suffix.slice(0, 8)}`,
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
      if (/google|gstatic|mapbox/.test(url.hostname))
        calls.push({ host: url.hostname, path: url.pathname, status: response.status() });
    });
    page.on('pageerror', (error) => problems.push(redact(error.message)));
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning')
        problems.push(redact(message.text()).slice(0, 200));
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, email, password);
    await openLand(page, projectId);

    // Satellite first, as the page opens; then the street map.
    const map = await mapIsDrawn(page);
    await map.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath('google-satellite-1440.png') });
    await page.getByRole('button', { name: 'Map', exact: true }).click();
    await page.waitForTimeout(4000);
    await page.screenshot({ path: testInfo.outputPath('google-streets-1440.png') });

    // Search moves the map; it neither places the pin nor copies Google's place name.
    await page.getByRole('searchbox', { name: 'Find the area' }).pressSequentially('Peradeniya');
    const results = page.getByRole('list', { name: 'Search results' }).getByRole('button');
    await expect(results.first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('search-attribution')).toHaveText(/Google Maps/);
    await page.screenshot({ path: testInfo.outputPath('google-search-1440.png') });
    await results.first().click();
    await expect(page.getByText(/Map moved to .+ Now place the pin/)).toBeVisible({
      timeout: 20_000,
    });
    const latitude = page.getByRole('spinbutton', { name: 'Latitude' });
    const longitude = page.getByRole('spinbutton', { name: 'Longitude' });
    const locality = page.getByRole('textbox', { name: 'Village, town or area name' });
    await expect(latitude).toHaveValue('');
    await expect(locality).toHaveValue('');

    // Clicking places the pin; dragging moves it.
    await page.waitForTimeout(3000);
    await map.scrollIntoViewIfNeeded();
    const box = (await map.boundingBox())!;
    await map.click({ position: { x: box.width / 2, y: box.height / 2 } });
    const pin = page.locator('gmp-advanced-marker');
    await expect(pin).toHaveCount(1);
    await expect(latitude).not.toHaveValue('');
    const clicked = Number(await longitude.inputValue());
    await page.waitForTimeout(1500);
    const head = (await pin.boundingBox())!;
    await page.mouse.move(head.x + head.width / 2, head.y + head.height / 2);
    await page.mouse.down();
    await page.mouse.move(head.x + head.width / 2 + 90, head.y + head.height / 2, { steps: 12 });
    await page.mouse.up();
    await expect.poll(async () => Number(await longitude.inputValue())).toBeGreaterThan(clicked);

    // Manual coordinates and the device location place the same pin.
    await latitude.fill('7.2691');
    await longitude.fill('80.5942');
    await expect(pin).toHaveCount(1);
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 7.2906, longitude: 80.6337, accuracy: 12 });
    await page.getByRole('button', { name: 'Use my current location' }).click();
    await expect(latitude).toHaveValue('7.2906');
    await expect(page.getByText(/accurate to about 12 m/)).toBeVisible();
    await page.getByRole('button', { name: 'Satellite', exact: true }).click();
    await page.waitForTimeout(4000);
    await page.screenshot({ path: testInfo.outputPath('google-pin-satellite-1440.png') });

    // Saving needs the customer's confirmation and persists on the server, across a reload.
    await locality.fill('Kandy');
    const save = page.getByRole('button', { name: 'Save land location' });
    await expect(save).toBeDisabled();
    await page.getByRole('checkbox', { name: /I placed this pin/ }).check();
    await save.click();
    await expect(page.getByTestId('saved-location')).toContainText('Saved:');
    const stored = (await (await request.get(landUrl, { headers })).json()) as {
      location: { latitude: number; longitude: number; source: string; localityName: string };
    };
    expect(stored.location).toMatchObject({ source: 'UserSelected', localityName: 'Kandy' });
    expect(stored.location.latitude).toBeCloseTo(7.2906, 5);
    expect(stored.location.longitude).toBeCloseTo(80.6337, 5);
    await page.reload();
    await signIn(page, email, password);
    await openLand(page, projectId);
    await mapIsDrawn(page);
    await expect(latitude).toHaveValue('7.2906');
    await expect(longitude).toHaveValue('80.6337');
    await expect(page.getByTestId('saved-location')).toContainText('Kandy');

    for (const [width, height] of [
      [1440, 900],
      [1024, 768],
      [768, 1024],
      [390, 844],
      [360, 780],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(2000);
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        )
        .toBeLessThanOrEqual(1);
      await page.screenshot({ path: testInfo.outputPath(`google-location-${width}.png`) });
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // No boundary can be drawn on a Google map, and Mapbox is not contacted at all.
    await page
      .getByRole('navigation', { name: 'Land tasks' })
      .getByRole('button', { name: /boundary/i })
      .first()
      .click();
    const draw = page.getByRole('button', { name: /Draw on the map/ });
    await expect(draw).toBeDisabled();
    await expect(draw).toContainText('Not available with Google Maps');
    await expect(page.getByRole('button', { name: /Enter measurements/ })).toBeEnabled();
    await expect(page.getByRole('button', { name: /Upload survey plan/ })).toBeEnabled();
    await page.screenshot({ path: testInfo.outputPath('google-boundary-methods-1440.png') });

    expect(problems.filter((text) => text.includes('deprecated'))).toEqual([]);
    expect(calls.filter((r) => r.host.includes('mapbox'))).toEqual([]);
    expect(calls.filter((r) => r.status === 401 || r.status === 403)).toEqual([]);
  });
});
