import { AppError } from '../../../../core/api/app-error';
import { PlanFloor, PlanRoom } from '../../../../shared/plan/plan-geometry';
import {
  alternativeMoves,
  alternativeResizes,
  readMovePayload,
  readResizePayload,
} from './assistant-alternatives';
import { summariseProposal } from './assistant-diff';
import { explainProposalFailure } from './assistant-explain';

const rect = (x0: number, y0: number, x1: number, y1: number) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
  { x: x0, y: y0 },
];
const room = (
  id: string,
  name: string,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): PlanRoom => ({
  id,
  name,
  type: 'bedroom',
  polygon: rect(x0, y0, x1, y1),
  wallIds: [`${id}-w1`, `${id}-w2`, `${id}-w3`, `${id}-w4`],
});
const wallsOf = (r: PlanRoom) =>
  r.wallIds.map((id, i) => ({
    id,
    start: r.polygon[i] ?? { x: 0, y: 0 },
    end: r.polygon[i + 1] ?? { x: 0, y: 0 },
    thickness: 0.2,
  }));
const floor = (...rooms: PlanRoom[]): PlanFloor => ({
  id: 'f',
  level: 0,
  rooms,
  walls: rooms.flatMap(wallsOf),
  openings: [],
});

describe('explaining a refusal', () => {
  const refusal = (code: string, extra: Partial<ConstructorParameters<typeof AppError>[0]> = {}) =>
    new AppError({ kind: 'validation', status: 422, message: 'x', code, ...extra });

  it('says why the planner refused a geometry change and that nothing changed', () => {
    const e = explainProposalFailure(refusal('OPENING_NO_LONGER_FITS_WALL'), 'Kitchen');
    expect(e.kind).toBe('infeasible');
    expect(e.text).toContain('Kitchen');
    expect(e.text).toMatch(/door or window/);
    expect(e.text).toMatch(/not changed/);
  });

  it('never shows the generic status text for a refusal', () => {
    for (const code of [
      'UNSUPPORTED_TOPOLOGY',
      'ROOMS_OVERLAP',
      'OUTSIDE_LAND_BOUNDARY',
      'INVALID_DEPENDENCY_RESPONSE',
    ]) {
      const e = explainProposalFailure(refusal(code), 'Bedroom 1');
      expect(e.text).not.toMatch(/Unprocessable|422/);
      expect(e.kind).toBe('infeasible');
    }
  });

  it('relays the parser’s own clarification', () => {
    const e = explainProposalFailure(
      refusal('AMBIGUOUS_TARGET', {
        reasons: [
          {
            code: 'AMBIGUOUS_TARGET',
            message: "'bedroom' matches more than one room: Bedroom 1, Bedroom 2. Say which one.",
          },
        ],
      }),
    );
    expect(e.kind).toBe('clarify');
    expect(e.text).toContain('Bedroom 2');
  });

  it('tells the customer to reload when the plan changed under them', () => {
    const e = explainProposalFailure(
      new AppError({ kind: 'conflict', status: 409, message: 'x', code: 'STALE_BASE_REVISION' }),
    );
    expect(e.kind).toBe('stale');
    expect(e.text).toMatch(/Reload/);
  });

  it('separates a service outage from a refusal', () => {
    const e = explainProposalFailure(new AppError({ kind: 'timeout', message: 'x' }));
    expect(e.kind).toBe('unavailable');
    expect(e.text).toMatch(/nothing was changed/i);
  });
});

describe('alternatives to a refused resize', () => {
  const kitchen = room('k', 'Kitchen', 0, 0, 2.5, 4.8);
  const refused = readResizePayload({ scaleX: 1.0488, scaleY: 1.0488, anchorX: 0, anchorY: 0 });

  it('reads the server-computed numbers and ignores a malformed payload', () => {
    expect(refused).toEqual({ scaleX: 1.0488, scaleY: 1.0488, anchorX: 0, anchorY: 0 });
    expect(readResizePayload({ scaleX: 'x' })).toBeNull();
    expect(readResizePayload(undefined)).toBeNull();
  });

  it('offers other walls to hold, a smaller change and a single side — never the refused request itself', () => {
    const alternatives = alternativeResizes(refused!, kitchen);
    const labels = alternatives.map((a) => a.label);
    expect(labels).toContain('Grow toward the north west instead');
    expect(labels).toContain('Grow toward the south east instead');
    expect(labels).toContain('A smaller change — about half the size');
    expect(labels).toContain('Change only the width');
    expect(labels).toContain('Change only the depth');
    expect(
      alternatives.some(
        (a) =>
          a.intent.scaleX === 1.0488 &&
          a.intent.anchorX === 0 &&
          a.intent.anchorY === 0 &&
          a.intent.scaleY === 1.0488,
      ),
    ).toBe(false);
    expect(alternatives.every((a) => a.intent.neighborPolicy === 'adjustAdjacent')).toBe(true);
  });

  it('offers only the sensible axis for a width-only change', () => {
    const widthOnly = readResizePayload({ scaleX: 1.05, scaleY: 1, anchorX: 0, anchorY: 0 })!;
    const labels = alternativeResizes(widthOnly, kitchen).map((a) => a.label);
    expect(labels).toContain('Grow toward the west instead');
    expect(labels.some((l) => /north|south/.test(l))).toBe(false);
  });
});

describe('summarising a proposal', () => {
  it('lists the requested room and any neighbour the planner had to adjust, with measured sizes', () => {
    const before = floor(
      room('a', 'Bedroom 1', 0, 0, 3, 3),
      room('b', 'Bedroom 2', 3, 0, 6, 3),
      room('c', 'Hall', 0, 3, 6, 4),
    );
    const after = floor(
      room('a', 'Bedroom 1', 0, 0, 3.4, 3),
      room('b', 'Bedroom 2', 3.4, 0, 6, 3),
      room('c', 'Hall', 0, 3, 6, 4),
    );
    const summary = summariseProposal(before, after, 'a');
    expect(summary.rooms.map((r) => r.name)).toEqual(['Bedroom 1', 'Bedroom 2']);
    expect(summary.rooms[0]).toMatchObject({ requested: true, beforeWidthM: 3, afterWidthM: 3.4 });
    expect(summary.rooms[1]).toMatchObject({ requested: false });
    expect(summary.rooms[0]?.afterAreaM2).toBeGreaterThan(summary.rooms[0]?.beforeAreaM2 ?? 0);
  });

  it('lists nothing when the geometry is identical', () => {
    const f = floor(room('a', 'Bedroom 1', 0, 0, 3, 3));
    expect(summariseProposal(f, f, 'a').rooms).toEqual([]);
  });
});

describe('alternatives to a refused move', () => {
  it('reads the distance the server computed, and nothing else', () => {
    expect(readMovePayload({ deltaX: 0.5, deltaY: 0, neighborPolicy: 'adjustAdjacent' })).toEqual({
      deltaX: 0.5,
      deltaY: 0,
    });
    expect(readMovePayload({ deltaX: 'far' })).toBeNull();
    expect(readMovePayload(undefined)).toBeNull();
  });

  it('offers shorter moves in the same direction, as moves the planner can check', () => {
    const alternatives = alternativeMoves({ deltaX: 1, deltaY: 0 }, 'r1');
    expect(alternatives.map((a) => a.label)).toEqual([
      'Move it 0.5 metres east instead',
      'Move it 0.25 metres east instead',
    ]);
    expect(alternatives[0]!.intent).toEqual({
      type: 'moveRoom',
      roomId: 'r1',
      deltaX: 0.5,
      deltaY: 0,
      neighborPolicy: 'adjustAdjacent',
    });
  });

  it('names south and west moves correctly and never offers a move under 0.1 metres', () => {
    expect(alternativeMoves({ deltaX: 0, deltaY: -1 }, 'r').map((a) => a.label)[0]).toBe(
      'Move it 0.5 metres south instead',
    );
    expect(alternativeMoves({ deltaX: -0.3, deltaY: 0 }, 'r').map((a) => a.label)).toEqual([
      'Move it 0.15 metres west instead',
    ]);
    expect(alternativeMoves({ deltaX: 0.1, deltaY: 0 }, 'r')).toEqual([]);
  });
});
