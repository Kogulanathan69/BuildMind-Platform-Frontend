import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { EnvelopeLayers, EnvelopeView } from '../plans/v3/v3-api';

export interface FootprintOverlay {
  readonly polygons: readonly (readonly { x: number; y: number }[])[];
  readonly parking: readonly (readonly { x: number; y: number }[])[];
  readonly paths: readonly (readonly { x: number; y: number }[])[];
}

type LayerId =
  | 'parcel'
  | 'road'
  | 'setbacks'
  | 'restricted'
  | 'envelope'
  | 'footprint'
  | 'parking'
  | 'paths'
  | 'labels';

interface Box {
  readonly minX: number;
  readonly minY: number;
  readonly width: number;
  readonly height: number;
}

const PAD = 2; // metres of breathing room around the parcel

/**
 * Buildable-envelope viewer (WP06). Every shape is geometry the backend returned for the project's confirmed land
 * revision: the parcel, the edges with the roles the customer confirmed, one band per setback rule that was applied,
 * declared restricted areas and the resulting envelope. A constraint that is not established is never drawn as a
 * representative rectangle — it is named under "not established" instead, and each band can be inspected for the rule
 * it came from.
 *
 * The SVG is in metres with y up, flipped once at the group level, so every coordinate below is the real one.
 */
@Component({
  selector: 'bm-envelope-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './envelope-viewer.html',
  styleUrl: './envelope-viewer.css',
})
export class EnvelopeViewer {
  readonly view = input.required<EnvelopeView>();
  readonly footprint = input<FootprintOverlay | null>(null);
  readonly northBearingDeg = input<number>(0);
  /** Compact dashboard card mode: hides the tall vertical facts/legend blocks for Card A. */
  readonly compact = input<boolean>(false);

  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly frame = viewChild<ElementRef<SVGSVGElement>>('frame');

  protected readonly zoom = signal(1);
  protected readonly pan = signal({ x: 0, y: 0 });
  protected readonly selected = signal<EnvelopeLayers['setbacks'][number] | null>(null);
  protected readonly fullscreen = signal(false);
  protected readonly hidden = signal<ReadonlySet<LayerId>>(new Set());

  protected readonly layers = computed(() => this.view().envelope.layers);
  protected readonly envelope = computed(() => this.view().envelope);
  protected readonly synthetic = computed(() => this.envelope().syntheticEvidence === true);
  protected readonly buildableAreaM2 = computed(
    () => this.envelope().buildableAreaM2 ?? this.envelope().envelopeAreaM2 ?? null,
  );

  protected diagnosticText(d: string | { code: string; message?: string }): string {
    if (typeof d === 'string') return d.replaceAll('_', ' ');
    return d.message ? `${d.code.replaceAll('_', ' ')}: ${d.message}` : d.code.replaceAll('_', ' ');
  }

  /** Parcel bounds plus a margin: the viewBox never depends on the zoom, which is a transform. */
  protected readonly box = computed<Box>(() => {
    const points = this.layers().parcel;
    if (!points.length) return { minX: 0, minY: 0, width: 1, height: 1 };
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const minX = Math.min(...xs) - PAD;
    const minY = Math.min(...ys) - PAD;
    return {
      minX,
      minY,
      width: Math.max(...xs) - minX + PAD,
      height: Math.max(...ys) - minY + PAD,
    };
  });

  /** Stroke widths and glyph sizes stay constant on screen as the drawing is zoomed. */
  protected readonly unit = computed(() => this.box().width / 400 / this.zoom());

  protected readonly legend: readonly { id: LayerId; label: string; swatch: string }[] = [
    { id: 'parcel', label: 'Parcel boundary', swatch: 'parcel' },
    { id: 'road', label: 'Road frontage', swatch: 'road' },
    { id: 'setbacks', label: 'Setbacks', swatch: 'setback' },
    { id: 'restricted', label: 'Restricted areas', swatch: 'restricted' },
    { id: 'envelope', label: 'Buildable envelope', swatch: 'envelope' },
    { id: 'footprint', label: 'Proposed building', swatch: 'footprint' },
    { id: 'parking', label: 'Parking', swatch: 'parking' },
    { id: 'paths', label: 'Pedestrian access', swatch: 'path' },
    { id: 'labels', label: 'Measurements', swatch: 'label' },
  ];

  protected shows(id: LayerId): boolean {
    return !this.hidden().has(id);
  }

  protected toggle(id: LayerId): void {
    this.hidden.update((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected path(points: readonly { x: number; y: number }[]): string {
    return points.length ? `${points.map((p) => `${p.x},${p.y}`).join(' ')}` : '';
  }

  /** A point along an edge; edge labels sit at a quarter so they clear the band labels at the centre. */
  protected along(a: { x: number; y: number }, b: { x: number; y: number }, t = 0.25) {
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  /** Centre of a band, where its distance label sits. */
  protected centre(points: readonly { x: number; y: number }[]) {
    if (!points.length) return { x: 0, y: 0 };
    return {
      x: points.reduce((n, p) => n + p.x, 0) / points.length,
      y: points.reduce((n, p) => n + p.y, 0) / points.length,
    };
  }

  protected zoomBy(factor: number): void {
    this.zoom.update((z) => Math.min(8, Math.max(0.4, z * factor)));
  }

  protected fit(): void {
    this.zoom.set(1);
    this.pan.set({ x: 0, y: 0 });
  }

  protected nudge(dx: number, dy: number): void {
    this.pan.update((p) => ({ x: p.x + dx, y: p.y + dy }));
  }

  protected async toggleFullscreen(): Promise<void> {
    const element = this.host.nativeElement as HTMLElement & {
      requestFullscreen?: () => Promise<void>;
    };
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await element.requestFullscreen?.();
      this.fullscreen.set(!!document.fullscreenElement);
    } catch {
      // A browser may refuse fullscreen (permissions, embedded frame): the viewer keeps working inline.
      this.fullscreen.set(false);
    }
  }

  // ---- pointer panning: drag moves the drawing by the same number of metres under the pointer
  private dragging: { x: number; y: number } | null = null;

  protected down(event: PointerEvent): void {
    this.dragging = { x: event.clientX, y: event.clientY };
    (event.target as Element).setPointerCapture?.(event.pointerId);
  }

  protected move(event: PointerEvent): void {
    if (!this.dragging) return;
    const svg = this.frame()?.nativeElement;
    const scale = svg ? this.box().width / svg.clientWidth / this.zoom() : 0;
    this.nudge(
      (event.clientX - this.dragging.x) * scale,
      -(event.clientY - this.dragging.y) * scale,
    );
    this.dragging = { x: event.clientX, y: event.clientY };
  }

  protected up(): void {
    this.dragging = null;
  }

  protected wheel(event: WheelEvent): void {
    event.preventDefault();
    this.zoomBy(event.deltaY < 0 ? 1.1 : 1 / 1.1);
  }

  /** A round number of metres for the scale bar, close to a quarter of the visible width. */
  protected readonly scaleBar = computed(() => {
    const target = this.box().width / this.zoom() / 4;
    const step = [1, 2, 5, 10, 20, 50, 100, 200].find((s) => s >= target) ?? 500;
    return step;
  });

  protected select(band: EnvelopeLayers['setbacks'][number]): void {
    this.selected.set(this.selected() === band ? null : band);
  }

  protected roleLabel(role: string): string {
    return role.charAt(0) + role.slice(1).toLowerCase();
  }

  protected area(value: number | null | undefined): string {
    return value === null || value === undefined ? 'not established' : `${value.toFixed(1)} m²`;
  }
}
