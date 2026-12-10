import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { TEST_ENV } from '../../../../testing/core-test-providers';
import { AppError } from '../../../core/api/app-error';
import { BUILD_ENV } from '../../../core/config/build-env.token';
import { RuntimeConfigService } from '../../../core/config/runtime-config.service';
import { UNCONFIGURED_RUNTIME_CONFIG } from '../../../core/config/runtime-config.schema';
import { CustomerApi, LandGeometry } from '../customer-api';
import { GEOLOCATION, LandLocationSection } from './land-location-section';
import { MAPBOX_LOADER } from './land-map';
import { GOOGLE_MAPS_LOADER } from '../../../core/gis/google-loader';

const land = {
  landRevisionId: 'rev-1',
  projectId: 'p1',
  revisionNumber: 1,
  exterior: [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 15 },
  ],
  coordinateSystem: {},
  areaM2: 150,
  edgeCount: 3,
  surveyId: 'survey-1',
  location: null,
  createdAtUtc: 'x',
  geometryDigest: 'd',
  provenance: 'DEMO',
} as unknown as LandGeometry;

// Test access to the component's protected handlers.
type Section = Record<string, (...args: never[]) => unknown> & Record<string, () => unknown>;

describe('LandLocationSection', () => {
  let fixture: ComponentFixture<LandLocationSection>;
  let replaceLand: ReturnType<typeof vi.fn>;
  let setRole: ReturnType<typeof vi.fn>;
  let edgesNow: unknown[] = [];
  let c: Section;
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const call = (name: string, ...args: unknown[]) =>
    (c[name] as (...a: unknown[]) => unknown)(...args);

  let geo: unknown = null;
  const setup = (
    map = { provider: 'none' as const, publicToken: '' } as {
      provider: 'none' | 'mapbox' | 'google';
      publicToken: string;
      googleApiKey?: string;
      googleMapId?: string;
    },
  ) => {
    replaceLand = vi.fn(() => of({ ...land, landRevisionId: 'rev-2' }));
    setRole = vi.fn(() => of([]));
    edgesNow = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: BUILD_ENV, useValue: { ...TEST_ENV, useMocks: true } },
        {
          provide: RuntimeConfigService,
          useValue: { config: signal({ ...UNCONFIGURED_RUNTIME_CONFIG, map }).asReadonly() },
        },
        {
          provide: CustomerApi,
          useValue: { replaceLand, getLandEdges: () => of(edgesNow), setLandEdgeRole: setRole },
        },
        { provide: GEOLOCATION, useFactory: () => geo },
        { provide: MAPBOX_LOADER, useValue: () => new Promise(() => undefined) },
        { provide: GOOGLE_MAPS_LOADER, useValue: () => new Promise(() => undefined) },
      ],
    });
    fixture = TestBed.createComponent(LandLocationSection);
    fixture.componentRef.setInput('projectId', 'p1');
    fixture.componentRef.setInput('land', land);
    fixture.detectChanges();
    c = fixture.componentInstance as unknown as Section;
  };

  afterEach(() => {
    vi.useRealTimers();
    geo = null;
  });

  it('says so when the browser cannot share a location', () => {
    setup();
    call('useMyLocation');
    expect((c['locateMessage'] as () => string)()).toContain('cannot share');
  });

  it('says the location is not verified and falls back to typed coordinates without a map token', () => {
    setup();
    expect(text()).toContain('not verified by BuildMind');
    expect(fixture.nativeElement.querySelector('[data-testid="map-off"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('bm-land-map')).toBeNull();
  });

  const google = {
    provider: 'google' as const,
    publicToken: 'pk.test',
    googleApiKey: 'test-key',
    googleMapId: 'map-id',
  };

  it('shows only the Google map in Google mode, never beside Mapbox', () => {
    setup(google);
    expect(fixture.nativeElement.querySelector('bm-google-land-map')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('bm-land-map')).toBeNull();
  });

  it('does not copy a Google result name into the saved area name, and credits Google', async () => {
    setup(google);
    const gis = (c as unknown as { gis: { retrieve: unknown } }).gis;
    gis.retrieve = async () => ({ name: 'Peradeniya', point: { lat: 7.27, lng: 80.59 } });
    (c['suggestions'] as unknown as { set(v: unknown): void }).set([
      { id: 'a', name: 'Peradeniya', detail: 'Kandy' },
    ]);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[data-testid="search-attribution"]')?.textContent,
    ).toContain('Google Maps');
    await call('choose', { id: 'a', name: 'Peradeniya', detail: 'Kandy' });
    expect((c['locality'] as () => string)()).toBe('');
  });

  it('shows the map when a public Mapbox token is configured', () => {
    setup({ provider: 'mapbox', publicToken: 'pk.test' });
    expect(fixture.nativeElement.querySelector('bm-land-map')).not.toBeNull();
  });

  it('a search result moves the map and suggests the name, but never places the pin or saves', async () => {
    vi.useFakeTimers();
    setup();
    call('onQuery', 'Kandy');
    await vi.advanceTimersByTimeAsync(400);
    fixture.detectChanges();
    expect(text()).toContain('Kandy');
    const s = (c['suggestions'] as () => { id: string }[])()[0]!;
    await call('choose', s);
    expect((c['lookAt'] as () => unknown)()).toEqual({ lng: 80.6337, lat: 7.2906 });
    expect((c['query'] as () => string)()).toBe('Kandy, Kandy District, Central Province (demo)');
    expect((c['suggestions'] as () => unknown[])()).toEqual([]);
    fixture.detectChanges();
    const preview = () => fixture.nativeElement.querySelector('[data-testid="search-preview"]');
    expect(preview()?.textContent).toContain('not your saved property pin');
    expect((c['pin'] as () => unknown)()).toBeNull();
    expect((c['locality'] as () => string)()).toBe('Kandy');
    expect((c['canSave'] as () => boolean)()).toBe(false);
    expect(replaceLand).not.toHaveBeenCalled();
  });

  it('removes the search marker once the customer places their own pin', async () => {
    setup(google);
    const gis = (c as unknown as { gis: { retrieve: unknown } }).gis;
    gis.retrieve = async () => ({
      name: 'Peradeniya',
      address: 'Peradeniya, Sri Lanka',
      point: { lat: 7.27, lng: 80.59 },
      zoom: 15,
    });
    await call('choose', { id: 'a', name: 'Peradeniya', detail: 'Kandy' });
    expect((c['preview'] as () => { point: unknown })().point).toEqual({ lat: 7.27, lng: 80.59 });
    expect((c['pin'] as () => unknown)()).toBeNull();
    expect((c['confirmed'] as () => boolean)()).toBe(false);
    call('setPin', { lat: 7.271, lng: 80.591 });
    expect((c['preview'] as () => unknown)()).toBeNull();
    expect((c['latText'] as () => string)()).toBe('7.271');
    expect((c['lngText'] as () => string)()).toBe('80.591');
    expect((c['confirmed'] as () => boolean)()).toBe(false);
    expect(replaceLand).not.toHaveBeenCalled();
  });

  it('saves only a confirmed pin, as UserSelected, carrying the survey over', () => {
    setup();
    const saved = vi.fn();
    fixture.componentInstance.saved.subscribe(saved);
    call('setCoordinate', 'lat', 6.848123);
    call('setCoordinate', 'lng', 79.926512);
    (c['locality'] as unknown as { set(v: string): void }).set('Maharagama');
    expect((c['canSave'] as () => boolean)()).toBe(false);
    (c['confirmed'] as unknown as { set(v: boolean): void }).set(true);
    expect((c['canSave'] as () => boolean)()).toBe(true);
    call('save');
    expect(replaceLand).toHaveBeenCalledWith('p1', land.exterior, 'rev-1', {
      surveyId: 'survey-1',
      location: {
        localityName: 'Maharagama',
        latitude: 6.848123,
        longitude: 79.926512,
        source: 'UserSelected',
      },
    });
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ landRevisionId: 'rev-2' }));
  });

  it('moving the pin clears the confirmation', () => {
    setup();
    (c['confirmed'] as unknown as { set(v: boolean): void }).set(true);
    call('setPin', { lat: 7, lng: 80 });
    expect((c['confirmed'] as () => boolean)()).toBe(false);
  });

  it('warns, without blocking, for a pin outside Sri Lanka', () => {
    setup();
    call('setCoordinate', 'lat', 13.08);
    call('setCoordinate', 'lng', 80.27);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="outside-lk"]')).not.toBeNull();
  });

  it('keeps the road and side roles the customer already gave when only the location is saved', () => {
    setup();
    const edge = (id: string, start: number[], end: number[], role: string) => ({
      edgeId: id,
      start,
      end,
      lengthM: 1,
      gridBearingDeg: 0,
      parentEdgeId: null,
      role,
    });
    edgesNow = [
      edge('old-1', [0, 0], [10, 0], 'ROAD_FRONTAGE'),
      edge('old-2', [10, 0], [10, 5], 'UNASSIGNED'),
    ];
    call('setPin', { lat: 7, lng: 80 });
    (c['locality'] as unknown as { set(v: string): void }).set('A');
    (c['confirmed'] as unknown as { set(v: boolean): void }).set(true);
    call('save');
    expect(setRole).toHaveBeenCalledTimes(1);
    expect(setRole.mock.calls[0]).toEqual(['p1', 'old-1', 'rev-2', 'ROAD_FRONTAGE']);
  });

  it('offers a reload on a stale revision and plain wording for location codes', () => {
    setup();
    call('setPin', { lat: 7, lng: 80 });
    (c['locality'] as unknown as { set(v: string): void }).set('A');
    (c['confirmed'] as unknown as { set(v: boolean): void }).set(true);
    replaceLand.mockReturnValueOnce(
      throwError(() => new AppError({ kind: 'conflict', message: 'x', status: 409 })),
    );
    call('save');
    fixture.detectChanges();
    expect(text()).toContain('Reload the latest land');
    replaceLand.mockReturnValueOnce(
      throwError(
        () =>
          new AppError({
            kind: 'validation',
            message: 'x',
            code: 'LAND_LOCATION_SOURCE_FORBIDDEN',
          }),
      ),
    );
    call('save');
    fixture.detectChanges();
    expect(text()).toContain('Only a location you placed yourself');
    expect(text()).not.toContain('Reload the latest land');
  });

  it('handles a denied location permission', () => {
    geo = {
      getCurrentPosition: (
        _ok: unknown,
        fail: (e: { code: number; PERMISSION_DENIED: number }) => void,
      ) => fail({ code: 1, PERMISSION_DENIED: 1 }),
    };
    setup();
    call('useMyLocation');
    expect((c['locateMessage'] as () => string)()).toContain('permission was not given');
    expect((c['pin'] as () => unknown)()).toBeNull();
  });

  it('places the pin at the current location when allowed, still needing confirmation', () => {
    geo = {
      getCurrentPosition: (
        ok: (p: { coords: { latitude: number; longitude: number; accuracy: number } }) => void,
      ) => ok({ coords: { latitude: 6.9000001, longitude: 79.8600001, accuracy: 12 } }),
    };
    setup();
    call('useMyLocation');
    expect((c['pin'] as () => unknown)()).toEqual({ lat: 6.9, lng: 79.86 });
    expect((c['confirmed'] as () => boolean)()).toBe(false);
  });
});
