import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injectable,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  GOOGLE_MAPS_LOADER,
  GoogleMapsSdk,
  googleAuthFailed,
} from '../../../core/gis/google-loader';
import { DEFAULT_CENTRE, LngLat, roundCoordinate } from './land-location';
import type { MapView } from './land-map';

interface Position {
  lat: number | (() => number);
  lng: number | (() => number);
}

interface GoogleMapObject {
  addListener(event: string, fn: (e: { latLng?: Position | null }) => void): unknown;
  setMapTypeId(type: string): void;
  panTo(point: { lat: number; lng: number }): void;
  setZoom(zoom: number): void;
}

interface GoogleMarker {
  map: GoogleMapObject | null;
  position: Position | null;
  addEventListener(event: string, fn: () => void): void;
}

interface MapsLibrary {
  Map: new (el: HTMLElement, options: Record<string, unknown>) => GoogleMapObject;
}

interface MarkerLibrary {
  AdvancedMarkerElement: new (options: Record<string, unknown>) => GoogleMarker;
  PinElement: new (options: Record<string, unknown>) => unknown;
}

interface Kept {
  readonly el: HTMLElement;
  readonly map: GoogleMapObject;
  readonly markers: MarkerLibrary;
  marker: GoogleMarker | null;
  preview: GoogleMarker | null;
  /** The component showing the map now; null while no page shows it. */
  report: ((point: LngLat) => void) | null;
}

const FAILED = 'The map could not be loaded. You can still type the latitude and longitude.';
const REFUSED =
  'Google Maps refused this site’s key. You can still type the latitude and longitude.';

const mapType = (view: MapView): string => (view === 'streets' ? 'roadmap' : 'hybrid');

const numberOf = (value: number | (() => number)): number =>
  typeof value === 'function' ? value() : value;

/**
 * Keeps the one Google map alive while the customer moves between pages. Every new map is a billed map
 * load, so returning to the land page puts the same map back.
 */
@Injectable({ providedIn: 'root' })
export class GoogleMapCache {
  kept: Promise<Kept> | null = null;
  private id = '';

  get(id: string, create: () => Promise<Kept>): Promise<Kept> {
    if (!this.kept || this.id !== id) {
      this.id = id;
      const made = create();
      this.kept = made;
      made.catch(() => {
        if (this.kept === made) this.kept = null;
      });
    }
    return this.kept;
  }
}

/**
 * Google satellite or street map with one draggable pin, with the same behaviour as `LandMap`. It never
 * saves anything and draws no boundary: Google's terms do not allow tracing from its maps.
 */
@Component({
  selector: 'bm-google-land-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './land-map.html',
  styleUrl: './land-map.css',
})
export class GoogleLandMap {
  /** The browser key, restricted in the Google console to this site. */
  readonly token = input.required<string>();
  readonly mapId = input.required<string>();
  readonly centre = input<(LngLat & { readonly zoom?: number }) | null>(null);
  /** A search result, shown in red. It is not the customer's pin until they click or drag it. */
  readonly preview = input<LngLat | null>(null);
  readonly pin = input<LngLat | null>(null);
  readonly view = input<MapView>('satellite');
  /** Part of the shared map template; the location step never needs the tall map. */
  readonly tall = input(false);
  readonly pinChange = output<LngLat>();

  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private readonly load = inject(GOOGLE_MAPS_LOADER);
  private readonly cache = inject(GoogleMapCache);
  protected readonly ready = signal(false);
  protected readonly failed = signal<string | null>(null);
  /** Google reports no per-tile failure; the shared template reads this. */
  protected readonly partial = signal(false);
  private kept: Kept | null = null;
  private destroyed = false;
  private shownView: MapView | null = null;
  private readonly report = (point: LngLat) =>
    this.pinChange.emit({ lng: roundCoordinate(point.lng), lat: roundCoordinate(point.lat) });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      if (this.kept?.report === this.report) {
        this.kept.report = null;
        this.kept.el.remove();
      }
      this.kept = null;
    });
    queueMicrotask(() => void this.attach());

    effect(() => {
      if (googleAuthFailed()) this.failed.set(REFUSED);
    });
    effect(() => {
      const centre = this.centre();
      if (centre && this.ready()) untracked(() => this.moveTo(centre, centre.zoom ?? 16));
    });
    effect(() => {
      const preview = this.preview();
      if (this.ready()) untracked(() => this.placePreview(preview));
    });
    effect(() => {
      const pin = this.pin();
      if (this.ready()) untracked(() => this.placeMarker(pin));
    });
    effect(() => {
      const view = this.view();
      if (this.ready() && view !== this.shownView)
        untracked(() => {
          this.shownView = view;
          this.kept?.map.setMapTypeId(mapType(view));
        });
    });
  }

  private async attach(): Promise<void> {
    if (this.destroyed) return;
    try {
      const start = this.pin() ?? this.centre() ?? DEFAULT_CENTRE;
      const zoom = this.pin() || this.centre() ? 16 : 11;
      const view = this.view();
      let created = false;
      const kept = await this.cache.get(`${this.token()}|${this.mapId()}`, async () => {
        created = true;
        return this.create(await this.load(this.token()), start, zoom, view);
      });
      if (this.destroyed) return;
      this.kept = kept;
      kept.report = this.report;
      this.host().nativeElement.replaceChildren(kept.el);
      if (!created) {
        this.moveTo(start, zoom);
        kept.map.setMapTypeId(mapType(view));
      }
      this.shownView = view;
      this.ready.set(true);
    } catch {
      this.failed.set(googleAuthFailed() ? REFUSED : FAILED);
    }
  }

  private async create(
    sdk: GoogleMapsSdk,
    start: LngLat,
    zoom: number,
    view: MapView,
  ): Promise<Kept> {
    const maps = (await sdk.importLibrary('maps')) as MapsLibrary;
    const markers = (await sdk.importLibrary('marker')) as MarkerLibrary;
    const host = this.host().nativeElement;
    const el = host.ownerDocument.createElement('div');
    el.style.width = '100%';
    el.style.height = '100%';
    // Google measures its container, so it must be in the page before the map is made.
    host.replaceChildren(el);
    const map = new maps.Map(el, {
      center: { lat: start.lat, lng: start.lng },
      zoom,
      mapId: this.mapId(),
      mapTypeId: mapType(view),
      gestureHandling: 'cooperative',
      clickableIcons: false,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      tilt: 0,
    });
    const kept: Kept = { el, map, markers, marker: null, preview: null, report: null };
    map.addListener('click', (e) => {
      if (e.latLng) kept.report?.({ lat: numberOf(e.latLng.lat), lng: numberOf(e.latLng.lng) });
    });
    return kept;
  }

  private moveTo(point: LngLat, zoom: number): void {
    this.kept?.map.panTo({ lat: point.lat, lng: point.lng });
    this.kept?.map.setZoom(zoom);
  }

  private placeMarker(pin: LngLat | null): void {
    const kept = this.kept;
    if (!kept) return;
    if (!pin) {
      if (kept.marker) kept.marker.map = null;
      return;
    }
    const position = { lat: pin.lat, lng: pin.lng };
    if (!kept.marker) {
      const head = new kept.markers.PinElement({
        background: this.colour('--color-gold-500', 'gold'),
        borderColor: this.colour('--color-ink', 'black'),
        glyphColor: this.colour('--color-ink', 'black'),
      });
      kept.marker = this.draggable(kept, position, head, 'Your land pin');
      return;
    }
    kept.marker.position = position;
    kept.marker.map = kept.map;
  }

  private placePreview(point: LngLat | null): void {
    const kept = this.kept;
    if (!kept) return;
    if (!point) {
      if (kept.preview) kept.preview.map = null;
      return;
    }
    const position = { lat: point.lat, lng: point.lng };
    if (!kept.preview) {
      const head = new kept.markers.PinElement({
        background: 'red',
        borderColor: 'darkred',
        glyphColor: 'white',
        scale: 1.2,
      });
      kept.preview = this.draggable(
        kept,
        position,
        head,
        'Search result. Drag it onto your land to place your pin.',
      );
      return;
    }
    kept.preview.position = position;
    kept.preview.map = kept.map;
  }

  /** Dropping either marker reports where the customer put it. */
  private draggable(
    kept: Kept,
    position: { lat: number; lng: number },
    content: unknown,
    title: string,
  ): GoogleMarker {
    const marker = new kept.markers.AdvancedMarkerElement({
      map: kept.map,
      position,
      gmpDraggable: true,
      content,
      title,
    });
    marker.addEventListener('gmp-dragend', () => {
      const at = marker.position;
      if (at) kept.report?.({ lat: numberOf(at.lat), lng: numberOf(at.lng) });
    });
    return marker;
  }

  private colour(name: string, fallback: string): string {
    const doc = this.host().nativeElement.ownerDocument;
    const value = doc.defaultView?.getComputedStyle(doc.documentElement).getPropertyValue(name);
    return value?.trim() || fallback;
  }
}
