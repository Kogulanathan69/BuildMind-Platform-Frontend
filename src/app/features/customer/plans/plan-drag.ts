import {
  PlanOpening,
  PlanRoom,
  PlanWall,
  Point,
  clean,
  offsetAlongWall,
  roomBounds,
  snap,
  wallLength,
} from '../../../shared/plan/plan-geometry';
import { NeighborPolicy, PlanIntent } from './plan-intents';

/**
 * Pure drag logic for the plan canvas. A drag is a short-lived UI session that shows a ghost outline;
 * it never changes the plan. When the pointer is released, `finishDrag` returns the intent to preview
 * (or null when the pointer barely moved, which the canvas treats as a plain click).
 */

export type Corner = 'sw' | 'se' | 'ne' | 'nw';

/** Smallest room side the canvas will ask for. The server enforces its own minimum extent too. */
export const MIN_ROOM_SIDE_M = 0.5;
/** Movements smaller than this are clicks, not drags. */
export const CLICK_TOLERANCE_M = 0.05;

export type DragSession =
  | {
      readonly kind: 'moveRoom';
      readonly room: PlanRoom;
      readonly origin: Point;
      readonly current: Point;
    }
  | {
      readonly kind: 'resizeRoom';
      readonly room: PlanRoom;
      readonly corner: Corner;
      /** The opposite corner stays where it is. */
      readonly anchor: Point;
      readonly current: Point;
    }
  | {
      readonly kind: 'wallEnd';
      readonly wall: PlanWall;
      readonly end: 'start' | 'end';
      readonly current: Point;
    }
  | {
      readonly kind: 'opening';
      readonly wall: PlanWall;
      readonly opening: PlanOpening;
      readonly origin: Point;
      readonly current: Point;
    };

export type Ghost =
  | { readonly kind: 'polygon'; readonly points: readonly Point[] }
  | { readonly kind: 'line'; readonly from: Point; readonly to: Point }
  | { readonly kind: 'segment'; readonly from: Point; readonly to: Point };

export const beginMoveRoom = (room: PlanRoom, at: Point): DragSession => ({
  kind: 'moveRoom',
  room,
  origin: at,
  current: at,
});

/** Where each resize handle sits and which corner is held still. */
export function cornerPoint(room: PlanRoom, corner: Corner): Point {
  const b = roomBounds(room);
  switch (corner) {
    case 'sw':
      return { x: b.minX, y: b.minY };
    case 'se':
      return { x: b.maxX, y: b.minY };
    case 'ne':
      return { x: b.maxX, y: b.maxY };
    case 'nw':
      return { x: b.minX, y: b.maxY };
  }
}

const OPPOSITE: Record<Corner, Corner> = { sw: 'ne', se: 'nw', ne: 'sw', nw: 'se' };

export const beginResize = (room: PlanRoom, corner: Corner): DragSession => ({
  kind: 'resizeRoom',
  room,
  corner,
  anchor: cornerPoint(room, OPPOSITE[corner]),
  current: cornerPoint(room, corner),
});

export const beginWallEnd = (wall: PlanWall, end: 'start' | 'end'): DragSession => ({
  kind: 'wallEnd',
  wall,
  end,
  current: end === 'start' ? wall.start : wall.end,
});

export const beginOpening = (wall: PlanWall, opening: PlanOpening, at: Point): DragSession => ({
  kind: 'opening',
  wall,
  opening,
  origin: at,
  current: at,
});

export const updateDrag = (session: DragSession, at: Point): DragSession => ({
  ...session,
  current: at,
});

/** The new size of a resize drag: the dragged corner follows the pointer, the anchor stays. */
function resizedBox(s: Extract<DragSession, { kind: 'resizeRoom' }>) {
  const dragged = { x: snap(s.current.x), y: snap(s.current.y) };
  const width = Math.max(MIN_ROOM_SIDE_M, clean(Math.abs(dragged.x - s.anchor.x)));
  const height = Math.max(MIN_ROOM_SIDE_M, clean(Math.abs(dragged.y - s.anchor.y)));
  const left = dragged.x >= s.anchor.x ? s.anchor.x : s.anchor.x - width;
  const bottom = dragged.y >= s.anchor.y ? s.anchor.y : s.anchor.y - height;
  return { left, bottom, width, height };
}

/** Where along the wall (metres from its start) an opening would sit, centred on the pointer. */
function openingOffset(s: Extract<DragSession, { kind: 'opening' }>): number {
  const length = wallLength(s.wall);
  const centre = offsetAlongWall(s.wall, s.current);
  const maxOffset = Math.max(0, clean(length - s.opening.width));
  return Math.min(Math.max(snap(centre - s.opening.width / 2), 0), maxOffset);
}

/** The outline to draw while dragging. It is a hint for the eye, not geometry. */
export function ghostOf(session: DragSession): Ghost {
  switch (session.kind) {
    case 'moveRoom': {
      const dx = snap(session.current.x - session.origin.x);
      const dy = snap(session.current.y - session.origin.y);
      return {
        kind: 'polygon',
        points: session.room.polygon.map((p) => ({ x: p.x + dx, y: p.y + dy })),
      };
    }
    case 'resizeRoom': {
      const { left, bottom, width, height } = resizedBox(session);
      return {
        kind: 'polygon',
        points: [
          { x: left, y: bottom },
          { x: left + width, y: bottom },
          { x: left + width, y: bottom + height },
          { x: left, y: bottom + height },
        ],
      };
    }
    case 'wallEnd': {
      const moved = { x: snap(session.current.x), y: snap(session.current.y) };
      return session.end === 'start'
        ? { kind: 'line', from: moved, to: session.wall.end }
        : { kind: 'line', from: session.wall.start, to: moved };
    }
    case 'opening': {
      const offset = openingOffset(session);
      const length = wallLength(session.wall);
      const t = (o: number) => (length === 0 ? 0 : o / length);
      const at = (o: number): Point => ({
        x: session.wall.start.x + (session.wall.end.x - session.wall.start.x) * t(o),
        y: session.wall.start.y + (session.wall.end.y - session.wall.start.y) * t(o),
      });
      return { kind: 'segment', from: at(offset), to: at(offset + session.opening.width) };
    }
  }
}

/**
 * The intent a finished drag asks for, or null when nothing meaningful changed (a click).
 * Resizing a room is only offered for rectangles; the canvas does not draw handles for other rooms.
 */
export function finishDrag(
  session: DragSession,
  neighborPolicy: NeighborPolicy,
): PlanIntent | null {
  switch (session.kind) {
    case 'moveRoom': {
      const deltaX = snap(session.current.x - session.origin.x);
      const deltaY = snap(session.current.y - session.origin.y);
      if (Math.abs(deltaX) < CLICK_TOLERANCE_M && Math.abs(deltaY) < CLICK_TOLERANCE_M) return null;
      return { type: 'moveRoom', roomId: session.room.id, deltaX, deltaY, neighborPolicy };
    }
    case 'resizeRoom': {
      const before = roomBounds(session.room);
      const oldWidth = clean(before.maxX - before.minX);
      const oldHeight = clean(before.maxY - before.minY);
      const { width, height } = resizedBox(session);
      if (
        Math.abs(width - oldWidth) < CLICK_TOLERANCE_M &&
        Math.abs(height - oldHeight) < CLICK_TOLERANCE_M
      )
        return null;
      return {
        type: 'resizeRoom',
        roomId: session.room.id,
        scaleX: clean(width / oldWidth),
        scaleY: clean(height / oldHeight),
        anchorX: session.anchor.x,
        anchorY: session.anchor.y,
        neighborPolicy,
      };
    }
    case 'wallEnd': {
      const x = snap(session.current.x);
      const y = snap(session.current.y);
      const from = session.end === 'start' ? session.wall.start : session.wall.end;
      if (Math.hypot(x - from.x, y - from.y) < CLICK_TOLERANCE_M) return null;
      return session.end === 'start'
        ? { type: 'updateWall', wallId: session.wall.id, startX: x, startY: y }
        : { type: 'updateWall', wallId: session.wall.id, endX: x, endY: y };
    }
    case 'opening': {
      const offset = openingOffset(session);
      if (Math.abs(offset - session.opening.offset) < CLICK_TOLERANCE_M) return null;
      return { type: 'moveOpening', openingId: session.opening.id, offset };
    }
  }
}

/** One keyboard nudge: 10 cm, or 1 m with Shift. Arrow up is plan "up" (positive y). */
export function nudgeIntent(
  roomId: string,
  key: string,
  shift: boolean,
  neighborPolicy: NeighborPolicy,
): PlanIntent | null {
  const step = shift ? 1 : 0.1;
  const delta: Record<string, [number, number]> = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, step],
    ArrowDown: [0, -step],
  };
  const d = delta[key];
  return d ? { type: 'moveRoom', roomId, deltaX: d[0], deltaY: d[1], neighborPolicy } : null;
}
