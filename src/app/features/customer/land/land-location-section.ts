import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  InjectionToken,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { AppError } from '../../../core/api/app-error';
import { RuntimeConfigService } from '../../../core/config/runtime-config.service';
import { Button } from '../../../shared/ui/button/button';
import { Icon } from '../../../shared/ui/icon/icon';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { CustomerApi, LandGeometry } from '../customer-api';
import {
  LOCALITY_MAX,
  LngLat,
  carryOver,
  isInSriLanka,
  locationErrorMessage,
  locationProblems,
  reapplyEdgeRoles,
  roundCoordinate,
  savedPoint,
  userSelectedLocation,
} from './land-location';
import { GoogleLandMap } from './google-land-map';
import { LandMap, MapView } from './land-map';
import {
  GisError,
  GisService,
  PlaceResult,
  PlaceSuggestion,
  SEARCH_DEBOUNCE_MS,
  SEARCH_MIN_CHARS,
} from '../../../core/gis';

/** Seam for tests: the browser's geolocation, or null where it does not exist. */
/** A confirmed pin waiting for the first boundary save. */
export interface StagedLocation {
  readonly localityName: string;
  readonly point: LngLat;
}

export const GEOLOCATION = new InjectionToken<Geolocation | null>('GEOLOCATION', {
  providedIn: 'root',
  factory: () =>
    typeof navigator !== 'undefined' && 'geolocation' in navigator ? navigator.geolocation : null,
});

/**
 * Where the land is. Search only moves the map; the customer places the pin, names the area and confirms
 * it themselves. The saved location is always `UserSelected` and never verified (develop
 * `LandLocationHttpInput`). Saving writes a new land revision, carrying the survey link and the reported
 * area over unchanged.
 */
@Component({
  selector: 'bm-land-location-section',
  imports: [FormsModule, Button, FormAlert, LandMap, GoogleLandMap, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './land-location-section.html',
  styleUrl: './land-location-section.css',
})
export class LandLocationSection {
  readonly projectId = input.required<string>();
  /** The current land revision; null before a boundary exists. */
  readonly land = input<LandGeometry | null>(null);
  /** A location chosen earlier in this visit but not yet saved (no land revision yet). */
  readonly staged = input<StagedLocation | null>(null);
  /** A place suggested from the survey's address. It only moves the pin; nothing is saved until the customer confirms. */
  readonly suggestion = input<StagedLocation | null>(null);
  readonly saved = output<LandGeometry>();
  /**
   * Without a land revision the backend has nowhere to store a location on its own (PUT land needs a
   * boundary), so the confirmed pin is handed to the page and saved with the boundary.
   */
  readonly stage = output<StagedLocation>();
  readonly reload = output<void>();
  protected readonly mapView = signal<MapView>('satellite');
  protected readonly satelliteBlocked = signal(false);

  protected onSatelliteUnavailable(): void {
    this.satelliteBlocked.set(true);
    this.mapView.set('streets');
  }
  protected readonly suggested = signal(false);

  private readonly api = inject(CustomerApi);
  private readonly config = inject(RuntimeConfigService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly geolocation = inject(GEOLOCATION);
  protected readonly gis = inject(GisService);
  protected readonly searchAvailable = computed(() => this.gis.supports('addressSearch'));
  protected readonly minChars = SEARCH_MIN_CHARS;
  protected readonly localityMax = LOCALITY_MAX;

  /** The renderer's credential comes from the selected provider, never from a provider-specific lookup. */
  protected readonly mapToken = computed(() =>
    this.gis.supports('mapRendering') ? this.gis.provider().renderToken() : null,
  );
  protected readonly googleMode = computed(() => this.gis.provider().id === 'google');
  protected readonly googleMapId = computed(() => this.config.config().map.googleMapId ?? '');
  protected readonly current = computed(() => this.land()?.location ?? null);

  protected readonly pin = signal<LngLat | null>(null);
  protected readonly lookAt = signal<(LngLat & { zoom?: number }) | null>(null);
  /** The chosen search result. It is shown on the map and is never the property pin by itself. */
  protected readonly preview = signal<PlaceResult | null>(null);
  private readonly mapBox = viewChild<ElementRef<HTMLElement>>('mapBox');
  protected readonly latText = signal<string>('');
  protected readonly lngText = signal<string>('');
  protected readonly locality = signal('');
  protected readonly confirmed = signal(false);
  protected readonly query = signal('');
  protected readonly suggestions = signal<readonly PlaceSuggestion[]>([]);
  protected readonly searchMessage = signal<string | null>(null);
  protected readonly locating = signal(false);
  protected readonly locateMessage = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);
  protected readonly conflict = signal(false);
  protected readonly savedNote = signal<string | null>(null);

  protected readonly problems = computed(() => locationProblems(this.locality(), this.pin()));
  protected readonly canSave = computed(
    () => this.confirmed() && this.problems().length === 0 && !this.saving(),
  );
  protected readonly outsideSriLanka = computed(() => {
    const p = this.pin();
    return !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && !isInSriLanka(p);
  });

  private timer: ReturnType<typeof setTimeout> | null = null;
  private searchSerial = 0;
  private inFlight: AbortController | null = null;

  constructor() {
    // Start from the saved location of whichever land revision is shown.
    effect(() => {
      const land = this.land();
      const staged = this.staged();
      const suggestion = this.suggestion();
      untracked(() => {
        const hint = !land?.location && !staged ? suggestion : null;
        const point = land ? savedPoint(land) : (staged?.point ?? hint?.point ?? null);
        this.locality.set(
          land?.location?.localityName ?? staged?.localityName ?? hint?.localityName ?? '',
        );
        this.suggested.set(!!hint && !(land ? savedPoint(land) : staged?.point));
        this.showPin(point);
        this.lookAt.set(point);
        this.preview.set(null);
        this.confirmed.set(false);
      });
    });
    this.destroyRef.onDestroy(() => {
      if (this.timer) clearTimeout(this.timer);
      this.gis.endSession();
    });
  }

  protected setPin(point: LngLat): void {
    this.showPin(point);
    this.clearPreview();
    this.confirmed.set(false);
    this.savedNote.set(null);
  }

  protected setCoordinate(axis: 'lat' | 'lng', value: unknown): void {
    const text = value === null || value === undefined ? '' : String(value);
    (axis === 'lat' ? this.latText : this.lngText).set(text);
    const lat = Number(this.latText());
    const lng = Number(this.lngText());
    const complete = this.latText() !== '' && this.lngText() !== '';
    this.pin.set(complete && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null);
    this.clearPreview();
    this.confirmed.set(false);
    this.savedNote.set(null);
  }

  /** Plain wording for a provider failure, so the page degrades instead of going silent. */
  private gisMessage(error: unknown): string {
    if (!(error instanceof GisError)) return 'Search is not available right now.';
    switch (error.kind) {
      case 'ON_HOLD':
      case 'NOT_SUPPORTED':
      case 'NOT_CONFIGURED':
        return 'Place search is not available in this environment. Move the map or type the coordinates.';
      case 'RATE_LIMITED':
        return 'The map service is busy. Wait a moment, then search again.';
      case 'TIMEOUT':
      case 'NETWORK':
        return 'The map service could not be reached. Move the map or type the coordinates.';
      default:
        return 'Search could not be completed. Move the map or type the coordinates.';
    }
  }

  /** A new search cancels the one before it, so a late answer can never replace a newer one. */
  private abortSearch(): AbortController {
    this.inFlight?.abort();
    this.inFlight = new AbortController();
    return this.inFlight;
  }

  protected onQuery(value: string): void {
    this.query.set(value ?? '');
    this.searchMessage.set(null);
    if (this.timer) clearTimeout(this.timer);
    const q = this.query().trim();
    if (!q) this.preview.set(null);
    if (q.length < SEARCH_MIN_CHARS) {
      this.searchSerial++;
      this.suggestions.set([]);
      return;
    }
    this.timer = setTimeout(
      () => void this.runSuggest(q),
      this.gis.provider().searchDebounceMs ?? SEARCH_DEBOUNCE_MS,
    );
  }

  private async runSuggest(q: string): Promise<void> {
    const serial = ++this.searchSerial;
    try {
      const results = await this.gis.suggest(q, {
        // Only the customer's own pin narrows the search; otherwise the whole island is searched.
        near: this.pin() ?? undefined,
        signal: this.abortSearch().signal,
      });
      if (serial !== this.searchSerial) return;
      this.suggestions.set(results);
      if (!results.length) this.searchMessage.set('No places found. Try a nearby town.');
    } catch (error) {
      if (
        serial === this.searchSerial &&
        !(error instanceof GisError && error.kind === 'CANCELLED')
      )
        this.searchMessage.set(this.gisMessage(error));
    }
  }

  /**
   * A chosen result moves the map, marks the spot and suggests the area name. It never places, confirms or
   * saves the property pin.
   */
  protected async choose(s: PlaceSuggestion): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    const serial = ++this.searchSerial;
    this.suggestions.set([]);
    this.query.set([s.name, s.detail].filter(Boolean).join(', '));
    try {
      const place = await this.gis.retrieve(s.id);
      if (serial !== this.searchSerial) return;
      if (!place) {
        this.searchMessage.set('That place could not be opened. Try another result.');
        return;
      }
      this.lookAt.set({ ...place.point, zoom: place.zoom });
      this.preview.set({ ...place, address: place.address ?? s.detail });
      this.mapBox()?.nativeElement.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      // Google's terms do not allow its place names to be stored, so the customer types the area.
      if (!this.googleMode() && !this.locality().trim())
        this.locality.set(place.name.slice(0, LOCALITY_MAX));
      this.searchMessage.set(
        this.mapToken()
          ? `Map moved to ${place.name}. The red marker is the search result, not your property. Click the map or drag the marker to place your pin on your land.`
          : `Map moved to ${place.name}. Now place the pin on your land.`,
      );
    } catch (error) {
      this.searchMessage.set(this.gisMessage(error));
    }
  }

  protected useMyLocation(): void {
    const geo = this.geolocation;
    if (!geo) {
      this.locateMessage.set('This browser cannot share your location. Use search or the map.');
      return;
    }
    this.locating.set(true);
    this.locateMessage.set(null);
    geo.getCurrentPosition(
      (pos) => {
        const point = {
          lat: roundCoordinate(pos.coords.latitude),
          lng: roundCoordinate(pos.coords.longitude),
        };
        this.lookAt.set(point);
        this.setPin(point);
        this.query.set('');
        this.locating.set(false);
        this.locateMessage.set(
          `Pin placed at your current location (accurate to about ${Math.round(pos.coords.accuracy)} m). Move it if you are not on the land.`,
        );
      },
      (err) => {
        this.locating.set(false);
        this.locateMessage.set(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission was not given. Use search or the map instead.'
            : 'Your location could not be found. Use search or the map instead.',
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  protected save(): void {
    const point = this.pin();
    if (!this.canSave() || !point) return;
    const land = this.land();
    if (!land) {
      this.stage.emit({ localityName: this.locality().trim(), point });
      this.savedNote.set('Location kept. It is saved with your boundary in the next step.');
      return;
    }
    this.saving.set(true);
    this.saveError.set(null);
    this.conflict.set(false);
    this.savedNote.set(null);
    const projectId = this.projectId();
    this.api
      .getLandEdges(projectId)
      .pipe(
        catchError(() => of([])),
        switchMap((before) =>
          this.api
            .replaceLand(projectId, land.exterior, land.landRevisionId, {
              ...carryOver(land),
              // Only the pin changes here, so the boundary keeps how its scale was established.
              ...(land.measurementBasis ? { measurementBasis: land.measurementBasis } : {}),
              location: userSelectedLocation(this.locality(), point),
            })
            .pipe(
              switchMap((saved) =>
                reapplyEdgeRoles(this.api, projectId, before, saved.landRevisionId).pipe(
                  map(() => saved),
                ),
              ),
            ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (value) => {
          this.saving.set(false);
          this.gis.endSession();
          this.saved.emit(value);
          this.savedNote.set('Location saved. Confirm the land again before planning.');
        },
        error: (e: AppError) => {
          this.saving.set(false);
          const stale = e.kind === 'conflict';
          this.conflict.set(stale);
          this.saveError.set(
            stale
              ? 'This land changed since you opened it. Reload it, then place the pin again.'
              : locationErrorMessage(e.code, e.message),
          );
        },
      });
  }

  private clearPreview(): void {
    if (!this.preview()) return;
    this.preview.set(null);
    this.searchMessage.set(null);
  }

  private showPin(point: LngLat | null): void {
    this.pin.set(point);
    this.latText.set(point ? String(point.lat) : '');
    this.lngText.set(point ? String(point.lng) : '');
  }
}
