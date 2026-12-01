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
