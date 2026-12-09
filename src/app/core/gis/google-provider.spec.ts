import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { BUILD_ENV } from '../config/build-env.token';
import { RuntimeConfigService } from '../config/runtime-config.service';
import { runtimeConfigSchema } from '../config/runtime-config.schema';
import { GOOGLE_MAPS_LOADER, GoogleMapsSdk } from './google-loader';
import { GoogleMapsGisProvider } from './google-provider';
import { GisService } from './gis.service';

function fakeSdk(fail?: Error) {
  const requests: Record<string, unknown>[] = [];
  const fields: string[][] = [];
  let sessions = 0;
  class Token {
    readonly n = ++sessions;
  }
  const prediction = {
    placeId: 'place-1',
    mainText: { text: 'Peradeniya' },
    secondaryText: { text: 'Kandy, Sri Lanka' },
    types: ['locality'],
    toPlace: () => ({
      location: { lat: () => 7.2699123456, lng: () => 80.5938123456 },
      fetchFields: async (o: { fields: string[] }) => void fields.push(o.fields),
    }),
  };
  const sdk: GoogleMapsSdk = {
    importLibrary: async () => ({
      AutocompleteSessionToken: Token,
      AutocompleteSuggestion: {
        fetchAutocompleteSuggestions: async (r: Record<string, unknown>) => {
          requests.push(r);
          if (fail) throw fail;
          return { suggestions: [{ placePrediction: prediction }] };
        },
      },
    }),
  };
  return { sdk, requests, fields };
}

const provider = (sdk: GoogleMapsSdk, mapId = 'map-id') =>
  new GoogleMapsGisProvider('test-key', mapId, async () => sdk);

describe('Google Maps provider', () => {
  it('offers search, map and satellite, and never boundary drawing or geocoding', () => {
    const p = provider(fakeSdk().sdk);
    expect([...p.capabilities].sort()).toEqual([
      'addressSearch',
      'mapRendering',
      'satelliteImagery',
    ]);
    expect(p.availability()).toBe('READY');
    expect(p.renderToken()).toBe('test-key');
  });

  it('offers no map without a Map ID, which the markers need', () => {
    const p = provider(fakeSdk().sdk, '');
    expect([...p.capabilities]).toEqual(['addressSearch']);
  });

  it('searches Sri Lanka only, near the given point, and asks for the location alone', async () => {
    const f = fakeSdk();
    const p = provider(f.sdk);
    expect(await p.suggest('pe', {})).toEqual([]);
    expect(f.requests).toHaveLength(0);
    const hits = await p.suggest('pera', { near: { lng: 80, lat: 7 } });
    expect(hits).toEqual([{ id: 'place-1', name: 'Peradeniya', detail: 'Kandy, Sri Lanka' }]);
    expect(f.requests[0]).toMatchObject({
      input: 'pera',
      includedRegionCodes: ['lk'],
      locationBias: { center: { lat: 7, lng: 80 }, radius: 50000 },
    });
    await p.suggest('perad', {});
    expect(f.requests[1]!['sessionToken']).toBe(f.requests[0]!['sessionToken']);
    const place = await p.retrieve('place-1', {});
    expect(place).toEqual({
      name: 'Peradeniya',
      point: { lat: 7.269912, lng: 80.593812 },
      zoom: 15,
    });
    expect(f.fields).toEqual([['location', 'formattedAddress']]);
    await p.suggest('kandy', {});
    expect(f.requests[2]!['sessionToken']).not.toBe(f.requests[0]!['sessionToken']);
  });

  it('puts matching villages and roads before businesses, and keeps business searches', async () => {
    const hit = (placeId: string, main: string, types: string[]) => ({
      placePrediction: {
        placeId,
        mainText: { text: main },
        secondaryText: { text: 'Sri Lanka' },
        types,
      },
    });
    const requests: Record<string, unknown>[] = [];
    const p = provider({
      importLibrary: async () => ({
        AutocompleteSessionToken: class {},
        AutocompleteSuggestion: {
          fetchAutocompleteSuggestions: async (r: Record<string, unknown>) => {
            requests.push(r);
            return {
              suggestions: r['includedPrimaryTypes']
                ? [hit('town', 'Kadawatha', ['locality'])]
                : [
                    hit('shop', 'Kadawatha Hardware', ['establishment']),
                    hit('other', 'City Bakery', ['establishment']),
                  ],
            };
          },
        },
      }),
    });
    expect((await p.suggest('kadawatha', {})).map((s) => s.id)).toEqual(['town', 'shop', 'other']);
    expect(requests).toHaveLength(2);
    expect(requests[0]!['locationBias']).toEqual({
      south: 5.7,
      west: 79.4,
      north: 10.1,
      east: 82.1,
    });
    expect((await p.suggest('city bakery', {}))[0]!.id).toBe('other');
  });

  it('spells out road abbreviations before searching', async () => {
    const f = fakeSdk();
    await provider(f.sdk).suggest('Temple Rd, Kandy Mw.', {});
    expect(f.requests[0]!['input']).toBe('Temple Road, Kandy Mawatha');
  });

  it('never retries a billed request, and names a refusal', async () => {
    const f = fakeSdk(new Error('PERMISSION_DENIED: Places API (New) is not enabled'));
    await expect(provider(f.sdk).suggest('kandy', {})).rejects.toMatchObject({
      kind: 'PROVIDER_REJECTED',
    });
    expect(f.requests).toHaveLength(1);
    const down = fakeSdk(new Error('boom'));
    await expect(provider(down.sdk).suggest('kandy', {})).rejects.toMatchObject({
      kind: 'NETWORK',
    });
    expect(down.requests).toHaveLength(1);
  });

  it('is selected from the runtime configuration only when a key is present', () => {
    const select = (map: object) => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          { provide: BUILD_ENV, useValue: { useMocks: false, name: 'test' } },
          { provide: RuntimeConfigService, useValue: { config: () => ({ map }) } },
          { provide: GOOGLE_MAPS_LOADER, useValue: vi.fn() },
        ],
      });
      return TestBed.inject(GisService).status();
    };
    expect(
      select({ provider: 'google', publicToken: 'pk.x', googleApiKey: 'k', googleMapId: 'm' }),
    ).toMatchObject({ providerId: 'google', availability: 'READY' });
    expect(select({ provider: 'google', publicToken: 'pk.x' })).toMatchObject({
      providerId: 'none',
      availability: 'NOT_CONFIGURED',
    });
    expect(select({ provider: 'mapbox', publicToken: 'pk.x', googleApiKey: 'k' })).toMatchObject({
      providerId: 'mapbox',
    });
  });

  it('keeps the Mapbox token and the Google settings side by side in the configuration', () => {
    const parsed = runtimeConfigSchema.parse({
      api: { mainBaseUrl: '' },
      map: { provider: 'google', publicToken: 'pk.x', googleApiKey: 'k', googleMapId: 'm' },
    });
    expect(parsed.map).toEqual({
      provider: 'google',
      publicToken: 'pk.x',
      googleApiKey: 'k',
      googleMapId: 'm',
    });
  });
});
