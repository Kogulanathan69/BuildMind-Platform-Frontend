import { APIRequestContext, expect, test } from '@playwright/test';
import { api, Identity, identities } from './privileged-fixture';

/** API-level ownership, consent and session checks against the disposable stack only. */
test.use({ trace: 'off' });

async function session(request: APIRequestContext, who: Identity) {
  const response = await request.post(`${api}/api/v1/auth/login`, {
    data: { email: who.email, password: who.password },
  });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { accessToken: string; refreshToken: string };
  return { ...body, headers: { Authorization: `Bearer ${body.accessToken}` } };
}

test('ownership, consent and session boundaries hold on the live API', async ({ request }) => {
  test.skip(
    !api || process.env['BUILDMIND_PRIV_WRITE'] !== '1',
    'Set BUILDMIND_PRIV_API and BUILDMIND_PRIV_WRITE=1.',
  );
  const ids = identities();
  const { projectId, planId, artifactJobId, v3ReviewId } = ids.seed;
  const owner = await session(request, ids.customer);
  const other = await session(request, ids.other);
  const v1 = `${api}/api/v1`;

  const job = await request.get(`${v1}/v3/artifact-jobs/${artifactJobId}`, {
    headers: owner.headers,
  });
  expect(job.status()).toBe(200);
  const artifactId = ((await job.json()) as { artifacts: { id: string }[] }).artifacts[0]!.id;

  const owned = [
    `/projects/${projectId}`,
    `/projects/${projectId}/reports`,
    `/projects/${projectId}/plans/${planId}`,
    `/v3/projects/${projectId}/plans/${planId}/revisions/1`,
    `/v3/projects/${projectId}/envelope`,
    `/v3/artifact-jobs/${artifactJobId}`,
    `/v3/artifacts/${artifactId}/download`,
    `/v3/reviews/${v3ReviewId}`,
  ];
  for (const path of owned) {
    const foreign = await request.get(`${v1}${path}`, { headers: other.headers });
    expect([403, 404], `another customer: ${path}`).toContain(foreign.status());
    expect((await request.get(`${v1}${path}`)).status(), `anonymous: ${path}`).toBe(401);
  }
  // Lists scoped to a foreign project must not leak entries.
  for (const path of [
    `/v3/projects/${projectId}/reviews`,
    `/v3/projects/${projectId}/drawing-packages`,
  ]) {
    const listed = await request.get(`${v1}${path}`, { headers: other.headers });
    if (listed.status() === 200) expect(await listed.json(), path).toEqual([]);
    else expect([403, 404], path).toContain(listed.status());
  }

  const review = {
    revision: 1,
    artifactJobId,
    architectId: ids.architect.recipientId,
    explicitConsent: true,
    policyVersion: 'architect-share-v3-2026-12',
  };
  const reviews = `${v1}/v3/projects/${projectId}/plans/${planId}/reviews`;
  for (const [name, headers, data] of [
    ['no consent', owner.headers, { ...review, explicitConsent: false }],
    ['unknown recipient', owner.headers, { ...review, architectId: crypto.randomUUID() }],
    ['own account', owner.headers, { ...review, architectId: ids.customer.userId }],
    ['not the owner', other.headers, review],
  ] as const) {
    const refused = await request.post(reviews, { headers, data });
    expect([400, 403, 404, 422], name).toContain(refused.status());
  }

  const tampered = `${owner.accessToken.slice(0, -3)}${owner.accessToken.endsWith('aaa') ? 'bbb' : 'aaa'}`;
  expect(
    (
      await request.get(`${v1}/projects/${projectId}`, {
        headers: { Authorization: `Bearer ${tampered}` },
      })
    ).status(),
  ).toBe(401);

  const logout = await request.post(`${v1}/auth/logout`, {
    headers: other.headers,
    data: { refreshToken: other.refreshToken },
  });
  expect(logout.status()).toBe(204);
  const reused = await request.post(`${v1}/auth/refresh`, {
    data: { refreshToken: other.refreshToken },
  });
  expect([400, 401, 403]).toContain(reused.status());

  const rotated = await request.post(`${v1}/auth/refresh`, {
    data: { refreshToken: owner.refreshToken },
  });
  expect(rotated.status()).toBe(200);
  const replay = await request.post(`${v1}/auth/refresh`, {
    data: { refreshToken: owner.refreshToken },
  });
  expect([400, 401, 403], 'a rotated refresh token cannot be replayed').toContain(replay.status());
});
