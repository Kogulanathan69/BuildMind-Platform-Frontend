import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { TEST_ENV } from '../../../../testing/core-test-providers';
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

async function mount(api: Partial<Record<keyof CustomerApi, unknown>>, token = '') {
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
            map: token
              ? { provider: 'mapbox', publicToken: token }
              : UNCONFIGURED_RUNTIME_CONFIG.map,
          }).asReadonly(),
        },
      },
      { provide: MAPBOX_LOADER, useValue: () => new Promise(() => undefined) },
    ],
  });
  const f = TestBed.createComponent(LandPage);
  f.componentRef.setInput('id', 'p1');
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  const c = f.componentInstance as unknown as Page;
  const call = (name: string, ...args: unknown[]) =>
    (c[name] as (...a: unknown[]) => unknown).call(c, ...args);
  const text = () => (f.nativeElement as HTMLElement).textContent ?? '';
  return { f, c, call, text };
}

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
