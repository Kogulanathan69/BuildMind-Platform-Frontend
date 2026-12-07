import { Injectable, computed, inject, signal } from '@angular/core';
import { BUILD_ENV } from '../config/build-env.token';
import { RuntimeConfigService } from '../config/runtime-config.service';
import {
  GisAvailability,
  GisCapability,
  GisError,
  GisProvider,
  GisRequestOptions,
  LngLat,
  PlaceResult,
  PlaceSuggestion,
} from './gis-provider';
import { MapboxGisProvider } from './mapbox-provider';
import { NoGisProvider, TestGisProvider } from './other-providers';
import { GOOGLE_MAPS_LOADER } from './google-loader';
import { GoogleMapsGisProvider } from './google-provider';
import { GIS_FETCH } from './gis-fetch.token';

/** What the application may rely on right now. Asked, never assumed. */
export interface GisStatus {
  readonly providerId: string;
  readonly label: string;
  readonly availability: GisAvailability;
  readonly capabilities: readonly GisCapability[];
  /** Human-readable reason when the provider cannot be used. */
  readonly reason: string | null;
}

const REASONS: Record<GisAvailability, string | null> = {
  READY: null,
  NOT_CONFIGURED: 'No map provider is configured for this environment.',
  ON_HOLD: 'This map provider is on hold and is not activated.',
  UNAVAILABLE: 'The map provider is not reachable at the moment.',
};

/**
 * The application's single entry point to GIS. It selects a provider from the runtime configuration, reports
 * what that provider can actually do, and passes calls through with cancellation. Nothing here decides land:
 * results move the map or prefill a label, and the server stays the authority on confirmed geometry.
 */
@Injectable({ providedIn: 'root' })
export class GisService {
  private readonly env = inject(BUILD_ENV);
  private readonly config = inject(RuntimeConfigService);
  private readonly doFetch = inject(GIS_FETCH);
  private readonly loadGoogle = inject(GOOGLE_MAPS_LOADER);
  private readonly degraded = signal<string | null>(null);

  readonly provider = computed<GisProvider>(() => this.select());
  readonly status = computed<GisStatus>(() => {
    const p = this.provider();
    const availability = this.degraded() ? 'UNAVAILABLE' : p.availability();
    return {
      providerId: p.id,
      label: p.label,
      availability,
      capabilities: [...p.capabilities].sort(),
      reason: this.degraded() ?? REASONS[availability],
    };
  });

  supports(capability: GisCapability): boolean {
    return this.status().availability === 'READY' && this.provider().capabilities.has(capability);
  }

  private select(): GisProvider {
    const map = this.config.config().map;
    switch (map.provider) {
      case 'mapbox':
        return map.publicToken.length > 0
          ? new MapboxGisProvider(map.publicToken, this.doFetch)
          : new NoGisProvider();
      case 'test':
        return new TestGisProvider();
      case 'google':
        return map.googleApiKey
          ? new GoogleMapsGisProvider(map.googleApiKey, map.googleMapId ?? '', this.loadGoogle)
          : new NoGisProvider();
      default:
        return this.env.useMocks ? new TestGisProvider() : new NoGisProvider();
    }
  }

  /** Marks the provider unavailable after a failure that is not the caller's fault, so the UI can degrade. */
  private note(error: unknown): never {
    if (error instanceof GisError && (error.kind === 'NETWORK' || error.kind === 'TIMEOUT'))
      this.degraded.set(
        'The map service could not be reached; the map and search are unavailable.',
      );
    throw error;
  }

  /** Clears a degraded state so the next attempt is made for real. */
  retry(): void {
    this.degraded.set(null);
  }

  private async guard<T>(capability: GisCapability, run: () => Promise<T>): Promise<T> {
    const provider = this.provider();
    if (!provider.capabilities.has(capability))
      throw new GisError(
        provider.availability() === 'ON_HOLD' ? 'ON_HOLD' : 'NOT_SUPPORTED',
        `${provider.label} does not provide ${capability}.`,
        provider.id,
      );
    try {
      const value = await run();
      this.degraded.set(null);
      return value;
    } catch (error) {
      return this.note(error);
    }
  }

  suggest(query: string, options: GisRequestOptions = {}): Promise<PlaceSuggestion[]> {
    return this.guard('addressSearch', () => this.provider().suggest(query, options));
  }

  retrieve(id: string, options: GisRequestOptions = {}): Promise<PlaceResult | null> {
    return this.guard('addressSearch', () => this.provider().retrieve(id, options));
  }

  geocode(address: string, options: GisRequestOptions = {}): Promise<PlaceResult | null> {
    return this.guard('forwardGeocode', () => this.provider().geocode(address, options));
  }

  reverseGeocode(point: LngLat, options: GisRequestOptions = {}): Promise<PlaceResult | null> {
    return this.guard('reverseGeocode', () => this.provider().reverseGeocode(point, options));
  }

  endSession(): void {
    this.provider().endSession();
  }
}
