import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Observable, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { CustomerApi } from '../customer-api';
import { SurveyBoundaryEditor } from './survey-boundary-editor';

/** Invented plan values only. */
const EXTRACTION = {
  surveyId: 's1',
  processingStatus: 'Completed',
  failureCode: null,
  notice: 'Survey values were read from your document.',
  extraction: {
    extractionId: 'e1',
    outcome: 'NEEDS_REVIEW',
    method: 'PDF text',
    createdAtUtc: '2026-12-06T00:00:00Z',
    evidence: {
      extraction_id: 'e1',
      file_id: 'f1',
      status: 'NEEDS_REVIEW',
      completed_at_utc: null,
      measurements: [],
      lot_reference: null,
      reported_area: null,
      diagnostics: [],
      fields: [],
      not_detected: [],
      coverage: 'PARTIAL',
      pages: [{ page_number: 1, width: 600, height: 400, text_source: 'PDF_TEXT' }],
      drawing: {
        analysed: true,
        page_number: 1,
        dimensions: [
          {
            value: 20,
            original_text: '20,00',
            unit: null,
            unit_status: 'NOT_STATED',
            status: 'CANDIDATE',
            method: 'VECTOR_OCR',
            warnings: [],
          },
        ],
        scale: { stated: '1:500', implied_if_metres: null, status: 'INCONSISTENT', warning: null },
        outline: {
          status: 'UNAVAILABLE',
          reference: 'DOCUMENT_RELATIVE',
          points: [],
          edges: [],
          open_segments: [],
          reason: null,
          warnings: [],
        },
        north: {
          status: 'UNAVAILABLE',
          reference: 'DOCUMENT_RELATIVE',
          angle_deg: null,
          region: null,
        },
      },
    },
  },
};

const RECT_DRAFT = {
  schema: 1,
  page: 1,
  closed: true,
  points: [
    { x: 100, y: 100, origin: 'CUSTOMER' },
    { x: 300, y: 100, origin: 'CUSTOMER' },
    { x: 300, y: 200, origin: 'CUSTOMER' },
    { x: 100, y: 200, origin: 'CUSTOMER' },
  ],
  references: [],
  dimensions: [],
  frontage: [],
  north: { status: 'UNKNOWN', pageAngleDeg: null },
  note: '',
};

interface Hooks {
  draft?: { extractionId: string; content: Record<string, unknown> } | null;
  land?: unknown;
  /** A closed outline in page-relative (0..1) coordinates, as the drawing analysis reports it. */
  outline?: number[][];
  /** Shapes the analysis offers without choosing one. */
  candidates?: number[][][];
  pin?: { localityName: string; latitude: number; longitude: number; version: number } | null;
}

function withOutline(points: number[][]) {
  const d = EXTRACTION.extraction.evidence.drawing;
  return {
    ...EXTRACTION,
    extraction: {
      ...EXTRACTION.extraction,
      evidence: {
        ...EXTRACTION.extraction.evidence,
        drawing: {
          ...d,
          outline: { ...d.outline, status: 'DRAFT_CLOSED', points, edges: [], warnings: [] },
        },
      },
    },
  };
}

function withCandidates(shapes: number[][][]) {
  const d = EXTRACTION.extraction.evidence.drawing;
  const outline = {
    ...d.outline,
    reason: 'No shape could be confirmed as your land.',
    candidates: shapes.map((points, i) => ({ points, matches_extent: i === 0 })),
  };
  const evidence = { ...EXTRACTION.extraction.evidence, drawing: { ...d, outline } };
  return { ...EXTRACTION, extraction: { ...EXTRACTION.extraction, evidence } };
}

function render(hooks: Hooks = {}) {
  const save = vi.fn(() => of({ version: 3, draft: null }));
  interface Verdict {
    areaM2: number | null;
    code: string;
    edgeCount: number | null;
    persisted: boolean;
    valid: boolean;
  }
  const validate = vi.fn((): Observable<Verdict> =>
    of({ areaM2: 200, code: 'OK', edgeCount: 4, persisted: false, valid: true }),
  );
  const replace = vi.fn((...args: unknown[]) => of({ landRevisionId: args.length ? 'L2' : 'L2' }));
  const setRole = vi.fn((...args: unknown[]) => of(args.length ? [] : []));
  TestBed.configureTestingModule({
    imports: [SurveyBoundaryEditor],
    providers: [
      provideRouter([]),
      {
        provide: CustomerApi,
        useValue: {
          getSurveyExtraction: () =>
            of(
              hooks.candidates
                ? withCandidates(hooks.candidates)
                : hooks.outline
                  ? withOutline(hooks.outline)
                  : EXTRACTION,
            ),
          listSurveyFieldReviews: () => of({ reviews: [] }),
          getSurveyBoundaryDraft: () =>
            of({
              version: hooks.draft ? 2 : 0,
              draft: hooks.draft ? { ...hooks.draft, updatedAtUtc: '2026-12-06T00:00:00Z' } : null,
            }),
          getLand: () => of(hooks.land ?? null),
          getProjectLocation: () => of({ pin: hooks.pin ?? null }),
          getSurveyPageImage: () => of(new Blob(['<svg/>'], { type: 'image/svg+xml' })),
          getSurveyFile: () => of(new Blob(['x'], { type: 'application/pdf' })),
          saveSurveyBoundaryDraft: save,
          validateLand: validate,
          replaceLand: replace,
          setLandEdgeRole: setRole,
          // The server's edges follow the ring that was saved.
          getLandEdges: () => {
            const ring = (replace.mock.calls[0]?.[1] ?? []) as { x: number; y: number }[];
            return of(
              ring.map((p, i) => ({
                edgeId: `E${i}`,
                start: [p.x, p.y],
                end: [ring[(i + 1) % ring.length]!.x, ring[(i + 1) % ring.length]!.y],
                lengthM: 1,
                gridBearingDeg: 0,
                parentEdgeId: null,
                role: 'UNASSIGNED',
              })),
            );
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(SurveyBoundaryEditor);
  fixture.componentRef.setInput('id', 'p1');
  fixture.componentRef.setInput('surveyId', 's1');
  fixture.detectChanges();
  const cmp = fixture.componentInstance as unknown as Record<string, (...a: unknown[]) => unknown>;
  const sig = <T>(name: string) =>
    (fixture.componentInstance as unknown as Record<string, { (): T; set(v: T): void }>)[name]!;
  return {
    fixture,
    cmp,
    sig,
    save,
    validate,
    replace,
    setRole,
    text: () => (fixture.nativeElement as HTMLElement).textContent ?? '',
  };
}

describe('SurveyBoundaryEditor', () => {
  const OUTLINE = [
    [0.3, 0.2],
    [0.24, 0.35],
    [0.47, 0.4],
    [0.54, 0.27],
  ];

  it('opens with the detected closed outline as an unconfirmed preview, with no scale, area or save', () => {
    const r = render({ outline: OUTLINE });
    expect(r.sig<unknown[]>('points')().length).toBe(4);
    expect(r.sig<{ closed: boolean }>('draft')().closed).toBe(true);
    expect(
      r
        .sig<{ origin: string }[]>('points')()
        .every((p) => p.origin === 'DETECTED'),
    ).toBe(true);
    expect(r.text()).toContain('unconfirmed preview');
    expect(r.sig<{ status: string }>('calibration')().status).toBe('NONE');
    expect(r.sig<unknown>('summary')()).toBeNull();
    expect(r.sig<boolean>('readyToReview')()).toBe(false);
    expect(r.sig<boolean>('dirty')()).toBe(false);
    expect(r.sig<string[]>('blockers')().join(' ')).toContain('Set the scale');
    expect(r.save).not.toHaveBeenCalled();
  });

  it('stops calling it a preview once the customer edits the boundary', () => {
    const r = render({ outline: OUTLINE });
    expect(r.sig<boolean>('previewedOutline')()).toBe(true);
    r.cmp['clearAll']!();
    expect(r.sig<boolean>('previewedOutline')()).toBe(false);
  });

  it('keeps a saved draft instead of the detected outline', () => {
    const r = render({ outline: OUTLINE, draft: { extractionId: 'e1', content: RECT_DRAFT } });
    expect(r.sig<{ x: number }[]>('points')()[0]!.x).toBe(100);
    expect(r.sig<boolean>('previewedOutline')()).toBe(false);
  });

  describe('progressive disclosure', () => {
    const el = (r: ReturnType<typeof render>) => r.fixture.nativeElement as HTMLElement;
    const sections = ['details', 'scale', 'dimensions', 'frontage', 'north'];

    it('collapses every advanced section by default and keeps the summary and the primary action visible', () => {
      const r = render({ outline: OUTLINE });
      for (const key of sections)
        expect(el(r).querySelector<HTMLDetailsElement>('#adv-' + key)?.open).toBe(false);
      const summary = el(r).querySelector('[data-testid="summary"]') as HTMLElement;
      expect(summary.textContent).toContain('Reported area');
      expect(summary.textContent).toContain('Calculated area');
      expect(summary.textContent).toContain('Closed · 4 corners');
      const primary = [...summary.querySelectorAll('button')].find((b) =>
        b.textContent?.includes('Review'),
      );
      expect(primary).toBeTruthy();
      expect(primary?.hasAttribute('disabled')).toBe(true);
    });

    it('shows a blocking scale prerequisite in the default view, outside any collapsed section', () => {
      const r = render({ outline: OUTLINE });
      const item = el(r).querySelector('[data-testid="attention-scale-none"]') as HTMLElement;
      expect(item).toBeTruthy();
      expect(item.closest('details')).toBeNull();
      expect(item.textContent).toContain('Resolve issue');
    });

    it('Resolve issue opens and focuses the scale section, and the customer can collapse it again', async () => {
      const r = render({ outline: OUTLINE });
      document.body.appendChild(el(r));
      const button = el(r).querySelector(
        '[data-testid="attention-scale-none"] button',
      ) as HTMLButtonElement;
      button.click();
      r.fixture.detectChanges();
      TestBed.inject(ApplicationRef).tick();
      await r.fixture.whenStable();
      const scale = el(r).querySelector<HTMLDetailsElement>('#adv-scale')!;
      expect(scale.open).toBe(true);
      expect(el(r).querySelector<HTMLDetailsElement>('#adv-north')!.open).toBe(false);
      expect(document.activeElement).toBe(scale.querySelector('summary'));
      scale.open = false;
      scale.dispatchEvent(new Event('toggle'));
      r.fixture.detectChanges();
      expect(r.sig<Set<string>>('openSections')().has('scale')).toBe(false);
    });

    it('warns about a scale discrepancy without adopting either area, and Resolve opens the scale section', () => {
      // Unconfirmed reported area 701.58 m^2 against the 1:500 stated scale on a shape that would give ~622 m^2.
      const r = render({ draft: { extractionId: 'e1', content: RECT_DRAFT } });
      r.sig<number | null>('reportedM2').set(701.58);
      r.fixture.detectChanges();
      const item = el(r).querySelector(
        '[data-testid="attention-scale-discrepancy"]',
      ) as HTMLElement | null;
      expect(item?.textContent).toContain('701.58');
      expect(item?.textContent).toContain('1:500');
      expect(item?.closest('details')).toBeNull();
      expect(r.sig<unknown>('summary')()).toBeNull();
      expect(r.sig<{ status: string }>('calibration')().status).toBe('NONE');
      (item!.querySelector('button') as HTMLButtonElement).click();
      expect(r.sig<Set<string>>('openSections')().has('scale')).toBe(true);
    });

    it('keeps a clean default view when the boundary is ready: no attention items', () => {
      const r = render({ draft: { extractionId: 'e1', content: RECT_DRAFT } });
      // A real distance the customer confirmed (200 units = 20 m) gives 200 m², matching the confirmed reported area.
      r.sig<number | null>('reportedM2').set(200);
      r.sig<unknown[]>('pending').set([
        { x: 100, y: 100 },
        { x: 300, y: 100 },
      ]);
      r.sig<number | null>('pickDistance').set(20);
      r.sig<string>('pickUnit').set('m');
      r.cmp['addReference']!();
      r.fixture.detectChanges();
      expect(r.sig<boolean>('readyToReview')()).toBe(true);
      expect(r.sig<unknown[]>('attention')()).toEqual([]);
      expect(el(r).querySelector('[data-testid="attention"]')).toBeNull();
    });

    it('Review & continue brings the review into view and focuses it, and explains what is still needed', async () => {
      const r = render({ draft: { extractionId: 'e1', content: RECT_DRAFT } });
      document.body.appendChild(el(r));
      r.sig<number | null>('reportedM2').set(701.58);
      r.cmp['useSuggestedScale']!();
      r.fixture.detectChanges();
      const open = [...el(r).querySelectorAll('.summary button')].find((b) =>
        b.textContent?.includes('Review'),
      ) as HTMLButtonElement;
      expect(open.disabled).toBe(false);
      const scroll = vi.fn();
      HTMLElement.prototype.scrollIntoView = scroll;
      open.click();
      r.fixture.detectChanges();
      TestBed.inject(ApplicationRef).tick();
      await r.fixture.whenStable();
      const panel = el(r).querySelector('#boundary-review') as HTMLElement;
      expect(panel).toBeTruthy();
      expect(document.activeElement).toBe(panel);
      expect(scroll).toHaveBeenCalled();
      const hints = el(r).querySelector('[data-testid="review-hints"]')?.textContent ?? '';
      expect(hints).toContain('checked this boundary against your survey');
      expect(hints).toContain('estimated');
      const go = [...panel.querySelectorAll('button')].find((b) =>
        b.textContent?.includes('Use this boundary and continue'),
      ) as HTMLButtonElement;
      expect(go.disabled).toBe(true);
    });

    it('shows a rejected boundary inside the review, where the customer is looking', () => {
      const r = render({ draft: { extractionId: 'e1', content: RECT_DRAFT } });
      r.sig<number | null>('reportedM2').set(200);
      r.sig<unknown[]>('pending').set([
        { x: 100, y: 100 },
        { x: 300, y: 100 },
      ]);
      r.sig<number | null>('pickDistance').set(20);
      r.sig<string>('pickUnit').set('m');
      r.cmp['addReference']!();
      r.validate.mockReturnValue(
        of({
          areaM2: null,
          code: 'SELF_INTERSECTION',
          edgeCount: null,
          persisted: false,
          valid: false,
        }),
      );
      r.cmp['openReview']!();
      r.sig<boolean>('confirmed').set(true);
      r.cmp['submit']!();
      r.fixture.detectChanges();
      expect(
        el(r).querySelector('#boundary-review [data-testid="review-problem"]')?.textContent,
      ).toContain('was not accepted');
      expect(r.replace).not.toHaveBeenCalled();
    });

    it('offers the suggested scale in the main panel, with the areas and their difference', () => {
      const r = render({ draft: { extractionId: 'e1', content: RECT_DRAFT } });
      const card = el(r).querySelector('[data-testid="main-scale"]')!;
      expect(card.closest('details')).toBeNull();
      for (const part of ['reported', 'estimated', 'difference'])
        expect(card.querySelector(`[data-testid="main-scale-${part}"]`)).toBeTruthy();
      expect(card.textContent).toContain('Preliminary planning only');
      const use = card.querySelector('[data-testid="use-suggested-scale"]') as HTMLButtonElement;
      use.click();
      r.fixture.detectChanges();
      expect(card.querySelector('[data-testid="remove-estimated-scale"]')).toBeTruthy();
      expect(el(r).querySelectorAll('[data-testid="use-suggested-scale"]')).toHaveLength(0);
    });

    it('keeps every advanced control available inside its section', () => {
      const r = render({ draft: { extractionId: 'e1', content: RECT_DRAFT } });
      expect(el(r).querySelector('#adv-scale .scale-suggestion')).toBeTruthy();
      expect(el(r).querySelector('#adv-dimensions select')).toBeTruthy();
      expect(el(r).querySelector('#adv-frontage select')).toBeTruthy();
      expect(el(r).querySelector('#adv-north select[name="north"]')).toBeTruthy();
    });
  });

  const EMPTY_DRAFT = { ...RECT_DRAFT, closed: false, points: [] };

  it('does not let an untouched empty saved draft hide the detected outline', () => {
    const r = render({ outline: OUTLINE, draft: { extractionId: 'e1', content: EMPTY_DRAFT } });
    expect(r.sig<unknown[]>('points')().length).toBe(4);
    expect(r.sig<{ closed: boolean }>('draft')().closed).toBe(true);
    expect(r.sig<boolean>('previewedOutline')()).toBe(true);
    expect(r.text()).toContain('unconfirmed preview');
    expect(r.sig<boolean>('readyToReview')()).toBe(false);
  });

  it('keeps an empty saved draft that carries the customer’s note or decisions', () => {
    const r = render({
      outline: OUTLINE,
      draft: { extractionId: 'e1', content: { ...EMPTY_DRAFT, note: 'I will trace this myself' } },
    });
    expect(r.sig<unknown[]>('points')().length).toBe(0);
    expect(r.sig<boolean>('previewedOutline')()).toBe(false);
  });

  it('invents no corners when no closed outline was detected', () => {
    const r = render();
    expect(r.sig<unknown[]>('points')().length).toBe(0);
    expect(r.sig<boolean>('previewedOutline')()).toBe(false);
  });

  it('offers ambiguous shapes without choosing one, and uses only the shape the customer picks', () => {
    const r = render({ candidates: [OUTLINE, OUTLINE.map(([x, y]) => [x! + 0.3, y!])] });
    expect(r.sig<unknown[]>('points')().length).toBe(0);
    expect(r.text()).toContain('No shape could be confirmed as your land.');
    const buttons = [
      ...(r.fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
        '[data-testid="outline-candidates"] button',
      ),
    ];
    expect(buttons.map((b) => b.textContent?.trim())).toEqual([
      'Use shape 1 (size matches the reported area)',
      'Use shape 2',
    ]);
    buttons[1]!.click();
    r.fixture.detectChanges();
    expect(r.sig<unknown[]>('points')().length).toBe(4);
    expect(r.sig<{ closed: boolean }>('draft')().closed).toBe(true);
    expect(r.save).not.toHaveBeenCalled();
  });

  it('starts empty: no rectangle is invented and no area is calculated', () => {
    const { text } = render();
    expect(text()).toContain('Create boundary from survey');
    expect(text()).toContain('No closed boundary could be detected on this page');
    expect(text()).toContain('Not started');
    expect(text()).toContain('Not available yet');
    expect(text()).toContain('1:500');
    expect(text()).toContain('Not set');
  });

  it('shows no metric result for a drawn boundary until a distance and its unit are confirmed', () => {
    const { fixture, text, sig } = render({ draft: { extractionId: 'e1', content: RECT_DRAFT } });
    expect(sig<unknown>('draft')()).toMatchObject({ closed: true });
    expect(text()).toContain('Available once the scale is set');
    expect(text()).toContain('The scale is not set');
    const review = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find(
      (b) => b.textContent?.includes('Review'),
    );
    expect(review?.hasAttribute('disabled')).toBe(true);
  });

  it('calculates metres from a customer-confirmed reference and does not adjust the area to a reported value', () => {
    const { fixture, cmp, sig, text } = render({
      draft: { extractionId: 'e1', content: RECT_DRAFT },
    });
    sig<unknown[]>('pending').set([
      { x: 100, y: 100 },
      { x: 300, y: 100 },
    ]);
    sig<number | null>('pickDistance').set(20);
    sig<string>('pickUnit').set('m');
    cmp['addReference']!();
    fixture.detectChanges();
    expect(text()).toContain('200.00 m²');
    expect(text()).toContain('One reference');
  });

  it('refuses a unit-less dimension: nothing is assumed until the customer chooses a unit', () => {
    const { fixture, text, sig } = render({ draft: { extractionId: 'e1', content: RECT_DRAFT } });
    fixture.detectChanges();
    expect(text()).toContain('20,00');
    expect(text()).toContain('nothing is assumed');
    const draft = sig<{ dimensions: unknown[] }>('draft')();
    expect(draft.dimensions).toEqual([]);
  });

  it('ignores a draft saved for an earlier reading of the survey', () => {
    const { text, sig } = render({ draft: { extractionId: 'older', content: RECT_DRAFT } });
    expect(text()).toContain('earlier reading');
    expect(sig<{ points: unknown[] }>('draft')().points).toHaveLength(0);
  });

  it('saves the draft with the version it was loaded at', () => {
    const { fixture, cmp, sig, save } = render({
      draft: { extractionId: 'e1', content: RECT_DRAFT },
    });
    sig<boolean>('dirty').set(true);
    cmp['saveDraft']!();
    fixture.detectChanges();
    expect(save).toHaveBeenCalledWith(
      'p1',
      's1',
      expect.objectContaining({ extractionId: 'e1', expectedVersion: 2 }),
    );
  });

  it('sends the boundary to land only after review, confirmation and server validation', () => {
    const { fixture, cmp, sig, validate, replace } = render({
      draft: { extractionId: 'e1', content: RECT_DRAFT },
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    sig<unknown[]>('pending').set([
      { x: 100, y: 100 },
      { x: 300, y: 100 },
    ]);
    sig<number | null>('pickDistance').set(20);
    sig<string>('pickUnit').set('m');
    cmp['addReference']!();
    cmp['openReview']!();
    cmp['submit']!();
    expect(validate).not.toHaveBeenCalled();
    sig<boolean>('confirmed').set(true);
    cmp['submit']!();
    fixture.detectChanges();
    expect(validate).toHaveBeenCalledOnce();
    const sent = validate.mock.calls[0] as unknown as [string, { x: number; y: number }[]];
    expect(sent[1]).toHaveLength(4);
    expect(replace).toHaveBeenCalledWith(
      'p1',
      expect.any(Array),
      null,
      expect.objectContaining({ surveyId: 's1' }),
    );
    const extras = (replace.mock.calls[0] as unknown as unknown[])[3] as Record<string, unknown>;
    expect(extras['reportedArea']).toBeUndefined();
    expect(navigate).toHaveBeenCalled();
  });

  function confirmAndSubmit(r: ReturnType<typeof render>) {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    r.sig<unknown[]>('pending').set([
      { x: 100, y: 100 },
      { x: 300, y: 100 },
    ]);
    r.sig<number | null>('pickDistance').set(20);
    r.sig<string>('pickUnit').set('m');
    r.cmp['addReference']!();
    r.cmp['openReview']!();
    r.sig<boolean>('confirmed').set(true);
    r.cmp['submit']!();
    r.fixture.detectChanges();
  }

  it('requires the customer to review a large reported-versus-calculated area difference', () => {
    const r = render({ draft: { extractionId: 'e1', content: RECT_DRAFT } });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    r.sig<unknown[]>('pending').set([
      { x: 100, y: 100 },
      { x: 300, y: 100 },
    ]);
    r.sig<number | null>('pickDistance').set(20);
    r.sig<string>('pickUnit').set('m');
    r.cmp['addReference']!();
    r.sig<number | null>('reportedM2').set(1000);
    r.cmp['openReview']!();
    r.sig<boolean>('confirmed').set(true);
    r.cmp['submit']!();
    expect(r.validate).not.toHaveBeenCalled();
    r.sig<boolean>('areaDifferenceReviewed').set(true);
    r.cmp['submit']!();
    expect(r.validate).toHaveBeenCalledOnce();
  });

  it('offers a suggested scale, labelled estimated, that unblocks review only once acknowledged', () => {
    const r = render({ draft: { extractionId: 'e1', content: RECT_DRAFT } });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    r.sig<number | null>('reportedM2').set(701.58);
    r.fixture.detectChanges();
    expect(r.sig<boolean>('readyToReview')()).toBe(false);
    expect(r.sig<string[]>('blockers')().join(' ')).toContain('use the suggested scale');
    r.cmp['useSuggestedScale']!();
    r.fixture.detectChanges();
    const el = r.fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Suggested scale (estimated)');
    expect(el.textContent).toContain('not independently verified');
    expect(r.sig<boolean>('readyToReview')()).toBe(true);
    expect(r.sig<{ status: string }>('calibration')().status).toBe('ESTIMATED');
    expect(r.sig<{ areaM2: number }>('summary')().areaM2).toBeCloseTo(701.58, 1);
    r.cmp['openReview']!();
    r.sig<boolean>('confirmed').set(true);
    r.cmp['submit']!();
    expect(r.validate).not.toHaveBeenCalled();
    r.sig<boolean>('estimateAcknowledged').set(true);
    r.cmp['submit']!();
    expect(r.validate).toHaveBeenCalledOnce();
  });

  it('lets a distance the customer confirms replace the estimated scale', () => {
    const r = render({ draft: { extractionId: 'e1', content: RECT_DRAFT } });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    r.sig<number | null>('reportedM2').set(701.58);
    r.cmp['useSuggestedScale']!();
    r.sig<unknown[]>('pending').set([
      { x: 100, y: 100 },
      { x: 300, y: 100 },
    ]);
    r.sig<number | null>('pickDistance').set(20);
    r.sig<string>('pickUnit').set('m');
    r.cmp['addReference']!();
    expect(r.sig<{ status: string }>('calibration')().status).toBe('SINGLE');
    r.cmp['openReview']!();
    r.sig<boolean>('confirmed').set(true);
    // The confirmed distance now disagrees with the reported area, so that review still applies.
    r.sig<boolean>('areaDifferenceReviewed').set(true);
    r.cmp['submit']!();
    expect(r.validate).toHaveBeenCalledOnce();
  });

  it('without a confirmed area, only the stated scale is offered, and as low confidence', () => {
    const r = render({ draft: { extractionId: 'e1', content: RECT_DRAFT } });
    const s = r.sig<{ method: string; confidence: string } | null>('scaleSuggestion')();
    expect(s?.method).toBe('STATED_SCALE');
    expect(s?.confidence).toBe('LOW');
  });

  it('keeps the location the customer saved when the first boundary is confirmed', () => {
    const r = render({
      draft: { extractionId: 'e1', content: RECT_DRAFT },
      pin: {
        localityName: 'Vannapannai, Jaffna',
        latitude: 9.6615,
        longitude: 80.0255,
        version: 1,
      },
    });
    confirmAndSubmit(r);
    const extras = (r.replace.mock.calls[0] as unknown as unknown[])[3] as {
      location?: Record<string, unknown>;
    };
    expect(extras.location).toMatchObject({
      localityName: 'Vannapannai, Jaffna',
      latitude: 9.6615,
      longitude: 80.0255,
      source: 'UserSelected',
    });
  });

  it('marks the side the customer chose as the road on the land, and nothing else', () => {
    const r = render({
      draft: {
        extractionId: 'e1',
        content: { ...RECT_DRAFT, frontage: [{ segment: 1, kind: 'MAIN_ROAD' }] },
      },
    });
    confirmAndSubmit(r);
    expect(r.setRole).toHaveBeenCalledTimes(1);
    const args = r.setRole.mock.calls[0] as unknown[];
    expect(args[0]).toBe('p1');
    expect(args[1]).toBe('E1');
    expect(args[2]).toBe('L2');
    expect(args[3]).toBe('ROAD_FRONTAGE');
  });

  it('keeps the confirmed corners on the survey, so the land page can match the plan to its sides', () => {
    const r = render({ draft: { extractionId: 'e1', content: RECT_DRAFT } });
    confirmAndSubmit(r);
    expect(r.save).toHaveBeenCalledWith(
      'p1',
      's1',
      expect.objectContaining({ extractionId: 'e1', expectedVersion: 2 }),
    );
    expect(r.save.mock.invocationCallOrder[0]!).toBeLessThan(
      r.replace.mock.invocationCallOrder[0]!,
    );
  });

  it('marks the very side the customer chose, whichever way round the corners were placed', () => {
    for (const segment of [0, 2]) {
      TestBed.resetTestingModule();
      const r = render({
        draft: {
          extractionId: 'e1',
          content: { ...RECT_DRAFT, frontage: [{ segment, kind: 'MAIN_ROAD' }] },
        },
      });
      confirmAndSubmit(r);
      const ring = (r.replace.mock.calls[0] as unknown as unknown[])[1] as {
        x: number;
        y: number;
      }[];
      const i = Number(String((r.setRole.mock.calls[0] as unknown[])[1]).slice(1));
      const y = [ring[i]!.y, ring[(i + 1) % ring.length]!.y];
      // Segment 0 is the top of the page (highest Y on the land), segment 2 the bottom.
      const wanted = segment === 0 ? Math.max(...ring.map((p) => p.y)) : 0;
      expect(y).toEqual([wanted, wanted]);
    }
  });

  it('marks no road when the customer chose none', () => {
    const r = render({ draft: { extractionId: 'e1', content: RECT_DRAFT } });
    confirmAndSubmit(r);
    expect(r.setRole).not.toHaveBeenCalled();
  });

  it('invents no location when the customer saved none', () => {
    const r = render({ draft: { extractionId: 'e1', content: RECT_DRAFT }, pin: null });
    confirmAndSubmit(r);
    const extras = (r.replace.mock.calls[0] as unknown as unknown[])[3] as Record<string, unknown>;
    expect(extras['location']).toBeUndefined();
  });

  it('does not save land when the server rejects the geometry', () => {
    const { cmp, sig, validate, replace, text, fixture } = render({
      draft: { extractionId: 'e1', content: RECT_DRAFT },
    });
    validate.mockReturnValueOnce(
      of({ areaM2: null, code: 'SELF_INTERSECTING', edgeCount: 4, persisted: false, valid: false }),
    );
    sig<unknown[]>('pending').set([
      { x: 100, y: 100 },
      { x: 300, y: 100 },
    ]);
    sig<number | null>('pickDistance').set(20);
    sig<string>('pickUnit').set('m');
    cmp['addReference']!();
    cmp['openReview']!();
    sig<boolean>('confirmed').set(true);
    cmp['submit']!();
    fixture.detectChanges();
    expect(replace).not.toHaveBeenCalled();
    expect(text()).toContain('SELF_INTERSECTING');
  });

  it('lets a scale point be picked by clicking an existing corner', () => {
    const { fixture, cmp, sig } = render({ draft: { extractionId: 'e1', content: RECT_DRAFT } });
    sig<string>('tool').set('calibrate');
    const press = {
      stopPropagation: () => undefined,
      target: { setPointerCapture: () => undefined },
      pointerId: 1,
    };
    cmp['onCornerDown']!(press, 0);
    cmp['onCornerDown']!(press, 1);
    fixture.detectChanges();
    expect(sig<{ x: number; y: number }[]>('pending')()).toEqual([
      { x: 100, y: 100 },
      { x: 300, y: 100 },
    ]);
  });

  it('nudges a focused corner with the arrow keys and undo puts it back', () => {
    const { fixture } = render({ draft: { extractionId: 'e1', content: RECT_DRAFT } });
    const root = fixture.nativeElement as HTMLElement;
    const first = () => root.querySelector('circle.corner') as SVGCircleElement;
    expect(first().getAttribute('cx')).toBe('100');
    first().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(first().getAttribute('cx')).toBe('101');
    const undo = [...root.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Undo',
    ) as HTMLButtonElement;
    expect(undo.disabled).toBe(false);
    undo.click();
    fixture.detectChanges();
    expect(first().getAttribute('cx')).toBe('100');
  });

  it('releases a dragged corner when the button is no longer down, so it cannot stay stuck to the pointer', () => {
    const { fixture, cmp, sig } = render({ draft: { extractionId: 'e1', content: RECT_DRAFT } });
    sig<string>('tool').set('select');
    // jsdom has no layout engine: the pointer position is taken as the document position, and snapping is off.
    (fixture.componentInstance as unknown as Record<string, unknown>)['toDoc'] = (e: {
      clientX: number;
      clientY: number;
    }) => ({
      x: e.clientX,
      y: e.clientY,
    });
    sig<boolean>('snapOn').set(false);
    cmp['onCornerDown']!(
      {
        stopPropagation: () => undefined,
        target: { setPointerCapture: () => undefined },
        pointerId: 1,
      },
      3,
    );
    cmp['onCanvasMove']!({ clientX: 120, clientY: 220, buttons: 1 });
    expect(sig<{ points: { x: number; y: number }[] }>('draft')().points[3]).toMatchObject({
      x: 120,
      y: 220,
    });
    cmp['onCanvasMove']!({ clientX: 10, clientY: 10, buttons: 0 });
    expect(sig<{ points: { x: number; y: number }[] }>('draft')().points[3]).toMatchObject({
      x: 120,
      y: 220,
    });
  });
});
