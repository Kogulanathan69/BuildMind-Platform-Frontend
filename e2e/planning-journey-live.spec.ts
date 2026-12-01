import { APIRequestContext, expect, test } from '@playwright/test';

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
        messages?: Array<{ ID: string; To?: Array<{ Address?: string }> }>;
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
      exterior: Array<{ x: number; y: number }>;
      surveyId: null;
    };
    const confirmLand = await request.post(`${liveApi}/api/v1/projects/${projectId}/land/confirm`, {
      headers,
      data: { exterior: land.exterior, expectedCurrentLandRevisionId: land.landRevisionId },
    });
    expect(confirmLand.status()).toBe(201);
    const confirmedLand = (await confirmLand.json()) as { landRevisionId: string };
    const catalogueResponse = await request.get(
      `${liveApi}/api/v1/projects/${projectId}/requirements/catalogue`,
      { headers },
    );
    expect(catalogueResponse.status()).toBe(200);
    const catalogue = (await catalogueResponse.json()) as {
      version: string;
      floorCountBounds: { minimum: number };
      rooms: Array<{ roomType: string; bounds: { minimum: number }; required: boolean }>;
    };
    const requirementsResponse = await request.put(
      `${liveApi}/api/v1/projects/${projectId}/requirements`,
      {
        headers,
        data: {
          expectedRevisionId: null,
          catalogueVersion: catalogue.version,
          floorCount: catalogue.floorCountBounds.minimum,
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
    await page.getByLabel('Email').fill(email);
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);
    await page.getByRole('link', { name: /Planning journey/ }).click();
    await page.getByRole('link', { name: /Layout generation/ }).click();
    await page.getByRole('button', { name: 'Generate layout alternatives' }).click();
    await expect(page.getByRole('heading', { name: 'Generated alternatives' })).toBeVisible({
      timeout: 30_000,
    });
    const selectionButtons = page.getByRole('button', { name: 'Select this layout' });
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
    await expect(
      page.getByRole('heading', { level: 1, name: 'Explore your future home.' }),
    ).toBeVisible();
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
        floors: Array<{ id: string; rooms: Array<{ id: string; name: string }> }>;
      };
    };
    const floor = initialPlan.geometry.floors[0];
    expect(floor?.rooms.length).toBeGreaterThan(0);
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
      geometry: { floors: Array<{ rooms: Array<{ name: string }> }> };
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
    await page.getByLabel('Plan refinement instruction').fill(refinementInstruction);
    await page.getByRole('button', { name: 'Propose refinement' }).click();
    await expect(page.getByText(/Source: RULE_BASED_LOCAL/)).toBeVisible({ timeout: 30_000 });
    const applyProposal = page.getByRole('button', { name: 'Apply proposal' });
    const proposalAcknowledgement = page.getByLabel('Acknowledge proposal warnings');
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
    const acknowledgement = page.getByRole('checkbox', {
      name: /I understand that regulatory evidence is not verified/,
    });
    await acknowledgement.check();
    await expect(acknowledgement).toBeChecked();
    await expect(page.getByRole('button', { name: 'Confirm this revision' })).toBeEnabled();
    await page.getByRole('button', { name: 'Confirm this revision' }).click();
    await expect(page.getByRole('button', { name: 'Create preliminary PDF report' })).toBeVisible();
    await page.getByRole('button', { name: 'Create preliminary PDF report' }).click();
    await expect(page.getByRole('heading', { name: 'Project reports' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText('Ready', { exact: false }).first()).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByRole('button', { name: 'Download PDF' })).toBeEnabled();
    await page.screenshot({
      path: `${evidence}/planning-report-live-${testInfo.project.name}.png`,
      fullPage: true,
    });
    const reportsResponse = await request.get(`${liveApi}/api/v1/projects/${projectId}/reports`, {
      headers,
    });
    expect(reportsResponse.status()).toBe(200);
    const reports = (await reportsResponse.json()) as {
      reports: Array<{ reportId: string; status: string }>;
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
