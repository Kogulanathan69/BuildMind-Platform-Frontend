import {
  GisAvailability,
  GisCapability,
  GisError,
  GisProvider,
  LngLat,
  MapStyles,
  PlaceResult,
  PlaceSuggestion,
  SEARCH_MIN_CHARS,
} from './gis-provider';

/**
 * Google Maps: prepared, deliberately inert. Google Maps is ON HOLD, so this provider is never selectable, loads
 * no script, asks for no credential and bills nothing. It exists so the seam is real — when the hold is lifted,
 * only the bodies below and the runtime-config enum change.
 */
export class GoogleMapsGisProvider implements GisProvider {
  readonly id = 'google';
  readonly label = 'Google Maps (on hold)';
  /** Declared empty on purpose: capability detection must report what the build can do today, not one day. */
  readonly capabilities: ReadonlySet<GisCapability> = new Set<GisCapability>();

  availability(): GisAvailability {
    return 'ON_HOLD';
  }

  styles(): MapStyles {
    return { satellite: null, streets: '' };
  }

  renderToken(): string | null {
    return null;
  }

  private refuse(): never {
    throw new GisError(
      'ON_HOLD',
      'Google Maps is on hold for BuildMind and is not activated.',
      this.id,
    );
  }

  async suggest(): Promise<PlaceSuggestion[]> {
    this.refuse();
  }
  async retrieve(): Promise<PlaceResult | null> {
    this.refuse();
  }
  async geocode(): Promise<PlaceResult | null> {
    this.refuse();
  }
  async reverseGeocode(): Promise<PlaceResult | null> {
    this.refuse();
  }
  endSession(): void {
    // Nothing is open.
  }
}

export interface TestPlace extends PlaceSuggestion {
  readonly point: LngLat;
}

/** Fixed places for the test and demo provider. Clearly labelled; never presented as survey data. */
export const TEST_PLACES: readonly TestPlace[] = [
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

/**
 * Deterministic offline provider, chosen only when it is configured explicitly (`map.provider = "test"`) or in a
 * demo build. It makes no network call and no billed request, so integration tests and demos are repeatable.
 * It renders no imagery and says so, rather than showing a blank tile and letting it pass for a photograph.
 */
export class TestGisProvider implements GisProvider {
  readonly id = 'test';
  readonly label = 'Test provider (demo data)';
  readonly capabilities: ReadonlySet<GisCapability> = new Set<GisCapability>([
    'addressSearch',
    'forwardGeocode',
    'reverseGeocode',
    'boundaryDrawing',
  ]);

  constructor(private readonly places: readonly TestPlace[] = TEST_PLACES) {}

  availability(): GisAvailability {
    return 'READY';
  }

  styles(): MapStyles {
    return { satellite: null, streets: '' };
  }

  renderToken(): string | null {
    return null;
  }

  async suggest(query: string): Promise<PlaceSuggestion[]> {
    const q = query.trim().toLowerCase();
    if (q.length < SEARCH_MIN_CHARS) return [];
    const hits = this.places.filter((p) => `${p.name} ${p.detail}`.toLowerCase().includes(q));
    return (hits.length ? hits : this.places).map(({ id, name, detail }) => ({ id, name, detail }));
  }

  async retrieve(id: string): Promise<PlaceResult | null> {
    const place = this.places.find((p) => p.id === id);
    return place ? { name: place.name, point: place.point } : null;
  }

  async geocode(address: string): Promise<PlaceResult | null> {
    const [first] = await this.suggest(address);
    return first ? this.retrieve(first.id) : null;
  }

  async reverseGeocode(point: LngLat): Promise<PlaceResult | null> {
    let best: TestPlace | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const place of this.places) {
      const d = Math.hypot(place.point.lng - point.lng, place.point.lat - point.lat);
      if (d < bestDistance) [best, bestDistance] = [place, d];
    }
    return best ? { name: best.name, point: best.point } : null;
  }

  endSession(): void {
    // No session to end.
  }
}

/** No provider at all: every capability is absent and every call fails explicitly. */
export class NoGisProvider implements GisProvider {
  readonly id = 'none';
  readonly label = 'No map provider';
  readonly capabilities: ReadonlySet<GisCapability> = new Set<GisCapability>();

  availability(): GisAvailability {
    return 'NOT_CONFIGURED';
  }
  styles(): MapStyles {
    return { satellite: null, streets: '' };
  }
  renderToken(): string | null {
    return null;
  }
  private refuse(): never {
    throw new GisError('NOT_CONFIGURED', 'No map provider is configured.', this.id);
  }
  async suggest(): Promise<PlaceSuggestion[]> {
    return [];
  }
  async retrieve(): Promise<PlaceResult | null> {
    return null;
  }
  async geocode(): Promise<PlaceResult | null> {
    this.refuse();
  }
  async reverseGeocode(): Promise<PlaceResult | null> {
    this.refuse();
  }
  endSession(): void {
    // Nothing to end.
  }
}
