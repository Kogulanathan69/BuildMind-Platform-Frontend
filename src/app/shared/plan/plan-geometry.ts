/**
 * Read-only helpers for plan geometry. Nothing here changes a plan: the editor never edits geometry
 * locally. It builds commands from these measurements and the server applies them to a candidate.
 */

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface PlanRoom {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  readonly polygon: readonly Point[];
  readonly wallIds: readonly string[];
}

export interface PlanWall {
  readonly id: string;
  readonly start: Point;
  readonly end: Point;
  readonly thickness: number;
}

export interface PlanOpening {
  readonly id: string;
  readonly type: string;
  readonly wallId: string;
  readonly offset: number;
  readonly width: number;
}

export interface PlanFloor {
  readonly id: string;
  readonly level: number;
  readonly rooms: readonly PlanRoom[];
  readonly walls: readonly PlanWall[];
  readonly openings: readonly PlanOpening[];
}

export interface Bounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

/** Plan coordinates are metres. Edits snap to 5 cm so a drag never produces noise like 1.0000000002. */
export const SNAP_M = 0.05;

/** Rounds to a clean value (default 5 cm) and removes floating point noise. */
export const snap = (value: number, step = SNAP_M): number =>
  Math.round(Math.round(value / step) * step * 1e6) / 1e6;

/** Rounds to micrometres: for values that are computed, not dragged. */
export const clean = (value: number): number => Math.round(value * 1e6) / 1e6;

export function roomBounds(room: PlanRoom): Bounds {
  const xs = room.polygon.map((p) => p.x);
  const ys = room.polygon.map((p) => p.y);
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  };
}

export const boundsWidth = (b: Bounds): number => clean(b.maxX - b.minX);
export const boundsHeight = (b: Bounds): number => clean(b.maxY - b.minY);

export function floorBounds(floor: PlanFloor | undefined): Bounds {
  const points = [
    ...(floor?.rooms.flatMap((r) => r.polygon) ?? []),
    ...(floor?.walls.flatMap((w) => [w.start, w.end]) ?? []),
  ];
  if (points.length === 0) return { minX: 0, minY: 0, maxX: 10, maxY: 10 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  };
}

export function wallLength(wall: PlanWall): number {
  return clean(Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y));
}

/** The point at `offset` metres from the wall's start. */
export function pointOnWall(wall: PlanWall, offset: number): Point {
  const length = wallLength(wall);
  const t = length === 0 ? 0 : offset / length;
  return {
    x: wall.start.x + (wall.end.x - wall.start.x) * t,
    y: wall.start.y + (wall.end.y - wall.start.y) * t,
  };
}

/** How far along a wall (in metres from its start) the point is closest to, clamped to the wall. */
export function offsetAlongWall(wall: PlanWall, point: Point): number {
  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return 0;
  const along = ((point.x - wall.start.x) * dx + (point.y - wall.start.y) * dy) / length;
  return clean(Math.min(Math.max(along, 0), length));
}

/** Rooms whose polygons are an axis-aligned rectangle (what the server can resize and adjust). */
export function isRectangle(room: PlanRoom): boolean {
  const ring = room.polygon;
  if (ring.length !== 5) return false;
  const b = roomBounds(room);
  return ring
    .slice(0, 4)
    .every((p) => (p.x === b.minX || p.x === b.maxX) && (p.y === b.minY || p.y === b.maxY));
}

/** The ids of walls used by exactly this room and no other room (they move with it). */
export function exclusiveWallIds(floor: PlanFloor, room: PlanRoom): readonly string[] {
  const others = new Set(floor.rooms.filter((r) => r.id !== room.id).flatMap((r) => r.wallIds));
  return room.wallIds.filter((id) => !others.has(id));
}

export const findRoom = (floor: PlanFloor | undefined, id: string): PlanRoom | undefined =>
  floor?.rooms.find((r) => r.id === id);
export const findWall = (floor: PlanFloor | undefined, id: string): PlanWall | undefined =>
  floor?.walls.find((w) => w.id === id);
export const findOpening = (floor: PlanFloor | undefined, id: string): PlanOpening | undefined =>
  floor?.openings.find((o) => o.id === id);

/** Metres with a sign, for plain-language summaries ("+0.50 m"). */
export const signedMetres = (value: number): string =>
  `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(2)} m`;
