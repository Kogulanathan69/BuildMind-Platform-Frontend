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
  // The CSP build with a separately served worker: the default build inlines its worker as a
  // string, which the production minifier breaks ("x is not defined"), so vector tiles never drew.
  factory: () => () =>
    import('mapbox-gl/dist/mapbox-gl-csp.js').then((m) => {
      const lib = m.default as unknown as MapboxModule;
      lib.workerUrl = new URL(MAPBOX_WORKER_HREF, document.baseURI).href;
      return lib;
    }),
});

/** mapbox-gl's stylesheet is copied to this path by angular.json and linked on first use only. */
export const MAPBOX_CSS_HREF = 'vendor/mapbox/mapbox-gl.css';
export const MAPBOX_WORKER_HREF = 'vendor/mapbox/mapbox-gl-csp-worker.js';
/**
 * Satellite with labels, drawn from the Styles API raster tiles. The ready-made satellite style reads the
 * v4 raster tileset, which this account's token gets 429 for, while the same imagery through the Styles API
 * is served normally.
 */
export function satelliteStyle(token: string) {
  return {
    version: 8 as const,
    sources: {
      'bm-satellite': {
        type: 'raster' as const,
        tiles: [
          `https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/tiles/512/{z}/{x}/{y}?access_token=${encodeURIComponent(token)}`,
        ],
        tileSize: 512,
        maxzoom: 20,
        attribution: '© Mapbox © Maxar © OpenStreetMap',
      },
    },
    layers: [{ id: 'bm-satellite', type: 'raster' as const, source: 'bm-satellite' }],
  };
}
export const STREET_STYLE = 'mapbox://styles/mapbox/streets-v12';
export type MapView = 'satellite' | 'streets';
const OUTLINE_SOURCE = 'bm-outline';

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
  readonly centre = input<(LngLat & { readonly zoom?: number }) | null>(null);
  /** A search result, shown in red. It is not the customer's pin until they click or drag it. */
  readonly preview = input<LngLat | null>(null);
  readonly pin = input<LngLat | null>(null);
  /** Satellite photo or street map. */
  readonly view = input<MapView>('satellite');
  /** A boundary being drawn: its corners are shown as an outline (closed once it has 3+ corners). */
  readonly outline = input<readonly LngLat[] | null>(null);
  /** Taller map for the drawing step. */
  readonly tall = input(false);
  readonly pinChange = output<LngLat>();
  /** Satellite imagery was refused and the street map is showing instead. */
  readonly satelliteUnavailable = output<void>();

  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private readonly load = inject(MAPBOX_LOADER);
  protected readonly ready = signal(false);
  protected readonly failed = signal<string | null>(null);
  /** The map works but some tiles were refused, for example imagery the map account cannot use. */
  protected readonly partial = signal(false);
  private map: MapboxMap | null = null;
  private marker: MapboxMarker | null = null;
  private previewMarker: MapboxMarker | null = null;
  private lib: MapboxModule | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.marker?.remove();
      this.previewMarker?.remove();
      this.map?.remove();
      this.map = null;
    });
    queueMicrotask(() => void this.create());

    effect(() => {
      const centre = this.centre();
      if (centre && this.ready())
        untracked(() =>
          this.map?.flyTo({ center: [centre.lng, centre.lat], zoom: centre.zoom ?? 16 }),
        );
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
      if (this.ready()) untracked(() => this.setView(view));
    });
    effect(() => {
      const outline = this.outline();
      if (this.ready()) untracked(() => this.drawOutline(outline));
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
        style: this.view() === 'streets' ? STREET_STYLE : satelliteStyle(this.token()),
        center: [start.lng, start.lat],
        zoom: this.pin() || this.centre() ? 16 : 11,
        attributionControl: true,
        cooperativeGestures: true,
      });
      map.addControl(new this.lib.NavigationControl({ showCompass: false }), 'top-right');
      map.on('click', (e) => this.report({ lng: e.lngLat.lng, lat: e.lngLat.lat }));
      map.on('error', (e) => {
        // Imagery the map account cannot use (rate limited or refused) leaves a blank satellite map. The
        // street map still works, so show it rather than leave the page without a map.
        const status = (e as { error?: { status?: number } } | undefined)?.error?.status;
        if (this.currentView === 'satellite' && (status === 429 || status === 403)) {
          this.currentView = 'streets';
          this.fellBack = true;
          this.satelliteUnavailable.emit();
          this.partial.set(true);
          this.failed.set(null);
          map.setStyle(STREET_STYLE);
          return;
        }
        // Satellite tiles already in flight can still be refused after the switch.
        if (this.ready() || this.fellBack) this.partial.set(true);
        else
          this.failed.set(
            'The map could not be loaded. You can still type the latitude and longitude.',
          );
      });
      map.on('load', () => {
        // It loaded after all, so an earlier error only cost some of the tiles.
        if (this.failed()) this.partial.set(true);
        this.failed.set(null);
        this.ready.set(true);
      });
      // A map whose first style had refused tiles may never emit 'load'; idle means it is usable.
      map.on('idle', () => {
        if (!this.ready() && !this.failed()) this.ready.set(true);
      });
      // A style switch drops custom layers; draw the outline again once the new style is in.
      map.on('style.load', () => {
        this.outlineAdded = false;
        this.drawOutline(this.outline());
      });
      this.map = map;
    } catch {
      this.failed.set(
        'The map could not be loaded. You can still type the latitude and longitude.',
      );
    }
  }

  private currentView: MapView = 'satellite';
  private fellBack = false;

  private setView(view: MapView): void {
    // Satellite imagery was refused, so the street map stays until the page is reopened.
    if (!this.map || view === this.currentView || (this.fellBack && view === 'satellite')) return;
    this.currentView = view;
    this.partial.set(false);
    this.map.setStyle(view === 'streets' ? STREET_STYLE : (satelliteStyle(this.token()) as never));
  }

  private outlineAdded = false;

  private drawOutline(points: readonly LngLat[] | null): void {
    const map = this.map;
    if (!map || (!points?.length && !this.outlineAdded) || !map.isStyleLoaded()) return;
    const coords = (points ?? []).map((p) => [p.lng, p.lat]);
    const ring = coords.length >= 3 ? [...coords, coords[0]!] : coords;
    const data = {
      type: 'FeatureCollection' as const,
      features: [
        ...(coords.length >= 3
          ? [
              {
                type: 'Feature' as const,
                properties: {},
                geometry: { type: 'Polygon' as const, coordinates: [ring] },
              },
            ]
          : []),
        ...(coords.length >= 2
          ? [
              {
                type: 'Feature' as const,
                properties: {},
                geometry: { type: 'LineString' as const, coordinates: ring },
              },
            ]
          : []),
        ...coords.map((c) => ({
          type: 'Feature' as const,
          properties: {},
          geometry: { type: 'Point' as const, coordinates: c },
        })),
      ],
    };
    const source = this.outlineAdded
      ? (map.getSource(OUTLINE_SOURCE) as { setData(d: unknown): void } | undefined)
      : undefined;
    if (source) {
      source.setData(data);
      return;
    }
    const gold = this.pinColour();
    const edge = this.tokenColour('--color-mk-cinema', 'black');
    this.outlineAdded = true;
    map.addSource(OUTLINE_SOURCE, { type: 'geojson', data });
    map.addLayer({
      id: 'bm-outline-fill',
      type: 'fill',
      source: OUTLINE_SOURCE,
      filter: ['==', '$type', 'Polygon'],
      paint: { 'fill-color': gold, 'fill-opacity': 0.15 },
    });
    map.addLayer({
      id: 'bm-outline-line',
      type: 'line',
      source: OUTLINE_SOURCE,
      filter: ['==', '$type', 'LineString'],
      paint: { 'line-color': gold, 'line-width': 2.5, 'line-dasharray': [2, 1.5] },
    });
    map.addLayer({
      id: 'bm-outline-corners',
      type: 'circle',
      source: OUTLINE_SOURCE,
      filter: ['==', '$type', 'Point'],
      paint: {
        'circle-radius': 5,
        'circle-color': gold,
        'circle-stroke-color': edge,
        'circle-stroke-width': 1,
      },
    });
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

  private placePreview(point: LngLat | null): void {
    if (!this.map || !this.lib) return;
    this.previewMarker?.remove();
    this.previewMarker = null;
    if (!point) return;
    const marker = new this.lib.Marker({ draggable: true, color: 'red', scale: 1.2 })
      .setLngLat([point.lng, point.lat])
      .addTo(this.map);
    marker.on('dragend', () => {
      const p = marker.getLngLat();
      this.report({ lng: p.lng, lat: p.lat });
    });
    this.previewMarker = marker;
  }

  private tokenColour(name: string, fallback: string): string {
    const doc = this.host().nativeElement.ownerDocument;
    const value = doc.defaultView?.getComputedStyle(doc.documentElement).getPropertyValue(name);
    return value?.trim() || fallback;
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
