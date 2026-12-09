import { levelFloor } from '../../../shared/plan/planning-frame';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  Corner,
  DragSession,
  Ghost,
  beginMoveRoom,
  beginOpening,
  beginResize,
  beginWallEnd,
  cornerPoint,
  finishDrag,
  ghostOf,
  nudgeIntent,
  updateDrag,
} from './plan-drag';
import {
  PlanFloor,
  PlanOpening,
  PlanRoom,
  PlanWall,
  Point,
  boundsHeight,
  boundsWidth,
  floorBounds,
  isRectangle,
  pointOnWall,
  roomBounds,
  wallLength,
} from '../../../shared/plan/plan-geometry';
import { NeighborPolicy, PlanIntent } from './plan-intents';
import {
  CIRCULATION_TYPES,
  Mark,
  areaBreakdown,
  dimensionLines,
  doorSymbols,
  formatArea,
  furnitureLayout,
  furnitureMarks,
  roomLabels,
  scaleBarLength,
  stairSymbols,
  wallPieces,
  windowSymbols,
} from '../../../shared/plan/architectural-drawing';

/** Drawing layers the person can switch off; walls, doors and windows are always drawn. */
export interface PlanLayers {
  readonly furniture: boolean;
  readonly dimensions: boolean;
  readonly labels: boolean;
}

export type PlanSelection =
  | { readonly kind: 'room'; readonly id: string }
  | { readonly kind: 'wall'; readonly id: string }
  | { readonly kind: 'opening'; readonly id: string };

/** Space around the floor for two tiers of dimension strings and the scale bar (metres). */
export const PLAN_MARGIN_M = 2.8;
const MARGIN_M = PLAN_MARGIN_M;
const CORNERS: readonly Corner[] = ['sw', 'se', 'ne', 'nw'];

/**
 * Draws one floor and turns pointer and keyboard interaction into plan edit intents.
 *
 * It never changes the plan it draws. A drag shows a dashed outline while the pointer is down; when it
 * is released the canvas emits an intent, and the page asks the server to preview it as a candidate.
 * Plan up is positive y, so everything is drawn inside a vertically flipped group.
 */
@Component({
  selector: 'bm-plan-canvas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './plan-canvas.html',
  styleUrl: './plan-canvas.css',
})
export class PlanCanvas {
  /** Always shown square to its walls, whatever angle the building stands at on the land. */
  readonly floor = input<PlanFloor | undefined, PlanFloor | undefined>(undefined, {
    transform: levelFloor,
  });
  readonly label = input('Floor plan');
  readonly selection = input<PlanSelection | null>(null);
  /** When false the drawing is a read-only picture (the candidate, or while a preview is open). */
  readonly editable = input(false);
  readonly neighborPolicy = input<NeighborPolicy>('reject');
  readonly zoom = input(100);
  /** Show the area schedule under the drawing (gross, net, circulation, walls, rooms). */
  readonly schedule = input(false);
  /** Compact previews hide the layer switches and legend. */
  readonly compact = input(false);
  /** Optional land boundary polygon (metres) drawn behind the floor plan. */
  readonly landBoundary = input<readonly Point[] | null>(null);

  readonly selectionChange = output<PlanSelection | null>();
  /** What the person asked for. Never applied by the canvas. */
  readonly intent = output<PlanIntent>();

  protected readonly Math = Math;
  protected readonly corners = CORNERS;
  protected readonly ends = ['start', 'end'] as const;
  private readonly svg = viewChild.required<ElementRef<SVGSVGElement>>('svg');
  protected readonly drag = signal<DragSession | null>(null);
  protected readonly layers = signal<PlanLayers>({
    furniture: true,
    dimensions: true,
    labels: true,
  });

  // Architectural drawing primitives, all derived from the server geometry (never edited here).
  protected readonly walls = computed(() => {
    const f = this.floor();
    return f ? wallPieces(f) : [];
  });
  protected readonly doors = computed(() => {
    const f = this.floor();
    return f ? doorSymbols(f) : [];
  });
  protected readonly windows = computed(() => {
    const f = this.floor();
    return f ? windowSymbols(f) : [];
  });
  protected readonly stairs = computed(() => {
    const f = this.floor();
    return f ? stairSymbols(f) : [];
  });
  protected readonly furniture = computed(() => {
    const f = this.floor();
    if (!f) return { marks: [] as Mark[], missing: 0 };
    const { items, missing } = furnitureLayout(f);
    const rooms = new Map(f.rooms.map((r) => [r.id, r]));
    return { marks: items.flatMap((i) => furnitureMarks(i, rooms.get(i.roomId)!)), missing };
  });
  protected readonly dimensions = computed(() => {
    const f = this.floor();
    return f && f.rooms.length ? dimensionLines(f) : [];
  });
  protected readonly labels = computed(() => {
    const f = this.floor();
    return f ? roomLabels(f) : [];
  });
  protected readonly areas = computed(() => {
    const f = this.floor();
    return f && f.rooms.length ? areaBreakdown(f) : null;
  });
  protected readonly scheduleRows = computed(() =>
    (this.areas()?.rooms ?? []).filter((r) => !CIRCULATION_TYPES.has(r.type)),
  );
  protected readonly scaleBar = computed(() => {
    const b = floorBounds(this.floor());
    const length = scaleBarLength(boundsWidth(b));
    return { length, x: b.minX, y: b.minY - MARGIN_M + 0.45, ticks: [0, length / 2, length] };
  });
  protected readonly formatArea = formatArea;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Shows the drawing (with its controls) using the whole screen; Escape returns. */
  protected fullScreen(): void {
    void this.host.nativeElement.requestFullscreen?.().catch(() => undefined);
  }
  protected toggleLayer(layer: keyof PlanLayers): void {
    this.layers.update((l) => ({ ...l, [layer]: !l[layer] }));
  }
  protected arc(d: { leafEnd: Point; arcEnd: Point; radius: number; sweep: 0 | 1 }): string {
    return `M ${d.leafEnd.x} ${d.leafEnd.y} A ${d.radius} ${d.radius} 0 0 ${d.sweep} ${d.arcEnd.x} ${d.arcEnd.y}`;
  }
  protected wallPath(points: string): string {
    return `M ${points.split(' ').join(' L ')} Z`;
  }

  protected readonly view = computed(() => {
    const b = floorBounds(this.floor());
    const land = this.landBoundary();
    let minX = b.minX,
      maxX = b.maxX,
      minY = b.minY,
      maxY = b.maxY;
    if (land && land.length >= 3) {
      for (const p of land) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
    }
    const w = Math.max(maxX - minX, 1) + MARGIN_M * 2;
    const h = Math.max(maxY - minY, 1) + MARGIN_M * 2;
    return { x: minX - MARGIN_M, y: -(maxY + MARGIN_M), w, h };
  });
  protected readonly viewBox = computed(() => {
    const v = this.view();
    return `${v.x} ${v.y} ${v.w} ${v.h}`;
  });
  protected readonly ghost = computed<Ghost | null>(() => {
    const d = this.drag();
    return d ? ghostOf(d) : null;
  });
  protected readonly selectedRoom = computed(() => {
    const s = this.selection();
    return s?.kind === 'room' ? this.floor()?.rooms.find((r) => r.id === s.id) : undefined;
  });
  protected readonly selectedWall = computed(() => {
    const s = this.selection();
    return s?.kind === 'wall' ? this.floor()?.walls.find((w) => w.id === s.id) : undefined;
  });

  protected isSelected(kind: PlanSelection['kind'], id: string): boolean {
    const s = this.selection();
    return s?.kind === kind && s.id === id;
  }
  protected points(points: readonly Point[]): string {
    return points.map((p) => `${p.x},${p.y}`).join(' ');
  }
  protected centre(room: PlanRoom): Point {
    const b = roomBounds(room);
    return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
  }
  protected roomFill(room: PlanRoom): string {
    if (this.isSelected('room', room.id))
      return 'color-mix(in srgb, var(--color-accent) 22%, transparent)';
    return CIRCULATION_TYPES.has(room.type) ? 'var(--plan-circulation)' : 'var(--plan-room)';
  }
  protected rectangle(room: PlanRoom): boolean {
    return isRectangle(room);
  }
  protected cornerAt(room: PlanRoom, corner: Corner): Point {
    return cornerPoint(room, corner);
  }
  protected roomLabel(room: PlanRoom): string {
    const b = roomBounds(room);
    return `Room ${room.name}, ${boundsWidth(b)} by ${boundsHeight(b)} metres`;
  }
  protected wallLabel(wall: PlanWall): string {
    return `Wall, ${wallLength(wall)} metres long`;
  }
  protected openingLabel(opening: PlanOpening): string {
    const rooms = (this.floor()?.rooms ?? [])
      .filter((r) => r.wallIds.includes(opening.wallId))
      .map((r) => r.name);
    const where = rooms.length ? `, in ${rooms.join(' and ')}` : '';
    return `${opening.type === 'window' ? 'Window' : 'Door'}, ${opening.width} metres wide${where}`;
  }
  protected openingSegment(opening: PlanOpening): { from: Point; to: Point } | null {
    const wall = this.floor()?.walls.find((w) => w.id === opening.wallId);
    if (!wall) return null;
    return {
      from: pointOnWall(wall, opening.offset),
      to: pointOnWall(wall, opening.offset + opening.width),
    };
  }

  /** Client pixels to plan metres, using the viewBox directly (no browser matrix needed). */
  private toPlan(e: MouseEvent): Point {
    const rect = this.svg().nativeElement.getBoundingClientRect();
    const v = this.view();
    const scale = Math.min(rect.width / v.w, rect.height / v.h) || 1;
    const offX = (rect.width - v.w * scale) / 2;
    const offY = (rect.height - v.h * scale) / 2;
    return {
      x: v.x + (e.clientX - rect.left - offX) / scale,
      y: -(v.y + (e.clientY - rect.top - offY) / scale),
    };
  }

  private start(e: PointerEvent, session: DragSession): void {
    e.preventDefault();
    e.stopPropagation();
    this.svg().nativeElement.setPointerCapture?.(e.pointerId);
    this.drag.set(session);
  }

  protected onRoomDown(e: PointerEvent, room: PlanRoom): void {
    this.selectionChange.emit({ kind: 'room', id: room.id });
    if (this.editable()) this.start(e, beginMoveRoom(room, this.toPlan(e)));
  }
  protected onCornerDown(e: PointerEvent, room: PlanRoom, corner: Corner): void {
    if (this.editable()) this.start(e, beginResize(room, corner));
  }
  protected onWallDown(e: PointerEvent, wall: PlanWall): void {
    e.preventDefault();
    this.selectionChange.emit({ kind: 'wall', id: wall.id });
  }
  protected onWallEndDown(e: PointerEvent, wall: PlanWall, end: 'start' | 'end'): void {
    if (this.editable()) this.start(e, beginWallEnd(wall, end));
  }
  protected onOpeningDown(e: PointerEvent, opening: PlanOpening): void {
    this.selectionChange.emit({ kind: 'opening', id: opening.id });
    const wall = this.floor()?.walls.find((w) => w.id === opening.wallId);
    if (this.editable() && wall) this.start(e, beginOpening(wall, opening, this.toPlan(e)));
  }

  protected onMove(e: PointerEvent): void {
    const d = this.drag();
    if (d) this.drag.set(updateDrag(d, this.toPlan(e)));
  }
  protected onUp(e: PointerEvent): void {
    const d = this.drag();
    if (!d) return;
    const finished = updateDrag(d, this.toPlan(e));
    this.drag.set(null);
    this.svg().nativeElement.releasePointerCapture?.(e.pointerId);
    const intent = finishDrag(finished, this.neighborPolicy());
    if (intent) this.intent.emit(intent);
  }
  protected cancelDrag(): void {
    this.drag.set(null);
  }

  protected onRoomKey(e: KeyboardEvent, room: PlanRoom): void {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.selectionChange.emit({ kind: 'room', id: room.id });
      return;
    }
    if (!this.editable()) return;
    const intent = nudgeIntent(room.id, e.key, e.shiftKey, this.neighborPolicy());
    if (intent) {
      e.preventDefault();
      this.selectionChange.emit({ kind: 'room', id: room.id });
      this.intent.emit(intent);
    }
  }
  protected onSelectKey(e: KeyboardEvent, kind: PlanSelection['kind'], id: string): void {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.selectionChange.emit({ kind, id });
    }
  }
}
