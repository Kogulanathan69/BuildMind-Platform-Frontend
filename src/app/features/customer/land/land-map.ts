import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  InjectionToken,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { Map as MapboxMap, Marker as MapboxMarker } from 'mapbox-gl';
import { DEFAULT_CENTRE, LngLat, roundCoordinate } from './land-location';

type MapboxModule = typeof import('mapbox-gl').default;

/** Seam for tests and for lazy loading: the mapbox-gl module is only fetched when a map is shown. */
export const MAPBOX_LOADER = new InjectionToken<() => Promise<MapboxModule>>('MAPBOX_LOADER', {
  providedIn: 'root',
  factory: () => () => import('mapbox-gl').then((m) => m.default),
});

/** mapbox-gl's stylesheet is copied to this path by angular.json and linked on first use only. */
export const MAPBOX_CSS_HREF = 'vendor/mapbox/mapbox-gl.css';
export const MAP_STYLE = 'mapbox://styles/mapbox/satellite-streets-v12';

function ensureStylesheet(doc: Document): void {
  if (doc.querySelector(`link[data-bm-mapbox]`)) return;
  const link = doc.createElement('link');
  link.rel = 'stylesheet';
  link.href = MAPBOX_CSS_HREF;
  link.setAttribute('data-bm-mapbox', '');
  doc.head.appendChild(link);
}

/**
 * Satellite map with one draggable pin. Clicking the map or dragging the pin reports a new point; the
 * map never saves anything. Created once per page visit (each creation is a billed map load) and
 * removed when the page is left. The latitude and longitude fields beside it are the keyboard and
 * screen-reader alternative.
 */
@Component({
  selector: 'bm-land-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './land-map.html',
  styleUrl: './land-map.css',
})
export class LandMap {
  readonly token = input.required<string>();
  /** Where the map should look. Changing it flies the map there; it does not move the pin. */
  readonly centre = input<LngLat | null>(null);
  readonly pin = input<LngLat | null>(null);
  readonly pinChange = output<LngLat>();

  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private readonly load = inject(MAPBOX_LOADER);
  protected readonly ready = signal(false);
  protected readonly failed = signal<string | null>(null);
  private map: MapboxMap | null = null;
  private marker: MapboxMarker | null = null;
  private lib: MapboxModule | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.marker?.remove();
      this.map?.remove();
      this.map = null;
    });
    queueMicrotask(() => void this.create());

    effect(() => {
      const centre = this.centre();
      if (centre && this.ready())
        untracked(() => this.map?.flyTo({ center: [centre.lng, centre.lat], zoom: 16 }));
    });
    effect(() => {
      const pin = this.pin();
      if (this.ready()) untracked(() => this.placeMarker(pin));
    });
  }

  private async create(): Promise<void> {
    try {
      const el = this.host().nativeElement;
      ensureStylesheet(el.ownerDocument);
      this.lib = await this.load();
      const start = this.pin() ?? this.centre() ?? DEFAULT_CENTRE;
      this.lib.accessToken = this.token();
      const map = new this.lib.Map({
        container: el,
        style: MAP_STYLE,
        center: [start.lng, start.lat],
        zoom: this.pin() || this.centre() ? 16 : 11,
        attributionControl: true,
        cooperativeGestures: true,
      });
      map.addControl(new this.lib.NavigationControl({ showCompass: false }), 'top-right');
      map.on('click', (e) => this.report({ lng: e.lngLat.lng, lat: e.lngLat.lat }));
      map.on('error', () =>
        this.failed.set(
          'The map could not be loaded. You can still type the latitude and longitude.',
        ),
      );
      map.on('load', () => this.ready.set(true));
      this.map = map;
    } catch {
      this.failed.set(
        'The map could not be loaded. You can still type the latitude and longitude.',
      );
    }
  }

  private placeMarker(pin: LngLat | null): void {
    if (!this.map || !this.lib) return;
    if (!pin) {
      this.marker?.remove();
      this.marker = null;
      return;
    }
    if (!this.marker) {
      this.marker = new this.lib.Marker({ draggable: true, color: this.pinColour() })
        .setLngLat([pin.lng, pin.lat])
        .addTo(this.map);
      this.marker.on('dragend', () => {
        const p = this.marker?.getLngLat();
        if (p) this.report({ lng: p.lng, lat: p.lat });
      });
    } else this.marker.setLngLat([pin.lng, pin.lat]);
  }

  /** The brand gold from tokens.css; mapbox-gl needs a concrete colour for its marker. */
  private pinColour(): string {
    const doc = this.host().nativeElement.ownerDocument;
    const value = doc.defaultView
      ?.getComputedStyle(doc.documentElement)
      .getPropertyValue('--color-gold-500');
    return value?.trim() || 'gold';
  }

  private report(point: LngLat): void {
    this.pinChange.emit({ lng: roundCoordinate(point.lng), lat: roundCoordinate(point.lat) });
  }
}
