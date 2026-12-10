/**
 * Architectural drawing model: turns server geometry (0.1-draft) into drawing primitives in plan metres.
 *
 * Pure functions only. The drawing never changes the plan; it reads the same rooms, walls and openings the
 * server validated. Conventions match the backend engine (python-services/app/architecture):
 *  - room polygons are wall centrelines; a wall belongs to two rooms when shared, one when exterior;
 *  - a door leaf hinges at the opening start (wall start + offset) and swings into the room it serves:
 *    the non-circulation side, else the larger room, an exterior door swings inwards;
 *  - areas: gross = footprint to the outer wall face; clear = room less half of each bounding wall.
 * Furniture is a concept usability check drawn to real dimensions, not a certified layout.
 */
import {
  Bounds,
  PlanFloor,
  PlanOpening,
  PlanRoom,
  PlanWall,
  Point,
  isRectangle,
  floorBounds,
  pointOnWall,
  roomBounds,
  wallLength,
} from './plan-geometry';

export const CIRCULATION_TYPES: ReadonlySet<string> = new Set(['hallway', 'foyer', 'circulation']);
const EPS = 1e-6;

export interface Rect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

const r3 = (v: number): number => Math.round(v * 1000) / 1000;
export const formatMetres = (v: number): string => `${(Math.round(v * 100) / 100).toFixed(2)}`;
export const formatArea = (v: number): string => `${(Math.round(v * 10) / 10).toFixed(1)} m²`;

const rectOf = (b: Bounds): Rect => ({ x0: b.minX, y0: b.minY, x1: b.maxX, y1: b.maxY });

const overlap = (a: Rect, b: Rect, gap = 0): boolean =>
  a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap;

/** Rooms on either side of each wall. */
export function wallSides(floor: PlanFloor): Map<string, PlanRoom[]> {
  const sides = new Map<string, PlanRoom[]>();
  for (const room of floor.rooms)
    for (const id of room.wallIds) sides.set(id, [...(sides.get(id) ?? []), room]);
  return sides;
}

export const isExteriorWall = (
  floor: PlanFloor,
  wall: PlanWall,
  sides = wallSides(floor),
): boolean => (sides.get(wall.id)?.length ?? 0) === 1;

// ------------------------------------------------------------------ walls
export interface WallPiece {
  readonly id: string;
  readonly points: string; // polygon points (plan metres)
  readonly exterior: boolean;
}

/** Wall bodies as filled polygons, split around openings, ends extended by half thickness so junctions close. */
export function wallPieces(floor: PlanFloor): WallPiece[] {
  const sides = wallSides(floor);
  const pieces: WallPiece[] = [];
  for (const wall of floor.walls) {
    const length = wallLength(wall);
    if (length < EPS) continue;
    const ux = (wall.end.x - wall.start.x) / length;
    const uy = (wall.end.y - wall.start.y) / length;
    const half = wall.thickness / 2;
    const cuts = floor.openings
      .filter((o) => o.wallId === wall.id)
      .map((o) => [o.offset, o.offset + o.width] as const)
      .sort((a, b) => a[0] - b[0]);
    const spans: [number, number][] = [];
    let from = -half;
    for (const [a, b] of cuts) {
      if (a > from + EPS) spans.push([from, a]);
      from = Math.max(from, b);
    }
    if (length + half > from + EPS) spans.push([from, length + half]);
    spans.forEach(([a, b], i) => {
      const p = (t: number, n: number): string =>
        `${r3(wall.start.x + ux * t - uy * n)},${r3(wall.start.y + uy * t + ux * n)}`;
      pieces.push({
        id: `${wall.id}:${i}`,
        points: [p(a, -half), p(b, -half), p(b, half), p(a, half)].join(' '),
        exterior: isExteriorWall(floor, wall, sides),
      });
    });
  }
  return pieces;
}

// ------------------------------------------------------------------ openings
export interface DoorSymbol {
  readonly id: string;
  readonly hinge: Point;
  readonly leafEnd: Point;
  readonly arcEnd: Point;
  readonly radius: number;
  readonly sweep: 0 | 1;
  readonly swing: Rect; // area swept by the leaf, inside the served room
  readonly servesRoomId: string | null;
  readonly entrance: boolean;
}

export interface WindowSymbol {
  readonly id: string;
  readonly lines: readonly { readonly from: Point; readonly to: Point }[];
}

const centroid = (room: PlanRoom): Point => {
  const b = roomBounds(room);
  return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
};
const polygonArea = (pts: readonly Point[]): number => {
  let a = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i]!;
    const q = pts[i + 1]!;
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
};

/** Which room a door swings into (same rule as the backend engine). */
export function servedRoom(sides: readonly PlanRoom[]): PlanRoom | undefined {
  if (sides.length <= 1) return sides[0];
  const rooms = sides.filter((r) => !CIRCULATION_TYPES.has(r.type));
  if (rooms.length === 1) return rooms[0];
  return [...sides].sort(
    (a, b) => polygonArea(b.polygon) - polygonArea(a.polygon) || (a.id < b.id ? -1 : 1),
  )[0];
}

export function doorSymbols(floor: PlanFloor): DoorSymbol[] {
  const sides = wallSides(floor);
  const out: DoorSymbol[] = [];
  for (const opening of floor.openings) {
    if (opening.type !== 'door') continue;
    const wall = floor.walls.find((w) => w.id === opening.wallId);
    if (!wall) continue;
    const rooms = sides.get(wall.id) ?? [];
    const room = servedRoom(rooms);
    const length = wallLength(wall);
    const ux = (wall.end.x - wall.start.x) / (length || 1);
    const uy = (wall.end.y - wall.start.y) / (length || 1);
    const hinge = pointOnWall(wall, opening.offset);
    const arcEnd = pointOnWall(wall, opening.offset + opening.width);
    // normal pointing into the served room
    let nx = -uy;
    let ny = ux;
    if (room) {
      const c = centroid(room);
      if ((c.x - hinge.x) * nx + (c.y - hinge.y) * ny < 0) {
        nx = -nx;
        ny = -ny;
      }
    }
    const w = opening.width;
    const leafEnd = { x: r3(hinge.x + nx * w), y: r3(hinge.y + ny * w) };
    // In the y-up plan frame the arc runs from the leaf tip back to the wall; its direction depends on the
    // handedness of (wall direction, normal).
    const cross = ux * ny - uy * nx;
    out.push({
      id: opening.id,
      hinge,
      leafEnd,
      arcEnd,
      radius: w,
      sweep: cross > 0 ? 0 : 1,
      swing: {
        x0: Math.min(hinge.x, arcEnd.x, leafEnd.x),
        y0: Math.min(hinge.y, arcEnd.y, leafEnd.y),
        x1: Math.max(hinge.x, arcEnd.x, leafEnd.x),
        y1: Math.max(hinge.y, arcEnd.y, leafEnd.y),
      },
      servesRoomId: room?.id ?? null,
      entrance: rooms.length === 1,
    });
  }
  return out;
}

export function windowSymbols(floor: PlanFloor): WindowSymbol[] {
  const out: WindowSymbol[] = [];
  for (const opening of floor.openings) {
    if (opening.type !== 'window') continue;
    const wall = floor.walls.find((w) => w.id === opening.wallId);
    if (!wall) continue;
    const length = wallLength(wall) || 1;
    const nx = -(wall.end.y - wall.start.y) / length;
    const ny = (wall.end.x - wall.start.x) / length;
    const a = pointOnWall(wall, opening.offset);
    const b = pointOnWall(wall, opening.offset + opening.width);
    const h = wall.thickness / 2;
    const at = (p: Point, n: number): Point => ({ x: r3(p.x + nx * n), y: r3(p.y + ny * n) });
    out.push({
      id: opening.id,
      lines: [
        { from: at(a, -h), to: at(b, -h) },
        { from: at(a, -h / 3), to: at(b, -h / 3) }, // glazing
        { from: at(a, h / 3), to: at(b, h / 3) },
        { from: at(a, h), to: at(b, h) },
        { from: at(a, -h), to: at(a, h) }, // jambs
        { from: at(b, -h), to: at(b, h) },
      ],
    });
  }
  return out;
}

// ------------------------------------------------------------------ areas
export interface RoomSchedule {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  readonly widthM: number;
  readonly depthM: number;
  readonly clearAreaM2: number;
}

export interface AreaBreakdown {
  readonly grossM2: number;
  readonly netRoomM2: number;
  readonly circulationM2: number;
  readonly stairM2: number;
  readonly wallM2: number;
  readonly rooms: readonly RoomSchedule[];
}

/**
 * Clear area of a rectangular room: its centreline area less a half-thickness strip along every bounding wall
 * segment, adding back the corner squares counted twice (exactly what the backend's polygon difference does).
 */
function clearArea(floor: PlanFloor, room: PlanRoom): number {
  const b = roomBounds(room);
  let area = (b.maxX - b.minX) * (b.maxY - b.minY);
  // Half thickness and length of the wall segment of this room that touches a corner from one direction.
  const at = (x: number, y: number, vertical: boolean): [number, number] => {
    for (const id of room.wallIds) {
      const w = floor.walls.find((v) => v.id === id);
      if (!w) continue;
      const isVertical = Math.abs(w.start.x - w.end.x) < EPS;
      if (isVertical !== vertical) continue;
      const touches = vertical
        ? Math.abs(w.start.x - x) < EPS &&
          Math.min(w.start.y, w.end.y) <= y + EPS &&
          Math.max(w.start.y, w.end.y) >= y - EPS
        : Math.abs(w.start.y - y) < EPS &&
          Math.min(w.start.x, w.end.x) <= x + EPS &&
          Math.max(w.start.x, w.end.x) >= x - EPS;
      if (touches) return [w.thickness / 2, wallLength(w)];
    }
    return [0, 0];
  };
  for (const id of room.wallIds) {
    const w = floor.walls.find((v) => v.id === id);
    if (w) area -= wallLength(w) * (w.thickness / 2);
  }
  for (const [x, y] of [
    [b.minX, b.minY],
    [b.maxX, b.minY],
    [b.maxX, b.maxY],
    [b.minX, b.maxY],
  ] as const) {
    const [hv, lv] = at(x, y, true);
    const [hh, lh] = at(x, y, false);
    area += Math.min(hv, lh) * Math.min(hh, lv); // overlap of the two strips, clipped to short segments
  }
  return Math.max(0, area);
}

/**
 * Gross, net, circulation and wall areas for an orthogonal floor of rectangular spaces that tile the footprint.
 * Gross = footprint + exterior perimeter x half wall + 4 corners (outer face, mitred), matching the backend.
 */
export function areaBreakdown(floor: PlanFloor): AreaBreakdown {
  const sides = wallSides(floor);
  const footprint = floor.rooms.reduce((sum, r) => sum + polygonArea(r.polygon), 0);
  const exterior = floor.walls.filter((w) => (sides.get(w.id)?.length ?? 0) === 1);
  const perimeter = exterior.reduce((sum, w) => sum + wallLength(w), 0);
  const half = Math.max(0, ...exterior.map((w) => w.thickness / 2));
  const gross = exterior.length ? footprint + perimeter * half + 4 * half * half : footprint;
  const rooms = floor.rooms.map((room) => {
    const b = roomBounds(room);
    return {
      id: room.id,
      name: room.name,
      type: room.type,
      widthM: b.maxX - b.minX,
      depthM: b.maxY - b.minY,
      clearAreaM2: clearArea(floor, room),
    };
  });
  const sum = (pick: (r: RoomSchedule) => boolean): number =>
    rooms.filter(pick).reduce((s, r) => s + r.clearAreaM2, 0);
  const circulation = sum((r) => CIRCULATION_TYPES.has(r.type));
  const stair = sum((r) => r.type === 'staircase');
  const net = sum((r) => !CIRCULATION_TYPES.has(r.type) && r.type !== 'staircase');
  return {
    grossM2: gross,
    netRoomM2: net,
    circulationM2: circulation,
    stairM2: stair,
    wallM2: Math.max(0, gross - net - circulation - stair),
    rooms,
  };
}

// ------------------------------------------------------------------ furniture (port of app/architecture/furniture.py)
export const FURNITURE_ITEMS: Readonly<Record<string, readonly [number, number]>> = {
  doubleBed: [1.5, 2.0],
  singleBed: [1.0, 2.0],
  wardrobe: [1.2, 0.6],
  bedsideTable: [0.45, 0.45],
  sofa: [2.1, 0.9],
  coffeeTable: [1.0, 0.5],
  tvUnit: [1.6, 0.4],
  diningTable: [1.6, 0.9],
  kitchenCounter: [2.0, 0.6],
  refrigerator: [0.7, 0.7],
  toilet: [0.4, 0.7],
  washbasin: [0.5, 0.4],
  shower: [0.9, 0.9],
  desk: [1.2, 0.6],
  storage: [1.0, 0.4],
  car: [1.8, 4.5],
  washingMachine: [0.6, 0.6],
};
const ROOM_SETS: Readonly<Record<string, readonly (readonly [string, boolean])[]>> = {
  bedroom: [
    ['bed', true],
    ['wardrobe', true],
    ['bedsideTable', false],
  ],
  livingRoom: [
    ['sofa', true],
    ['coffeeTable', false],
    ['tvUnit', false],
  ],
  diningRoom: [['diningTable', true]],
  kitchen: [
    ['kitchenCounter', true],
    ['refrigerator', true],
  ],
  bathroom: [
    ['toilet', true],
    ['washbasin', true],
    ['shower', false],
  ],
  study: [
    ['desk', true],
    ['storage', false],
  ],
  utility: [['washingMachine', true]],
  storeRoom: [['storage', true]],
  garage: [['car', true]],
};
const NEEDS_ACCESS = new Set([
  'doubleBed',
  'singleBed',
  'sofa',
  'diningTable',
  'kitchenCounter',
  'toilet',
]);

export interface FurnitureItem {
  readonly kind: string;
  readonly rect: Rect;
  readonly roomId: string;
}

function* candidates(clear: Rect, w: number, d: number): Generator<Rect> {
  for (const [iw, id] of [
    [w, d],
    [d, w],
  ] as const) {
    if (iw > clear.x1 - clear.x0 + 1e-9 || id > clear.y1 - clear.y0 + 1e-9) continue;
    const xs = [clear.x0, clear.x1 - iw, clear.x0 + (clear.x1 - clear.x0 - iw) / 2];
    const ys = [clear.y0, clear.y1 - id, clear.y0 + (clear.y1 - clear.y0 - id) / 2];
    for (const x of xs)
      for (const y of ys) {
        const r = { x0: r3(x), y0: r3(y), x1: r3(x + iw), y1: r3(y + id) };
        const touches =
          Math.abs(r.x0 - clear.x0) < 2e-3 ||
          Math.abs(r.x1 - clear.x1) < 2e-3 ||
          Math.abs(r.y0 - clear.y0) < 2e-3 ||
          Math.abs(r.y1 - clear.y1) < 2e-3;
        if (touches) yield r;
      }
  }
}

function hasAccess(r: Rect, clear: Rect, c: number, others: readonly Rect[]): boolean {
  const strips: Rect[] = [
    { x0: r.x0, y0: r.y1, x1: r.x1, y1: r.y1 + c },
    { x0: r.x0, y0: r.y0 - c, x1: r.x1, y1: r.y0 },
    { x0: r.x1, y0: r.y0, x1: r.x1 + c, y1: r.y1 },
    { x0: r.x0 - c, y0: r.y0, x1: r.x0, y1: r.y1 },
  ];
  return strips.some(
    (s) =>
      s.x0 >= clear.x0 - 2e-3 &&
      s.x1 <= clear.x1 + 2e-3 &&
      s.y0 >= clear.y0 - 2e-3 &&
      s.y1 <= clear.y1 + 2e-3 &&
      !others.some((o) => overlap(s, o)),
  );
}

/** Deterministic concept furniture for one rectangular room, avoiding door swings. */
export function furnishRoom(
  room: PlanRoom,
  wallHalf: number,
  blocked: readonly Rect[],
  master = false,
): { items: FurnitureItem[]; missing: string[] } {
  const b = rectOf(roomBounds(room));
  const clear = {
    x0: b.x0 + wallHalf,
    y0: b.y0 + wallHalf,
    x1: b.x1 - wallHalf,
    y1: b.y1 - wallHalf,
  };
  const items: FurnitureItem[] = [];
  const missing: string[] = [];
  for (const [entry, required] of ROOM_SETS[room.type] ?? []) {
    const kind =
      entry === 'bed'
        ? master || Math.min(clear.x1 - clear.x0, clear.y1 - clear.y0) >= 2.9
          ? 'doubleBed'
          : 'singleBed'
        : entry;
    const size = FURNITURE_ITEMS[kind];
    if (!size) continue;
    const [w, d] = size;
    const c = NEEDS_ACCESS.has(kind) ? 0.6 : 0;
    let chosen: Rect | null = null;
    for (const r of candidates(clear, w, d)) {
      if (blocked.some((x) => overlap(r, x)) || items.some((it) => overlap(r, it.rect, 0.05)))
        continue;
      if (c && !hasAccess(r, clear, c, [...blocked, ...items.map((i) => i.rect)])) continue;
      chosen = r;
      break;
    }
    if (chosen) items.push({ kind, rect: chosen, roomId: room.id });
    else if (required) missing.push(kind);
  }
  return { items, missing };
}

export function furnitureLayout(floor: PlanFloor): { items: FurnitureItem[]; missing: number } {
  const doors = doorSymbols(floor);
  const interiorHalf =
    Math.min(...floor.walls.map((w) => w.thickness), Number.POSITIVE_INFINITY) / 2 || 0.06;
  const firstBedroom = floor.rooms.find(
    (r) => r.type === 'bedroom' && /\b1\b|^Bedroom$/.test(r.name),
  );
  let missing = 0;
  const items: FurnitureItem[] = [];
  for (const room of floor.rooms) {
    if (!ROOM_SETS[room.type]) continue;
    const blocked = doors.filter((d) => d.servesRoomId === room.id).map((d) => d.swing);
    const result = furnishRoom(room, interiorHalf, blocked, room === firstBedroom);
    items.push(...result.items);
    missing += result.missing.length;
  }
  return { items, missing };
}

// ------------------------------------------------------------------ stairs
export interface StairSymbol {
  readonly id: string;
  readonly treads: readonly { readonly from: Point; readonly to: Point }[];
  readonly arrowFrom: Point;
  readonly arrowTo: Point;
}

const TREAD_M = 0.28;

export function stairSymbols(floor: PlanFloor): StairSymbol[] {
  return floor.rooms
    .filter((r) => r.type === 'staircase')
    .map((room) => {
      const b = roomBounds(room);
      const along = b.maxY - b.minY >= b.maxX - b.minX; // treads cross the long side
      const len = along ? b.maxY - b.minY : b.maxX - b.minX;
      const count = Math.max(2, Math.floor((len - 0.6) / TREAD_M));
      const treads = Array.from({ length: count }, (_, i) => {
        const t = 0.3 + i * TREAD_M;
        return along
          ? { from: { x: b.minX + 0.1, y: b.minY + t }, to: { x: b.maxX - 0.1, y: b.minY + t } }
          : { from: { x: b.minX + t, y: b.minY + 0.1 }, to: { x: b.minX + t, y: b.maxY - 0.1 } };
      });
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;
      return {
        id: room.id,
        treads,
        arrowFrom: along ? { x: cx, y: b.minY + 0.3 } : { x: b.minX + 0.3, y: cy },
        arrowTo: along ? { x: cx, y: b.maxY - 0.3 } : { x: b.maxX - 0.3, y: cy },
      };
    });
}

// ------------------------------------------------------------------ dimensions
export interface DimensionLine {
  readonly from: Point;
  readonly to: Point;
  readonly text: string;
  readonly textAt: Point;
  readonly vertical: boolean;
  readonly extensions: readonly { readonly from: Point; readonly to: Point }[];
}

/**
 * Chain dimensions along the bottom and left (room widths/depths at the exterior) and overall dimensions
 * one tier further out. Values are wall-centreline distances.
 */
export function dimensionLines(floor: PlanFloor, gap = 0.9): DimensionLine[] {
  const b = floorBounds(floor);
  const out: DimensionLine[] = [];
  const xs = new Set<number>([b.minX, b.maxX]);
  const ys = new Set<number>([b.minY, b.maxY]);
  for (const room of floor.rooms) {
    const rb = roomBounds(room);
    if (Math.abs(rb.minY - b.minY) < EPS) [rb.minX, rb.maxX].forEach((x) => xs.add(r3(x)));
    if (Math.abs(rb.minX - b.minX) < EPS) [rb.minY, rb.maxY].forEach((y) => ys.add(r3(y)));
  }
  const tier = (level: number, values: number[], vertical: boolean): void => {
    const sorted = [...values].sort((a, c) => a - c);
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i]!;
      const c = sorted[i + 1]!;
      if (c - a < 0.05) continue;
      const off = gap * level;
      const from = vertical ? { x: b.minX - off, y: a } : { x: a, y: b.minY - off };
      const to = vertical ? { x: b.minX - off, y: c } : { x: c, y: b.minY - off };
      out.push({
        from,
        to,
        text: formatMetres(c - a),
        textAt: vertical
          ? { x: from.x - 0.18, y: (a + c) / 2 }
          : { x: (a + c) / 2, y: from.y - 0.18 },
        vertical,
        extensions: vertical
          ? [
              { from: { x: b.minX - 0.15, y: a }, to: { x: from.x - 0.15, y: a } },
              { from: { x: b.minX - 0.15, y: c }, to: { x: from.x - 0.15, y: c } },
            ]
          : [
              { from: { x: a, y: b.minY - 0.15 }, to: { x: a, y: from.y - 0.15 } },
              { from: { x: c, y: b.minY - 0.15 }, to: { x: c, y: from.y - 0.15 } },
            ],
      });
    }
  };
  tier(1, [...xs], false);
  tier(2, [b.minX, b.maxX], false);
  tier(1, [...ys], true);
  tier(2, [b.minY, b.maxY], true);
  return out;
}

// ------------------------------------------------------------------ labels
export interface RoomLabel {
  readonly id: string;
  readonly at: Point;
  readonly lines: readonly string[];
  readonly size: number;
}

function contains(ring: readonly Point[], p: Point): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * The box a label may occupy: the bounds of a rectangular room, otherwise the largest rectangle
 * that fits inside the room along its own corner lines, so the text never lands on a neighbour.
 */
function labelBox(room: PlanRoom): Bounds {
  const bounds = roomBounds(room);
  if (isRectangle(room)) return bounds;
  const xs = [...new Set(room.polygon.map((p) => p.x))].sort((a, b) => a - b);
  const ys = [...new Set(room.polygon.map((p) => p.y))].sort((a, b) => a - b);
  const inside = (x: number, y: number) =>
    contains(room.polygon, { x: (xs[x]! + xs[x + 1]!) / 2, y: (ys[y]! + ys[y + 1]!) / 2 });
  let best = bounds;
  let bestArea = 0;
  for (let x0 = 0; x0 < xs.length - 1; x0++) {
    for (let y0 = 0; y0 < ys.length - 1; y0++) {
      for (let x1 = x0 + 1; x1 < xs.length; x1++) {
        for (let y1 = y0 + 1; y1 < ys.length; y1++) {
          const area = (xs[x1]! - xs[x0]!) * (ys[y1]! - ys[y0]!);
          if (area <= bestArea) continue;
          let filled = true;
          for (let x = x0; x < x1 && filled; x++) {
            for (let y = y0; y < y1 && filled; y++) filled = inside(x, y);
          }
          if (filled) {
            best = { minX: xs[x0]!, minY: ys[y0]!, maxX: xs[x1]!, maxY: ys[y1]! };
            bestArea = area;
          }
        }
      }
    }
  }
  return best;
}

/** Name, centreline size and clear area, scaled down to fit narrow rooms. */
export function roomLabels(floor: PlanFloor): RoomLabel[] {
  const schedule = new Map(areaBreakdown(floor).rooms.map((r) => [r.id, r]));
  return floor.rooms.map((room) => {
    const outer = roomBounds(room);
    const b = labelBox(room);
    const w = b.maxX - b.minX;
    const h = b.maxY - b.minY;
    const s = schedule.get(room.id);
    const lines = CIRCULATION_TYPES.has(room.type)
      ? [room.name]
      : [
          room.name,
          `${formatMetres(outer.maxX - outer.minX)} × ${formatMetres(outer.maxY - outer.minY)}`,
          s ? formatArea(s.clearAreaM2) : '',
        ];
    const longest = Math.max(...lines.map((l) => l.length));
    const size = Math.max(
      0.16,
      Math.min(0.32, (w * 0.85) / (longest * 0.55), h / (lines.length * 2.2)),
    );
    return { id: room.id, at: { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }, lines, size };
  });
}

/** A round scale-bar length for the drawing width (1, 2, 5, 10 m ...). */
export function scaleBarLength(widthM: number): number {
  const target = widthM / 4;
  const steps = [1, 2, 5, 10, 20, 50];
  return steps.reduce((best, s) => (Math.abs(s - target) < Math.abs(best - target) ? s : best), 1);
}

export const openingsOn = (floor: PlanFloor, wall: PlanWall): PlanOpening[] =>
  floor.openings.filter((o) => o.wallId === wall.id);

// ------------------------------------------------------------------ furniture marks (drawing detail only)
export type Mark =
  | { readonly kind: 'rect'; readonly r: Rect; readonly rx?: number }
  | { readonly kind: 'line'; readonly from: Point; readonly to: Point }
  | { readonly kind: 'ellipse'; readonly c: Point; readonly rx: number; readonly ry: number };

/** Outline plus the few lines that make each item readable at plan scale. */
export function furnitureMarks(item: FurnitureItem, room: PlanRoom): Mark[] {
  const { x0, y0, x1, y1 } = item.rect;
  const w = x1 - x0;
  const h = y1 - y0;
  const b = roomBounds(room);
  const outline: Mark = { kind: 'rect', r: item.rect, rx: item.kind === 'car' ? 0.35 : 0.03 };
  const longX = w >= h;
  // the end of the long axis that sits against a wall (bed head, toilet cistern, car front)
  const headAtMin = longX ? x0 - b.minX <= b.maxX - x1 : y0 - b.minY <= b.maxY - y1;
  switch (item.kind) {
    case 'doubleBed':
    case 'singleBed': {
      const p = 0.35;
      const pillow: Rect = longX
        ? headAtMin
          ? { x0: x0 + 0.08, y0: y0 + 0.1, x1: x0 + 0.08 + p, y1: y1 - 0.1 }
          : { x0: x1 - 0.08 - p, y0: y0 + 0.1, x1: x1 - 0.08, y1: y1 - 0.1 }
        : headAtMin
          ? { x0: x0 + 0.1, y0: y0 + 0.08, x1: x1 - 0.1, y1: y0 + 0.08 + p }
          : { x0: x0 + 0.1, y0: y1 - 0.08 - p, x1: x1 - 0.1, y1: y1 - 0.08 };
      const fold = longX
        ? headAtMin
          ? { from: { x: x0 + w * 0.62, y: y0 }, to: { x: x0 + w * 0.62, y: y1 } }
          : { from: { x: x1 - w * 0.62, y: y0 }, to: { x: x1 - w * 0.62, y: y1 } }
        : headAtMin
          ? { from: { x: x0, y: y0 + h * 0.62 }, to: { x: x1, y: y0 + h * 0.62 } }
          : { from: { x: x0, y: y1 - h * 0.62 }, to: { x: x1, y: y1 - h * 0.62 } };
      return [outline, { kind: 'rect', r: pillow, rx: 0.06 }, { kind: 'line', ...fold }];
    }
    case 'wardrobe':
    case 'storage':
      return [outline, { kind: 'line', from: { x: x0, y: y0 }, to: { x: x1, y: y1 } }];
    case 'sofa': {
      const back = 0.22;
      const inner: Rect = longX
        ? headAtMin
          ? { x0, y0: y0 + back, x1, y1 }
          : { x0, y0, x1, y1: y1 - back }
        : headAtMin
          ? { x0: x0 + back, y0, x1, y1 }
          : { x0, y0, x1: x1 - back, y1 };
      return [outline, { kind: 'rect', r: inner, rx: 0.05 }];
    }
    case 'diningTable': {
      const s = 0.4;
      const chairs: Mark[] = [];
      const n = Math.max(1, Math.floor((longX ? w : h) / 0.6));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        if (longX) {
          const cx = x0 + w * t - s / 2;
          chairs.push({ kind: 'rect', r: { x0: cx, y0: y0 - s * 0.7, x1: cx + s, y1: y0 - 0.05 } });
          chairs.push({ kind: 'rect', r: { x0: cx, y0: y1 + 0.05, x1: cx + s, y1: y1 + s * 0.7 } });
        } else {
          const cy = y0 + h * t - s / 2;
          chairs.push({ kind: 'rect', r: { x0: x0 - s * 0.7, y0: cy, x1: x0 - 0.05, y1: cy + s } });
          chairs.push({ kind: 'rect', r: { x0: x1 + 0.05, y0: cy, x1: x1 + s * 0.7, y1: cy + s } });
        }
      }
      const inside = (m: Mark): boolean =>
        m.kind !== 'rect' ||
        (m.r.x0 >= b.minX && m.r.y0 >= b.minY && m.r.x1 <= b.maxX && m.r.y1 <= b.maxY);
      return [outline, ...chairs.filter(inside)];
    }
    case 'kitchenCounter': {
      const sink: Point = { x: x0 + w * 0.3, y: y0 + h / 2 };
      const hob: Point = { x: x0 + w * 0.75, y: y0 + h / 2 };
      const r = Math.min(w, h) * 0.22;
      return [
        outline,
        {
          kind: 'rect',
          r: { x0: sink.x - r, y0: sink.y - r, x1: sink.x + r, y1: sink.y + r },
          rx: 0.04,
        },
        { kind: 'ellipse', c: hob, rx: r * 0.7, ry: r * 0.7 },
      ];
    }
    case 'toilet': {
      const c: Point = longX
        ? { x: headAtMin ? x0 + w * 0.62 : x1 - w * 0.62, y: y0 + h / 2 }
        : { x: x0 + w / 2, y: headAtMin ? y0 + h * 0.62 : y1 - h * 0.62 };
      return [
        outline,
        { kind: 'ellipse', c, rx: longX ? w * 0.32 : w * 0.38, ry: longX ? h * 0.38 : h * 0.32 },
      ];
    }
    case 'washbasin':
      return [
        outline,
        { kind: 'ellipse', c: { x: x0 + w / 2, y: y0 + h / 2 }, rx: w * 0.32, ry: h * 0.3 },
      ];
    case 'shower':
      return [
        outline,
        { kind: 'line', from: { x: x0, y: y0 }, to: { x: x1, y: y1 } },
        { kind: 'line', from: { x: x0, y: y1 }, to: { x: x1, y: y0 } },
      ];
    case 'refrigerator':
    case 'washingMachine':
      return [outline, { kind: 'line', from: { x: x0, y: y0 }, to: { x: x1, y: y1 } }];
    default:
      return [outline];
  }
}

// ------------------------------------------------------------------ opening schedules
/** Concept-design defaults used when the geometry does not model heights (shown as such in schedules). */
export const OPENING_DEFAULTS = {
  doorHeightM: 2.1,
  windowHeightM: 1.2,
  windowSillM: 0.9,
  highWindowHeightM: 0.6,
  highWindowSillM: 1.5,
} as const;

export interface DoorScheduleRow {
  readonly mark: string;
  readonly openingId: string;
  readonly kind: 'Entrance' | 'Internal';
  readonly widthM: number;
  readonly heightM: number;
  readonly between: string;
}

export interface WindowScheduleRow {
  readonly mark: string;
  readonly openingId: string;
  readonly room: string;
  readonly widthM: number;
  readonly heightM: number;
  readonly sillM: number;
}

/** Door and window schedules with stable marks (D-01, W-01 ...) ordered along the plan. */
export function openingSchedules(
  floor: PlanFloor,
  levelPrefix = '',
): {
  doors: DoorScheduleRow[];
  windows: WindowScheduleRow[];
} {
  const sides = wallSides(floor);
  const at = (o: PlanOpening): Point => {
    const w = floor.walls.find((x) => x.id === o.wallId);
    return w ? pointOnWall(w, o.offset + o.width / 2) : { x: 0, y: 0 };
  };
  const ordered = [...floor.openings].sort((a, b) => {
    const pa = at(a);
    const pb = at(b);
    return pb.y - pa.y || pa.x - pb.x;
  });
  const doors: DoorScheduleRow[] = [];
  const windows: WindowScheduleRow[] = [];
  for (const o of ordered) {
    const rooms = sides.get(o.wallId) ?? [];
    if (o.type === 'door') {
      doors.push({
        mark: `D${levelPrefix}-${String(doors.length + 1).padStart(2, '0')}`,
        openingId: o.id,
        kind: rooms.length === 1 ? 'Entrance' : 'Internal',
        widthM: o.width,
        heightM: OPENING_DEFAULTS.doorHeightM,
        between:
          rooms.length === 1 ? `${rooms[0]!.name} / outside` : rooms.map((r) => r.name).join(' / '),
      });
    } else {
      const wet = rooms.some((r) => r.type === 'bathroom' || r.type === 'utility');
      windows.push({
        mark: `W${levelPrefix}-${String(windows.length + 1).padStart(2, '0')}`,
        openingId: o.id,
        room: rooms[0]?.name ?? '—',
        widthM: o.width,
        heightM: wet ? OPENING_DEFAULTS.highWindowHeightM : OPENING_DEFAULTS.windowHeightM,
        sillM: wet ? OPENING_DEFAULTS.highWindowSillM : OPENING_DEFAULTS.windowSillM,
      });
    }
  }
  return { doors, windows };
}

/** Clear width of the narrowest hallway and whether every habitable room has a window (quality summary). */
export function qualitySummary(floor: PlanFloor): { label: string; value: string }[] {
  const a = areaBreakdown(floor);
  const sides = wallSides(floor);
  const habitable = floor.rooms.filter((r) =>
    ['livingRoom', 'diningRoom', 'kitchen', 'bedroom', 'study'].includes(r.type),
  );
  const lit = habitable.filter((r) =>
    floor.openings.some((o) => o.type === 'window' && (sides.get(o.wallId) ?? []).includes(r)),
  );
  const { missing } = furnitureLayout(floor);
  return [
    {
      label: 'Usable room area / gross',
      value: a.grossM2 ? `${Math.round((a.netRoomM2 / a.grossM2) * 100)}%` : '—',
    },
    {
      label: 'Circulation / gross',
      value: a.grossM2 ? `${Math.round((a.circulationM2 / a.grossM2) * 100)}%` : '—',
    },
    {
      label: 'Habitable rooms with an exterior window',
      value: `${lit.length} of ${habitable.length}`,
    },
    { label: 'Furniture items that do not fit', value: String(missing) },
  ];
}
