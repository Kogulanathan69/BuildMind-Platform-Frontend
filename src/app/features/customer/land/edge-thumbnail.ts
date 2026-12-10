import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { LandEdge } from '../customer-api';
import type { FeatureKind, SideFeature } from './boundary-evidence';

type EdgeGeometry = Pick<LandEdge, 'edgeId' | 'start' | 'end'>;

export interface ThumbnailSegment {
  readonly edgeId: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export interface ThumbnailShape {
  readonly viewBox: string;
  readonly points: string;
  readonly segments: readonly ThumbnailSegment[];
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/**
 * The land outline for a small thumbnail, drawn from the project's real edges (any number of them, regular or not).
 * Map Y points up while SVG Y points down, so Y is flipped; nothing is rotated, so the shape matches the main canvas.
 * Returns null when the edges cannot form an outline, in which case no thumbnail is drawn instead of a guessed one.
 */
export function thumbnailShape(
  edges: readonly EdgeGeometry[],
  padFactor = 0.12,
): ThumbnailShape | null {
  if (edges.length < 3) return null;
  const segments: ThumbnailSegment[] = [];
  for (const e of edges) {
    const [x1, y1] = e.start;
    const [x2, y2] = e.end;
    if (!finite(x1) || !finite(y1) || !finite(x2) || !finite(y2)) return null;
    segments.push({ edgeId: e.edgeId, x1, y1: -y1, x2, y2: -y2 });
  }
  const xs = segments.flatMap((s) => [s.x1, s.x2]);
  const ys = segments.flatMap((s) => [s.y1, s.y2]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const width = Math.max(...xs) - minX;
  const height = Math.max(...ys) - minY;
  const size = Math.max(width, height);
  if (!(size > 0)) return null;
  const pad = size * padFactor;
  // A square viewBox keeps every thumbnail the same size; the shape stays centred and undistorted.
  const side = size + pad * 2;
  const originX = minX - pad - (size - width) / 2;
  const originY = minY - pad - (size - height) / 2;
  return {
    viewBox: `${originX} ${originY} ${side} ${side}`,
    points: segments.map((s) => `${s.x1},${s.y1}`).join(' '),
    segments,
  };
}

/** What is drawn beside the highlighted edge, outside the land. All coordinates are in the thumbnail's own space. */
interface Line4 {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
export interface SideContext {
  /** Road or lane strip, with centre-line marking for a road. */
  readonly strip: {
    readonly points: string;
    readonly mark: Line4 | null;
    readonly kind: 'ROAD' | 'LANE' | 'PATH';
  } | null;
  /** A road reservation: an open strip outline, never a solid road. */
  readonly reservation: string | null;
  readonly wall: Line4 | null;
  readonly fence: Line4 | null;
  /** A street line drawn by the plan: a dashed line. */
  readonly streetLine: Line4 | null;
  /** A mark the plan's legend calls undefined: a dotted line. */
  readonly undefinedMark: Line4 | null;
  readonly neighbour: string | null;
  /** A gate: two posts and an entrance mark, at the place it was found along the side. */
  readonly gates: readonly {
    readonly posts: readonly [number, number, number, number];
    readonly arrow: readonly [number, number, number, number];
  }[];
  /** The "identify this side" mark, drawn only when the plan was read and showed nothing for this side. */
  readonly unknown: { x: number; y: number; size: number } | null;
}

const pt = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Symbols for what the plan shows beside one side, drawn outward from the land so the land shape and the gold edge stay
 * untouched. Several features on one side are stacked outward in a fixed order (lines, then a road or lane strip, then a
 * neighbour) so none hides another. A side the plan said nothing about gets a "?" instead of a guess.
 */
export function sideContext(
  shape: ThumbnailShape,
  edgeId: string,
  features: readonly Pick<SideFeature, 'kind' | 'along'>[],
  analysed: boolean,
): SideContext | null {
  const seg = shape.segments.find((s) => s.edgeId === edgeId);
  if (!seg) return null;
  const xs = shape.segments.flatMap((s) => [s.x1, s.x2]);
  const ys = shape.segments.flatMap((s) => [s.y1, s.y2]);
  const cx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const len = Math.hypot(dx, dy);
  if (!(len > 0)) return null;
  const ux = dx / len;
  const uy = dy / len;
  let nx = -uy;
  let ny = ux;
  // The normal that points away from the land's centre.
  if (nx * ((seg.x1 + seg.x2) / 2 - cx) + ny * ((seg.y1 + seg.y2) / 2 - cy) < 0) {
    nx = -nx;
    ny = -ny;
  }
  const at = (t: number, off: number) => ({
    x: seg.x1 + ux * len * t + nx * off,
    y: seg.y1 + uy * len * t + ny * off,
  });
  const kinds = new Set<FeatureKind>(features.map((f) => f.kind));
  // Clear of the gold edge, which is drawn about 4 px wide.
  const gap = size * 0.07;
  const line = (off: number): Line4 => {
    const a = at(0.02, off);
    const b = at(0.98, off);
    return { x1: pt(a.x), y1: pt(a.y), x2: pt(b.x), y2: pt(b.y) };
  };
  const quad = (from: number, to: number, t0 = 0, t1 = 1) =>
    [at(t0, from), at(t1, from), at(t1, to), at(t0, to)]
      .map((p) => `${pt(p.x)},${pt(p.y)}`)
      .join(' ');

  // Tier 1: lines hugging the boundary.
  let cursor = gap;
  const wall = kinds.has('WALL') ? line(cursor) : null;
  const fence = kinds.has('FENCE') ? line(cursor) : null;
  const streetLine = kinds.has('STREET_LINE') ? line(cursor) : null;
  const undefinedMark = kinds.has('UNKNOWN') ? line(cursor) : null;
  if (wall || fence || streetLine || undefinedMark) cursor += gap * 0.9;
  // Tier 2: a road or lane strip, or a reservation outline.
  let strip: SideContext['strip'] = null;
  let reservation: string | null = null;
  if (kinds.has('ROAD') || kinds.has('LANE') || kinds.has('PATH')) {
    const road = kinds.has('ROAD');
    const w = size * (road ? 0.17 : kinds.has('LANE') ? 0.085 : 0.055);
    const m1 = at(0.04, cursor + w / 2);
    const m2 = at(0.96, cursor + w / 2);
    strip = {
      kind: road ? 'ROAD' : kinds.has('LANE') ? 'LANE' : 'PATH',
      points: quad(cursor, cursor + w),
      mark: road ? { x1: pt(m1.x), y1: pt(m1.y), x2: pt(m2.x), y2: pt(m2.y) } : null,
    };
    cursor += w + gap * 0.5;
  } else if (kinds.has('RESERVATION')) {
    const w = size * 0.1;
    reservation = quad(cursor, cursor + w);
    cursor += w + gap * 0.5;
  }
  // Tier 3: a neighbouring property beyond everything else.
  let neighbour: string | null = null;
  if (kinds.has('NEIGHBOUR')) {
    neighbour = quad(cursor, cursor + size * 0.17, 0.1, 0.9);
    cursor += size * 0.17;
  }
  // Gates straddle the first tier and point outward across the rest.
  const gates = features
    .filter((f) => f.kind === 'GATE')
    .map((f) => {
      const t = Math.min(0.92, Math.max(0.08, f.along ?? 0.5));
      const p1 = at(t - 0.06, gap * 0.4);
      const p2 = at(t + 0.06, gap * 0.4);
      const out = at(t, Math.max(cursor, gap * 1.3) + size * 0.04);
      const mid = at(t, gap * 0.4);
      return {
        posts: [pt(p1.x), pt(p1.y), pt(p2.x), pt(p2.y)] as const,
        arrow: [pt(mid.x), pt(mid.y), pt(out.x), pt(out.y)] as const,
      };
    });
  const mid = at(0.5, size * 0.16);
  const unknown =
    !analysed || features.length > 0 ? null : { x: pt(mid.x), y: pt(mid.y), size: pt(size * 0.28) };
  return { strip, reservation, wall, fence, streetLine, undefinedMark, neighbour, gates, unknown };
}

/**
 * A small outline of the land with one edge in gold. It is built from the project's own geometry, so it fits an
 * irregular plot with any number of sides. Choosing it selects the same edge everywhere else on the page.
 */
@Component({
  selector: 'bm-edge-thumbnail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (shape(); as s) {
      <button
        type="button"
        class="thumb"
        [attr.aria-label]="label()"
        [attr.aria-pressed]="selected()"
        [class.is-selected]="selected()"
        (click)="pick.emit(edgeId())"
      >
        <svg [attr.viewBox]="s.viewBox" aria-hidden="true" focusable="false">
          <polygon [attr.points]="s.points" class="fill" />
          @if (context(); as c) {
            @if (c.strip; as strip) {
              <polygon
                [attr.points]="strip.points"
                class="strip"
                [class.is-road]="strip.kind === 'ROAD'"
                [attr.data-testid]="'thumb-' + strip.kind.toLowerCase()"
              />
              @if (strip.mark; as m) {
                <line
                  class="lane-mark"
                  data-testid="thumb-lane-marking"
                  [attr.x1]="m.x1"
                  [attr.y1]="m.y1"
                  [attr.x2]="m.x2"
                  [attr.y2]="m.y2"
                />
              }
            }
            @if (c.wall; as w) {
              <line
                class="wall"
                data-testid="thumb-wall"
                [attr.x1]="w.x1"
                [attr.y1]="w.y1"
                [attr.x2]="w.x2"
                [attr.y2]="w.y2"
              />
            }
            @if (c.fence; as w) {
              <line
                class="fence"
                data-testid="thumb-fence"
                [attr.x1]="w.x1"
                [attr.y1]="w.y1"
                [attr.x2]="w.x2"
                [attr.y2]="w.y2"
              />
            }
            @if (c.reservation; as r) {
              <polygon class="reservation" data-testid="thumb-reservation" [attr.points]="r" />
            }
            @if (c.streetLine; as w) {
              <line
                class="street-line"
                data-testid="thumb-street-line"
                [attr.x1]="w.x1"
                [attr.y1]="w.y1"
                [attr.x2]="w.x2"
                [attr.y2]="w.y2"
              />
            }
            @if (c.undefinedMark; as w) {
              <line
                class="undefined-mark"
                data-testid="thumb-undefined"
                [attr.x1]="w.x1"
                [attr.y1]="w.y1"
                [attr.x2]="w.x2"
                [attr.y2]="w.y2"
              />
            }
            @if (c.neighbour; as n) {
              <polygon class="neighbour" data-testid="thumb-neighbour" [attr.points]="n" />
            }
            @for (g of c.gates; track $index) {
              <line
                class="gate-arrow"
                [attr.x1]="g.arrow[0]"
                [attr.y1]="g.arrow[1]"
                [attr.x2]="g.arrow[2]"
                [attr.y2]="g.arrow[3]"
              />
              <line
                class="gate-post"
                data-testid="thumb-gate"
                [attr.x1]="g.posts[0]"
                [attr.y1]="g.posts[1]"
                [attr.x2]="g.posts[2]"
                [attr.y2]="g.posts[3]"
              />
            }
            @if (c.unknown; as u) {
              <text
                class="unknown"
                data-testid="thumb-unknown"
                text-anchor="middle"
                dominant-baseline="central"
                [attr.x]="u.x"
                [attr.y]="u.y"
                [attr.font-size]="u.size"
              >
                ?
              </text>
            }
          }
          @for (seg of s.segments; track seg.edgeId) {
            @if (seg.edgeId !== edgeId()) {
              <line
                class="edge"
                [attr.x1]="seg.x1"
                [attr.y1]="seg.y1"
                [attr.x2]="seg.x2"
                [attr.y2]="seg.y2"
              />
            }
          }
          @for (seg of s.segments; track seg.edgeId) {
            @if (seg.edgeId === edgeId()) {
              <line
                class="edge is-gold"
                data-testid="thumb-gold-edge"
                [attr.x1]="seg.x1"
                [attr.y1]="seg.y1"
                [attr.x2]="seg.x2"
                [attr.y2]="seg.y2"
              />
            }
          }
        </svg>
      </button>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
    }
    .thumb {
      display: block;
      width: 4.25rem;
      height: 4.25rem;
      padding: 0.125rem;
      border: 1px solid var(--color-border);
      border-radius: 0.5rem;
      background: var(--color-bg-deep);
      cursor: pointer;
    }
    .thumb:hover,
    .thumb.is-selected {
      border-color: var(--color-accent);
    }
    .thumb:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
    }
    svg {
      display: block;
      width: 100%;
      height: 100%;
    }
    .fill {
      fill: color-mix(in srgb, var(--color-muted) 14%, transparent);
      stroke: none;
    }
    .edge {
      stroke: var(--color-muted);
      stroke-width: 1.5;
      stroke-linecap: round;
      vector-effect: non-scaling-stroke;
    }
    .strip {
      fill: color-mix(in srgb, var(--color-muted) 55%, var(--color-bg-deep));
      stroke: var(--color-muted);
      stroke-width: 0.75;
      vector-effect: non-scaling-stroke;
    }
    .strip.is-road {
      fill: color-mix(in srgb, var(--color-muted) 75%, var(--color-bg-deep));
    }
    .lane-mark {
      stroke: var(--color-bg-deep);
      stroke-width: 1.25;
      stroke-dasharray: 4 3;
      vector-effect: non-scaling-stroke;
    }
    .wall {
      stroke: var(--color-muted);
      stroke-width: 4;
      stroke-linecap: butt;
      vector-effect: non-scaling-stroke;
    }
    .fence {
      stroke: var(--color-muted);
      stroke-width: 2;
      stroke-dasharray: 1.5 3;
      stroke-linecap: round;
      vector-effect: non-scaling-stroke;
    }
    .neighbour {
      fill: color-mix(in srgb, var(--color-muted) 20%, transparent);
      stroke: var(--color-muted);
      stroke-width: 1;
      stroke-dasharray: 3 2;
      vector-effect: non-scaling-stroke;
    }
    .reservation {
      fill: none;
      stroke: var(--color-muted);
      stroke-width: 1;
      stroke-dasharray: 1 3;
      vector-effect: non-scaling-stroke;
    }
    .street-line {
      stroke: var(--color-evidence-road);
      stroke-width: 2;
      stroke-dasharray: 4 3;
      vector-effect: non-scaling-stroke;
    }
    .undefined-mark {
      stroke: var(--color-muted);
      stroke-width: 2;
      stroke-dasharray: 0.5 3;
      stroke-linecap: round;
      vector-effect: non-scaling-stroke;
    }
    .gate-post {
      stroke: var(--color-text);
      stroke-width: 3;
      stroke-linecap: round;
      vector-effect: non-scaling-stroke;
    }
    .gate-arrow {
      stroke: var(--color-text);
      stroke-width: 1;
      stroke-dasharray: 2 2;
      vector-effect: non-scaling-stroke;
    }
    .unknown {
      fill: var(--color-muted);
      font-weight: 700;
    }
    .edge.is-gold {
      stroke: var(--color-accent);
      stroke-width: 4;
    }
  `,
})
export class EdgeThumbnail {
  readonly edges = input.required<readonly EdgeGeometry[]>();
  readonly edgeId = input.required<string>();
  /** Shown to assistive technology, e.g. "E3, 12.4 m". */
  readonly label = input<string>('Edge');
  readonly selected = input(false);
  /** What the plan shows beside this side (road, lane, gate, wall, fence, neighbour). Empty when nothing was found. */
  readonly features = input<readonly SideFeature[]>([]);
  /** True once the survey plan was read for this land: a side with no features then shows "?" rather than nothing. */
  readonly analysed = input(false);
  readonly pick = output<string>();

  protected readonly shape = computed(() =>
    thumbnailShape(this.edges(), this.analysed() || this.features().length > 0 ? 0.4 : 0.12),
  );
  protected readonly context = computed(() => {
    const shape = this.shape();
    return shape && (this.analysed() || this.features().length > 0)
      ? sideContext(shape, this.edgeId(), this.features(), this.analysed())
      : null;
  });
}
