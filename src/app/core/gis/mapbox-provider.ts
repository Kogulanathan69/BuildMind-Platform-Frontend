import * as z from 'zod/mini';
import {
  GisAvailability,
  GisCapability,
  GisError,
  GisProvider,
  GisRequestOptions,
  LngLat,
  MapStyles,
  PlaceResult,
  PlaceSuggestion,
  SEARCH_MIN_CHARS,
  expandAbbreviations,
  withReliability,
  zoomForPlace,
} from './gis-provider';

const SEARCH_BASE = 'https://api.mapbox.com/search/searchbox/v1';
const GEOCODE_BASE = 'https://api.mapbox.com/search/geocode/v6';
export const MAPBOX_SATELLITE_STYLE = 'mapbox://styles/mapbox/satellite-streets-v12';
export const MAPBOX_STREET_STYLE = 'mapbox://styles/mapbox/streets-v12';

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
      properties: z.object({
        name: z.string(),
        full_address: z.nullish(z.string()),
        place_formatted: z.nullish(z.string()),
        feature_type: z.nullish(z.string()),
      }),
    }),
  ),
});

const geocodeSchema = z.object({
  features: z.array(
    z.object({
      geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }),
      properties: z.object({
        name: z.optional(z.string()),
        full_address: z.optional(z.string()),
        place_formatted: z.optional(z.string()),
      }),
    }),
  ),
});

const newSessionToken = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;

/**
 * Mapbox provider: Search Box for suggestions (it returns the temples, schools and junctions people in Sri Lanka
 * use to describe where land is) and Geocoding v6 for forward and reverse geocoding. Requests carry the public
 * token only and never the BuildMind session.
 */
export class MapboxGisProvider implements GisProvider {
  readonly id = 'mapbox';
  readonly label = 'Mapbox';
  readonly capabilities: ReadonlySet<GisCapability> = new Set<GisCapability>([
    'addressSearch',
    'forwardGeocode',
    'reverseGeocode',
    'mapRendering',
    'satelliteImagery',
    'boundaryDrawing',
  ]);
  private session = newSessionToken();

  constructor(
    private readonly token: string,
    private readonly doFetch: typeof fetch,
  ) {}

  availability(): GisAvailability {
    return this.token.length > 0 ? 'READY' : 'NOT_CONFIGURED';
  }

  styles(): MapStyles {
    return { satellite: MAPBOX_SATELLITE_STYLE, streets: MAPBOX_STREET_STYLE };
  }

  renderToken(): string | null {
    return this.token.length > 0 ? this.token : null;
  }

  private async json<T>(
    url: string,
    schema: z.ZodMiniType<T>,
    options: GisRequestOptions,
  ): Promise<T> {
    return withReliability(
      this.id,
      async (signal) => {
        const res = await this.doFetch(url, { credentials: 'omit', signal });
        if (res.status === 429) {
          const after = Number(res.headers?.get?.('retry-after') ?? '');
          throw new GisError(
            'RATE_LIMITED',
            'The map service is rate limiting requests.',
            this.id,
            Number.isFinite(after) && after > 0 ? after * 1000 : undefined,
          );
        }
        if (res.status === 401 || res.status === 403)
          throw new GisError('PROVIDER_REJECTED', 'The map service rejected the request.', this.id);
        if (!res.ok)
          throw new GisError('NETWORK', `The map service failed (${res.status}).`, this.id);
        const parsed = z.safeParse(schema, await res.json());
        if (!parsed.success)
          throw new GisError(
            'UNEXPECTED_RESPONSE',
            'The map service answered in an unexpected shape.',
            this.id,
          );
        return parsed.data;
      },
      { signal: options.signal },
    );
  }

  private require(): void {
    if (this.availability() !== 'READY')
      throw new GisError('NOT_CONFIGURED', 'No map provider is configured.', this.id);
  }

  async suggest(query: string, options: GisRequestOptions): Promise<PlaceSuggestion[]> {
    const q = query.trim();
    if (q.length < SEARCH_MIN_CHARS) return [];
    this.require();
    const near = options.near;
    const params = new URLSearchParams({
      q: expandAbbreviations(q).slice(0, 256),
      access_token: this.token,
      session_token: this.session,
      country: 'lk',
      limit: '6',
      language: 'en',
      ...(near ? { proximity: `${near.lng},${near.lat}` } : {}),
    });
    const data = await this.json(`${SEARCH_BASE}/suggest?${params}`, suggestSchema, options);
    return data.suggestions.map((s) => ({
      id: s.mapbox_id,
      name: s.name,
      detail: s.place_formatted ?? s.full_address ?? '',
    }));
  }

  async retrieve(id: string, options: GisRequestOptions): Promise<PlaceResult | null> {
    this.require();
    const params = new URLSearchParams({ access_token: this.token, session_token: this.session });
    const data = await this.json(
      `${SEARCH_BASE}/retrieve/${encodeURIComponent(id)}?${params}`,
      retrieveSchema,
      options,
    );
    this.endSession();
    const feature = data.features[0];
    if (!feature) return null;
    const [lng, lat] = feature.geometry.coordinates;
    const p = feature.properties;
    return {
      name: p.name,
      point: { lng, lat },
      address: p.full_address ?? p.place_formatted ?? undefined,
      zoom: zoomForPlace(p.feature_type ? [p.feature_type] : []),
    };
  }

  async geocode(address: string, options: GisRequestOptions): Promise<PlaceResult | null> {
    const q = address.trim();
    if (q.length < SEARCH_MIN_CHARS) return null;
    this.require();
    const params = new URLSearchParams({
      q: q.slice(0, 256),
      access_token: this.token,
      country: 'lk',
      limit: '1',
      language: 'en',
    });
    return this.firstFeature(`${GEOCODE_BASE}/forward?${params}`, options);
  }

  async reverseGeocode(point: LngLat, options: GisRequestOptions): Promise<PlaceResult | null> {
    this.require();
    const params = new URLSearchParams({
      longitude: String(point.lng),
      latitude: String(point.lat),
      access_token: this.token,
      limit: '1',
      language: 'en',
    });
    return this.firstFeature(`${GEOCODE_BASE}/reverse?${params}`, options);
  }

  private async firstFeature(url: string, options: GisRequestOptions): Promise<PlaceResult | null> {
    const data = await this.json(url, geocodeSchema, options);
    const feature = data.features[0];
    if (!feature) return null;
    const [lng, lat] = feature.geometry.coordinates;
    const p = feature.properties;
    return { name: p.name ?? p.place_formatted ?? p.full_address ?? '', point: { lng, lat } };
  }

  endSession(): void {
    this.session = newSessionToken();
  }
}
