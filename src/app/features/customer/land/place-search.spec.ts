import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { TEST_ENV } from '../../../../testing/core-test-providers';
import { BUILD_ENV } from '../../../core/config/build-env.token';
import { RuntimeConfigService } from '../../../core/config/runtime-config.service';
import { UNCONFIGURED_RUNTIME_CONFIG } from '../../../core/config/runtime-config.schema';
import { DemoPlaceSearch, MapboxPlaceSearch, PlaceSearchFactory } from './place-search';

const json = (body: unknown, status = 200) =>
  Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }),
  );

describe('MapboxPlaceSearch', () => {
  it('suggests Sri Lankan places near the map, with the public token only and no cookies', async () => {
    const doFetch = vi.fn(() =>
      json({
        suggestions: [{ mapbox_id: 'm1', name: 'Kottawa', place_formatted: 'Colombo, Sri Lanka' }],
      }),
    );
    const search = new MapboxPlaceSearch('pk.test', doFetch as unknown as typeof fetch);
    const result = await search.suggest('Kottawa', { lng: 79.9, lat: 6.8 });
    expect(result).toEqual([{ id: 'm1', name: 'Kottawa', detail: 'Colombo, Sri Lanka' }]);
    const [url, init] = doFetch.mock.calls[0] as unknown as [string, RequestInit];
    const u = new URL(url);
    expect(u.pathname).toBe('/search/searchbox/v1/suggest');
    expect(u.searchParams.get('country')).toBe('lk');
    expect(u.searchParams.get('proximity')).toBe('79.9,6.8');
    expect(u.searchParams.get('access_token')).toBe('pk.test');
    expect(u.searchParams.get('session_token')).toBeTruthy();
    expect(init.credentials).toBe('omit');
  });

  it('does not call Mapbox for short queries', async () => {
    const doFetch = vi.fn();
    const search = new MapboxPlaceSearch('pk.test', doFetch as unknown as typeof fetch);
    expect(await search.suggest('ab', { lng: 0, lat: 0 })).toEqual([]);
    expect(doFetch).not.toHaveBeenCalled();
  });

  it('retrieves the point in the same session, then starts a new session', async () => {
    const calls: string[] = [];
    const doFetch = vi.fn((url: string) => {
      calls.push(url);
      return url.includes('/retrieve/')
        ? json({
            features: [{ geometry: { coordinates: [80.63, 7.29] }, properties: { name: 'Kandy' } }],
          })
        : json({ suggestions: [] });
    });
    const search = new MapboxPlaceSearch('pk.test', doFetch as unknown as typeof fetch);
    await search.suggest('Kandy', { lng: 0, lat: 0 });
    expect(await search.retrieve('m 1')).toEqual({
      name: 'Kandy',
      point: { lng: 80.63, lat: 7.29 },
    });
    await search.suggest('Kandy', { lng: 0, lat: 0 });
    const session = (u: string) => new URL(u).searchParams.get('session_token');
    expect(calls[1]).toContain('/retrieve/m%201?');
    expect(session(calls[0]!)).toBe(session(calls[1]!));
    expect(session(calls[2]!)).not.toBe(session(calls[1]!));
  });

  it('fails clearly on an error status or an unexpected answer', async () => {
    const bad = new MapboxPlaceSearch('pk', (() => json({}, 401)) as unknown as typeof fetch);
    await expect(bad.suggest('Kandy', { lng: 0, lat: 0 })).rejects.toThrow('401');
    const odd = new MapboxPlaceSearch('pk', (() => json({ nope: 1 })) as unknown as typeof fetch);
    await expect(odd.suggest('Kandy', { lng: 0, lat: 0 })).rejects.toThrow('unexpected');
  });
});

describe('PlaceSearchFactory', () => {
  const make = (useMocks: boolean, map: { provider: 'none' | 'mapbox'; publicToken: string }) => {
    TestBed.configureTestingModule({
      providers: [
        { provide: BUILD_ENV, useValue: { ...TEST_ENV, useMocks } },
        {
          provide: RuntimeConfigService,
          useValue: { config: signal({ ...UNCONFIGURED_RUNTIME_CONFIG, map }).asReadonly() },
        },
      ],
    });
    return TestBed.inject(PlaceSearchFactory).create();
  };

  it('uses Mapbox when a public token is configured', () => {
    expect(make(false, { provider: 'mapbox', publicToken: 'pk.x' })).toBeInstanceOf(
      MapboxPlaceSearch,
    );
  });
  it('uses the offline demo list in mock builds without a token', async () => {
    const search = make(true, { provider: 'none', publicToken: '' });
    expect(search).toBeInstanceOf(DemoPlaceSearch);
    expect((await search.suggest('Jaff', { lng: 0, lat: 0 }))[0]?.name).toBe('Jaffna');
  });
  it('offers no search otherwise', () => {
    expect(make(false, { provider: 'none', publicToken: '' }).available).toBe(false);
  });
});
