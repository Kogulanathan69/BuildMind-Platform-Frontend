import {
  DRAFT_SCHEMA_VERSION,
  PlanEditCommand,
  PlanEditPayloads,
  PlanEditRequest,
} from '../../../shared/plan/plan-command.schema';
import {
  PlanFloor,
  Point,
  clean,
  findOpening,
  findRoom,
  findWall,
  signedMetres,
  wallLength,
} from '../../../shared/plan/plan-geometry';

export type NeighborPolicy = 'reject' | 'adjustAdjacent';

/**
 * What the person wants to do, in editor terms. The canvas and the forms only ever produce an
 * intent: nothing changes in the plan until the server has previewed it as a candidate and the
 * person has explicitly applied it.
 */
export type PlanIntent =
  | {
      readonly type: 'moveRoom';
      readonly roomId: string;
      readonly deltaX: number;
      readonly deltaY: number;
      readonly neighborPolicy: NeighborPolicy;
    }
  | {
      readonly type: 'resizeRoom';
      readonly roomId: string;
      readonly scaleX: number;
      readonly scaleY: number;
      /** Absolute plan coordinates of the fixed point. Omitted: the server keeps the room's minimum corner. */
      readonly anchorX?: number;
      readonly anchorY?: number;
      readonly neighborPolicy: NeighborPolicy;
    }
  | { readonly type: 'removeRoom'; readonly roomId: string; readonly removeOrphanOpenings: boolean }
  | {
      readonly type: 'addRoom';
      readonly name: string;
      readonly roomType: string;
      /** A rectangle: its minimum corner and size, in metres. */
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly wallThickness: number;
      /** Optionally a door in the bottom wall. */
      readonly door?: { readonly offset: number; readonly width: number };
    }
  | {
      readonly type: 'updateWall';
      readonly wallId: string;
      readonly startX?: number;
      readonly startY?: number;
      readonly endX?: number;
      readonly endY?: number;
      readonly thickness?: number;
    }
  | {
      readonly type: 'addOpening';
      readonly wallId: string;
      readonly openingType: 'door' | 'window';
      readonly offset: number;
      readonly width: number;
    }
  | { readonly type: 'moveOpening'; readonly openingId: string; readonly offset: number }
  | { readonly type: 'removeOpening'; readonly openingId: string };

export type IdFactory = () => string;

export const randomId: IdFactory = () => crypto.randomUUID();

const defined = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

function addRoomPayload(
  i: Extract<PlanIntent, { type: 'addRoom' }>,
  newId: IdFactory,
): PlanEditPayloads['addRoom'] {
  const { x, y, width, height } = i;
  const x2 = clean(x + width);
  const y2 = clean(y + height);
  const corners: Point[] = [
    { x, y },
    { x: x2, y },
    { x: x2, y: y2 },
    { x, y: y2 },
  ];
  const wallIds = corners.map(() => newId());
  const walls = corners.map((start, n) => ({
    id: wallIds[n]!,
    start,
    end: corners[(n + 1) % 4]!,
    thickness: i.wallThickness,
  }));
  const roomId = newId();
  const room = {
    id: roomId,
    name: i.name,
    type: i.roomType,
    polygon: [...corners, corners[0]!],
    wallIds,
  };
  const openings = i.door
    ? [
        {
          id: newId(),
          type: 'door' as const,
          wallId: wallIds[0]!,
          offset: i.door.offset,
          width: i.door.width,
        },
      ]
    : [];
  return openings.length ? { room, walls, openings } : { room, walls };
}

/**
 * Turns an intent into the exact command the backend contract defines. Pure: it reads nothing but its
 * arguments and returns a new object. `newId` creates the ids of new entities and of the command.
 */
export function buildCommand(
  intent: PlanIntent,
  floorId: string,
  newId: IdFactory = randomId,
): PlanEditCommand {
  const base = { commandId: newId(), floorId };
  switch (intent.type) {
    case 'moveRoom':
      return {
        ...base,
        commandType: 'moveRoom',
        targetId: intent.roomId,
        payload: {
          deltaX: clean(intent.deltaX),
          deltaY: clean(intent.deltaY),
          neighborPolicy: intent.neighborPolicy,
        },
      };
    case 'resizeRoom':
      return {
        ...base,
        commandType: 'resizeRoom',
        targetId: intent.roomId,
        payload: defined({
          scaleX: clean(intent.scaleX),
          scaleY: clean(intent.scaleY),
          anchorX: intent.anchorX === undefined ? undefined : clean(intent.anchorX),
          anchorY: intent.anchorY === undefined ? undefined : clean(intent.anchorY),
          neighborPolicy: intent.neighborPolicy,
        }),
      };
    case 'removeRoom':
      return {
        ...base,
        commandType: 'removeRoom',
        targetId: intent.roomId,
        payload: { removeOrphanOpenings: intent.removeOrphanOpenings },
      };
    case 'addRoom':
      return { ...base, commandType: 'addRoom', payload: addRoomPayload(intent, newId) };
    case 'updateWall':
      return {
        ...base,
        commandType: 'updateWall',
        targetId: intent.wallId,
        payload: defined({
          startX: intent.startX === undefined ? undefined : clean(intent.startX),
          startY: intent.startY === undefined ? undefined : clean(intent.startY),
          endX: intent.endX === undefined ? undefined : clean(intent.endX),
          endY: intent.endY === undefined ? undefined : clean(intent.endY),
          thickness: intent.thickness === undefined ? undefined : clean(intent.thickness),
        }),
      };
    case 'addOpening':
      return {
        ...base,
        commandType: 'addOpening',
        payload: {
          opening: {
            id: newId(),
            type: intent.openingType,
            wallId: intent.wallId,
            offset: clean(intent.offset),
            width: clean(intent.width),
          },
        },
      };
    case 'moveOpening':
      return {
        ...base,
        commandType: 'moveOpening',
        targetId: intent.openingId,
        payload: { offset: clean(intent.offset) },
      };
    case 'removeOpening':
      return { ...base, commandType: 'removeOpening', targetId: intent.openingId, payload: {} };
  }
}

/** The complete request for `POST …/plans/{planId}/candidates`, bound to the revision on screen. */
export function buildEditRequest(
  plan: {
    readonly projectId: string;
    readonly planId: string;
    readonly revisionId: string;
    readonly geometry: { readonly schemaVersion: string };
  },
  floorId: string,
  intent: PlanIntent,
  newId: IdFactory = randomId,
): PlanEditRequest {
  return {
    schemaVersion: plan.geometry.schemaVersion || DRAFT_SCHEMA_VERSION,
    projectId: plan.projectId,
    planId: plan.planId,
    baseRevisionId: plan.revisionId,
    command: buildCommand(intent, floorId, newId),
  };
}

/** A short plain-language summary of an intent, for the preview panel and for screen readers. */
export function describeIntent(intent: PlanIntent, floor: PlanFloor | undefined): string {
  const room = (id: string) => findRoom(floor, id)?.name ?? 'the room';
  switch (intent.type) {
    case 'moveRoom':
      return `Move ${room(intent.roomId)} by ${signedMetres(intent.deltaX)} across and ${signedMetres(intent.deltaY)} up`;
    case 'resizeRoom':
      return `Resize ${room(intent.roomId)} to ${Math.round(intent.scaleX * 100)}% wide and ${Math.round(intent.scaleY * 100)}% deep`;
    case 'removeRoom':
      return `Remove ${room(intent.roomId)}`;
    case 'addRoom':
      return `Add ${intent.name}, ${intent.width} m by ${intent.height} m`;
    case 'updateWall': {
      const wall = findWall(floor, intent.wallId);
      const bits = [
        intent.thickness === undefined ? null : `thickness ${intent.thickness} m`,
        intent.startX === undefined && intent.startY === undefined ? null : 'start point',
        intent.endX === undefined && intent.endY === undefined ? null : 'end point',
      ].filter(Boolean);
      return `Change wall${wall ? ` (${wallLength(wall).toFixed(2)} m long)` : ''}: ${bits.join(', ')}`;
    }
    case 'addOpening':
      return `Add a ${intent.openingType} ${intent.width} m wide, ${intent.offset} m along the wall`;
    case 'moveOpening': {
      const opening = findOpening(floor, intent.openingId);
      return `Move the ${opening?.type ?? 'opening'} to ${intent.offset} m along its wall`;
    }
    case 'removeOpening': {
      const opening = findOpening(floor, intent.openingId);
      return `Remove the ${opening?.type ?? 'opening'}`;
    }
  }
}
