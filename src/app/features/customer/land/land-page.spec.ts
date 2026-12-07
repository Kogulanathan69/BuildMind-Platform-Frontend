import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { TEST_ENV } from '../../../../testing/core-test-providers';
import { SessionStore } from '../../../core/auth/session.store';
import { BUILD_ENV } from '../../../core/config/build-env.token';
import { RuntimeConfigService } from '../../../core/config/runtime-config.service';
import { UNCONFIGURED_RUNTIME_CONFIG } from '../../../core/config/runtime-config.schema';
import { CustomerApi, LandGeometry, georeferenceOf, locationInputOf } from '../customer-api';
import { LandPage, rectangle, ringArea, ringPerimeter } from './land-page';
import { MAPBOX_LOADER } from './land-map';

const saved = (over: Partial<LandGeometry> = {}): LandGeometry =>
  ({
    landRevisionId: 'rev-2',
    projectId: 'p1',
    revisionNumber: 2,
    exterior: rectangle(20, 15),
    coordinateSystem: { type: 'localCartesian', unit: 'm', xDirection: 'right', yDirection: 'up' },
    areaM2: 300,
    edgeCount: 4,
    surveyId: null,
    location: {
      localityName: 'Maharagama',
      latitude: 6.848,
      longitude: 79.926,
      source: 'UserSelected',
      verificationStatus: 'NotVerified',
    },
    createdAtUtc: 'x',
    geometryDigest: 'd',
    provenance: 'CUSTOMER',
    ...over,
  }) as LandGeometry;

const lifecycle = (confirmed: boolean) => ({
  projectId: 'p1',
  stage: 'DRAFT',
  milestones: [{ code: 'LAND_CONFIRMED', required: true, satisfied: confirmed }],
  nextActions: [],
  stale: { staleGenerationJobs: 0, stalePlans: 0, staleReports: 0, supersededConfirmations: 0 },
});

type Page = Record<string, unknown> & {
  task: () => string;
  method: () => string | null;
  valid: () => boolean;
  confirmed: () => boolean;
};

async function mount(
  api: Partial<Record<keyof CustomerApi, unknown>>,
  token = '',
  map?: object,
  options: { survey?: string; user?: string } = {},
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: BUILD_ENV, useValue: { ...TEST_ENV, useMocks: true } },
      { provide: CustomerApi, useValue: { getLandEdges: () => of([]), ...api } },
      {
        provide: RuntimeConfigService,
        useValue: {
          config: signal({
            ...UNCONFIGURED_RUNTIME_CONFIG,
            map:
              map ??
              (token
                ? { provider: 'mapbox', publicToken: token }
                : UNCONFIGURED_RUNTIME_CONFIG.map),
          }).asReadonly(),
        },
      },
      { provide: MAPBOX_LOADER, useValue: () => new Promise(() => undefined) },
    ],
  });
  if (options.user) signIn(options.user);
  const f = TestBed.createComponent(LandPage);
  f.componentRef.setInput('id', 'p1');
  if (options.survey) f.componentRef.setInput('survey', options.survey);
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  const c = f.componentInstance as unknown as Page;
  const call = (name: string, ...args: unknown[]) =>
    (c[name] as (...a: unknown[]) => unknown).call(c, ...args);
  const text = () => (f.nativeElement as HTMLElement).textContent ?? '';
  return { f, c, call, text };
}

function signIn(id: string): void {
  TestBed.inject(SessionStore).set({
    id,
    email: `${id}@example.invalid`,
    displayName: id,
    roles: [],
    permissions: [],
  });
}

const pin = {
  latitude: 9.6685,
  longitude: 80.0212,
  localityName: 'Synthetic ward',
  version: 3,
  updatedAtUtc: 'x',
  source: 'UserSelected',
  verificationStatus: 'NotVerified',
};

describe('LandPage saved pin', () => {
  it('restores the saved pin of a project that has no boundary yet', async () => {
    const { c, call } = await mount({
      getLand: () => of(null),
      getProjectLocation: () => of({ pin }),
    });
    expect(c.task()).toBe('boundary');
    expect(call('currentPin')).toEqual({
      localityName: 'Synthetic ward',
      point: { lat: 9.6685, lng: 80.0212 },
    });
  });

  it('saves a new pin to the project at once, replacing only the version it saw', async () => {
    const saveProjectLocation = vi.fn(() => of({ pin: { ...pin, version: 4 } }));
    const { f, call, text } = await mount({
      getLand: () => of(null),
      getProjectLocation: () => of({ pin }),
      saveProjectLocation,
    });
    call('stageLocation', { localityName: 'Moved', point: { lat: 9.7, lng: 80.1 } });
    f.detectChanges();
    expect(saveProjectLocation).toHaveBeenCalledWith('p1', {
      expectedVersion: 3,
      latitude: 9.7,
      longitude: 80.1,
      localityName: 'Moved',
    });
    expect(text()).toContain('Location saved to your project');
  });

  it('keeps an unsaved pin across navigation for the same customer only', async () => {
    const api = {
      getLand: () => of(null),
      getProjectLocation: () => throwError(() => new AppError({ kind: 'not-found', message: 'x' })),
      saveProjectLocation: () =>
        throwError(() => new AppError({ kind: 'not-found', message: 'x' })),
    };
    const first = await mount(api, '', undefined, { user: 'u1' });
    first.call('stageLocation', { localityName: 'Kept', point: { lat: 7, lng: 80 } });
    first.f.detectChanges();
    expect(first.text()).toContain('kept for this visit');
    first.f.destroy();

    const again = TestBed.createComponent(LandPage);
    again.componentRef.setInput('id', 'p1');
    again.detectChanges();
    const read = () =>
      (again.componentInstance as unknown as { currentPin(): unknown }).currentPin();
    expect(read()).toEqual({ localityName: 'Kept', point: { lat: 7, lng: 80 } });
    again.destroy();

    signIn('u2');
    const other = TestBed.createComponent(LandPage);
    other.componentRef.setInput('id', 'p1');
    other.detectChanges();
    expect(
      (other.componentInstance as unknown as { currentPin(): unknown }).currentPin(),
    ).toBeNull();
  });
});

const surveyEvidence = {
  surveyId: 's9',
  processingStatus: 'Completed',
  failureCode: null,
  notice: 'x',
  extraction: {
    extractionId: 'e9',
    createdAtUtc: 'x',
    method: 'PDF_TEXT',
    outcome: 'COMPLETED',
    evidence: {
      extraction_id: 'e9',
      file_id: 's9',
      status: 'COMPLETED',
      measurements: [],
      lot_reference: null,
      reported_area: null,
      diagnostics: [],
      completed_at_utc: null,
      not_detected: ['survey_date'],
      fields: [
        {
          key: 'area_m2',
          value: '512.5',
          number: 512.5,
          unit: 'm2',
          original_text: 'Extent 512.5 Sq.m',
          page_number: 1,
          method: 'PDF_TEXT',
          classification: 'RELIABLE',
        },
        {
          key: 'village',
          value: 'Elsewhere village',
          original_text: 'Village: Elsewhere village',
          page_number: 1,
          method: 'PDF_TEXT',
          classification: 'RELIABLE',
        },
      ],
    },
  },
};

const confirmedReview = {
  reviews: [
    {
      reviewId: 'r1',
      extractionId: 'e9',
      surveyId: 's9',
      version: 1,
      reviewedBy: 'u',
      createdAtUtc: 'x',
      fields: [
        {
          key: 'area_m2',
          fieldIndex: 0,
          action: 'CONFIRM',
          extractedValue: '512.5',
          value: '512.5',
          number: 512.5,
          basis: 'EXTRACTED_VALUE_CONFIRMED',
        },
      ],
    },
  ],
};

describe('LandPage with a reviewed survey', () => {
  const api = (reviews: object, replaceLand: unknown) => ({
    getLand: () => of(null),
    getProjectLocation: () => of({ pin }),
    getSurveyExtraction: () => of(surveyEvidence),
    listSurveyFieldReviews: () => of(reviews),
    validateLand: () =>
      of({ valid: true, code: 'VALID', areaM2: 300, edgeCount: 4, persisted: false }),
    replaceLand,
  });
  const drawAndSave = (call: (name: string, ...args: unknown[]) => unknown) => {
    call('chooseMethod', 'dimensions');
    call('setRect', 'w', 20);
    call('setRect', 'l', 15);
    call('validateDraft');
    call('saveDraft');
  };

  it('carries the confirmed reported area and the survey link, keeping the customer pin', async () => {
    const replaceLand = vi.fn(() => of(saved()));
    const { f, call, text } = await mount(api(confirmedReview, replaceLand), '', undefined, {
      survey: 's9',
    });
    expect(text()).toContain('From your survey');
    expect(text()).toContain('512.5');
    expect(text()).toContain('Extracted');
    drawAndSave(call);
    expect(replaceLand).toHaveBeenCalledWith('p1', rectangle(20, 15), null, {
      surveyId: 's9',
      reportedArea: {
        originalValue: 512.5,
        unit: 'M2',
        sourceFileId: 's9',
        sourcePageNumber: 1,
        sourceReferenceText: 'Extent 512.5 Sq.m',
        reviewStatus: 'ManuallyReviewed',
      },
      location: {
        localityName: 'Synthetic ward',
        latitude: 9.6685,
        longitude: 80.0212,
        source: 'UserSelected',
      },
    });
    f.destroy();
  });

  it('keeps the area reported on the survey apart from the area calculated from the boundary', async () => {
    const { text } = await mount({
      getLand: () =>
        of(
          saved({
            reportedArea: {
              originalValue: 512.5,
              unit: 'M2',
              sourceFileId: 's9',
              reviewStatus: 'ManuallyReviewed',
            },
          }),
        ),
      getProjectLifecycle: () => of(lifecycle(false)),
    });
    expect(text()).toContain('Reported on the survey');
    expect(text()).toContain('512.5 m²');
    expect(text()).toContain('Calculated from this boundary');
    expect(text()).toContain('300');
  });

  it('shows areas rounded for reading, never as raw floating-point values', async () => {
    const { text } = await mount({
      getLand: () =>
        of(
          saved({
            areaM2: 694.2800000000001,
            reportedArea: {
              originalValue: 701.58,
              unit: 'M2',
              sourceFileId: 's9',
              reviewStatus: 'ManuallyReviewed',
            },
          }),
        ),
      getProjectLifecycle: () => of(lifecycle(false)),
    });
    expect(text()).toContain('694.28 m²');
    expect(text()).not.toContain('694.2800000000001');
  });

  it('does not attach an area the customer has not confirmed', async () => {
    const replaceLand = vi.fn(() => of(saved()));
    const { call, text } = await mount(api({ reviews: [] }, replaceLand), '', undefined, {
      survey: 's9',
    });
    expect(text()).toContain('not confirmed');
    drawAndSave(call);
    const extras = (replaceLand.mock.calls[0] as unknown[])[3] as Record<string, unknown>;
    expect(extras['surveyId']).toBe('s9');
    expect(extras['reportedArea']).toBeUndefined();
  });
});

describe('LandPage guided workflow', () => {
  it('starts a new project at locating the land and keeps the pin for the first boundary save', async () => {
    const validateLand = vi.fn(() =>
      of({ valid: true, code: 'VALID', areaM2: 300, edgeCount: 4, persisted: false }),
    );
    const replaceLand = vi.fn(() => of(saved()));
    const confirmLand = vi.fn(() => of(saved({ landRevisionId: 'rev-3' })));
    const { f, c, call, text } = await mount({
      getLand: () => of(null),
      getProjectLifecycle: () => of(lifecycle(false)),
      validateLand,
      replaceLand,
      confirmLand,
    });
    expect(c.task()).toBe('locate');
    expect(text()).toContain('Locate your property');

    call('stageLocation', { localityName: 'Maharagama', point: { lat: 6.848, lng: 79.926 } });
    f.detectChanges();
    expect(c.task()).toBe('boundary');
    expect(text()).toContain('Enter measurements');

    call('chooseMethod', 'dimensions');
    call('setRect', 'w', 20);
    call('setRect', 'l', 15);
    call('saveDraft');
    expect(replaceLand).not.toHaveBeenCalled(); // must validate first
    call('validateDraft');
    expect(validateLand).toHaveBeenCalledWith('p1', rectangle(20, 15));
    expect(c.valid()).toBe(true);
    call('saveDraft');
    expect(replaceLand).toHaveBeenCalledWith('p1', rectangle(20, 15), null, {
      location: {
        localityName: 'Maharagama',
        latitude: 6.848,
        longitude: 79.926,
        source: 'UserSelected',
      },
    });
    f.detectChanges();
    expect(c.task()).toBe('review');
    expect(text()).toContain('70.00 m'); // perimeter of the saved 20 × 15 boundary

    call('validate', saved());
    call('confirm', saved());
    f.detectChanges();
    expect(confirmLand).toHaveBeenCalled();
    expect(c.confirmed()).toBe(true);
    expect(text()).toContain('Continue to home requirements');
  });

  it('keeps advanced coordinates, prefilled from the current boundary', async () => {
    const { f, call, text } = await mount({
      getLand: () => of(saved()),
      getProjectLifecycle: () => of(lifecycle(true)),
    });
    expect(text()).toContain('Land confirmed');
    call('chooseMethod', 'advanced');
    (f.componentInstance as unknown as { task: { set(v: string): void } }).task.set('boundary');
    f.detectChanges();
    expect(text()).toContain('Advanced boundary coordinates');
    const inputs = Array.from(
      (f.nativeElement as HTMLElement).querySelectorAll('input[aria-label^="Point"]'),
    ) as HTMLInputElement[];
    expect(inputs).toHaveLength(8);
    expect(inputs[2]!.getAttribute('aria-label')).toBe('Point 2 X coordinate');
  });

  it('a boundary change carries the existing location and survey link', async () => {
    const replaceLand = vi.fn(() => of(saved({ landRevisionId: 'rev-9' })));
    const { call } = await mount({
      getLand: () => of(saved({ surveyId: 's1' })),
      getProjectLifecycle: () => of(lifecycle(false)),
      validateLand: () =>
        of({ valid: true, code: 'VALID', areaM2: 1, edgeCount: 4, persisted: false }),
      replaceLand,
    });
    call('chooseMethod', 'dimensions');
    call('setRect', 'w', 10);
    call('setRect', 'l', 12);
    call('validateDraft');
    call('saveDraft');
    expect(replaceLand).toHaveBeenCalledWith('p1', rectangle(10, 12), 'rev-2', {
      surveyId: 's1',
      location: {
        localityName: 'Maharagama',
        latitude: 6.848,
        longitude: 79.926,
        source: 'UserSelected',
      },
    });
  });

  it('draws on the map, previews on the server and saves the georeference', async () => {
    const previewLandTransform = vi.fn(() =>
      of({ localExterior: rectangle(20, 10), persisted: false }),
    );
    const replaceLandFromMap = vi.fn(() => of(saved()));
    const { f, c, call, text } = await mount(
      {
        getLand: () => of(null),
        getProjectLifecycle: () => of(lifecycle(false)),
        previewLandTransform,
        replaceLandFromMap,
      },
      'pk.test',
    );
    call('chooseMethod', 'map');
    (c as unknown as { task: { set(v: string): void } }).task.set('boundary');
    f.detectChanges();
    expect(text()).toContain('approximate planning boundary');
    const corners = [
      { lng: 79.9, lat: 6.8 },
      { lng: 79.9002, lat: 6.8 },
      { lng: 79.9002, lat: 6.8001 },
    ];
    corners.forEach((p) => call('addDrawPoint', p));
    call('saveDraw');
    expect(replaceLandFromMap).not.toHaveBeenCalled(); // preview first
    call('previewDraw');
    expect(previewLandTransform).toHaveBeenCalledWith('p1', corners);
    f.detectChanges();
    expect(text()).toContain('about 200.0 m²');
    call('saveDraw');
    expect(replaceLandFromMap).toHaveBeenCalledWith('p1', corners, null, {});
  });

  it('shows the server reason when a drawn boundary cannot be projected', async () => {
    const { f, call, text } = await mount(
      {
        getLand: () => of(null),
        getProjectLifecycle: () => of(lifecycle(false)),
        previewLandTransform: () =>
          throwError(
            () =>
              new AppError({
                kind: 'validation',
                message: 'Boundary invalid',
                code: 'POLYGON_INVALID',
              }),
          ),
      },
      'pk.test',
    );
    call('chooseMethod', 'map');
    [1, 2, 3].forEach((i) => call('addDrawPoint', { lng: 79.9 + i / 1e4, lat: 6.8 }));
    call('previewDraw');
    (f.componentInstance as unknown as { task: { set(v: string): void } }).task.set('boundary');
    f.detectChanges();
    expect(text()).toContain('POLYGON_INVALID');
  });
});

describe('land geometry helpers', () => {
  it('computes area and perimeter of a ring and builds rectangles from the origin', () => {
    expect(rectangle(20, 15)).toEqual([
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 15 },
      { x: 0, y: 15 },
    ]);
    expect(ringArea(rectangle(20, 15))).toBe(300);
    expect(ringPerimeter(rectangle(20, 15))).toBe(70);
  });

  it('sends map corners as WGS84 longitude/latitude with an explicit CRS', () => {
    expect(georeferenceOf([{ lng: 79.9, lat: 6.8 }])).toEqual({
      sourceCrs: 'EPSG:4326',
      sourceExterior: [{ x: 79.9, y: 6.8 }],
    });
  });

  it('turns a saved location back into PUT input, never with verification fields', () => {
    expect(locationInputOf(saved())).toEqual({
      localityName: 'Maharagama',
      latitude: 6.848,
      longitude: 79.926,
      source: 'UserSelected',
    });
    expect(locationInputOf(saved({ location: null }))).toBeUndefined();
  });
});

describe('LandPage in Google mode', () => {
  it('keeps drawing on the map off and says why, leaving the other methods', async () => {
    const { f, c, call } = await mount({ getLand: () => of(null) }, '', {
      provider: 'google',
      publicToken: 'pk.test',
      googleApiKey: 'test-key',
      googleMapId: 'map-id',
    });
    call('stageLocation', { localityName: 'Kandy', point: { lat: 7.29, lng: 80.63 } });
    f.detectChanges();
    expect(c.task()).toBe('boundary');
    const cards = [
      ...(f.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.bm-method-card'),
    ];
    const draw = cards.find((b) => b.textContent!.includes('Draw on the map'))!;
    expect(draw.disabled).toBe(true);
    expect(draw.textContent).toContain('Not available with Google Maps');
    // Create boundary from survey, upload survey, enter measurements, advanced coordinates.
    expect(cards.filter((b) => !b.disabled)).toHaveLength(4);
    expect((f.nativeElement as HTMLElement).querySelector('bm-land-map')).toBeNull();
  });
});

describe('LandPage "Create boundary from survey"', () => {
  const summary = (
    surveyId: string,
    uploadedAtUtc: string,
    sha256Hash: string,
    status = 'Completed',
  ) => ({
    surveyId,
    status,
    uploadedAtUtc,
    sha256Hash,
    originalFileName: `${surveyId}.pdf`,
  });
  const open = async (items: unknown[], drafts: Record<string, boolean> = {}) => {
    const m = await mount({
      getLand: () => of(null),
      listSurveys: () => of(items),
      getSurveyBoundaryDraft: (_p: string, sid: string) =>
        of({
          version: drafts[sid] ? 1 : 0,
          draft: drafts[sid] ? { extractionId: 'e', updatedAtUtc: 'x', content: {} } : null,
        }),
    });
    m.call('stageLocation', { localityName: 'Kandy', point: { lat: 7.29, lng: 80.63 } });
    m.call('chooseMethod', 'boundary');
    m.f.detectChanges();
    return m;
  };
  const links = (f: { nativeElement: unknown }) => [
    ...(f.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>(
      '#boundary-from-survey a',
    ),
  ];

  it('is the first boundary option and carries its description', async () => {
    const { text } = await open([]);
    expect(text()).toContain(
      'Use your uploaded survey document to define and review your land boundary.',
    );
  });

  it('asks for an upload when no survey has finished processing', async () => {
    const { f, text } = await open([summary('a', '2026-12-01T00:00:00Z', 'h1', 'Processing')]);
    expect(text()).toContain('No survey has finished processing');
    expect(links(f).some((a) => a.textContent!.includes('Open survey upload'))).toBe(true);
  });

  it('links the single finished survey straight to the editor', async () => {
    const { f } = await open([summary('a', '2026-12-01T00:00:00Z', 'h1')]);
    const create = links(f).find((a) => a.textContent!.includes('Create boundary from survey'))!;
    expect(create.getAttribute('href')).toBe('/app/projects/p1/survey/a/boundary');
  });

  it('lets the customer choose among several surveys and picks none of them', async () => {
    const { f, text } = await open([
      summary('old', '2026-12-01T00:00:00Z', 'h1'),
      summary('new', '2026-12-03T00:00:00Z', 'h2'),
    ]);
    expect(text()).toContain('none is picked for you');
    const hrefs = links(f).map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('/app/projects/p1/survey/old/boundary');
    expect(hrefs).toContain('/app/projects/p1/survey/new/boundary');
  });

  it('offers to resume a saved draft', async () => {
    const { f } = await open([summary('a', '2026-12-01T00:00:00Z', 'h1')], { a: true });
    expect(links(f).some((a) => a.textContent!.includes('Resume boundary draft'))).toBe(true);
  });
});
