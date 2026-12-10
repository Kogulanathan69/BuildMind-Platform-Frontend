import { PlanRoom, roomBounds } from '../../../../shared/plan/plan-geometry';
import { PlanIntent } from '../plan-intents';

/** The numbers the server computed for a proposal it then could not accept (taken from its refusal, never re-derived here). */
export interface ResizePayload {
  readonly scaleX: number;
  readonly scaleY: number;
  readonly anchorX: number;
  readonly anchorY: number;
}

export interface ResizeAlternative {
  readonly label: string;
  readonly intent: Extract<PlanIntent, { type: 'resizeRoom' }>;
}

export interface MoveAlternative {
  readonly label: string;
  readonly intent: Extract<PlanIntent, { type: 'moveRoom' }>;
}

export type Alternative = ResizeAlternative | MoveAlternative;

export function readResizePayload(
  payload: Readonly<Record<string, unknown>> | undefined,
): ResizePayload | null {
  const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const scaleX = n(payload?.['scaleX']);
  const scaleY = n(payload?.['scaleY']);
  const anchorX = n(payload?.['anchorX']);
  const anchorY = n(payload?.['anchorY']);
  return scaleX !== null && scaleY !== null && anchorX !== null && anchorY !== null
    ? { scaleX, scaleY, anchorX, anchorY }
    : null;
}

const EPS = 1e-6;
const changed = (scale: number): boolean => Math.abs(scale - 1) > EPS;

/** Which way the moving wall goes when the room grows (x grows toward the east, y toward the north). */
const growsToward = (axis: 'x' | 'y', anchorAtMin: boolean): string =>
  axis === 'x' ? (anchorAtMin ? 'east' : 'west') : anchorAtMin ? 'north' : 'south';
/** The wall that stays where it is: the one on the held side. */
const holds = (axis: 'x' | 'y', anchorAtMin: boolean): string =>
  axis === 'x' ? (anchorAtMin ? 'west' : 'east') : anchorAtMin ? 'south' : 'north';

/**
 * Candidate alternatives to a refused resize, derived from the refused numbers: hold a different wall, make a smaller change
 * or change only one side. These are only suggestions: each is checked by the planner before it is offered, and
 * choosing one still creates a normal preview that must be applied explicitly.
 */
export function alternativeResizes(
  refused: ResizePayload,
  room: PlanRoom,
): readonly ResizeAlternative[] {
  const b = roomBounds(room);
  const out: ResizeAlternative[] = [];
  const seen = new Set<string>();
  const add = (
    label: string,
    scaleX: number,
    scaleY: number,
    anchorX: number,
    anchorY: number,
  ): void => {
    const key = [scaleX, scaleY, anchorX, anchorY].map((v) => v.toFixed(5)).join('|');
    const original = [refused.scaleX, refused.scaleY, refused.anchorX, refused.anchorY]
      .map((v) => v.toFixed(5))
      .join('|');
    if (seen.has(key) || key === original) return;
    seen.add(key);
    out.push({
      label,
      intent: {
        type: 'resizeRoom',
        roomId: room.id,
        scaleX,
        scaleY,
        anchorX,
        anchorY,
        neighborPolicy: 'adjustAdjacent',
      },
    });
  };

  const xs = changed(refused.scaleX) ? [b.minX, b.maxX] : [refused.anchorX];
  const ys = changed(refused.scaleY) ? [b.minY, b.maxY] : [refused.anchorY];

  // 1. the same size change, holding a different wall
  for (const ax of xs)
    for (const ay of ys) {
      const grow = refused.scaleX > 1 || refused.scaleY > 1;
      const parts: string[] = [];
      if (changed(refused.scaleX))
        parts.push(grow ? growsToward('x', ax === b.minX) : holds('x', ax === b.minX));
      if (changed(refused.scaleY))
        parts.push(grow ? growsToward('y', ay === b.minY) : holds('y', ay === b.minY));
      const label = grow
        ? `Grow toward the ${[...parts].reverse().join(' ')} instead`
        : `Shrink, keeping the ${parts.join(' and ')} wall fixed`;
      add(label, refused.scaleX, refused.scaleY, ax, ay);
    }

  // 2. the same direction, but about half the change
  const half = (s: number): number => 1 + (s - 1) / 2;
  add(
    'A smaller change — about half the size',
    half(refused.scaleX),
    half(refused.scaleY),
    refused.anchorX,
    refused.anchorY,
  );

  // 3. only one side
  if (changed(refused.scaleX) && changed(refused.scaleY)) {
    add('Change only the width', refused.scaleX, 1, refused.anchorX, refused.anchorY);
    add('Change only the depth', 1, refused.scaleY, refused.anchorX, refused.anchorY);
  }
  return out;
}

/** The distance the server computed for a move it then could not accept. */
export function readMovePayload(
  payload: Readonly<Record<string, unknown>> | undefined,
): { deltaX: number; deltaY: number } | null {
  const deltaX = payload?.['deltaX'];
  const deltaY = payload?.['deltaY'];
  return typeof deltaX === 'number' &&
    typeof deltaY === 'number' &&
    Number.isFinite(deltaX) &&
    Number.isFinite(deltaY)
    ? { deltaX, deltaY }
    : null;
}

/** Shorter moves in the same direction (half and a quarter of the distance). The planner decides whether they are accepted. */
export function alternativeMoves(
  refused: { deltaX: number; deltaY: number },
  roomId: string,
): readonly MoveAlternative[] {
  const distance = Math.hypot(refused.deltaX, refused.deltaY);
  const compass =
    Math.abs(refused.deltaX) >= Math.abs(refused.deltaY)
      ? refused.deltaX >= 0
        ? 'east'
        : 'west'
      : refused.deltaY >= 0
        ? 'north'
        : 'south';
  const out: MoveAlternative[] = [];
  for (const factor of [0.5, 0.25]) {
    const metres = Math.round((distance * factor) / 0.05) * 0.05;
    if (metres < 0.1 - 1e-9 || metres >= distance - 1e-9) continue;
    const scale = metres / distance;
    out.push({
      label: `Move it ${Number(metres.toFixed(2))} metres ${compass} instead`,
      intent: {
        type: 'moveRoom',
        roomId,
        deltaX: Number((refused.deltaX * scale).toFixed(4)),
        deltaY: Number((refused.deltaY * scale).toFixed(4)),
        neighborPolicy: 'adjustAdjacent',
      },
    });
  }
  return out;
}
