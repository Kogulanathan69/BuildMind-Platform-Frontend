import { Injectable, InjectionToken, inject } from '@angular/core';
import * as z from 'zod/mini';
import { BUILD_ENV } from '../../../core/config/build-env.token';
import { RuntimeConfigService } from '../../../core/config/runtime-config.service';
import { LngLat } from './land-location';

/** One search suggestion. It has no coordinates until it is retrieved. */
export interface PlaceSuggestion {
  readonly id: string;
  readonly name: string;
  readonly detail: string;
}

/** A retrieved place. It only moves the map; it is never saved as the land location. */
export interface PlaceResult {
  readonly name: string;
  readonly point: LngLat;
}

export interface PlaceSearch {
  /** False when no search provider is configured: the page then hides the search box. */
  readonly available: boolean;
  suggest(query: string, near: LngLat): Promise<PlaceSuggestion[]>;
  retrieve(id: string): Promise<PlaceResult | null>;
  /** Ends the billing session after a place is chosen or the search is abandoned. */
  endSession(): void;
}

export const SEARCH_MIN_CHARS = 3;
export const SEARCH_DEBOUNCE_MS = 350;

const SEARCH_BASE = 'https://api.mapbox.com/search/searchbox/v1';

const suggestSchema = z.object({
  suggestions: z.array(
    z.object({
      mapbox_id: z.string(),
      name: z.string(),
      place_formatted: z.nullish(z.string()),
      full_address: z.nullish(z.string()),
    }),
  ),
});

const retrieveSchema = z.object({
  features: z.array(
    z.object({
      geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }),
      properties: z.object({ name: z.string() }),
    }),
  ),
});

/** Seam for tests: the real `fetch`, or a fake. */
export const PLACE_SEARCH_FETCH = new InjectionToken<typeof fetch>('PLACE_SEARCH_FETCH', {
  providedIn: 'root',
  factory: () => (input, init) => fetch(input, init),
});

const newSessionToken = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;

/**
 * Mapbox Search Box API (suggest, then retrieve), limited to Sri Lanka and biased to the map centre.
 * The Geocoding API is not used because it returns no points of interest (temples, schools, junctions),
 * which is how people in Sri Lanka describe where land is. Requests go straight to Mapbox with the
 * public token only: they never carry the BuildMind session.
 */
export class MapboxPlaceSearch implements PlaceSearch {
  readonly available = true;
  private session = newSessionToken();

  constructor(
    private readonly token: string,
    private readonly doFetch: typeof fetch,
  ) {}

  async suggest(query: string, near: LngLat): Promise<PlaceSuggestion[]> {
    const q = query.trim();
    if (q.length < SEARCH_MIN_CHARS) return [];
    const params = new URLSearchParams({
      q: q.slice(0, 256),
      access_token: this.token,
      session_token: this.session,
      country: 'lk',
      proximity: `${near.lng},${near.lat}`,
      limit: '6',
      language: 'en',
    });
    const res = await this.doFetch(`${SEARCH_BASE}/suggest?${params}`, { credentials: 'omit' });
    if (!res.ok) throw new Error(`Search failed (${res.status}).`);
    const parsed = z.safeParse(suggestSchema, await res.json());
    if (!parsed.success) throw new Error('Search returned an unexpected answer.');
    return parsed.data.suggestions.map((s) => ({
      id: s.mapbox_id,
      name: s.name,
      detail: s.place_formatted ?? s.full_address ?? '',
    }));
  }

  async retrieve(id: string): Promise<PlaceResult | null> {
    const params = new URLSearchParams({ access_token: this.token, session_token: this.session });
    const res = await this.doFetch(`${SEARCH_BASE}/retrieve/${encodeURIComponent(id)}?${params}`, {
      credentials: 'omit',
    });
    if (!res.ok) throw new Error(`Search failed (${res.status}).`);
    const parsed = z.safeParse(retrieveSchema, await res.json());
    if (!parsed.success) throw new Error('Search returned an unexpected answer.');
    const feature = parsed.data.features[0];
    this.endSession();
    if (!feature) return null;
    const [lng, lat] = feature.geometry.coordinates;
    return { name: feature.properties.name, point: { lng, lat } };
  }

  endSession(): void {
    this.session = newSessionToken();
  }
}

/** Demo places for the mock build. No network call is made. */
export const DEMO_PLACES: readonly (PlaceSuggestion & { point: LngLat })[] = [
  {
    id: 'demo-maharagama',
    name: 'Maharagama',
    detail: 'Colombo District, Western Province (demo)',
    point: { lng: 79.9265, lat: 6.8481 },
  },
  {
    id: 'demo-kandy',
    name: 'Kandy',
    detail: 'Kandy District, Central Province (demo)',
    point: { lng: 80.6337, lat: 7.2906 },
  },
  {
    id: 'demo-jaffna',
    name: 'Jaffna',
    detail: 'Jaffna District, Northern Province (demo)',
    point: { lng: 80.0074, lat: 9.6615 },
  },
];

export class DemoPlaceSearch implements PlaceSearch {
  readonly available = true;

  async suggest(query: string): Promise<PlaceSuggestion[]> {
    const q = query.trim().toLowerCase();
    if (q.length < SEARCH_MIN_CHARS) return [];
    const hits = DEMO_PLACES.filter((p) => `${p.name} ${p.detail}`.toLowerCase().includes(q));
    return (hits.length ? hits : DEMO_PLACES).map(({ id, name, detail }) => ({ id, name, detail }));
  }

  async retrieve(id: string): Promise<PlaceResult | null> {
    const place = DEMO_PLACES.find((p) => p.id === id);
    return place ? { name: place.name, point: place.point } : null;
  }

  endSession(): void {
    // No session to end in the demo.
  }
}

class NoPlaceSearch implements PlaceSearch {
  readonly available = false;
  async suggest(): Promise<PlaceSuggestion[]> {
    return [];
  }
  async retrieve(): Promise<PlaceResult | null> {
    return null;
  }
  endSession(): void {
    // Nothing to end.
  }
}

/** Picks the search: Mapbox when a public token is configured, the offline demo list in mock builds, otherwise none. */
@Injectable({ providedIn: 'root' })
export class PlaceSearchFactory {
  private readonly env = inject(BUILD_ENV);
  private readonly config = inject(RuntimeConfigService);
  private readonly doFetch = inject(PLACE_SEARCH_FETCH);

  create(): PlaceSearch {
    const map = this.config.config().map;
    if (map.provider === 'mapbox' && map.publicToken.length > 0)
      return new MapboxPlaceSearch(map.publicToken, this.doFetch);
    if (this.env.useMocks) return new DemoPlaceSearch();
    return new NoPlaceSearch();
  }
}
