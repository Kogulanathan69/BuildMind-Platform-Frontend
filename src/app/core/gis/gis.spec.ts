import { TestBed } from '@angular/core/testing';
import { BUILD_ENV } from '../config/build-env.token';
import { RuntimeConfigService } from '../config/runtime-config.service';
import { GIS_FETCH } from './gis-fetch.token';
import { GisError, withReliability } from './gis-provider';
import { GisService } from './gis.service';
import { MapboxGisProvider } from './mapbox-provider';
import { GoogleMapsGisProvider, NoGisProvider, TestGisProvider } from './other-providers';

function configure(
  map: { provider: string; publicToken: string },
  useMocks = false,
  doFetch?: typeof fetch,
) {
  TestBed.configureTestingModule({
    providers: [
      { provide: BUILD_ENV, useValue: { useMocks, name: 'test' } },
      {
        provide: RuntimeConfigService,
        useValue: { config: () => ({ map, api: { mainBaseUrl: '', requestTimeoutMs: 1000 } }) },
      },
      { provide: GIS_FETCH, useValue: doFetch ?? (() => Promise.reject(new Error('no network'))) },
    ],
  });
  return TestBed.inject(GisService);
}

const ok = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k: string) => headers[k.toLowerCase()] ?? null },
    json: async () => body,
  }) as unknown as Response;

describe('GIS provider abstraction', () => {
  it('reports the provider, its availability and exactly what it can do', () => {
    const gis = configure({ provider: 'mapbox', publicToken: 'pk.test' });
    const status = gis.status();
    expect(status.providerId).toBe('mapbox');
    expect(status.availability).toBe('READY');
    expect(status.capabilities).toContain('satelliteImagery');
    expect(gis.supports('reverseGeocode')).toBe(true);
    expect(gis.provider().renderToken()).toBe('pk.test');
  });

  it('treats a configured provider without a token as not configured, not as broken', () => {
    const gis = configure({ provider: 'mapbox', publicToken: '' });
    expect(gis.status().availability).toBe('NOT_CONFIGURED');
    expect(gis.status().reason).toContain('No map provider is configured');
    expect(gis.supports('mapRendering')).toBe(false);
  });

  it('keeps Google Maps on hold: no capability, no call, an explicit refusal', async () => {
    const gis = configure({ provider: 'google', publicToken: '' });
    expect(gis.status().availability).toBe('ON_HOLD');
    expect(gis.status().capabilities).toEqual([]);
    await expect(gis.suggest('kandy')).rejects.toMatchObject({ kind: 'ON_HOLD' });
    const provider = new GoogleMapsGisProvider();
    await expect(provider.geocode()).rejects.toBeInstanceOf(GisError);
    expect(provider.renderToken()).toBeNull();
  });

  it('uses the explicit test provider without any network call', async () => {
    const gis = configure({ provider: 'test', publicToken: '' });
    expect(gis.status().providerId).toBe('test');
    const hits = await gis.suggest('kan');
    expect(hits.map((h) => h.name)).toContain('Kandy');
    const place = await gis.retrieve(hits[0]!.id);
    expect(place?.point.lat).toBeCloseTo(7.2906, 3);
    const near = await gis.reverseGeocode({ lng: 80.0, lat: 9.6 });
    expect(near?.name).toBe('Jaffna');
    // it renders nothing and says so rather than showing an empty tile as if it were imagery
    expect(gis.supports('satelliteImagery')).toBe(false);
  });

  it('falls back to no provider outside demo builds and never invents a result', async () => {
    const gis = configure({ provider: 'none', publicToken: '' });
    expect(gis.status().availability).toBe('NOT_CONFIGURED');
    // no silent empty answer: a caller that ignores the capability check gets an explicit refusal
    await expect(gis.suggest('kandy')).rejects.toMatchObject({ kind: 'NOT_SUPPORTED' });
    await expect(gis.geocode('kandy')).rejects.toMatchObject({ kind: 'NOT_SUPPORTED' });
    const provider = new NoGisProvider();
    expect(provider.capabilities.size).toBe(0);
  });

  it('maps provider HTTP answers to explicit errors', async () => {
    const calls: string[] = [];
    const fetcher = (async (url: string) => {
      calls.push(String(url));
      return ok({}, 429, { 'retry-after': '0' });
    }) as unknown as typeof fetch;
    const provider = new MapboxGisProvider('pk.test', fetcher);
    await expect(provider.suggest('kandy', {})).rejects.toMatchObject({ kind: 'RATE_LIMITED' });
    expect(calls.length).toBe(3); // a rate limit is retried within the attempt budget, then reported
    const rejected = new MapboxGisProvider('pk.test', (async () =>
      ok({}, 403)) as unknown as typeof fetch);
    await expect(rejected.suggest('kandy', {})).rejects.toMatchObject({
      kind: 'PROVIDER_REJECTED',
    });
    const odd = new MapboxGisProvider('pk.test', (async () =>
      ok({ nope: true })) as unknown as typeof fetch);
    await expect(odd.suggest('kandy', {})).rejects.toMatchObject({ kind: 'UNEXPECTED_RESPONSE' });
  });

  it('passes the session-free, country-scoped query to the provider', async () => {
    let url = '';
    const fetcher = (async (u: string, init: RequestInit) => {
      url = String(u);
      expect(init.credentials).toBe('omit');
      return ok({ suggestions: [{ mapbox_id: 'a', name: 'Kandy', place_formatted: 'Central' }] });
    }) as unknown as typeof fetch;
    const provider = new MapboxGisProvider('pk.test', fetcher);
    const hits = await provider.suggest('kandy', { near: { lng: 80, lat: 7 } });
    expect(hits).toEqual([{ id: 'a', name: 'Kandy', detail: 'Central' }]);
    expect(url).toContain('country=lk');
    expect(url).toContain('proximity=80%2C7');
    expect(url).not.toContain('session=');
  });

  it('cancels in flight work and never resolves a cancelled call', async () => {
    const controller = new AbortController();
    const slow = withReliability(
      'test',
      (signal) =>
        new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(new Error('aborted'))),
        ),
      { signal: controller.signal },
    );
    controller.abort();
    await expect(slow).rejects.toMatchObject({ kind: 'CANCELLED' });
  });

  it('gives up after the attempt budget and reports a timeout', async () => {
    const attempts: number[] = [];
    await expect(
      withReliability(
        'test',
        async (signal) => {
          attempts.push(1);
          await new Promise((r) => setTimeout(r, 5));
          if (signal.aborted) throw new Error('timeout');
          throw new Error('timeout');
        },
        { timeoutMs: 1, attempts: 2, sleep: async () => undefined },
      ),
    ).rejects.toMatchObject({ kind: 'TIMEOUT' });
    expect(attempts.length).toBe(2);
  });

  it('degrades the whole service after an unreachable provider, and recovers on retry', async () => {
    const gis = configure({ provider: 'mapbox', publicToken: 'pk.test' }, false, (async () => {
      throw new TypeError('network down');
    }) as unknown as typeof fetch);
    await expect(gis.suggest('kandy')).rejects.toBeInstanceOf(GisError);
    expect(gis.status().availability).toBe('UNAVAILABLE');
    expect(gis.status().reason).toContain('could not be reached');
    gis.retry();
    expect(gis.status().availability).toBe('READY');
  });

  it('never lets a provider decide land: results carry a point and a name only', async () => {
    const provider = new TestGisProvider();
    const place = await provider.retrieve('demo-kandy');
    expect(Object.keys(place ?? {}).sort()).toEqual(['name', 'point']);
  });
});
