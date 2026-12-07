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
  withReliability,
} from './gis-provider';
import { GoogleMapsLoader } from './google-loader';

/** A slower debounce than the default: every Google suggestion request counts towards a bill. */
const GOOGLE_SEARCH_DEBOUNCE_MS = 600;
const SEARCH_BIAS_RADIUS_M = 50_000;

interface Prediction {
  readonly placeId: string;
  readonly mainText?: { readonly text: string } | null;
  readonly secondaryText?: { readonly text: string } | null;
  toPlace(): {
    location?: { lat(): number; lng(): number } | null;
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
    const input = query.trim().slice(0, 256);
    if (input.length < SEARCH_MIN_CHARS) return [];
    return this.once(async () => {
      const places = await this.places();
      this.session ??= new places.AutocompleteSessionToken();
      const near = options.near;
      const { suggestions } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input,
        sessionToken: this.session,
        includedRegionCodes: ['lk'],
        language: 'en',
        region: 'lk',
        ...(near
          ? {
              locationBias: {
                center: { lat: near.lat, lng: near.lng },
                radius: SEARCH_BIAS_RADIUS_M,
              },
            }
          : {}),
      });
      return suggestions.flatMap(({ placePrediction: p }) => {
        if (!p) return [];
        this.predictions.set(p.placeId, p);
        return [
          { id: p.placeId, name: p.mainText?.text ?? '', detail: p.secondaryText?.text ?? '' },
        ];
      });
    }, options);
  }

  /** Asks for the location only, which is the cheapest detail request and closes the search session. */
  async retrieve(id: string, options: GisRequestOptions): Promise<PlaceResult | null> {
    const prediction = this.predictions.get(id);
    if (!prediction) return null;
    const result = await this.once(async () => {
      const place = prediction.toPlace();
      await place.fetchFields({ fields: ['location'] });
      const at = place.location;
      return at
        ? {
            name: prediction.mainText?.text ?? '',
            point: { lat: round(at.lat()), lng: round(at.lng()) },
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
