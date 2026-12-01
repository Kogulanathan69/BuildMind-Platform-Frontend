import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { TEST_API_BASE, provideCoreHttpTesting } from '../../../testing/core-test-providers';
import { AppError } from '../../core/api/app-error';
import { AdminApi } from './admin-api';
import { failureView } from './admin-failure';
import {
  architect,
  catalogueVersion,
  entitlement,
  extractionJob,
  plans,
  regDocument,
  reviewPackage,
  ruleCandidate,
} from './admin-test-data';
import { parseJsonObject } from './catalogue-dialogs';
import { RegulationApi } from './regulation-api';
import { canPropose, canReview, reviewTone } from './regulation-status';

const err = (kind: AppError['kind'], code?: string) =>
  new AppError({ kind, message: 'Server said no.', code });

describe('catalogue document parsing', () => {
  it('accepts a JSON object and rejects arrays, text and empty input with the right message', () => {
    expect('value' in parseJsonObject('{"version":"v1","rooms":[]}')).toBe(true);
    expect(parseJsonObject('')).toEqual({ error: '' });
    expect(parseJsonObject('[1]')).toMatchObject({ error: expect.stringContaining('JSON object') });
    expect(parseJsonObject('"text"')).toMatchObject({
      error: expect.stringContaining('JSON object'),
    });
    expect(parseJsonObject('{broken')).toEqual({ error: 'The document is not valid JSON.' });
  });
});

describe('regulation review status rules', () => {
  it('allows decisions only until a candidate is rejected or published', () => {
    expect(canReview('PENDING_REVIEW')).toBe(true);
    expect(canReview('NEEDS_CORRECTION')).toBe(true);
    expect(canReview('EXPERT_VERIFIED')).toBe(true);
    expect(canReview('REJECTED')).toBe(false);
    expect(canReview('PUBLISHED')).toBe(false);
  });

  it('allows a publication proposal only for an expert-verified candidate', () => {
    expect(canPropose('EXPERT_VERIFIED')).toBe(true);
    for (const s of ['PENDING_REVIEW', 'NEEDS_CORRECTION', 'REJECTED', 'PUBLISHED'])
      expect(canPropose(s)).toBe(false);
    expect(reviewTone('EXPERT_VERIFIED')).toBe('success');
    expect(reviewTone('SOMETHING_ELSE')).toBe('neutral');
  });
});

describe('failureView for catalogue, architect and regulation codes', () => {
  it.each([
    ['STALE_CATALOGUE_VERSION', true],
    ['STALE_PROFILE_VERSION', true],
    ['ROW_VERSION_CONFLICT', true],
    ['CATALOGUE_TRANSITION_NOT_ALLOWED', true],
    ['CANDIDATE_ALREADY_PUBLISHED', true],
    ['INVALID_CANDIDATE_STATE', true],
    ['CATALOGUE_VERSION_EXISTS', false],
    ['VERIFICATION_REFERENCE_REQUIRED', false],
    ['ARCHITECT_NOT_VERIFIED', false],
    ['REGULATION_JURISDICTION_UNRESOLVED', false],
    ['REGULATION_CONFLICT_UNRESOLVED', false],
    ['REGULATION_REVIEW_REQUIRED', false],
    ['REGULATION_PROVIDER_UNAVAILABLE', false],
  ])('%s is reloadable: %s', (code, reloadable) => {
    const view = failureView(err('conflict', code), 'Fallback');
    expect(view.reloadable).toBe(reloadable);
    expect(view.heading).not.toBe('Fallback');
  });
});

describe('AdminApi reference operations', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [...provideCoreHttpTesting()] }));
  const api = () => TestBed.inject(AdminApi);
  const http = () => TestBed.inject(HttpTestingController);
  const url = (p: string) => `${TEST_API_BASE}/api/v1/${p}`;
  const R = architect().recipientId;

  it('lists catalogue versions and creates a draft', async () => {
    const list = firstValueFrom(api().catalogues());
    http()
      .expectOne(url('admin/catalogues'))
      .flush({ versions: [catalogueVersion()] });
    expect((await list)[0]?.rowVersion).toBe(4);
    const draft = firstValueFrom(
      api().createCatalogueDraft({ version: 'v2', provenance: 'IMPORT', document: { rooms: [1] } }),
    );
    const req = http().expectOne(url('admin/catalogues'));
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      version: 'v2',
      provenance: 'IMPORT',
      document: { rooms: [1] },
    });
    req.flush(catalogueVersion(), { status: 201, statusText: 'Created' });
    await draft;
  });

  it('publishes with an optional date and retires, always sending expectedRowVersion', async () => {
    const pub = firstValueFrom(
      api().transitionCatalogue('cat 1', 'publish', 4, '2026-12-01T00:00:00Z'),
    );
    const publish = http().expectOne(url('admin/catalogues/cat%201/publish'));
    expect(publish.request.body).toEqual({
      expectedRowVersion: 4,
      effectiveFromUtc: '2026-12-01T00:00:00Z',
    });
    publish.flush(catalogueVersion({ status: 'PUBLISHED' }));
    await pub;
    const ret = firstValueFrom(api().transitionCatalogue('v1', 'retire', 3));
    const retire = http().expectOne(url('admin/catalogues/v1/retire'));
    expect(retire.request.body).toEqual({ expectedRowVersion: 3 });
    retire.flush(catalogueVersion({ status: 'RETIRED' }));
    await ret;
  });

  it('unwraps the architect list and sends version-checked verification and listing', async () => {
    const list = firstValueFrom(api().architects());
    http()
      .expectOne(url('admin/architects'))
      .flush({ architects: [architect()] });
    expect((await list)[0]?.displayName).toBe('Demo Architect');

    const verify = firstValueFrom(api().setArchitectVerification(R, 'VERIFIED', 'ref-1', 6));
    const v = http().expectOne(url(`admin/architects/${R}/verification`));
    expect(v.request.method).toBe('POST');
    expect(v.request.body).toEqual({
      status: 'VERIFIED',
      reference: 'ref-1',
      expectedRowVersion: 6,
    });
    v.flush(architect({ verificationStatus: 'VERIFIED' }));
    await verify;

    const listing = firstValueFrom(api().setArchitectListing(R, true, false, 7));
    const l = http().expectOne(url(`admin/architects/${R}/listing`));
    expect(l.request.method).toBe('PUT');
    expect(l.request.body).toEqual({
      isListed: true,
      acceptingRequests: false,
      expectedRowVersion: 7,
    });
    l.flush(architect());
    await listing;
  });

  it('creates an architect entry with only the fields that were given', async () => {
    const done = firstValueFrom(api().createArchitect({ userId: 'u', displayName: 'A' }));
    const req = http().expectOne(url('admin/architects'));
    expect(req.request.body).toEqual({ userId: 'u', displayName: 'A' });
    req.flush(architect(), { status: 201, statusText: 'Created' });
    await done;
  });

  it('reads the public plans and grants an entitlement', async () => {
    const list = firstValueFrom(api().plans());
    http().expectOne(url('subscriptions/plans')).flush({ plans });
    expect(await list).toHaveLength(2);
    const grant = firstValueFrom(
      api().grantEntitlement('user 1', { planCode: 'FREE', remainingReportCredits: 0 }),
    );
    const req = http().expectOne(url('admin/users/user%201/entitlements'));
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ planCode: 'FREE', remainingReportCredits: 0 });
    req.flush(entitlement());
    expect((await grant).planCode).toBe('PRO_MONTHLY');
  });
});

describe('RegulationApi', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [...provideCoreHttpTesting()] }));
  const api = () => TestBed.inject(RegulationApi);
  const http = () => TestBed.inject(HttpTestingController);
  const url = (p: string) => `${TEST_API_BASE}/api/v1/admin/regulations/${p}`;
  const C = ruleCandidate().id;

  it('reads documents, jobs and the review package', async () => {
    const docs = firstValueFrom(api().documents());
    http()
      .expectOne(url('documents'))
      .flush({ synthetic: true, documents: [regDocument()] });
    expect((await docs).synthetic).toBe(true);
    const jobs = firstValueFrom(api().extractions());
    http()
      .expectOne(url('extractions'))
      .flush({ jobs: [extractionJob()] });
    expect(await jobs).toHaveLength(1);
    const pkg = firstValueFrom(api().reviewPackage('job 1'));
    http().expectOne(url('extractions/job%201/review-package')).flush(reviewPackage());
    expect((await pkg).notice).toContain('qualified legal verification');
  });

  it('starts and retries an extraction', async () => {
    const start = firstValueFrom(api().startExtraction('doc-1'));
    const s = http().expectOne(url('extractions'));
    expect(s.request.method).toBe('POST');
    expect(s.request.body).toEqual({ documentId: 'doc-1' });
    s.flush({ job: extractionJob(), candidates: [] }, { status: 201, statusText: 'Created' });
    await start;
    const retry = firstValueFrom(api().retryExtraction('j1'));
    http()
      .expectOne(url('extractions/j1/retry'))
      .flush({ job: extractionJob(), candidates: [] }, { status: 201, statusText: 'Created' });
    await retry;
  });

  it('lists candidates with only the filters that were set', async () => {
    const done = firstValueFrom(
      api().candidates({ status: 'PENDING_REVIEW', jurisdiction: '', page: 2, pageSize: 25 }),
    );
    const req = http().expectOne((r) => r.url === url('rule-candidates'));
    expect(req.request.params.get('status')).toBe('PENDING_REVIEW');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.has('jurisdiction')).toBe(false);
    req.flush({ candidates: [ruleCandidate()] });
    expect((await done)[0]?.sourcePdfPage).toBe(4);
  });

  it('verifies, rejects and proposes publication with the row version and the reasons', async () => {
    const verify = firstValueFrom(api().verify(C, 9, 'LR-7', 'ok'));
    const v = http().expectOne(url(`rule-candidates/${C}/verify`));
    expect(v.request.body).toEqual({ expectedRowVersion: 9, reviewReference: 'LR-7', note: 'ok' });
    v.flush(ruleCandidate({ reviewStatus: 'EXPERT_VERIFIED' }));
    await verify;

    const reject = firstValueFrom(api().reject(C, 9, 'Contradicts the source'));
    const r = http().expectOne(url(`rule-candidates/${C}/reject`));
    expect(r.request.body).toEqual({ expectedRowVersion: 9, reason: 'Contradicts the source' });
    r.flush(ruleCandidate({ reviewStatus: 'REJECTED' }));
    await reject;

    const publish = firstValueFrom(api().proposePublication(C, 'front.setback', 'demo-1'));
    const p = http().expectOne(url(`rule-candidates/${C}/publish-proposal`));
    expect(p.request.body).toEqual({ constraintKey: 'front.setback', ruleSetVersion: 'demo-1' });
    p.flush({ proposalId: 'prop-1' }, { status: 201, statusText: 'Created' });
    expect(await publish).toBe('prop-1');
  });

  it('keeps the REGULATION_PROVIDER_UNAVAILABLE code on a 503', async () => {
    const done = firstValueFrom(api().documents()).catch((e: unknown) => e as AppError);
    http()
      .expectOne(url('documents'))
      .flush(
        { status: 503, code: 'REGULATION_PROVIDER_UNAVAILABLE' },
        { status: 503, statusText: 'Unavailable' },
      );
    const e = (await done) as AppError;
    expect(e.kind).toBe('server');
    expect(e.code).toBe('REGULATION_PROVIDER_UNAVAILABLE');
  });
});
