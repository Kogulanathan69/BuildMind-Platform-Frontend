import { PlanFloor, Point, clean } from '../../../shared/plan/plan-geometry';
import { IdFactory, randomId } from './plan-intents';

/** One room in a manual draft: its width is chosen by the person; all rooms share one depth. */
export interface ManualRoomDraft {
  readonly key: string;
  readonly name: string;
  readonly roomType: string;
  readonly width: number;
}

export interface ManualDraftSettings {
  readonly depth: number;
  readonly wallThickness: number;
}

export const DEFAULT_ROOM_WIDTH_M = 3;
export const DEFAULT_DEPTH_M = 3.5;
export const DEFAULT_WALL_THICKNESS_M = 0.2;
export const ZERO_GUID = '00000000-0000-0000-0000-000000000000';

const humanise = (value: string): string => {
  const text = value.toLowerCase().replace(/[_-]+/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/**
 * One draft room for every room the requirements ask for ("Bedroom 1", "Bedroom 2", "Kitchen"). The
 * starting widths are only a convenience: the person edits them and the planner checks the result.
 */
export function draftsFromRequirements(
  rooms: readonly { readonly roomType: string; readonly count: number }[],
): ManualRoomDraft[] {
  return rooms.flatMap(({ roomType, count }) =>
    Array.from({ length: Math.max(0, count) }, (_, n) => ({
      key: `${roomType}#${n + 1}`,
      name: count > 1 ? `${humanise(roomType)} ${n + 1}` : humanise(roomType),
      roomType,
      width: DEFAULT_ROOM_WIDTH_M,
    })),
  );
}

/** What is wrong with a draft before it is sent, in plain words. Empty means it can be sent. */
export function draftProblems(
  rooms: readonly ManualRoomDraft[],
  settings: ManualDraftSettings,
): string[] {
  const problems: string[] = [];
  if (rooms.length === 0) problems.push('Add at least one room in your requirements first.');
  if (!(settings.depth > 0)) problems.push('The depth must be more than 0 m.');
  if (!(settings.wallThickness > 0)) problems.push('The wall thickness must be more than 0 m.');
  for (const room of rooms)
    if (!(room.width > 0)) problems.push(`${room.name} needs a width of more than 0 m.`);
  return problems;
}

export interface ManualGeometryInput {
  readonly projectId: string;
  readonly landRevisionId: string;
  readonly requirementsRevisionId: string;
  readonly coordinateSystem: {
    readonly type: string;
    readonly unit: string;
    readonly origin: Point;
    readonly xDirection: string;
    readonly yDirection: string;
  };
  /** The land boundary. The draft starts at its lower-left corner. */
  readonly exterior: readonly Point[];
  readonly rooms: readonly ManualRoomDraft[];
  readonly settings: ManualDraftSettings;
}

/**
 * The geometry sent to `POST /projects/{id}/plans/manual`: one floor (level 0) with the rooms side by
 * side in a row, neighbours sharing their wall. It is a starting point, not a finished design: the
 * server checks it against the land and the requirements, and the editor refines it afterwards.
 */
export function buildManualGeometry(input: ManualGeometryInput, newId: IdFactory = randomId) {
  const { rooms, settings } = input;
  const x0 = Math.min(...input.exterior.map((p) => p.x));
  const y0 = Math.min(...input.exterior.map((p) => p.y));
  const y1 = clean(y0 + settings.depth);

  const xs = [x0];
  for (const room of rooms) xs.push(clean(xs[xs.length - 1]! + room.width));

  // Vertical walls sit between rooms and are shared; each room has its own bottom and top wall.
  const vertical = xs.map((x) => ({ id: newId(), start: { x, y: y0 }, end: { x, y: y1 } }));
  const walls = vertical.map((w) => ({ ...w, thickness: settings.wallThickness }));
  const floorRooms = rooms.map((room, i) => {
    const left = xs[i]!;
    const right = xs[i + 1]!;
    const bottom = {
      id: newId(),
      start: { x: left, y: y0 },
      end: { x: right, y: y0 },
      thickness: settings.wallThickness,
    };
    const top = {
      id: newId(),
      start: { x: right, y: y1 },
      end: { x: left, y: y1 },
      thickness: settings.wallThickness,
    };
    walls.push(bottom, top);
    return {
      id: newId(),
      name: room.name,
      type: room.roomType,
      polygon: [
        { x: left, y: y0 },
        { x: right, y: y0 },
        { x: right, y: y1 },
        { x: left, y: y1 },
        { x: left, y: y0 },
      ],
      wallIds: [bottom.id, vertical[i + 1]!.id, top.id, vertical[i]!.id],
    };
  });

  return {
    schemaVersion: '0.1-draft',
    projectId: input.projectId,
    planId: ZERO_GUID,
    landRevisionId: input.landRevisionId,
    requirementsRevisionId: input.requirementsRevisionId,
    coordinateSystem: input.coordinateSystem,
    floors: [{ id: newId(), level: 0, rooms: floorRooms, walls, openings: [] }],
  };
}

/** The same floor, shaped for drawing the draft on the canvas. */
export const draftFloor = (geometry: ReturnType<typeof buildManualGeometry>): PlanFloor =>
  geometry.floors[0]!;

/** One room positioned freely in 2D local metric coordinates (lower-left corner x, y). */
export interface ManualRoom2D {
  readonly key: string;
  readonly name: string;
  readonly roomType: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly depth: number;
}

const DEFAULT_SIZES: Readonly<Record<string, { w: number; d: number }>> = {
  livingroom: { w: 4.5, d: 4.0 },
  living: { w: 4.5, d: 4.0 },
  bedroom: { w: 3.6, d: 3.4 },
  kitchen: { w: 3.2, d: 3.0 },
  bathroom: { w: 2.2, d: 2.0 },
  dining: { w: 3.6, d: 3.2 },
};

/** Ray-casting point-in-polygon check (inclusive of boundary within small tolerance). */
export function pointInPolygon(pt: Point, poly: readonly Point[]): boolean {
  const n = poly.length;
  if (n < 3) return false;
  // Treat points right on an edge as inside.
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = poly[j]!;
    const b = poly[i]!;
    const cross = (pt.y - a.y) * (b.x - a.x) - (pt.x - a.x) * (b.y - a.y);
    if (
      Math.abs(cross) < 1e-4 &&
      pt.x >= Math.min(a.x, b.x) - 1e-4 &&
      pt.x <= Math.max(a.x, b.x) + 1e-4 &&
      pt.y >= Math.min(a.y, b.y) - 1e-4 &&
      pt.y <= Math.max(a.y, b.y) + 1e-4
    ) {
      return true;
    }
  }
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i]!.x,
      yi = poly[i]!.y;
    const xj = poly[j]!.x,
      yj = poly[j]!.y;
    const intersect = yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Arranges requested rooms in a compact 2D multi-row block centered inside the land boundary
 * (inset cleanly from plot edges rather than placing every room in one overflowing row).
 */
export function packRoomsIntoLand(
  drafts: readonly ManualRoomDraft[],
  exterior: readonly Point[],
): ManualRoom2D[] {
  if (!drafts.length || exterior.length < 3) return [];
  const xs = exterior.map((p) => p.x);
  const ys = exterior.map((p) => p.y);
  const minX = Math.min(...xs),
    maxX = Math.max(...xs);
  const minY = Math.min(...ys),
    maxY = Math.max(...ys);
  const plotW = Math.max(maxX - minX, 1);
  const plotH = Math.max(maxY - minY, 1);
  const marginX = Math.min(2.5, plotW * 0.15);
  const marginY = Math.min(3.0, plotH * 0.15);
  const usableW = Math.max(plotW - 2 * marginX, 3);
  const targetRowW = Math.min(usableW, Math.max(12, usableW * 0.78));

  const placed: ManualRoom2D[] = [];
  let cursorX = clean(minX + marginX);
  let cursorY = clean(minY + marginY);
  let rowDepth = 0;

  for (const d of drafts) {
    const preset = DEFAULT_SIZES[d.roomType.toLowerCase()] ?? {
      w: DEFAULT_ROOM_WIDTH_M,
      d: DEFAULT_DEPTH_M,
    };
    const w = clean(Math.min(preset.w, usableW));
    const depth = clean(Math.min(preset.d, Math.max(plotH - 2 * marginY, 2)));
    if (cursorX > minX + marginX + 0.01 && cursorX + w > minX + marginX + targetRowW) {
      cursorX = clean(minX + marginX);
      cursorY = clean(cursorY + rowDepth);
      rowDepth = 0;
    }
    placed.push({
      key: d.key,
      name: d.name,
      roomType: d.roomType,
      x: cursorX,
      y: cursorY,
      width: w,
      depth,
    });
    cursorX = clean(cursorX + w);
    rowDepth = Math.max(rowDepth, depth);
  }
  return placed;
}

/** Live geometry checks for 2D manual rooms: dimensions, room-to-room overlap, and land containment. */
export function manual2DProblems(
  rooms: readonly ManualRoom2D[],
  exterior: readonly Point[],
  wallThickness: number,
): { readonly messages: string[]; readonly invalidKeys: ReadonlySet<string> } {
  const messages: string[] = [];
  const invalidKeys = new Set<string>();
  if (!rooms.length) messages.push('Add at least one room in your requirements first.');
  if (!(wallThickness > 0)) messages.push('Wall thickness must be more than 0 m.');

  for (const r of rooms) {
    if (!(r.width > 0)) {
      messages.push(`${r.name} needs a width of more than 0 m.`);
      invalidKeys.add(r.key);
    } else if (!(r.depth > 0)) {
      messages.push(`${r.name} needs a depth of more than 0 m.`);
      invalidKeys.add(r.key);
    } else if (r.width < 0.8 || r.depth < 0.8) {
      messages.push(`${r.name} must be at least 0.8 m × 0.8 m.`);
      invalidKeys.add(r.key);
    }
    if (exterior.length >= 3) {
      const corners: Point[] = [
        { x: r.x, y: r.y },
        { x: clean(r.x + r.width), y: r.y },
        { x: clean(r.x + r.width), y: clean(r.y + r.depth) },
        { x: r.x, y: clean(r.y + r.depth) },
      ];
      if (!corners.every((c) => pointInPolygon(c, exterior))) {
        messages.push(`${r.name} extends outside the land boundary.`);
        invalidKeys.add(r.key);
      }
    }
  }

  const eps = 1e-3;
  for (let i = 0; i < rooms.length; i++) {
    const a = rooms[i]!;
    for (let j = i + 1; j < rooms.length; j++) {
      const b = rooms[j]!;
      const overlapX = a.x < b.x + b.width - eps && a.x + a.width > b.x + eps;
      const overlapY = a.y < b.y + b.depth - eps && a.y + a.depth > b.y + eps;
      if (overlapX && overlapY) {
        messages.push(`${a.name} overlaps ${b.name}.`);
        invalidKeys.add(a.key);
        invalidKeys.add(b.key);
      }
    }
  }
  return { messages, invalidKeys };
}

export interface Manual2DGeometryInput {
  readonly projectId: string;
  readonly landRevisionId: string;
  readonly requirementsRevisionId: string;
  readonly coordinateSystem: ManualGeometryInput['coordinateSystem'];
  readonly rooms: readonly ManualRoom2D[];
  readonly wallThickness: number;
}

/** Builds a valid 0.1-draft floor geometry from arbitrary 2D rooms, sharing coincident wall edges. */
export function buildManual2DGeometry(input: Manual2DGeometryInput, newId: IdFactory = randomId) {
  const wallsByKey = new Map<string, { id: string; start: Point; end: Point; thickness: number }>();
  const getWall = (a: Point, b: Point) => {
    const p1 = { x: clean(a.x), y: clean(a.y) };
    const p2 = { x: clean(b.x), y: clean(b.y) };
    const k1 = `${p1.x},${p1.y}|${p2.x},${p2.y}`;
    const k2 = `${p2.x},${p2.y}|${p1.x},${p1.y}`;
    const existing = wallsByKey.get(k1) ?? wallsByKey.get(k2);
    if (existing) return existing;
    const w = { id: newId(), start: p1, end: p2, thickness: input.wallThickness };
    wallsByKey.set(k1, w);
    return w;
  };

  const floorRooms = input.rooms.map((r) => {
    const bl = { x: clean(r.x), y: clean(r.y) };
    const br = { x: clean(r.x + r.width), y: clean(r.y) };
    const tr = { x: clean(r.x + r.width), y: clean(r.y + r.depth) };
    const tl = { x: clean(r.x), y: clean(r.y + r.depth) };
    const wBottom = getWall(bl, br);
    const wRight = getWall(br, tr);
    const wTop = getWall(tr, tl);
    const wLeft = getWall(tl, bl);
    return {
      id: newId(),
      name: r.name,
      type: r.roomType,
      polygon: [bl, br, tr, tl, bl],
      wallIds: [wBottom.id, wRight.id, wTop.id, wLeft.id],
    };
  });

  return {
    schemaVersion: '0.1-draft' as const,
    projectId: input.projectId,
    planId: ZERO_GUID,
    landRevisionId: input.landRevisionId,
    requirementsRevisionId: input.requirementsRevisionId,
    coordinateSystem: input.coordinateSystem,
    floors: [
      {
        id: newId(),
        level: 0,
        rooms: floorRooms,
        walls: Array.from(wallsByKey.values()),
        openings: [],
      },
    ],
  };
}
