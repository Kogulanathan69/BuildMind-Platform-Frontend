import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { GOOGLE_MAPS_LOADER, googleAuthFailed } from '../../../core/gis/google-loader';
import { GoogleLandMap, GoogleMapCache } from './google-land-map';
import { LngLat } from './land-location';
import { MapView } from './land-map';

type Handler = (e?: unknown) => void;

class FakeMap {
  static made: FakeMap[] = [];
  handlers: Record<string, Handler> = {};
  types: string[] = [];
  moves: unknown[] = [];
  constructor(
    readonly el: HTMLElement,
    readonly options: Record<string, unknown>,
  ) {
    FakeMap.made.push(this);
  }
  addListener(event: string, fn: Handler) {
    this.handlers[event] = fn;
  }
  setMapTypeId(t: string) {
    this.types.push(t);
  }
  panTo(p: unknown) {
    this.moves.push(p);
  }
  setZoom() {
    /* zoom */
  }
}
class FakeMarker {
  static made: FakeMarker[] = [];
  handlers: Record<string, Handler> = {};
  map: unknown;
  position: unknown;
  constructor(readonly options: Record<string, unknown>) {
    FakeMarker.made.push(this);
    this.map = options['map'];
    this.position = options['position'];
  }
  addEventListener(event: string, fn: Handler) {
    this.handlers[event] = fn;
  }
}
/** Google deprecated `element`; the pin is passed to the marker as it is. */
class FakePin {
  get element(): never {
    throw new Error('PinElement.element is deprecated');
  }
}
const sdk = {
  importLibrary: async (name: string) =>
    name === 'maps' ? { Map: FakeMap } : { AdvancedMarkerElement: FakeMarker, PinElement: FakePin },
};

@Component({
  imports: [GoogleLandMap],
  template: `<bm-google-land-map
    token="test-key"
    mapId="map-id"
    [view]="view()"
    [centre]="centre()"
    [preview]="preview()"
    [pin]="pin()"
    (pinChange)="got.push($event)"
  />`,
})
class Host {
  readonly view = signal<MapView>('satellite');
  readonly centre = signal<LngLat | null>(null);
  readonly pin = signal<LngLat | null>(null);
  readonly preview = signal<LngLat | null>(null);
  readonly got: LngLat[] = [];
}

const settle = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

describe('GoogleLandMap', () => {
  beforeEach(() => {
    FakeMap.made = [];
    FakeMarker.made = [];
    googleAuthFailed.set(false);
    TestBed.configureTestingModule({
      providers: [{ provide: GOOGLE_MAPS_LOADER, useValue: async () => sdk }],
    });
    TestBed.inject(GoogleMapCache);
  });

  const mount = async () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    await settle();
    f.detectChanges();
    await settle();
    return f;
  };

  it('opens satellite imagery with labels, switches view in place and reports clicks', async () => {
    const f = await mount();
    const map = FakeMap.made[0]!;
    expect(map.options).toMatchObject({ mapTypeId: 'hybrid', mapId: 'map-id' });
    f.componentInstance.view.set('streets');
    f.detectChanges();
    await settle();
    expect(map.types).toEqual(['roadmap']);
    map.handlers['click']!({ latLng: { lat: () => 6.12345678, lng: () => 80.12345678 } });
    expect(f.componentInstance.got).toEqual([{ lat: 6.123457, lng: 80.123457 }]);
    expect(FakeMap.made).toHaveLength(1);
  });

  it('shows one draggable pin and reports where it is dropped', async () => {
    const f = await mount();
    f.componentInstance.pin.set({ lat: 7, lng: 80 });
    f.detectChanges();
    await settle();
    expect(FakeMarker.made).toHaveLength(1);
    const marker = FakeMarker.made[0]!;
    expect(marker.options['gmpDraggable']).toBe(true);
    expect(marker.options['content']).toBeInstanceOf(FakePin);
    marker.position = { lat: 7.5, lng: 80.5 };
    marker.handlers['gmp-dragend']!();
    expect(f.componentInstance.got).toEqual([{ lat: 7.5, lng: 80.5 }]);
    f.componentInstance.pin.set(null);
    f.detectChanges();
    await settle();
    expect(marker.map).toBeNull();
  });

  it('marks a search result separately, and dragging it reports where it is dropped', async () => {
    const f = await mount();
    f.componentInstance.preview.set({ lat: 7.2, lng: 80.2 });
    f.detectChanges();
    await settle();
    const marker = FakeMarker.made[0]!;
    expect(marker.options['title']).toContain('Search result');
    expect(marker.options['gmpDraggable']).toBe(true);
    expect(f.componentInstance.got).toEqual([]);
    marker.position = { lat: 7.25, lng: 80.25 };
    marker.handlers['gmp-dragend']!();
    expect(f.componentInstance.got).toEqual([{ lat: 7.25, lng: 80.25 }]);
    f.componentInstance.preview.set(null);
    f.detectChanges();
    await settle();
    expect(marker.map).toBeNull();
  });

  it('reuses the map when the page shows it again, so it is not billed twice', async () => {
    const first = await mount();
    first.destroy();
    const second = await mount();
    expect(FakeMap.made).toHaveLength(1);
    expect((second.nativeElement as HTMLElement).contains(FakeMap.made[0]!.el)).toBe(true);
    FakeMap.made[0]!.handlers['click']!({ latLng: { lat: () => 1, lng: () => 2 } });
    expect(second.componentInstance.got).toEqual([{ lat: 1, lng: 2 }]);
    expect(first.componentInstance.got).toEqual([]);
  });

  it('says so when Google refuses the key', async () => {
    const f = await mount();
    googleAuthFailed.set(true);
    f.detectChanges();
    await settle();
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).textContent).toContain('Google Maps refused');
  });
});
