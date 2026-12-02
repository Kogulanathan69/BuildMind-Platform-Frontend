/**
 * Professional drawing conventions (V3 Modules 13, 14, 15, 17; reference-benchmark gaps G1, G3–G7).
 *
 * Pure functions over the canonical plan geometry, shared by the PDF sheets, SVG and screen:
 * - building-wide opening TYPE marks (D1, D2 … / W1, W2 …), grouped exactly like the backend contract
 *   `bm-geometry/3.0` (python-services/app/geometry/contract_v3.py): doors by (exterior first, width, height),
 *   windows by (width, height, sill);
 * - millimetre dimension chains in three tiers (openings → rooms → overall);
 * - section-cut markers taken from the same cut positions the section drawings use;
 * - stair tread numbering with an UP label;
 * - plot coverage and floor area ratio as *calculations* (never as compliance);
 * - north arrow geometry and building-to-boundary offsets for the site plan.
 */
import {
  CIRCULATION_TYPES,
  DimensionLine,
  OPENING_DEFAULTS,
  areaBreakdown,
  isExteriorWall,
  servedRoom,
  wallSides,
} from './architectural-drawing';
import { section } from './building-model';
import {
  PlanFloor,
  PlanOpening,
  PlanWall,
  Point,
  floorBounds,
  pointOnWall,
  roomBounds,
} from './plan-geometry';

const EPS = 1e-6;
export const formatMm = (m: number): string => String(Math.round(m * 1000));

// ------------------------------------------------------------------ opening types (G4)
export interface OpeningType {
  readonly mark: string;
  readonly kind: 'door' | 'window';
  readonly widthM: number;
  readonly heightM: number;
  readonly sillM: number;
  readonly exterior: boolean;
  readonly description: string;
  readonly count: number;
  readonly unitAreaM2: number;
}

const r3 = (v: number): number => Math.round(v * 1000) / 1000;

function openingHeights(
  floor: PlanFloor,
  o: PlanOpening,
): { h: number; sill: number; exterior: boolean } {
  const rooms = wallSides(floor).get(o.wallId) ?? [];
  if (o.type === 'door')
    return { h: OPENING_DEFAULTS.doorHeightM, sill: 0, exterior: rooms.length === 1 };
  const wet = rooms.some((r) => r.type === 'bathroom' || r.type === 'utility');
  return {
    h: wet ? OPENING_DEFAULTS.highWindowHeightM : OPENING_DEFAULTS.windowHeightM,
    sill: wet ? OPENING_DEFAULTS.highWindowSillM : OPENING_DEFAULTS.windowSillM,
    exterior: true,
  };
}

/** Building-wide type marks for every opening, and one schedule row per type. */
export function openingTypes(floors: readonly PlanFloor[]): {
  markOf: ReadonlyMap<string, string>;
  doors: OpeningType[];
  windows: OpeningType[];
} {
  type Key = string;
  const groups = new Map<
    Key,
    { kind: 'door' | 'window'; w: number; h: number; sill: number; ext: boolean; ids: string[] }
  >();
  for (const floor of floors)
    for (const o of floor.openings) {
      const { h, sill, exterior } = openingHeights(floor, o);
      const key: Key = [
        o.type,
        r3(o.width),
        r3(h),
        r3(sill),
        o.type === 'door' ? exterior : '',
      ].join('|');
      const g = groups.get(key) ?? {
        kind: o.type as 'door' | 'window',
        w: r3(o.width),
        h: r3(h),
        sill: r3(sill),
        ext: exterior,
        ids: [],
      };
      g.ids.push(o.id);
      groups.set(key, g);
    }
  const doors = [...groups.values()]
    .filter((g) => g.kind === 'door')
    .sort((a, b) => Number(!a.ext) - Number(!b.ext) || a.w - b.w || a.h - b.h);
  const windows = [...groups.values()]
    .filter((g) => g.kind === 'window')
    .sort((a, b) => a.w - b.w || a.h - b.h || a.sill - b.sill);
  const markOf = new Map<string, string>();
  const rows = (list: typeof doors, prefix: 'D' | 'W'): OpeningType[] =>
    list.map((g, i) => {
      const mark = `${prefix}${i + 1}`;
      g.ids.forEach((id) => markOf.set(id, mark));
      return {
        mark,
        kind: g.kind,
        widthM: g.w,
        heightM: g.h,
        sillM: g.sill,
        exterior: g.ext,
        description:
          g.kind === 'door'
            ? `${g.ext ? 'Entrance' : 'Internal'} single-leaf door (concept)`
            : g.sill >= OPENING_DEFAULTS.highWindowSillM
              ? 'High-level window, wet room (concept)'
              : 'Window (concept)',
        count: g.ids.length,
        unitAreaM2: Math.round(g.w * g.h * 100) / 100,
      };
    });
  return { markOf, doors: rows(doors, 'D'), windows: rows(windows, 'W') };
}

/** Where to print each opening's type mark: windows just outside the wall, doors inside the room they serve. */
export function openingMarkLabels(
  floor: PlanFloor,
  markOf: ReadonlyMap<string, string>,
): { id: string; at: Point; text: string }[] {
  const sides = wallSides(floor);
  const walls = new Map(floor.walls.map((w) => [w.id, w]));
  const b = floorBounds(floor);
  const centre = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
  return floor.openings.flatMap((o) => {
    const wall = walls.get(o.wallId);
    const text = markOf.get(o.id);
    if (!wall || !text) return [];
    const mid = pointOnWall(wall, o.offset + o.width / 2);
    const dx = wall.end.x - wall.start.x;
    const dy = wall.end.y - wall.start.y;
    const len = Math.hypot(dx, dy) || 1;
    let n = { x: -dy / len, y: dx / len };
    const rooms = sides.get(o.wallId) ?? [];
    let towards: Point = centre;
    if (o.type === 'door') {
      const room = servedRoom(rooms);
      if (room) {
        const rb = roomBounds(room);
        towards = { x: (rb.minX + rb.maxX) / 2, y: (rb.minY + rb.maxY) / 2 };
      }
    }
    const inward = (towards.x - mid.x) * n.x + (towards.y - mid.y) * n.y > 0;
    const sign = o.type === 'door' ? (inward ? 1 : -1) : inward ? -1 : 1;
    n = { x: n.x * sign, y: n.y * sign };
    const off = o.type === 'door' ? 0.35 : wall.thickness / 2 + 0.35;
    return [{ id: o.id, at: { x: mid.x + n.x * off, y: mid.y + n.y * off }, text }];
  });
}

// ------------------------------------------------------------------ dimension chains in mm (G5)
const exteriorWallsOn = (floor: PlanFloor, side: 'bottom' | 'left'): PlanWall[] => {
  const b = floorBounds(floor);
  const sides = wallSides(floor);
  return floor.walls.filter((w) => {
    if (!isExteriorWall(floor, w, sides)) return false;
    return side === 'bottom'
      ? Math.abs(w.start.y - b.minY) < EPS && Math.abs(w.end.y - b.minY) < EPS
      : Math.abs(w.start.x - b.minX) < EPS && Math.abs(w.end.x - b.minX) < EPS;
  });
};

/**
 * Three dimension tiers on the bottom and left faces (wall-centreline values, millimetres):
 * tier 1 opening edges on that face, tier 2 room divisions, tier 3 overall. Tier 1 is omitted on a face
 * without openings. Segments under 50 mm are not dimensioned.
 */
export function dimensionChainsMm(floor: PlanFloor, gap = 0.75): DimensionLine[] {
  const b = floorBounds(floor);
  const out: DimensionLine[] = [];
  const roomX = new Set<number>([b.minX, b.maxX]);
  const roomY = new Set<number>([b.minY, b.maxY]);
  for (const room of floor.rooms) {
    const rb = roomBounds(room);
    if (Math.abs(rb.minY - b.minY) < EPS) [rb.minX, rb.maxX].forEach((x) => roomX.add(r3(x)));
    if (Math.abs(rb.minX - b.minX) < EPS) [rb.minY, rb.maxY].forEach((y) => roomY.add(r3(y)));
  }
  const openX = new Set<number>([b.minX, b.maxX]);
  const openY = new Set<number>([b.minY, b.maxY]);
  for (const w of exteriorWallsOn(floor, 'bottom'))
    for (const o of floor.openings.filter((o) => o.wallId === w.id)) {
      const a = pointOnWall(w, o.offset);
      const c = pointOnWall(w, o.offset + o.width);
      openX.add(r3(a.x)).add(r3(c.x));
    }
  for (const w of exteriorWallsOn(floor, 'left'))
    for (const o of floor.openings.filter((o) => o.wallId === w.id)) {
      const a = pointOnWall(w, o.offset);
      const c = pointOnWall(w, o.offset + o.width);
      openY.add(r3(a.y)).add(r3(c.y));
    }
  const tier = (level: number, values: Set<number>, vertical: boolean): void => {
    const sorted = [...values].sort((p, q) => p - q);
    const off = gap * level;
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i]!;
      const c = sorted[i + 1]!;
      if (c - a < 0.05) continue;
      const from = vertical ? { x: b.minX - off, y: a } : { x: a, y: b.minY - off };
      const to = vertical ? { x: b.minX - off, y: c } : { x: c, y: b.minY - off };
      out.push({
        from,
        to,
        text: formatMm(c - a),
        textAt: vertical
          ? { x: from.x - 0.16, y: (a + c) / 2 }
          : { x: (a + c) / 2, y: from.y - 0.16 },
        vertical,
        extensions: vertical
          ? [
              { from: { x: b.minX - 0.15, y: a }, to: { x: from.x - 0.1, y: a } },
              { from: { x: b.minX - 0.15, y: c }, to: { x: from.x - 0.1, y: c } },
            ]
          : [
              { from: { x: a, y: b.minY - 0.15 }, to: { x: a, y: from.y - 0.1 } },
              { from: { x: c, y: b.minY - 0.15 }, to: { x: c, y: from.y - 0.1 } },
            ],
      });
    }
  };
  const hasX = openX.size > 2;
  const hasY = openY.size > 2;
  if (hasX) tier(1, openX, false);
  tier(hasX ? 2 : 1, roomX, false);
  tier(hasX ? 3 : 2, new Set([b.minX, b.maxX]), false);
  if (hasY) tier(1, openY, true);
  tier(hasY ? 2 : 1, roomY, true);
  tier(hasY ? 3 : 2, new Set([b.minY, b.maxY]), true);
  return out;
}

// ------------------------------------------------------------------ section markers (G6)
export interface SectionMarker {
  readonly id: 'A' | 'B';
  readonly from: Point;
  readonly to: Point;
  /** Unit vector of the viewing direction (the arrow on the marker bubbles). */
  readonly look: Point;
}

/** Cut lines for Section A-A (constant x) and B-B (constant y), from the same cuts as the sections sheet. */
export function sectionMarkers(floors: readonly PlanFloor[], overshoot = 3.2): SectionMarker[] {
  if (!floors.length) return [];
  const all = floors.map(floorBounds);
  const minX = Math.min(...all.map((b) => b.minX));
  const maxX = Math.max(...all.map((b) => b.maxX));
  const minY = Math.min(...all.map((b) => b.minY));
  const maxY = Math.max(...all.map((b) => b.maxY));
  const a = section(floors, 'x').at;
  const c = section(floors, 'y').at;
  return [
    {
      id: 'A',
      from: { x: a, y: minY - overshoot },
      to: { x: a, y: maxY + overshoot },
      look: { x: 1, y: 0 },
    },
    {
      id: 'B',
      from: { x: minX - overshoot, y: c },
      to: { x: maxX + overshoot, y: c },
      look: { x: 0, y: 1 },
    },
  ];
}

// ------------------------------------------------------------------ stairs (G7)
const TREAD_M = 0.28;

/** Tread numbers (1 at the foot) and an UP label where a storey above is served by a stair. */
export function stairAnnotations(
  floor: PlanFloor,
  floors: readonly PlanFloor[],
): { at: Point; text: string; size: number }[] {
  const top = Math.max(...floors.map((f) => f.level));
  const out: { at: Point; text: string; size: number }[] = [];
  for (const room of floor.rooms.filter((r) => r.type === 'staircase')) {
    const b = roomBounds(room);
    const along = b.maxY - b.minY >= b.maxX - b.minX;
    const len = along ? b.maxY - b.minY : b.maxX - b.minX;
    const count = Math.max(2, Math.floor((len - 0.6) / TREAD_M));
    const edge = along ? b.minX + 0.22 : b.minY + 0.22;
    for (let i = 0; i < count - 1; i++) {
      const t = 0.3 + (i + 0.5) * TREAD_M;
      out.push({
        at: along ? { x: edge, y: b.minY + t } : { x: b.minX + t, y: edge },
        text: String(i + 1),
        size: 0.14,
      });
    }
    const label = floor.level < top ? 'UP' : 'DN';
    out.push({
      at: along
        ? { x: (b.minX + b.maxX) / 2 + 0.32, y: b.minY + 0.55 }
        : { x: b.minX + 0.55, y: (b.minY + b.maxY) / 2 + 0.32 },
      text: label,
      size: 0.22,
    });
  }
  return out;
}

// ------------------------------------------------------------------ coverage and FAR (G3)
export interface CoverageFar {
  readonly landAreaM2: number;
  readonly footprintM2: number;
  readonly grossFloorAreaM2: number;
  readonly coveragePercent: number;
  readonly floorAreaRatio: number;
}

export const polygonArea = (pts: readonly Point[]): number =>
  Math.abs(
    pts.reduce((s, p, i) => {
      const q = pts[(i + 1) % pts.length]!;
      return s + p.x * q.y - q.x * p.y;
    }, 0),
  ) / 2;

/** Calculation only: footprint = ground gross; GFA = Σ gross. Compliance needs an approved rule. */
export function coverageAndFar(
  floors: readonly PlanFloor[],
  land: readonly Point[],
): CoverageFar | null {
  const landArea = polygonArea(land);
  if (!(landArea > 0) || !floors.length) return null;
  const gross = floors.map((f) => ({ level: f.level, g: areaBreakdown(f).grossM2 }));
  const footprint = (gross.find((g) => g.level === 0) ?? gross[0]!).g;
  const gfa = gross.reduce((s, g) => s + g.g, 0);
  return {
    landAreaM2: landArea,
    footprintM2: footprint,
    grossFloorAreaM2: gfa,
    coveragePercent: (footprint / landArea) * 100,
    floorAreaRatio: gfa / landArea,
  };
}

// ------------------------------------------------------------------ site plan helpers (G1, G2)
/** North arrow polygon (unit size) rotated by `bearingDeg` = bearing of north clockwise from plan +Y. */
export function northArrow(bearingDeg: number): { head: Point[]; tip: Point } {
  const t = (-bearingDeg * Math.PI) / 180;
  const rot = (p: Point): Point => ({
    x: p.x * Math.cos(t) - p.y * Math.sin(t),
    y: p.x * Math.sin(t) + p.y * Math.cos(t),
  });
  return {
    head: [
      { x: 0, y: 1 },
      { x: -0.38, y: -0.7 },
      { x: 0, y: -0.35 },
      { x: 0.38, y: -0.7 },
    ].map(rot),
    tip: rot({ x: 0, y: 1.45 }),
  };
}

const distPointSegment = (p: Point, a: Point, b: Point): number => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
};

/** Shortest distance from the building outline (outer face) to each parcel edge, for site plan annotation. */
export function boundaryOffsets(
  outline: readonly Point[],
  land: readonly Point[],
): { edge: number; distanceM: number; from: Point; to: Point }[] {
  return land.map((a, i) => {
    const b = land[(i + 1) % land.length]!;
    let best = { d: Infinity, from: outline[0]!, to: a };
    for (const p of outline) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
      const q = { x: a.x + t * dx, y: a.y + t * dy };
      const d = distPointSegment(p, a, b);
      if (d < best.d) best = { d, from: p, to: q };
    }
    return { edge: i, distanceM: best.d, from: best.from, to: best.to };
  });
}

/** Outer-face rectangle outline of the ground floor (concept buildings are orthogonal). */
export function groundOutline(floor: PlanFloor): Point[] {
  const b = floorBounds(floor);
  const t = Math.max(0, ...floor.walls.map((w) => w.thickness)) / 2;
  return [
    { x: b.minX - t, y: b.minY - t },
    { x: b.maxX + t, y: b.minY - t },
    { x: b.maxX + t, y: b.maxY + t },
    { x: b.minX - t, y: b.maxY + t },
  ];
}

export const isHabitable = (type: string): boolean =>
  !CIRCULATION_TYPES.has(type) && type !== 'staircase';
