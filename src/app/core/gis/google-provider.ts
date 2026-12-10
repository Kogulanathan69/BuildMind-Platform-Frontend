import {
  GisAvailability,
  GisCapability,
  GisError,
  GisProvider,
  GisRequestOptions,
  MapStyles,
  PlaceResult,
  PlaceSuggestion,
  SEARCH_MIN_CHARS,
  SRI_LANKA_BOUNDS,
  expandAbbreviations,
  withReliability,
  zoomForPlace,
} from './gis-provider';
import { GoogleMapsLoader } from './google-loader';

/** A slower debounce than the default: every Google suggestion request counts towards a bill. */
const GOOGLE_SEARCH_DEBOUNCE_MS = 600;
const SEARCH_BIAS_RADIUS_M = 50_000;
const MAX_SUGGESTIONS = 6;
/** The areas and roads people describe land by. Google accepts at most five types in one request. */
const AREA_TYPES = [
  'locality',
  'sublocality',
  'neighborhood',
  'route',
  'administrative_area_level_3',
];
const WHOLE_ISLAND = {
  south: SRI_LANKA_BOUNDS.minLat,
  west: SRI_LANKA_BOUNDS.minLng,
  north: SRI_LANKA_BOUNDS.maxLat,
  east: SRI_LANKA_BOUNDS.maxLng,
};

interface Prediction {
  readonly placeId: string;
  readonly mainText?: { readonly text: string } | null;
  readonly secondaryText?: { readonly text: string } | null;
  readonly types?: readonly string[];
  toPlace(): {
    location?: { lat(): number; lng(): number } | null;
    formattedAddress?: string | null;
    fetchFields(options: { fields: string[] }): Promise<unknown>;
  };
}

interface PlacesLibrary {
  AutocompleteSessionToken: new () => object;
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions(
      request: Record<string, unknown>,
    ): Promise<{ suggestions: readonly { placePrediction?: Prediction | null }[] }>;
  };
}

const round = (value: number): number => Math.round(value * 1e6) / 1e6;

const isArea = (p: Prediction): boolean =>
  !!p.types?.some(
    (t) =>
      t === 'route' ||
      t === 'geocode' ||
      t.startsWith('administrative_area') ||
      AREA_TYPES.includes(t) ||
      t.startsWith('sublocality'),
  );

const isMatch = (p: Prediction, input: string): boolean => {
  const text = `${p.mainText?.text ?? ''} ${p.secondaryText?.text ?? ''}`.toLowerCase();
  return input
    .toLowerCase()
    .split(/[\s,]+/)
    .every((word) => text.includes(word));
};

/**
 * Names that match what was typed come first, and among those villages, towns and roads come before
 * businesses. Otherwise Google's own order is kept, so a business or landmark search still works.
 */
function rank(predictions: readonly Prediction[], input: string): Prediction[] {
  const score = (p: Prediction) => (isMatch(p, input) ? 2 : 0) + (isArea(p) ? 1 : 0);
  const unique = new Map(predictions.map((p) => [p.placeId, p]));
  return [...unique.values()].sort((a, b) => score(b) - score(a)).slice(0, MAX_SUGGESTIONS);
}

/**
 * Google Maps: Places API (New) autocomplete limited to Sri Lanka, and the Maps JavaScript API for the
 * map itself. Boundary drawing is deliberately absent: Google's terms do not allow content to be traced
 * from its maps. Nothing from a Google result is stored; a result only moves the map.
 */
export class GoogleMapsGisProvider implements GisProvider {
  readonly id = 'google';
  readonly label = 'Google Maps';
  readonly searchDebounceMs = GOOGLE_SEARCH_DEBOUNCE_MS;
  readonly capabilities: ReadonlySet<GisCapability>;
  private session: object | null = null;
  private readonly predictions = new Map<string, Prediction>();

  constructor(
    private readonly key: string,
    mapId: string,
    private readonly load: GoogleMapsLoader,
  ) {
    // The current markers cannot be drawn without a Map ID.
    this.capabilities = new Set<GisCapability>(
      mapId ? ['addressSearch', 'mapRendering', 'satelliteImagery'] : ['addressSearch'],
    );
  }

  availability(): GisAvailability {
    return this.key.length > 0 ? 'READY' : 'NOT_CONFIGURED';
  }

  styles(): MapStyles {
    return { satellite: 'hybrid', streets: 'roadmap' };
  }

  renderToken(): string | null {
    return this.key.length > 0 ? this.key : null;
  }

  /** One attempt only: a retry would be another billed request. */
  private once<T>(run: () => Promise<T>, options: GisRequestOptions): Promise<T> {
    return withReliability(
      this.id,
      (signal) =>
        new Promise<T>((resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
          run().then(
            (value) => (signal.aborted ? reject(new Error('aborted')) : resolve(value)),
            (error: unknown) => reject(this.explain(error)),
          );
        }),
      { signal: options.signal, attempts: 1 },
    );
  }

  private explain(error: unknown): GisError {
    const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
    if (/denied|not been used|not enabled|disabled|api.?key|referer|billing|403/i.test(text))
      return new GisError('PROVIDER_REJECTED', 'Google Maps rejected the request.', this.id);
    if (/exhausted|quota|over_query_limit|429/i.test(text))
      return new GisError('RATE_LIMITED', 'Google Maps is rate limiting requests.', this.id);
    return new GisError('NETWORK', 'Google Maps could not be reached.', this.id);
  }

  private async places(): Promise<PlacesLibrary> {
    return (await (await this.load(this.key)).importLibrary('places')) as PlacesLibrary;
  }

  async suggest(query: string, options: GisRequestOptions): Promise<PlaceSuggestion[]> {
    const typed = query.trim();
    if (typed.length < SEARCH_MIN_CHARS) return [];
    const input = expandAbbreviations(typed).slice(0, 256);
    return this.once(async () => {
      const places = await this.places();
      this.session ??= new places.AutocompleteSessionToken();
      const near = options.near;
      const request = {
        input,
        sessionToken: this.session,
        includedRegionCodes: ['lk'],
        language: 'en',
        region: 'lk',
        locationBias: near
          ? { center: { lat: near.lat, lng: near.lng }, radius: SEARCH_BIAS_RADIUS_M }
          : WHOLE_ISLAND,
      };
      const search = async (extra: object): Promise<Prediction[]> => {
        const found = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          ...request,
          ...extra,
        });
        return found.suggestions.flatMap((s) => (s.placePrediction ? [s.placePrediction] : []));
      };
      let found = await search({});
      // A second billed request only when no matching village, town or road came back.
      if (!found.some((p) => isArea(p) && isMatch(p, input)) && !options.signal?.aborted)
        found = [...(await search({ includedPrimaryTypes: AREA_TYPES }).catch(() => [])), ...found];
      return rank(found, input).map((p) => {
        this.predictions.set(p.placeId, p);
        return {
          id: p.placeId,
          name: p.mainText?.text ?? '',
          detail: p.secondaryText?.text ?? '',
        };
      });
    }, options);
  }

  /**
   * Asks for the location and address only, both in Google's cheapest detail tier; the request closes
   * the search session.
   */
  async retrieve(id: string, options: GisRequestOptions): Promise<PlaceResult | null> {
    const prediction = this.predictions.get(id);
    if (!prediction) return null;
    const result = await this.once(async () => {
      const place = prediction.toPlace();
      await place.fetchFields({ fields: ['location', 'formattedAddress'] });
      const at = place.location;
      return at
        ? {
            name: prediction.mainText?.text ?? '',
            point: { lat: round(at.lat()), lng: round(at.lng()) },
            address: place.formattedAddress ?? undefined,
            zoom: zoomForPlace(prediction.types ?? []),
          }
        : null;
    }, options);
    this.endSession();
    return result;
  }

  private unsupported(): never {
    throw new GisError('NOT_SUPPORTED', 'Geocoding is not used with Google Maps.', this.id);
  }

  async geocode(): Promise<PlaceResult | null> {
    this.unsupported();
  }

  async reverseGeocode(): Promise<PlaceResult | null> {
    this.unsupported();
  }

  endSession(): void {
    this.session = null;
    this.predictions.clear();
  }
}
