import { Dialog } from '@angular/cdk/dialog';
import { Provider, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { ToastService } from '../../core/feedback/toast.service';
import { ConfirmService } from '../../shared/ui/dialog/confirm.service';
import { AdminApi } from './admin-api';
import {
  architect,
  catalogueVersion,
  entitlement,
  extractionJob,
  plans,
  regDocument,
  reviewPackage,
  ruleCandidate,
  account,
} from './admin-test-data';
import { AdminArchitectsPage } from './architects-page';
import { AdminCataloguePage } from './catalogue-page';
import { EntitlementGrant } from './entitlement-grant';
import { AdminRegulationCandidatePage } from './regulation-candidate-page';
import { AdminRegulationCandidatesPage } from './regulation-candidates-page';
import { RegulationApi } from './regulation-api';
import { AdminRegulationJobPage } from './regulation-job-page';
import { AdminRegulationsPage } from './regulations-page';

type Fake<T> = { [K in keyof T]: ReturnType<typeof vi.fn> };
const appError = (kind: AppError['kind'], code?: string, status?: number) =>
  new AppError({ kind, message: 'Server said no.', status, code });

function adminApi(over: Partial<Fake<AdminApi>> = {}): Fake<AdminApi> {
  return {
    catalogues: vi.fn(() =>
      of([
        catalogueVersion(),
        catalogueVersion({ version: 'cat-2026.1', status: 'PUBLISHED', rowVersion: 3 }),
      ]),
    ),
    catalogue: vi.fn(() => of({ version: catalogueVersion(), document: { rooms: [] } })),
    createCatalogueDraft: vi.fn(() => of(catalogueVersion())),
    transitionCatalogue: vi.fn(() => of(catalogueVersion())),
    architects: vi.fn(() => of([architect()])),
    accounts: vi.fn(() => of({ items: [], page: 1, pageSize: 100, total: 0 })),
    createArchitect: vi.fn(() => of(architect())),
    setArchitectVerification: vi.fn(() => of(architect())),
    setArchitectListing: vi.fn(() => of(architect())),
    plans: vi.fn(() => of(plans)),
    grantEntitlement: vi.fn(() => of(entitlement())),
    ...over,
  } as Fake<AdminApi>;
}

function regApi(over: Partial<Fake<RegulationApi>> = {}): Fake<RegulationApi> {
  return {
    documents: vi.fn(() => of({ synthetic: true, documents: [regDocument()] })),
    extractions: vi.fn(() => of([extractionJob()])),
    startExtraction: vi.fn(() => of({ job: extractionJob(), candidates: [] })),
    extraction: vi.fn(() => of(extractionJob())),
    retryExtraction: vi.fn(() => of({ job: extractionJob({ id: 'new-job' }), candidates: [] })),
    reviewPackage: vi.fn(() => of(reviewPackage())),
    candidates: vi.fn(() => of([ruleCandidate()])),
    candidate: vi.fn(() => of(ruleCandidate())),
    verify: vi.fn(() => of(ruleCandidate({ reviewStatus: 'EXPERT_VERIFIED' }))),
    reject: vi.fn(() => of(ruleCandidate({ reviewStatus: 'REJECTED' }))),
    proposePublication: vi.fn(() => of('proposal-123')),
    ...over,
  } as Fake<RegulationApi>;
}

const confirmFake = (yes = true, reason: string | null = 'A clear reason') => ({
  confirm: vi.fn(() => Promise.resolve(yes)),
  confirmWithReason: vi.fn(() => Promise.resolve(yes ? reason : null)),
});
const dialogFake = (result: unknown) => ({ open: vi.fn(() => ({ closed: of(result) })) });

async function mount<T>(
  cmp: Type<T>,
  options: {
    admin?: Fake<AdminApi>;
    reg?: Fake<RegulationApi>;
    inputs?: Record<string, unknown>;
    dialog?: unknown;
    confirm?: ReturnType<typeof confirmFake>;
    providers?: Provider[];
  } = {},
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      { provide: AdminApi, useValue: options.admin ?? adminApi() },
      { provide: RegulationApi, useValue: options.reg ?? regApi() },
      { provide: ConfirmService, useValue: options.confirm ?? confirmFake() },
      { provide: Dialog, useValue: dialogFake(options.dialog) },
      ...(options.providers ?? []),
    ],
  });
  const f = TestBed.createComponent(cmp);
  for (const [k, v] of Object.entries(options.inputs ?? {})) f.componentRef.setInput(k, v);
  f.detectChanges();
  await f.whenStable();
  const el = f.nativeElement as HTMLElement;
  const settle = async () => {
    f.detectChanges();
    await f.whenStable();
  };
  const click = async (label: string | RegExp) => {
    const b = [...el.querySelectorAll('button')].find((x) =>
      typeof label === 'string'
        ? x.textContent?.trim() === label
        : label.test(x.textContent?.trim() ?? ''),
    );
    if (!b) throw new Error(`No button "${label}"`);
    b.click();
    await settle();
    await Promise.resolve();
    await settle();
  };
  return { f, el, settle, click };
}

describe('Admin catalogue', () => {
  it('says the catalogue is product preferences, not regulations, and lists versions', async () => {
    const { el } = await mount(AdminCataloguePage);
    expect(el.textContent).toContain('not regulations');
    expect(el.textContent).toContain('cat-2026.2');
    expect(el.textContent).toContain('Published');
  });

  it('offers Publish only for drafts and Retire only for published versions', async () => {
    const { el } = await mount(AdminCataloguePage);
    const names = [...el.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));
    expect(names).toContain('Publish cat-2026.2');
    expect(names).not.toContain('Publish cat-2026.1');
    expect(names).toContain('Retire cat-2026.1');
    expect(names).not.toContain('Retire cat-2026.2');
  });

  it('creates a draft from the dialog result', async () => {
    const admin = adminApi();
    const draft = {
      version: 'cat-2026.3',
      provenance: 'IMPORT',
      document: { rooms: [{ id: 'a' }] },
    };
    const { click } = await mount(AdminCataloguePage, { admin, dialog: draft });
    await click('New draft');
    expect(admin.createCatalogueDraft).toHaveBeenCalledWith(draft);
    expect(admin.catalogues).toHaveBeenCalledTimes(2);
  });

  it('publishes with the row version, optionally from a date, and retires after confirming', async () => {
    const admin = adminApi();
    const published = await mount(AdminCataloguePage, {
      admin,
      dialog: '2026-12-01T00:00:00.000Z',
    });
    await published.click(/^Publish$/);
    expect(admin.transitionCatalogue).toHaveBeenCalledWith(
      'cat-2026.2',
      'publish',
      4,
      '2026-12-01T00:00:00.000Z',
    );
    TestBed.resetTestingModule();
    const now = adminApi();
    const publishNow = await mount(AdminCataloguePage, { admin: now, dialog: '' });
    await publishNow.click(/^Publish$/);
    expect(now.transitionCatalogue).toHaveBeenCalledWith('cat-2026.2', 'publish', 4, undefined);
    TestBed.resetTestingModule();
    const retire = adminApi();
    const confirm = confirmFake();
    const retired = await mount(AdminCataloguePage, { admin: retire, confirm });
    await retired.click(/^Retire$/);
    expect(confirm.confirm).toHaveBeenCalledWith(expect.objectContaining({ tone: 'danger' }));
    expect(retire.transitionCatalogue).toHaveBeenCalledWith('cat-2026.1', 'retire', 3);
  });

  it('does nothing when the dialog or the confirmation is dismissed', async () => {
    const admin = adminApi();
    const a = await mount(AdminCataloguePage, { admin, dialog: undefined });
    await a.click('New draft');
    await a.click(/^Publish$/);
    expect(admin.createCatalogueDraft).not.toHaveBeenCalled();
    expect(admin.transitionCatalogue).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const b = await mount(AdminCataloguePage, { admin, confirm: confirmFake(false) });
    await b.click(/^Retire$/);
    expect(admin.transitionCatalogue).not.toHaveBeenCalled();
  });

  it('on a stale version says it changed and offers Reload, never retrying', async () => {
    const admin = adminApi({
      transitionCatalogue: vi.fn(() =>
        throwError(() => appError('conflict', 'STALE_CATALOGUE_VERSION', 409)),
      ),
    });
    const { el, click } = await mount(AdminCataloguePage, { admin, dialog: '' });
    await click(/^Publish$/);
    expect(el.textContent).toContain('This changed since you opened it');
    expect(admin.transitionCatalogue).toHaveBeenCalledTimes(1);
    await click('Reload');
    expect(admin.catalogues).toHaveBeenCalledTimes(2);
  });

  it('explains a duplicate version and shows empty and error states', async () => {
    const dup = adminApi({
      createCatalogueDraft: vi.fn(() =>
        throwError(() => appError('conflict', 'CATALOGUE_VERSION_EXISTS', 409)),
      ),
    });
    const a = await mount(AdminCataloguePage, {
      admin: dup,
      dialog: { version: 'x', provenance: 'y', document: {} },
    });
    await a.click('New draft');
    expect(a.el.textContent).toContain('Version already exists');
    TestBed.resetTestingModule();
    const empty = await mount(AdminCataloguePage, {
      admin: adminApi({ catalogues: vi.fn(() => of([])) }),
    });
    expect(empty.el.textContent).toContain('No catalogue versions');
    TestBed.resetTestingModule();
    const failing = await mount(AdminCataloguePage, {
      admin: adminApi({
        catalogues: vi.fn(() => throwError(() => appError('forbidden', 'PERMISSION_DENIED', 403))),
      }),
    });
    expect(failing.el.querySelector('bm-error-state')).not.toBeNull();
  });
});

describe('Admin architects', () => {
  it('shows the no-certification notice and the directory', async () => {
    const { el } = await mount(AdminArchitectsPage);
    expect(el.textContent).toContain('does not certify professional registration');
    expect(el.textContent).toContain('Demo Architect');
    expect(el.textContent).toContain('UNVERIFIED');
  });

  it('validates the account id before creating an entry', async () => {
    const admin = adminApi();
    const { el, settle } = await mount(AdminArchitectsPage, { admin });
    const inputs = el.querySelectorAll<HTMLInputElement>('form input');
    inputs[0]!.value = 'not-a-uuid';
    inputs[0]!.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(admin.createArchitect).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Account id is not in the expected format.');
    expect(el.textContent).toContain('Display name is required.');
  });

  it('creates an entry and explains USER_NOT_ARCHITECT when the role is missing', async () => {
    const admin = adminApi();
    const { el, settle } = await mount(AdminArchitectsPage, { admin });
    const fill = async () => {
      const inputs = el.querySelectorAll<HTMLInputElement>('form input');
      inputs[0]!.value = architect().userId;
      inputs[1]!.value = '  Anil Perera ';
      inputs[2]!.value = 'SLIA-1';
      inputs.forEach((i) => i.dispatchEvent(new Event('input')));
      await settle();
    };
    await fill();
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(admin.createArchitect).toHaveBeenCalledWith({
      userId: architect().userId,
      displayName: 'Anil Perera',
      registrationNumber: 'SLIA-1',
    });
    TestBed.resetTestingModule();
    const failing = adminApi({
      createArchitect: vi.fn(() =>
        throwError(() => appError('validation', 'USER_NOT_ARCHITECT', 422)),
      ),
    });
    const second = await mount(AdminArchitectsPage, { admin: failing });
    const inputs = second.el.querySelectorAll<HTMLInputElement>('form input');
    inputs[0]!.value = architect().userId;
    inputs[1]!.value = 'Someone';
    inputs.forEach((i) => i.dispatchEvent(new Event('input')));
    second.el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await second.settle();
    expect(second.el.textContent).toContain('Not an architect');
  });

  it('records verification with the row version and the reference', async () => {
    const admin = adminApi();
    const { click } = await mount(AdminArchitectsPage, {
      admin,
      dialog: { status: 'VERIFIED', reference: 'SLIA register entry 1234' },
    });
    await click('Verification');
    expect(admin.setArchitectVerification).toHaveBeenCalledWith(
      architect().recipientId,
      'VERIFIED',
      'SLIA register entry 1234',
      6,
    );
  });

  it('saves the listing with the row version, and explains an unverified architect cannot be listed', async () => {
    const admin = adminApi();
    const { click } = await mount(AdminArchitectsPage, {
      admin,
      dialog: { isListed: true, acceptingRequests: true },
    });
    await click('Listing');
    expect(admin.setArchitectListing).toHaveBeenCalledWith(architect().recipientId, true, true, 6);
    TestBed.resetTestingModule();
    const refusing = adminApi({
      setArchitectListing: vi.fn(() =>
        throwError(() => appError('validation', 'ARCHITECT_NOT_VERIFIED', 422)),
      ),
    });
    const second = await mount(AdminArchitectsPage, {
      admin: refusing,
      dialog: { isListed: true, acceptingRequests: true },
    });
    await second.click('Listing');
    expect(second.el.textContent).toContain('Only a verified architect can be listed');
  });

  it('on a stale profile version says it changed, offers Reload, and does not retry', async () => {
    const admin = adminApi({
      setArchitectVerification: vi.fn(() =>
        throwError(() => appError('conflict', 'STALE_PROFILE_VERSION', 409)),
      ),
    });
    const { el, click } = await mount(AdminArchitectsPage, {
      admin,
      dialog: { status: 'REJECTED' },
    });
    await click('Verification');
    expect(el.textContent).toContain('This changed since you opened it');
    await click('Reload');
    expect(admin.setArchitectVerification).toHaveBeenCalledTimes(1);
    expect(admin.architects).toHaveBeenCalledTimes(2);
  });

  it('shows empty and error states', async () => {
    const empty = await mount(AdminArchitectsPage, {
      admin: adminApi({ architects: vi.fn(() => of([])) }),
    });
    expect(empty.el.textContent).toContain('No architects yet');
    TestBed.resetTestingModule();
    const failing = await mount(AdminArchitectsPage, {
      admin: adminApi({
        architects: vi.fn(() => throwError(() => appError('server', undefined, 500))),
      }),
    });
    expect(failing.el.querySelector('bm-error-state')).not.toBeNull();
  });
});

describe('Regulations review', () => {
  const BANNER = 'Unreviewed drafts only: nothing here is an approved regulation';

  it('shows the synthetic-data banner on every regulation screen', async () => {
    const pages: [Type<unknown>, Record<string, unknown>][] = [
      [AdminRegulationsPage, {}],
      [AdminRegulationJobPage, { jobId: extractionJob().id }],
      [AdminRegulationCandidatesPage, {}],
      [AdminRegulationCandidatePage, { candidateId: ruleCandidate().id }],
    ];
    for (const [cmp, inputs] of pages) {
      TestBed.resetTestingModule();
      const { el } = await mount(cmp, { inputs });
      expect(el.textContent, cmp.name).toContain(BANNER);
    }
  });

  it('lists documents and jobs, and starts an extraction only after confirming', async () => {
    const reg = regApi();
    const confirm = confirmFake();
    const { el, click, f } = await mount(AdminRegulationsPage, { reg, confirm });
    expect(el.textContent).toContain('Synthetic planning rules');
    expect(el.textContent).toContain('Synthetic');
    const router = TestBed.inject(Router);
    const nav = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    await click(/Start extraction/);
    expect(confirm.confirm).toHaveBeenCalled();
    expect(reg.startExtraction).toHaveBeenCalledWith('doc-synthetic-1');
    expect(nav).toHaveBeenCalledWith(['/admin/regulations/extractions', extractionJob().id]);
    void f;
  });

  it('does not start when declined, and shows the service-unavailable wording', async () => {
    const reg = regApi();
    const declined = await mount(AdminRegulationsPage, { reg, confirm: confirmFake(false) });
    await declined.click(/Start extraction/);
    expect(reg.startExtraction).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const down = regApi({
      startExtraction: vi.fn(() =>
        throwError(() => appError('server', 'REGULATION_PROVIDER_UNAVAILABLE', 503)),
      ),
    });
    const failing = await mount(AdminRegulationsPage, { reg: down });
    await failing.click(/Start extraction/);
    expect(failing.el.textContent).toContain('Regulation service unavailable');
  });

  it('shows empty documents and jobs, and an error state for the documents list', async () => {
    const reg = regApi({
      documents: vi.fn(() => of({ synthetic: true, documents: [] })),
      extractions: vi.fn(() => of([])),
    });
    const { el } = await mount(AdminRegulationsPage, { reg });
    expect(el.textContent).toContain('No source documents');
    expect(el.textContent).toContain('No extraction jobs yet');
    TestBed.resetTestingModule();
    const broken = regApi({
      documents: vi.fn(() =>
        throwError(() => appError('server', 'REGULATION_PROVIDER_UNAVAILABLE', 503)),
      ),
    });
    const failing = await mount(AdminRegulationsPage, { reg: broken });
    expect(failing.el.querySelector('bm-error-state')).not.toBeNull();
  });

  it('shows the review package summary and candidates with their source page, and retries', async () => {
    const reg = regApi();
    const { el, click } = await mount(AdminRegulationJobPage, {
      reg,
      inputs: { jobId: extractionJob().id },
    });
    expect(reg.reviewPackage).toHaveBeenCalledWith(extractionJob().id);
    expect(el.textContent).toContain(
      'Extracted candidate export requires qualified legal verification',
    );
    expect(el.textContent).toContain('rule.front-setback');
    expect(el.textContent).toContain('source page 4');
    const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await click('Retry extraction');
    expect(reg.retryExtraction).toHaveBeenCalledWith(extractionJob().id);
    expect(nav).toHaveBeenCalledWith(['/admin/regulations/extractions', 'new-job']);
  });

  it('filters candidates by status and pages with Previous and Next', async () => {
    const reg = regApi();
    const { el, f, settle, click } = await mount(AdminRegulationCandidatesPage, { reg });
    expect(el.textContent).toContain('page 4');
    const select = el.querySelector<HTMLSelectElement>('#candidate-status')!;
    select.value = 'EXPERT_VERIFIED';
    select.dispatchEvent(new Event('change'));
    f.detectChanges();
    await settle();
    expect(reg.candidates).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'EXPERT_VERIFIED', page: 1 }),
    );
    const full = regApi({
      candidates: vi.fn(() =>
        of(Array.from({ length: 25 }, (_, i) => ruleCandidate({ id: `c-${i}`, ruleKey: `r${i}` }))),
      ),
    });
    TestBed.resetTestingModule();
    const paged = await mount(AdminRegulationCandidatesPage, { reg: full });
    await paged.click('Next');
    expect(full.candidates).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
    void click;
  });

  it('shows the source document, page, clause and original text for a candidate', async () => {
    const { el } = await mount(AdminRegulationCandidatePage, {
      inputs: { candidateId: ruleCandidate().id },
    });
    expect(el.textContent).toContain('Synthetic planning rules');
    expect(el.textContent).toContain('page 4');
    expect(el.textContent).toContain('clause 4.2');
    expect(el.textContent).toContain('The front setback shall be not less than 3.0 m.');
    expect(el.textContent).toContain('Legally verified');
  });

  it('verifies with the row version and a review reference, and says it is not published', async () => {
    const reg = regApi();
    const { click } = await mount(AdminRegulationCandidatePage, {
      reg,
      inputs: { candidateId: ruleCandidate().id },
      dialog: { reviewReference: 'Legal review LR-7', note: 'Checked page 4' },
    });
    await click('Verify');
    expect(reg.verify).toHaveBeenCalledWith(
      ruleCandidate().id,
      9,
      'Legal review LR-7',
      'Checked page 4',
    );
    expect(TestBed.inject(ToastService).toasts().at(-1)?.title).toContain('not published');
  });

  it('rejects only with a confirmed reason', async () => {
    const reg = regApi();
    const confirm = confirmFake(true, 'Contradicts the source');
    const a = await mount(AdminRegulationCandidatePage, {
      reg,
      confirm,
      inputs: { candidateId: ruleCandidate().id },
    });
    await a.click('Reject');
    expect(reg.reject).toHaveBeenCalledWith(ruleCandidate().id, 9, 'Contradicts the source');
    TestBed.resetTestingModule();
    const declined = regApi();
    const b = await mount(AdminRegulationCandidatePage, {
      reg: declined,
      confirm: confirmFake(false),
      inputs: { candidateId: ruleCandidate().id },
    });
    await b.click('Reject');
    expect(declined.reject).not.toHaveBeenCalled();
  });

  it('warns about an unresolved jurisdiction and conflicts, and explains the server refusals', async () => {
    const blocked = regApi({
      candidate: vi.fn(() =>
        of(
          ruleCandidate({
            jurisdictionId: null,
            jurisdictionStatus: 'UNRESOLVED',
            conflictIdsJson: '["other-rule"]',
          }),
        ),
      ),
      verify: vi.fn(() =>
        throwError(() => appError('validation', 'REGULATION_JURISDICTION_UNRESOLVED', 422)),
      ),
    });
    const { el, click } = await mount(AdminRegulationCandidatePage, {
      reg: blocked,
      inputs: { candidateId: ruleCandidate().id },
      dialog: { reviewReference: 'LR-1' },
    });
    expect(el.textContent).toContain('conflicts with other extracted rules');
    expect(el.textContent).toContain('does not support a jurisdiction');
    await click('Verify');
    expect(el.textContent).toContain('Jurisdiction is not resolved');
  });

  it('offers Propose publication only for an expert-verified candidate, and points to a second admin', async () => {
    const pending = await mount(AdminRegulationCandidatePage, {
      inputs: { candidateId: ruleCandidate().id },
    });
    expect(pending.el.textContent).not.toContain('Propose publication');
    TestBed.resetTestingModule();
    const reg = regApi({
      candidate: vi.fn(() => of(ruleCandidate({ reviewStatus: 'EXPERT_VERIFIED' }))),
    });
    const verified = await mount(AdminRegulationCandidatePage, {
      reg,
      inputs: { candidateId: ruleCandidate().id },
      dialog: { constraintKey: 'front.setback', ruleSetVersion: 'demo-1', note: 'Ready' },
    });
    await verified.click('Propose publication');
    expect(reg.proposePublication).toHaveBeenCalledWith(
      ruleCandidate().id,
      'front.setback',
      'demo-1',
      'Ready',
    );
    expect(verified.el.textContent).toContain('Another admin approves it');
    expect(verified.el.textContent).toContain('proposal-123');
  });

  it('on a stale candidate says it changed and offers Reload', async () => {
    const reg = regApi({
      reject: vi.fn(() => throwError(() => appError('conflict', 'ROW_VERSION_CONFLICT', 409))),
    });
    const { el, click } = await mount(AdminRegulationCandidatePage, {
      reg,
      inputs: { candidateId: ruleCandidate().id },
    });
    await click('Reject');
    expect(el.textContent).toContain('This changed since you opened it');
    await click('Reload');
    expect(reg.candidate).toHaveBeenCalledTimes(2);
  });

  it('shows not-found as an error state', async () => {
    const reg = regApi({
      candidate: vi.fn(() => throwError(() => appError('not-found', 'NOT_FOUND', 404))),
    });
    const { el } = await mount(AdminRegulationCandidatePage, {
      reg,
      inputs: { candidateId: 'missing' },
    });
    expect(el.querySelector('bm-error-state')).not.toBeNull();
  });
});

describe('Entitlement grant', () => {
  const open = (admin: Fake<AdminApi>) =>
    mount(EntitlementGrant, { admin, inputs: { userId: account().userId } });
  const choose = async (el: HTMLElement, settle: () => Promise<void>, value: string) => {
    const select = el.querySelector<HTMLSelectElement>('select')!;
    select.value = value;
    select.dispatchEvent(new Event('change'));
    await settle();
  };

  it('lists the plans from the server and requires a plan', async () => {
    const admin = adminApi();
    const { el, settle } = await open(admin);
    expect(admin.plans).toHaveBeenCalled();
    expect([...el.querySelectorAll('option')].map((o) => o.textContent?.trim())).toContain(
      'Pro Monthly Unlimited (PRO_MONTHLY)',
    );
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(admin.grantEntitlement).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Plan is required.');
  });

  it('grants with only the fields that were set, then shows the result', async () => {
    const admin = adminApi();
    const { el, settle } = await open(admin);
    await choose(el, settle, 'PRO_MONTHLY');
    const days = el.querySelector<HTMLInputElement>('input[formcontrolname=durationDays]')!;
    days.value = '60';
    days.dispatchEvent(new Event('input'));
    await settle();
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(admin.grantEntitlement).toHaveBeenCalledWith(account().userId, {
      planCode: 'PRO_MONTHLY',
      durationDays: 60,
    });
    expect(el.textContent).toContain('Granted PRO_MONTHLY');
    expect(el.textContent).toContain('unlimited downloads');
  });

  it('rejects an out-of-range duration before calling the API', async () => {
    const admin = adminApi();
    const { el, settle } = await open(admin);
    await choose(el, settle, 'FREE');
    const days = el.querySelector<HTMLInputElement>('input[formcontrolname=durationDays]')!;
    days.value = '9999';
    days.dispatchEvent(new Event('input'));
    await settle();
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(admin.grantEntitlement).not.toHaveBeenCalled();
    expect(el.textContent).toContain('must be 3650 or less');
  });

  it('shows the server wording when the grant is refused', async () => {
    const admin = adminApi({
      grantEntitlement: vi.fn(() => throwError(() => appError('not-found', 'USER_NOT_FOUND', 404))),
    });
    const { el, settle } = await open(admin);
    await choose(el, settle, 'FREE');
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(el.textContent).toContain('User not found');
  });
});
