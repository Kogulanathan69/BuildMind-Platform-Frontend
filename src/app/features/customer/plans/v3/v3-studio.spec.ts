import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AppError } from '../../../../core/api/app-error';
import { CustomerApi } from '../../customer-api';
import { RevisionV3, V3Api } from './v3-api';
import { V3Studio, compareRevisions } from './v3-studio';

const directory = {
  provide: CustomerApi,
  useValue: {
    listArchitects: () =>
      of([
        {
          recipientId: '11111111-2222-3333-4444-555555555555',
          displayName: 'Asha Perera',
          verificationStatus: 'Verified',
        },
      ]),
  },
};

function revision(n: number, kitchen: number): RevisionV3 {
  return {
    revision: n,
    integrityHash: `sha256:${n}`,
    source: 'GENERATED',
    geometry: {
      schemaVersion: 'bm-geometry/3.1',
      planId: 'p',
      revision: n,
      integrityHash: `sha256:${n}`,
      levels: [],
      floors: [
        {
          level: 0,
          openings: [],
          spaces: [
            {
              id: 'k',
              code: 'A',
              name: 'Kitchen',
              type: 'kitchen',
              category: 'ROOM',
              polygon: [],
              polygonAreaM2: kitchen,
            },
            {
              id: 'h',
              code: 'B',
              name: 'Hallway',
              type: 'hallway',
              category: 'CIRCULATION',
              polygon: [],
              polygonAreaM2: 5,
            },
          ],
        },
      ],
      areas: { grossFloorAreaM2: 100 + kitchen, netUsableM2: 80 },
    },
  } as RevisionV3;
}

describe('V3Studio', () => {
  it('compares two revisions room by room', () => {
    const rows = compareRevisions(revision(1, 10), revision(2, 12));
    expect(rows.find((r) => r.name === 'Kitchen')).toEqual({ name: 'Kitchen', a: 10, b: 12 });
    expect(rows.at(-1)).toEqual({ name: 'Gross floor area', a: 110, b: 112 });
  });

  it('shows an honest unavailable state when V3 is not enabled in the build', async () => {
    const api = {
      revisions: () => throwError(() => new AppError({ kind: 'config', message: 'not available' })),
    };
    TestBed.configureTestingModule({ providers: [{ provide: V3Api, useValue: api }, directory] });
    const fixture = TestBed.createComponent(V3Studio);
    fixture.componentRef.setInput('projectId', 'p');
    fixture.componentRef.setInput('planId', 'pl');
    await fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No authoritative V3 revision');
  });

  it('reports a rejected edit without changing the revision', async () => {
    const api = {
      revisions: () =>
        of([{ revision: 1, integrityHash: 'sha256:1', source: 'GENERATED', createdAtUtc: '' }]),
      revision: () => of(revision(1, 10)),
      edit: () =>
        of({
          status: 'REJECTED',
          revision: null,
          rejections: [{ code: 'CORRIDOR_TOO_NARROW' }],
          warnings: [],
          changes: [],
        }),
    };
    TestBed.configureTestingModule({ providers: [{ provide: V3Api, useValue: api }, directory] });
    const fixture = TestBed.createComponent(V3Studio);
    fixture.componentRef.setInput('projectId', 'p');
    fixture.componentRef.setInput('planId', 'pl');
    await fixture.componentInstance.ngOnInit();
    const studio = fixture.componentInstance as unknown as {
      tab: { set(v: string): void };
      selectedSpace: { set(v: string): void };
      resize(s: string, d: number): Promise<void>;
      revisionNumber(): number;
      undoStack(): unknown[];
    };
    studio.tab.set('edit');
    studio.selectedSpace.set('k');
    await studio.resize('E', 1);
    fixture.detectChanges();
    expect(studio.revisionNumber()).toBe(1);
    expect(studio.undoStack().length).toBe(0);
    expect(fixture.nativeElement.textContent).toContain('Not saved');
    expect(fixture.nativeElement.textContent).toContain('CORRIDOR_TOO_NARROW');
  });

  function studioWith(api: Record<string, unknown>) {
    TestBed.configureTestingModule({ providers: [{ provide: V3Api, useValue: api }, directory] });
    const fixture = TestBed.createComponent(V3Studio);
    fixture.componentRef.setInput('projectId', 'p');
    fixture.componentRef.setInput('planId', 'pl');
    return fixture;
  }
  const base = {
    revisions: () =>
      of([{ revision: 1, integrityHash: 'sha256:1', source: 'GENERATED', createdAtUtc: '' }]),
    revision: () => of(revision(1, 10)),
  };
  interface Hooks {
    selectTab(t: string): void;
    loadEvidence(): Promise<void>;
    job: { set(v: unknown): void };
    architectId: { set(v: string): void };
    consent: { set(v: boolean): void };
    canSubmitReview(): boolean;
    submitReview(): Promise<void>;
  }

  it('shows per-rule evidence only when it is bound to the current revision and labels synthetic rules', async () => {
    const check = {
      category: 'SETBACK_FRONT',
      scope: 'building',
      outcome: 'PASS',
      measured: 3.4,
      limit: 3,
      operator: '>=',
      unit: 'm',
      basis: 'b',
      ruleId: 'SYN-SETBACK_FRONT',
      ruleVersion: 1,
      synthetic: true,
      sourceDocument: 'SYNTHETIC-FIXTURE',
      sourcePage: 1,
    };
    let hash = 'sha256:1';
    const fixture = studioWith({
      ...base,
      evidence: () =>
        of({
          overall: 'PASS',
          counts: { PASS: 1 },
          syntheticEvidence: true,
          notices: [],
          geometryIntegrityHash: hash,
          checks: [check],
        }),
    });
    await fixture.componentInstance.ngOnInit();
    const s = fixture.componentInstance as unknown as Hooks;
    s.selectTab('evidence');
    await s.loadEvidence();
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('SYN-SETBACK_FRONT v1');
    expect(text).toContain('SYNTHETIC test rules');
    expect(text).toContain('SYN-SETBACK_FRONT');
    hash = 'sha256:other';
    await s.loadEvidence();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('does not belong to this revision');
    expect(fixture.nativeElement.textContent).not.toContain('SYN-SETBACK_FRONT v1');
  });

  it('explains when no regulation context was recorded', async () => {
    const fixture = studioWith({
      ...base,
      evidence: () =>
        throwError(() => new AppError({ kind: 'conflict', status: 409, message: 'conflict' })),
    });
    await fixture.componentInstance.ngOnInit();
    (fixture.componentInstance as unknown as Hooks).selectTab('evidence');
    await (fixture.componentInstance as unknown as Hooks).loadEvidence();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No regulation context was recorded');
  });

  it('shares for architect review only with consent and a package for this exact revision', async () => {
    const submitted: unknown[] = [];
    const fixture = studioWith({
      ...base,
      projectReviews: () => of([]),
      submitReview: (_p: string, _pl: string, body: unknown) => {
        submitted.push(body);
        return of({});
      },
    });
    await fixture.componentInstance.ngOnInit();
    const s = fixture.componentInstance as unknown as Hooks;
    s.selectTab('review');
    await fixture.whenStable();
    fixture.detectChanges();
    const choices = fixture.nativeElement.querySelector('select[name="architect"]');
    expect(choices.textContent).toContain('Asha Perera');
    s.architectId.set('11111111-2222-3333-4444-555555555555');
    s.consent.set(true);
    s.job.set({ id: 'j1', revision: 2, state: 'SUCCEEDED' });
    expect(s.canSubmitReview()).toBe(false); // package belongs to another revision
    s.job.set({ id: 'j1', revision: 1, state: 'SUCCEEDED' });
    s.consent.set(false);
    expect(s.canSubmitReview()).toBe(false); // no consent
    s.consent.set(true);
    expect(s.canSubmitReview()).toBe(true);
    await s.submitReview();
    expect(submitted).toEqual([
      expect.objectContaining({
        revision: 1,
        artifactJobId: 'j1',
        architectId: '11111111-2222-3333-4444-555555555555',
        explicitConsent: true,
      }),
    ]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('not a professional approval');
  });
});
