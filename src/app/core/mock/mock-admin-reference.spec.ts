import { HttpClient, HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TEST_ENV, runtimeConfigStub } from '../../../testing/core-test-providers';
import { AppError } from '../api/app-error';
import { IS_API_REQUEST } from '../api/http-context';
import { AuthTokenStore } from '../auth/auth-token.store';
import { BUILD_ENV } from '../config/build-env.token';
import { RuntimeConfigService } from '../config/runtime-config.service';
import { buildApiInterceptors } from '../http';
import { resetMockState } from './mock-backend';
import { DEMO_PASSWORD } from './mock-auth';

type Obj = Record<string, unknown>;

/** The demo reference data must follow the contract rules the 4b pages rely on. */
describe('mock admin reference data (demo)', () => {
  beforeEach(() => resetMockState());

  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: BUILD_ENV, useValue: { ...TEST_ENV, useMocks: true } },
        { provide: RuntimeConfigService, useValue: runtimeConfigStub() },
        provideHttpClient(withInterceptors(buildApiInterceptors(true))),
      ],
    }),
  );

  const call = (method: string, path: string, body?: object) =>
    firstValueFrom(
      TestBed.inject(HttpClient).request(method, path, {
        body,
        context: new HttpContext().set(IS_API_REQUEST, true),
      }),
    ) as Promise<Obj>;
  const fail = (p: Promise<unknown>) => p.catch((e: unknown) => e as AppError) as Promise<AppError>;
  const login = async (email: string) => {
    const r = (await call('POST', 'api/v1/auth/login', { email, password: DEMO_PASSWORD })) as {
      accessToken: string;
    };
    TestBed.inject(AuthTokenStore).set(r.accessToken, null);
  };
  const A = 'api/v1/admin/';

  it('serves public plans without signing in and denies the admin data to non-admins', async () => {
    const plans = (await call('GET', 'api/v1/subscriptions/plans')) as { plans: Obj[] };
    expect(plans.plans.map((p) => p['code'])).toEqual(['FREE', 'SINGLE_REPORT', 'PRO_MONTHLY']);
    await login('staff@demo.test');
    expect((await fail(call('GET', A + 'catalogues'))).code).toBe('PERMISSION_DENIED');
    expect((await fail(call('GET', A + 'architects'))).code).toBe('PERMISSION_DENIED');
    expect((await fail(call('GET', A + 'regulations/documents'))).code).toBe('PERMISSION_DENIED');
  });

  it('versions the catalogue: create, stale row version, publish, retire, no republish', async () => {
    await login('admin@demo.test');
    const bad = await fail(
      call('POST', A + 'catalogues', {
        version: 'x',
        provenance: 'p',
        document: { version: 'x', rooms: [] },
      }),
    );
    expect(bad.code).toBe('CATALOGUE_INVALID');
    const mismatch = await fail(
      call('POST', A + 'catalogues', {
        version: 'x',
        provenance: 'p',
        document: { version: 'y', rooms: [1] },
      }),
    );
    expect(mismatch.code).toBe('CATALOGUE_VERSION_MISMATCH');
    const noProvenance = await fail(
      call('POST', A + 'catalogues', {
        version: 'x',
        provenance: ' ',
        document: { version: 'x', rooms: [1] },
      }),
    );
    expect(noProvenance.code).toBe('PROVENANCE_REQUIRED');
    const created = await call('POST', A + 'catalogues', {
      version: 'cat-9',
      provenance: 'IMPORT',
      document: { version: 'cat-9', rooms: [1] },
    });
    expect(created['status']).toBe('DRAFT');
    expect(
      (
        await fail(
          call('POST', A + 'catalogues', {
            version: 'cat-9',
            provenance: 'IMPORT',
            document: { version: 'cat-9', rooms: [1] },
          }),
        )
      ).code,
    ).toBe('CATALOGUE_VERSION_EXISTS');

    expect(
      (await fail(call('POST', A + 'catalogues/cat-9/publish', { expectedRowVersion: 99 }))).code,
    ).toBe('STALE_CATALOGUE_VERSION');
    expect(
      (await fail(call('POST', A + 'catalogues/cat-9/retire', { expectedRowVersion: 1 }))).code,
    ).toBe('CATALOGUE_TRANSITION_NOT_ALLOWED');
    const published = await call('POST', A + 'catalogues/cat-9/publish', {
      expectedRowVersion: 1,
      effectiveFromUtc: '2026-12-01T00:00:00Z',
    });
    expect(published).toMatchObject({
      status: 'PUBLISHED',
      rowVersion: 2,
      effectiveFromUtc: '2026-12-01T00:00:00Z',
    });
    const retired = await call('POST', A + 'catalogues/cat-9/retire', { expectedRowVersion: 2 });
    expect(retired['status']).toBe('RETIRED');
    expect(
      (await fail(call('POST', A + 'catalogues/cat-9/publish', { expectedRowVersion: 3 }))).code,
    ).toBe('CATALOGUE_TRANSITION_NOT_ALLOWED');
    const detail = await call('GET', A + 'catalogues/cat-9');
    expect((detail['version'] as Obj)['version']).toBe('cat-9');
    expect((await fail(call('GET', A + 'catalogues/none'))).kind).toBe('not-found');
  });

  it('keeps the architect rules: verified needs a reference, only verified can be listed, versions are checked', async () => {
    await login('admin@demo.test');
    const list = (await call('GET', A + 'architects')) as { architects: Obj[] };
    const a = list.architects[0]!;
    const id = a['recipientId'] as string;
    expect(
      (
        await fail(
          call('POST', `${A}architects/${id}/verification`, {
            status: 'VERIFIED',
            expectedRowVersion: 1,
          }),
        )
      ).code,
    ).toBe('VERIFICATION_REFERENCE_REQUIRED');
    expect(
      (
        await fail(
          call('POST', `${A}architects/${id}/verification`, {
            status: 'VERIFIED',
            reference: 'r',
            expectedRowVersion: 99,
          }),
        )
      ).code,
    ).toBe('STALE_PROFILE_VERSION');
    expect(
      (
        await fail(
          call('PUT', `${A}architects/${id}/listing`, {
            isListed: true,
            acceptingRequests: true,
            expectedRowVersion: 1,
          }),
        )
      ).code,
    ).toBe('ARCHITECT_NOT_VERIFIED');
    const verified = await call('POST', `${A}architects/${id}/verification`, {
      status: 'VERIFIED',
      reference: 'Register entry 1',
      expectedRowVersion: 1,
    });
    expect(verified).toMatchObject({ verificationStatus: 'VERIFIED', rowVersion: 2 });
    const listed = await call('PUT', `${A}architects/${id}/listing`, {
      isListed: true,
      acceptingRequests: true,
      expectedRowVersion: 2,
    });
    expect(listed).toMatchObject({ isListed: true, rowVersion: 3 });
    const rejected = await call('POST', `${A}architects/${id}/verification`, {
      status: 'REJECTED',
      expectedRowVersion: 3,
    });
    expect(rejected).toMatchObject({ verificationStatus: 'REJECTED', isListed: false });
  });

  it('creates an architect entry only for an account with the Architect role', async () => {
    await login('admin@demo.test');
    const customer = (await call('GET', A + 'accounts?search=customer@')) as { items: Obj[] };
    const customerId = customer.items[0]!['userId'];
    expect(
      (await fail(call('POST', A + 'architects', { userId: customerId, displayName: 'C' }))).code,
    ).toBe('USER_NOT_ARCHITECT');
    await call('POST', `${A}accounts/${customerId}/roles`, { role: 'ARCHITECT', granted: true });
    const created = await call('POST', A + 'architects', {
      userId: customerId,
      displayName: 'New Architect',
    });
    expect(created['verificationStatus']).toBe('UNVERIFIED');
    expect(
      (await fail(call('POST', A + 'architects', { userId: customerId, displayName: 'Again' })))
        .code,
    ).toBe('PROFILE_EXISTS');
  });

  it('extracts candidates and refuses to verify unresolved or conflicting rules', async () => {
    await login('admin@demo.test');
    const docs = (await call('GET', A + 'regulations/documents')) as {
      synthetic: boolean;
      documents: Obj[];
    };
    expect(docs.synthetic).toBe(true);
    const pkg = (await call(
      'GET',
      A + 'regulations/extractions/80000000-0000-4000-8000-000000000001/review-package',
    )) as Obj;
    expect(String(pkg['notice'])).toContain('qualified legal verification');
    expect((pkg['summary'] as Obj)['unresolvedJurisdiction']).toBe(1);
    const cands = pkg['candidates'] as Obj[];
    const byType = (t: string) => cands.find((c) => c['ruleType'] === t)!;
    const verify = (c: Obj, body: Obj) =>
      call('POST', `${A}regulations/rule-candidates/${c['id']}/verify`, body);

    expect((await fail(verify(byType('FRONT_SETBACK'), { expectedRowVersion: 1 }))).code).toBe(
      'REVIEW_REFERENCE_REQUIRED',
    );
    expect(
      (
        await fail(
          verify(byType('MAX_BUILDING_HEIGHT'), { expectedRowVersion: 1, reviewReference: 'LR-1' }),
        )
      ).code,
    ).toBe('REGULATION_JURISDICTION_UNRESOLVED');
    expect(
      (
        await fail(
          verify(byType('REAR_SETBACK'), { expectedRowVersion: 1, reviewReference: 'LR-1' }),
        )
      ).code,
    ).toBe('REGULATION_CONFLICT_UNRESOLVED');
    expect(
      (
        await fail(
          verify(byType('FRONT_SETBACK'), { expectedRowVersion: 99, reviewReference: 'LR-1' }),
        )
      ).code,
    ).toBe('ROW_VERSION_CONFLICT');
    const ok = await verify(byType('FRONT_SETBACK'), {
      expectedRowVersion: 1,
      reviewReference: 'LR-1',
    });
    expect(ok).toMatchObject({ reviewStatus: 'EXPERT_VERIFIED', reviewReference: 'LR-1' });
  });

  it('proposes publication only for a verified rule, as an ordinary admin proposal', async () => {
    await login('admin@demo.test');
    const started = await call('POST', A + 'regulations/extractions', {
      documentId: 'doc-synthetic-1',
    });
    const pending = (started['candidates'] as Obj[])[0]!;
    const publish = (id: unknown) =>
      call('POST', `${A}regulations/rule-candidates/${id}/publish-proposal`, {
        constraintKey: 'front.setback',
        ruleSetVersion: 'demo-1',
      });
    expect((await fail(publish(pending['id']))).code).toBe('REGULATION_REVIEW_REQUIRED');
    await call('POST', `${A}regulations/rule-candidates/${pending['id']}/verify`, {
      expectedRowVersion: pending['rowVersion'],
      reviewReference: 'LR-2',
    });
    const created = await publish(pending['id']);
    const proposals = (await call('GET', A + 'proposals?status=PENDING')) as { items: Obj[] };
    expect(proposals.items.map((p) => p['proposalId'])).toContain(created['proposalId']);
    const own = await fail(
      call('POST', `${A}proposals/${created['proposalId']}/approve`, { expectedRowVersion: 1 }),
    );
    expect(own.code).toBe('CANNOT_REVIEW_OWN_PROPOSAL');
  });

  it('rejects a candidate only with a reason, starts and retries extractions, and filters by status', async () => {
    await login('admin@demo.test');
    const all = (await call('GET', A + 'regulations/rule-candidates')) as { candidates: Obj[] };
    const c = all.candidates.find((x) => x['reviewStatus'] === 'PENDING_REVIEW')!;
    expect(
      (
        await fail(
          call('POST', `${A}regulations/rule-candidates/${c['id']}/reject`, {
            expectedRowVersion: c['rowVersion'],
          }),
        )
      ).code,
    ).toBe('REASON_REQUIRED');
    const rejected = await call('POST', `${A}regulations/rule-candidates/${c['id']}/reject`, {
      expectedRowVersion: c['rowVersion'],
      reason: 'Contradicts source',
    });
    expect(rejected['reviewStatus']).toBe('REJECTED');
    const onlyRejected = (await call('GET', A + 'regulations/rule-candidates?status=REJECTED')) as {
      candidates: Obj[];
    };
    expect(onlyRejected.candidates.every((x) => x['reviewStatus'] === 'REJECTED')).toBe(true);

    expect(
      (await fail(call('POST', A + 'regulations/extractions', { documentId: 'unknown' }))).code,
    ).toBe('REGULATION_SOURCE_UNVERIFIED');
    const started = await call('POST', A + 'regulations/extractions', {
      documentId: 'doc-synthetic-1',
    });
    const jobId = (started['job'] as Obj)['id'];
    const retried = await call('POST', `${A}regulations/extractions/${jobId}/retry`, {});
    expect((retried['job'] as Obj)['id']).not.toBe(jobId);
    const jobs = (await call('GET', A + 'regulations/extractions')) as { jobs: Obj[] };
    expect(jobs.jobs.length).toBeGreaterThanOrEqual(3);
  });

  it('grants an entitlement from the plan, with overrides checked', async () => {
    await login('admin@demo.test');
    const customer = (await call('GET', A + 'accounts?search=customer@')) as { items: Obj[] };
    const id = customer.items[0]!['userId'];
    const pro = await call('POST', `${A}users/${id}/entitlements`, { planCode: 'PRO_MONTHLY' });
    expect(pro).toMatchObject({ planCode: 'PRO_MONTHLY', unlimited: true, status: 'ACTIVE' });
    const single = await call('POST', `${A}users/${id}/entitlements`, {
      planCode: 'single_report',
      remainingReportCredits: 5,
      durationDays: 10,
    });
    expect(single).toMatchObject({
      planCode: 'SINGLE_REPORT',
      remainingReportCredits: 5,
      unlimited: false,
    });
    expect(
      (await fail(call('POST', `${A}users/${id}/entitlements`, { planCode: 'NOPE' }))).kind,
    ).toBe('validation');
    expect(
      (
        await fail(
          call('POST', `${A}users/${id}/entitlements`, { planCode: 'FREE', durationDays: 9999 }),
        )
      ).code,
    ).toBe('ENTITLEMENT_REQUEST_INVALID');
    expect(
      (
        await fail(
          call('POST', `${A}users/00000000-0000-4000-8000-0000000000ff/entitlements`, {
            planCode: 'FREE',
          }),
        )
      ).code,
    ).toBe('USER_NOT_FOUND');
  });
});
