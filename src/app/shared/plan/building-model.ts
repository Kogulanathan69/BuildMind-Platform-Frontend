import { levelFloors } from './planning-frame';
/**
 * Concept building model in 3D, derived from the canonical floor plans (0.1-draft geometry).
 *
 * One model feeds elevations, sections, the roof plan and the 3D viewer, so every output shows the same
 * building. Vertical dimensions are concept-design defaults (BUILDING_DEFAULTS) because the plan
 * geometry does not model heights; outputs say so. Nothing here is a structural design: no slab, beam,
 * footing or roof structure is sized.
 */
import {
  CIRCULATION_TYPES,
  OPENING_DEFAULTS,
  openingSchedules,
  wallSides,
} from './architectural-drawing';
import {
  PlanFloor,
  Point,
  floorBounds,
  pointOnWall,
  roomBounds,
  wallLength,
} from './plan-geometry';

export const BUILDING_DEFAULTS = {
  floorToFloorM: 3.0,
  slabM: 0.15,
  parapetM: 0.9,
  plinthM: 0.45,
} as const;

export interface Box {
  readonly kind: 'wall-ext' | 'wall-int' | 'slab' | 'roof' | 'parapet' | 'stair' | 'glass' | 'door';
  readonly level: number;
  /** centre (x, y plan; z up) and size, metres */
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
}

export const levelZ = (level: number): number =>
  BUILDING_DEFAULTS.plinthM + level * BUILDING_DEFAULTS.floorToFloorM;
const wallTop = (): number => BUILDING_DEFAULTS.floorToFloorM - BUILDING_DEFAULTS.slabM;

interface OpeningSpan {
  a: number;
  b: number;
  bottom: number;
  top: number;
  kind: 'door' | 'window';
}

function openingSpans(floor: PlanFloor, wallId: string): OpeningSpan[] {
  const { windows } = openingSchedules(floor);
  const meta = new Map(windows.map((w) => [w.openingId, w]));
  return floor.openings
    .filter((o) => o.wallId === wallId)
    .map((o) => {
      const w = meta.get(o.id);
      return o.type === 'door'
        ? {
            a: o.offset,
            b: o.offset + o.width,
            bottom: 0,
            top: OPENING_DEFAULTS.doorHeightM,
            kind: 'door' as const,
          }
        : {
            a: o.offset,
            b: o.offset + o.width,
            bottom: w?.sillM ?? OPENING_DEFAULTS.windowSillM,
            top:
              (w?.sillM ?? OPENING_DEFAULTS.windowSillM) +
              (w?.heightM ?? OPENING_DEFAULTS.windowHeightM),
            kind: 'window' as const,
          };
    })
    .sort((p, q) => p.a - q.a);
}

/** Boxes for walls (cut around openings), slabs, flat roofs with parapets and stair steps. */
/**
 * `withDoors` adds door-leaf boxes in exterior-wall openings for 2D elevations only. It defaults to false so the
 * frozen 3D viewer receives exactly the same boxes as before (V3 Module 34).
 */
export function buildingBoxes(floors: readonly PlanFloor[], withDoors = false): Box[] {
  floors = levelFloors(floors);
  const boxes: Box[] = [];
  const sorted = [...floors].sort((a, b) => a.level - b.level);
  for (const floor of sorted) {
    const z0 = levelZ(floor.level);
    const h = wallTop();
    const sides = wallSides(floor);
    for (const wall of floor.walls) {
      const len = wallLength(wall);
      if (len < 1e-6) continue;
      const ext = (sides.get(wall.id)?.length ?? 0) === 1;
      const kind = ext ? 'wall-ext' : 'wall-int';
      const ux = (wall.end.x - wall.start.x) / len;
      const uy = (wall.end.y - wall.start.y) / len;
      const piece = (a: number, b: number, bottom: number, top: number, k: Box['kind'] = kind) => {
        if (b - a < 1e-6 || top - bottom < 1e-6) return;
        const m = (a + b) / 2;
        const horizontal = Math.abs(uy) < 1e-9;
        boxes.push({
          kind: k,
          level: floor.level,
          cx: wall.start.x + ux * m,
          cy: wall.start.y + uy * m,
          cz: z0 + (bottom + top) / 2,
          sx: horizontal ? b - a : wall.thickness,
          sy: horizontal ? wall.thickness : b - a,
          sz: top - bottom,
        });
      };
      const half = wall.thickness / 2;
      let from = -half;
      for (const o of openingSpans(floor, wall.id)) {
        piece(from, o.a, 0, h);
        piece(o.a, o.b, 0, o.bottom);
        piece(o.a, o.b, o.top, h);
        if (o.kind === 'window') piece(o.a, o.b, o.bottom, o.top, 'glass');
        else if (withDoors && ext && o.kind === 'door') piece(o.a, o.b, o.bottom, o.top, 'door');
        from = o.b;
      }
      piece(from, len + half, 0, h);
    }
    // floor slab under each space (top of slab = z0)
    for (const room of floor.rooms) {
      const b = roomBounds(room);
      boxes.push({
        kind: 'slab',
        level: floor.level,
        cx: (b.minX + b.maxX) / 2,
        cy: (b.minY + b.maxY) / 2,
        cz: z0 - BUILDING_DEFAULTS.slabM / 2,
        sx: b.maxX - b.minX,
        sy: b.maxY - b.minY,
        sz: BUILDING_DEFAULTS.slabM,
      });
      if (room.type === 'staircase') boxes.push(...stairSteps(room, floor.level));
    }
  }
  boxes.push(...roofBoxes(sorted));
  return boxes;
}

function stairSteps(room: PlanFloor['rooms'][number], level: number): Box[] {
  const b = roomBounds(room);
  const alongY = b.maxY - b.minY >= b.maxX - b.minX;
  const run = (alongY ? b.maxY - b.minY : b.maxX - b.minX) - 0.6;
  const n = Math.max(2, Math.round(BUILDING_DEFAULTS.floorToFloorM / 0.175));
  const tread = run / n;
  const rise = BUILDING_DEFAULTS.floorToFloorM / n;
  const width = (alongY ? b.maxX - b.minX : b.maxY - b.minY) - 0.2;
  return Array.from({ length: n }, (_, i) => {
    const t = 0.3 + tread * (i + 0.5);
    return {
      kind: 'stair' as const,
      level,
      cx: alongY ? (b.minX + b.maxX) / 2 : b.minX + t,
      cy: alongY ? b.minY + t : (b.minY + b.maxY) / 2,
      cz: levelZ(level) + rise * (i + 0.5),
      sx: alongY ? width : tread,
      sy: alongY ? tread : width,
      sz: rise,
    };
  });
}

/** Flat concept roof: every space not covered by a floor above gets a roof slab; exposed edges get parapets. */
export function roofBoxes(floors: readonly PlanFloor[]): Box[] {
  floors = levelFloors(floors);
  const out: Box[] = [];
  floors.forEach((floor, i) => {
    const above = floors[i + 1];
    const covered = (p: Point) =>
      !!above &&
      above.rooms.some((r) => {
        const b = roomBounds(r);
        return (
          p.x > b.minX - 1e-6 && p.x < b.maxX + 1e-6 && p.y > b.minY - 1e-6 && p.y < b.maxY + 1e-6
        );
      });
    const z = levelZ(floor.level) + BUILDING_DEFAULTS.floorToFloorM;
    for (const room of floor.rooms) {
      const b = roomBounds(room);
      if (covered({ x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 })) continue;
      out.push({
        kind: 'roof',
        level: floor.level,
        cx: (b.minX + b.maxX) / 2,
        cy: (b.minY + b.maxY) / 2,
        cz: z - BUILDING_DEFAULTS.slabM / 2,
        sx: b.maxX - b.minX,
        sy: b.maxY - b.minY,
        sz: BUILDING_DEFAULTS.slabM,
      });
    }
    const sides = wallSides(floor);
    for (const wall of floor.walls) {
      if ((sides.get(wall.id)?.length ?? 0) !== 1) continue;
      const mid = pointOnWall(wall, wallLength(wall) / 2);
      if (covered(mid)) continue;
      const horizontal = Math.abs(wall.start.y - wall.end.y) < 1e-9;
      out.push({
        kind: 'parapet',
        level: floor.level,
        cx: mid.x,
        cy: mid.y,
        cz: z + BUILDING_DEFAULTS.parapetM / 2,
        sx: horizontal ? wallLength(wall) + wall.thickness : wall.thickness,
        sy: horizontal ? wall.thickness : wallLength(wall) + wall.thickness,
        sz: BUILDING_DEFAULTS.parapetM,
      });
    }
  });
  return out;
}

// ------------------------------------------------------------------ 2D projections
export type Facing = 'front' | 'rear' | 'left' | 'right';
export const FACING_LABEL: Record<Facing, string> = {
  front: 'Front elevation (entrance side, -Y)',
  rear: 'Rear elevation (+Y)',
  left: 'Left elevation (-X)',
  right: 'Right elevation (+X)',
};

export interface Shape2D {
  readonly kind: Box['kind'] | 'ground' | 'cut';
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
  readonly depth: number; // larger = further from the viewer
}

/** Orthographic elevation: boxes projected onto the view plane, far to near (painter's order). */
export function elevation(floors: readonly PlanFloor[], facing: Facing): Shape2D[] {
  floors = levelFloors(floors);
  const keep = new Set<Box['kind']>(['wall-ext', 'glass', 'door', 'parapet', 'roof', 'slab']);
  const shapes = buildingBoxes(floors, true)
    .filter((b) => keep.has(b.kind))
    .map((b) => {
      const [u, du, d] =
        facing === 'front'
          ? [b.cx, b.sx, b.cy]
          : facing === 'rear'
            ? [-b.cx, b.sx, -b.cy]
            : facing === 'left'
              ? [-b.cy, b.sy, b.cx]
              : [b.cy, b.sy, -b.cx];
      return {
        kind: b.kind,
        x0: u - du / 2,
        x1: u + du / 2,
        z0: b.cz - b.sz / 2,
        z1: b.cz + b.sz / 2,
        depth: d,
      };
    });
  return shapes.sort((a, b) => b.depth - a.depth);
}

/**
 * Cut position nearest `centre` that stays at least `clearance` m from the face of every wall parallel to the
 * cut plane on every floor, so the section passes through rooms rather than along a wall (which would render the
 * whole cut face as solid wall). Falls back to `centre` when no such position exists within the building.
 */
export function clearCut(
  floors: readonly PlanFloor[],
  axis: 'x' | 'y',
  centre: number,
  clearance = 0.3,
): number {
  const parallel = floors.flatMap((f) =>
    f.walls
      .filter((w) =>
        axis === 'x' ? Math.abs(w.start.x - w.end.x) < 1e-6 : Math.abs(w.start.y - w.end.y) < 1e-6,
      )
      .map((w) => ({ at: axis === 'x' ? w.start.x : w.start.y, half: w.thickness / 2 })),
  );
  const bounds = floors.map(floorBounds);
  const lo = Math.min(...bounds.map((b) => (axis === 'x' ? b.minX : b.minY)));
  const hi = Math.max(...bounds.map((b) => (axis === 'x' ? b.maxX : b.maxY)));
  const ok = (v: number) =>
    v > lo && v < hi && parallel.every((w) => Math.abs(v - w.at) >= w.half + clearance);
  for (let step = 0; step <= Math.ceil((hi - lo) / 0.05); step++)
    for (const v of [centre - step * 0.05, centre + step * 0.05])
      if (ok(v)) return Math.round(v * 1000) / 1000;
  return centre;
}

/** Section through a vertical plane: cut boxes (walls, slabs, roof, stairs) as filled solids, beyond as outlines. */
export function section(
  floors: readonly PlanFloor[],
  axis: 'x' | 'y',
  at?: number,
): { at: number; shapes: Shape2D[] } {
  floors = levelFloors(floors);
  const all = buildingBoxes(floors);
  const b = floorBounds(floors[0]);
  const cut =
    at ?? clearCut(floors, axis, axis === 'x' ? (b.minX + b.maxX) / 2 : (b.minY + b.maxY) / 2);
  const shapes: Shape2D[] = [];
  for (const box of all) {
    const c = axis === 'x' ? box.cx : box.cy;
    const s = axis === 'x' ? box.sx : box.sy;
    const u = axis === 'x' ? box.cy : box.cx;
    const du = axis === 'x' ? box.sy : box.sx;
    const intersects = Math.abs(c - cut) <= s / 2 + 1e-9;
    if (!intersects && box.kind !== 'wall-ext') continue;
    shapes.push({
      kind: intersects ? (box.kind === 'glass' ? 'glass' : 'cut') : box.kind,
      x0: u - du / 2,
      x1: u + du / 2,
      z0: box.cz - box.sz / 2,
      z1: box.cz + box.sz / 2,
      depth: intersects ? 0 : Math.abs(c - cut),
    });
  }
  return { at: cut, shapes: shapes.sort((p, q) => q.depth - p.depth) };
}

export function buildingHeightM(floors: readonly PlanFloor[]): number {
  const top = Math.max(...floors.map((f) => f.level));
  return levelZ(top) + BUILDING_DEFAULTS.floorToFloorM + BUILDING_DEFAULTS.parapetM;
}

export interface RoofArea {
  readonly level: number;
  readonly label: string;
  readonly rects: readonly { x0: number; y0: number; x1: number; y1: number }[];
  readonly areaM2: number;
  readonly topZ: number;
}

/** Roof plan: flat roofs per level (upper roof, plus lower roofs/terraces where a floor above is smaller). */
export function roofPlan(floors: readonly PlanFloor[]): RoofArea[] {
  floors = levelFloors(floors);
  const sorted = [...floors].sort((a, b) => a.level - b.level);
  const top = sorted[sorted.length - 1]!.level;
  const byLevel = new Map<number, RoofArea>();
  for (const r of roofBoxes(sorted).filter((x) => x.kind === 'roof')) {
    const prev = byLevel.get(r.level);
    const rect = {
      x0: r.cx - r.sx / 2,
      y0: r.cy - r.sy / 2,
      x1: r.cx + r.sx / 2,
      y1: r.cy + r.sy / 2,
    };
    byLevel.set(r.level, {
      level: r.level,
      label:
        r.level === top ? 'Main flat roof (concept)' : 'Lower roof / possible terrace (concept)',
      rects: [...(prev?.rects ?? []), rect],
      areaM2: (prev?.areaM2 ?? 0) + r.sx * r.sy,
      topZ: r.cz + r.sz / 2,
    });
  }
  return [...byLevel.values()].sort((a, b) => b.level - a.level);
}

export const isCirculation = (type: string) => CIRCULATION_TYPES.has(type);
