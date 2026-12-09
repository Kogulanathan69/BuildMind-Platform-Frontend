/**
 * Provider-independent GIS architecture (WP01).
 *
 * Everything the application needs from a map vendor is expressed here, so a provider can be replaced without
 * touching land capture, requirements or architectural generation. A provider declares what it can actually do;
 * the application asks (`capabilities`) instead of assuming, and degrades honestly when something is missing.
 *
 * Adding a provider: implement `GisProvider`, declare its real capabilities, return `GisError` for anything it
 * cannot do, register it in `GIS_PROVIDERS`, and extend the `map.provider` runtime-config enum. Nothing else in
 * the application needs to change.
 *
 * Land integrity: nothing here writes land. A search result or a reverse-geocoded name only moves the map or
 * prefills a label; the confirmed parcel geometry, its coordinate reference system, survey provenance, edge
 * roles and north bearing are the server's and are never recomputed from a provider's answer. Satellite imagery
 * and a boundary traced on it are not a cadastral survey, and are never presented as one.
 */

/** Longitude first, like GeoJSON. */
export interface LngLat {
  readonly lng: number;
  readonly lat: number;
}

export type GisCapability =
  | 'addressSearch'
  | 'forwardGeocode'
  | 'reverseGeocode'
  | 'mapRendering'
  | 'satelliteImagery'
  | 'boundaryDrawing';

/** Why a provider is not usable right now. `ON_HOLD` is a decision, not a fault. */
export type GisAvailability = 'READY' | 'NOT_CONFIGURED' | 'ON_HOLD' | 'UNAVAILABLE';

export type GisErrorKind =
  | 'NOT_SUPPORTED'
  | 'NOT_CONFIGURED'
  | 'ON_HOLD'
  | 'TIMEOUT'
  | 'CANCELLED'
  | 'RATE_LIMITED'
  | 'NETWORK'
  | 'PROVIDER_REJECTED'
  | 'UNEXPECTED_RESPONSE';

/** An explicit failure. A provider never answers a question it could not answer with an invented result. */
export class GisError extends Error {
  constructor(
    readonly kind: GisErrorKind,
    message: string,
    readonly provider: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'GisError';
  }

  /** Retrying only makes sense for a failure that may pass on its own. */
  get retryable(): boolean {
    return this.kind === 'NETWORK' || this.kind === 'TIMEOUT' || this.kind === 'RATE_LIMITED';
  }
}

export interface PlaceSuggestion {
  readonly id: string;
  readonly name: string;
  readonly detail: string;
}

/** A retrieved or geocoded place. It moves the map; it is never saved as the land location by itself. */
export interface PlaceResult {
  readonly name: string;
  readonly point: LngLat;
  /** The provider's formatted address, for display only. */
  readonly address?: string;
  /** How close the map should look: a district is wider than a road or a building. */
  readonly zoom?: number;
}

export interface GisRequestOptions {
  /** Bias results towards this point when the provider supports it. */
  readonly near?: LngLat;
  readonly signal?: AbortSignal;
}

/** Style identifiers a map renderer understands, plus whether the provider really has imagery. */
export interface MapStyles {
  readonly satellite: string | null;
  readonly streets: string;
}

export interface GisProvider {
  readonly id: string;
  readonly label: string;
  /** Exactly what this provider can do in this build. Never aspirational. */
  readonly capabilities: ReadonlySet<GisCapability>;
  /** How long to wait after typing before searching, when the default is too eager. */
  readonly searchDebounceMs?: number;
  /** Whether the provider can be used right now, and why not when it cannot. */
  availability(): GisAvailability;
  /** Style ids for the map renderer; null satellite means imagery is genuinely unavailable. */
  styles(): MapStyles;
  /** The credential the renderer needs, or null when the provider needs none. */
  renderToken(): string | null;
  suggest(query: string, options: GisRequestOptions): Promise<PlaceSuggestion[]>;
  retrieve(id: string, options: GisRequestOptions): Promise<PlaceResult | null>;
  /** Forward geocoding: a free-text address to a point. */
  geocode(address: string, options: GisRequestOptions): Promise<PlaceResult | null>;
  /** Reverse geocoding: a point to a place name, for prefilling the locality label only. */
  reverseGeocode(point: LngLat, options: GisRequestOptions): Promise<PlaceResult | null>;
  /** Ends a billing session after a place is chosen or the search is abandoned. */
  endSession(): void;
}

const ABBREVIATIONS: Readonly<Record<string, string>> = {
  rd: 'Road',
  mw: 'Mawatha',
  mwt: 'Mawatha',
  jn: 'Junction',
  jct: 'Junction',
  ln: 'Lane',
  gdns: 'Gardens',
};

/** Spells out the road abbreviations used in Sri Lankan addresses. "St" is left alone: it is also "Saint". */
export function expandAbbreviations(query: string): string {
  return query.replace(
    /\b(rd|mwt|mw|jn|jct|ln|gdns)\b\.?/gi,
    (_all, short: string) => ABBREVIATIONS[short.toLowerCase()]!,
  );
}

/** A map zoom that suits the kind of place, from Google's `types` or Mapbox's `feature_type`. */
export function zoomForPlace(types: readonly string[]): number | undefined {
  if (!types.length) return undefined;
  const any = (...names: string[]) => types.some((t) => names.includes(t));
  if (any('administrative_area_level_1', 'administrative_area_level_2', 'region', 'district'))
    return 11;
  if (any('route', 'street')) return 17;
  if (any('premise', 'street_address', 'address', 'establishment', 'point_of_interest', 'poi'))
    return 18;
  return 15;
}

export const SEARCH_MIN_CHARS = 3;
export const SEARCH_DEBOUNCE_MS = 350;
export const GIS_TIMEOUT_MS = 8000;
export const GIS_MAX_ATTEMPTS = 3;

/** Rough Sri Lanka box. Used only for a soft warning, never to block a save. */
export const SRI_LANKA_BOUNDS = { minLat: 5.7, maxLat: 10.1, minLng: 79.4, maxLng: 82.1 } as const;

export function isInSriLanka(point: LngLat): boolean {
  const b = SRI_LANKA_BOUNDS;
  return (
    point.lat >= b.minLat && point.lat <= b.maxLat && point.lng >= b.minLng && point.lng <= b.maxLng
  );
}

export function isValidPoint(point: LngLat): boolean {
  return (
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    point.lat >= -90 &&
    point.lat <= 90 &&
    point.lng >= -180 &&
    point.lng <= 180
  );
}

/**
 * Runs one provider call with a timeout, caller cancellation and bounded retries.
 *
 * Only a failure that can pass on its own is retried, and a rate limit is honoured with the provider's own
 * delay. A cancelled call never resolves with a result, so a late answer cannot overwrite a newer one.
 */
export async function withReliability<T>(
  provider: string,
  run: (signal: AbortSignal) => Promise<T>,
  options: {
    signal?: AbortSignal;
    timeoutMs?: number;
    attempts?: number;
    sleep?: (ms: number) => Promise<void>;
  } = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? GIS_TIMEOUT_MS;
  const attempts = options.attempts ?? GIS_MAX_ATTEMPTS;
  const sleep = options.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  let lastError: GisError | null = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (options.signal?.aborted)
      throw new GisError('CANCELLED', 'The request was cancelled.', provider);
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    options.signal?.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await run(controller.signal);
    } catch (error) {
      const failure =
        error instanceof GisError
          ? error
          : options.signal?.aborted
            ? new GisError('CANCELLED', 'The request was cancelled.', provider)
            : controller.signal.aborted
              ? new GisError('TIMEOUT', 'The map service did not answer in time.', provider)
              : new GisError('NETWORK', 'The map service could not be reached.', provider);
      if (failure.kind === 'CANCELLED' || !failure.retryable || attempt === attempts) throw failure;
      lastError = failure;
      await sleep(failure.retryAfterMs ?? 250 * attempt);
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onAbort);
    }
  }
  throw lastError ?? new GisError('UNEXPECTED_RESPONSE', 'The map service failed.', provider);
}
