import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { LngLat } from './land-location';
import { LandMap, MAPBOX_CSS_HREF, MAPBOX_LOADER } from './land-map';

type Handler = (e?: unknown) => void;

class FakeMap {
  static last: FakeMap | null = null;
  handlers: Record<string, Handler> = {};
  flown: unknown[] = [];
  removed = false;
  constructor(readonly options: Record<string, unknown>) {
    FakeMap.last = this;
  }
  addControl() {
    return this;
  }
  on(event: string, fn: Handler) {
    this.handlers[event] = fn;
    return this;
  }
  styles: unknown[] = [];
  setStyle(s: unknown) {
    this.styles.push(s);
  }
  flyTo(o: unknown) {
    this.flown.push(o);
  }
  remove() {
    this.removed = true;
  }
}
class FakeMarker {
  static last: FakeMarker | null = null;
  at: [number, number] = [0, 0];
  handlers: Record<string, Handler> = {};
  constructor(readonly options: Record<string, unknown>) {
    FakeMarker.last = this;
  }
  setLngLat(p: [number, number]) {
    this.at = p;
    return this;
  }
  addTo() {
    return this;
  }
  on(event: string, fn: Handler) {
    this.handlers[event] = fn;
    return this;
  }
  getLngLat() {
    return { lng: this.at[0], lat: this.at[1] };
  }
  remove() {
    /* removed */
  }
}
const fakeLib = { accessToken: '', Map: FakeMap, Marker: FakeMarker, NavigationControl: class {} };

@Component({
  imports: [LandMap],
  template: `<bm-land-map
    token="pk.test"
    [centre]="centre()"
    [pin]="pin()"
    (pinChange)="got.push($event)"
    (satelliteUnavailable)="unavailable = unavailable + 1"
  />`,
})
class Host {
  readonly centre = signal<LngLat | null>(null);
  readonly pin = signal<LngLat | null>(null);
  readonly got: LngLat[] = [];
  unavailable = 0;
}

const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe('LandMap', () => {
  beforeEach(() => {
    FakeMap.last = null;
    FakeMarker.last = null;
    document.querySelectorAll('link[data-bm-mapbox]').forEach((l) => l.remove());
  });

  const mount = async (loader = vi.fn(async () => fakeLib as never)) => {
    TestBed.configureTestingModule({ providers: [{ provide: MAPBOX_LOADER, useValue: loader }] });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    return { fixture, loader };
  };

  it('loads mapbox-gl lazily once, with the public token and the stylesheet link', async () => {
    const { loader } = await mount();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(fakeLib.accessToken).toBe('pk.test');
    // Satellite uses the Styles API raster tiles: the token's v4 raster endpoint is refused (429).
    const style = FakeMap.last?.options['style'] as {
      sources: Record<string, { type: string; tiles: string[] }>;
    };
    const source = Object.values(style.sources)[0]!;
    expect(source.type).toBe('raster');
    expect(source.tiles[0]).toContain(
      '/styles/v1/mapbox/satellite-streets-v12/tiles/512/{z}/{x}/{y}',
    );
    expect(source.tiles[0]).toContain('access_token=pk.test');
    expect(document.querySelector(`link[href="${MAPBOX_CSS_HREF}"]`)).not.toBeNull();
  });

  it('reports a clicked point rounded to six decimals and shows the pin', async () => {
    const { fixture } = await mount();
    FakeMap.last!.handlers['load']!();
    FakeMap.last!.handlers['click']!({ lngLat: { lng: 79.123456789, lat: 6.987654321 } });
    expect(fixture.componentInstance.got).toEqual([{ lng: 79.123457, lat: 6.987654 }]);
    fixture.componentInstance.pin.set({ lng: 79.1, lat: 6.9 });
    fixture.detectChanges();
    expect(FakeMarker.last?.at).toEqual([79.1, 6.9]);
    FakeMarker.last!.at = [80, 7];
    FakeMarker.last!.handlers['dragend']!();
    expect(fixture.componentInstance.got.at(-1)).toEqual({ lng: 80, lat: 7 });
  });

  it('flies to a new centre without moving the pin, and removes the map on destroy', async () => {
    const { fixture } = await mount();
    FakeMap.last!.handlers['load']!();
    fixture.componentInstance.centre.set({ lng: 80.63, lat: 7.29 });
    fixture.detectChanges();
    expect(FakeMap.last!.flown).toEqual([{ center: [80.63, 7.29], zoom: 16 }]);
    expect(FakeMarker.last).toBeNull();
    fixture.destroy();
    expect(FakeMap.last!.removed).toBe(true);
  });

  it('falls back to the street map when satellite imagery is refused before the map loads', async () => {
    const { fixture } = await mount();
    FakeMap.last!.handlers['error']!({ error: { status: 429 } });
    fixture.detectChanges();
    FakeMap.last!.handlers['error']!({ error: { status: 429 } }); // tiles still in flight
    expect(fixture.componentInstance.unavailable).toBe(1);
    fixture.detectChanges();
    expect(FakeMap.last!.styles).toEqual(['mapbox://styles/mapbox/streets-v12']);
    const text = fixture.nativeElement.textContent as string;
    expect(text).not.toContain('The map could not be loaded');
    expect(text).toContain('Some map imagery could not be loaded');
  });

  it('also falls back when satellite imagery is refused after the map has loaded', async () => {
    const { fixture } = await mount();
    FakeMap.last!.handlers['load']!();
    FakeMap.last!.handlers['error']!({ error: { status: 429 } });
    fixture.detectChanges();
    expect(FakeMap.last!.styles).toEqual(['mapbox://styles/mapbox/streets-v12']);
  });

  it('keeps a loaded map usable when only some imagery is refused', async () => {
    const { fixture } = await mount();
    // Tiles can be refused before the map reports that it has loaded.
    FakeMap.last!.handlers['error']!();
    FakeMap.last!.handlers['load']!();
    fixture.detectChanges();
    const text = () => fixture.nativeElement.textContent as string;
    expect(text()).not.toContain('The map could not be loaded');
    expect(text()).toContain('Some map imagery could not be loaded');
  });

  it('says so when the map cannot load', async () => {
    const { fixture } = await mount(vi.fn(async () => Promise.reject(new Error('offline'))));
    expect(fixture.nativeElement.textContent).toContain('could not be loaded');
  });
});
