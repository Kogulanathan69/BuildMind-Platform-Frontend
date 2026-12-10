import { validateEditRequest, validatePayload } from '../../../shared/plan/plan-command.schema';
import {
  boundsHeight,
  boundsWidth,
  exclusiveWallIds,
  isRectangle,
  offsetAlongWall,
  pointOnWall,
  roomBounds,
  snap,
  wallLength,
} from '../../../shared/plan/plan-geometry';
import { PlanIntent, buildCommand, buildEditRequest, describeIntent } from './plan-intents';
import { SAMPLE, samplePlan, sampleFloor, uid } from '../../../shared/plan/plan-sample';

/** Deep-freezes a value so that any attempt to change it throws in strict mode. */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value as object).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

let counter = 0;
const ids = () => uid(9000 + ++counter);
beforeEach(() => (counter = 0));

const s = SAMPLE;
const floor = () => sampleFloor();

/** One intent for each of the eight commands, built from the sample floor. */
const INTENTS: readonly [string, PlanIntent][] = [
  [
    'moveRoom',
    { type: 'moveRoom', roomId: s.bedroom, deltaX: 0.5, deltaY: -0.25, neighborPolicy: 'reject' },
  ],
  [
    'resizeRoom',
    { type: 'resizeRoom', roomId: s.bedroom, scaleX: 1.1, scaleY: 0.9, neighborPolicy: 'reject' },
  ],
  [
    'resizeRoom with an anchor',
    {
      type: 'resizeRoom',
      roomId: s.bedroom,
      scaleX: 1.1,
      scaleY: 1,
      anchorX: 4,
      anchorY: 9,
      neighborPolicy: 'adjustAdjacent',
    },
  ],
  ['removeRoom', { type: 'removeRoom', roomId: s.bedroom, removeOrphanOpenings: true }],
  [
    'addRoom',
    {
      type: 'addRoom',
      name: 'Study',
      roomType: 'bedroom',
      x: 9.5,
      y: 5,
      width: 2.5,
      height: 3,
      wallThickness: 0.2,
    },
  ],
  [
    'addRoom with a door',
    {
      type: 'addRoom',
      name: 'Study',
      roomType: 'bedroom',
      x: 9.5,
      y: 5,
      width: 2.5,
      height: 3,
      wallThickness: 0.2,
      door: { offset: 0.8, width: 0.9 },
    },
  ],
  ['updateWall thickness', { type: 'updateWall', wallId: s.wBedBottom, thickness: 0.25 }],
  [
    'updateWall endpoints',
    { type: 'updateWall', wallId: s.wBedBottom, startX: 0, startY: 5, endX: 4.5, endY: 5 },
  ],
  [
    'addOpening door',
    { type: 'addOpening', wallId: s.wBedRight, openingType: 'door', offset: 1, width: 0.9 },
  ],
  [
    'addOpening window',
    { type: 'addOpening', wallId: s.wBedTop, openingType: 'window', offset: 1, width: 1.2 },
  ],
  ['moveOpening', { type: 'moveOpening', openingId: s.doorLiving, offset: 3 }],
  ['removeOpening', { type: 'removeOpening', openingId: s.windowKitchen }],
];

describe('every command the editor can build matches the backend contract', () => {
  it.each(INTENTS)('%s', (_name, intent) => {
    const plan = samplePlan();
    const request = buildEditRequest(plan, s.floorId, intent, ids);
    const result = validateEditRequest(request);
    expect(result, JSON.stringify(result)).toEqual({ valid: true });
    expect(request.baseRevisionId).toBe(plan.revisionId);
    expect(request.schemaVersion).toBe('0.1-draft');
    expect(request.command.floorId).toBe(s.floorId);
    expect(validatePayload(request.command.commandType, request.command.payload)).toEqual({
      valid: true,
    });
  });

  it('covers all eight command types', () => {
    const types = new Set(INTENTS.map(([, i]) => buildCommand(i, s.floorId, ids).commandType));
    expect([...types].sort()).toEqual([
      'addOpening',
      'addRoom',
      'moveOpening',
      'moveRoom',
      'removeOpening',
      'removeRoom',
      'resizeRoom',
      'updateWall',
    ]);
  });

  it('sets a target for every command except addRoom and addOpening', () => {
    for (const [, intent] of INTENTS) {
      const command = buildCommand(intent, s.floorId, ids);
      const needsTarget = command.commandType !== 'addRoom' && command.commandType !== 'addOpening';
      expect(command.targetId !== undefined, command.commandType).toBe(needsTarget);
    }
  });

  it('sends exactly the properties the payload defines, with no extras and no undefined values', () => {
    const command = buildCommand(
      { type: 'resizeRoom', roomId: s.bedroom, scaleX: 1.2, scaleY: 1, neighborPolicy: 'reject' },
      s.floorId,
      ids,
    );
    expect(Object.keys(command.payload).sort()).toEqual(['neighborPolicy', 'scaleX', 'scaleY']);
    const wall = buildCommand(
      { type: 'updateWall', wallId: s.wBedBottom, thickness: 0.3 },
      s.floorId,
      ids,
    );
    expect(wall.payload).toEqual({ thickness: 0.3 });
    expect(JSON.stringify(wall.payload)).not.toContain('null');
  });

  it('removes floating point noise from numbers', () => {
    const command = buildCommand(
      {
        type: 'moveRoom',
        roomId: s.bedroom,
        deltaX: 0.1 + 0.2,
        deltaY: -(0.1 + 0.2),
        neighborPolicy: 'reject',
      },
      s.floorId,
      ids,
    );
    expect(command.payload).toMatchObject({ deltaX: 0.3, deltaY: -0.3 });
  });

  it('gives each command a fresh command id', () => {
    const a = buildCommand(INTENTS[0]![1], s.floorId);
    const b = buildCommand(INTENTS[0]![1], s.floorId);
    expect(a.commandId).not.toBe(b.commandId);
    expect(a.commandId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });
});

describe('building commands never changes the plan', () => {
  it('reads a frozen plan without throwing or changing it', () => {
    const plan = deepFreeze(samplePlan());
    const before = JSON.stringify(plan);
    for (const [, intent] of INTENTS) buildEditRequest(plan, s.floorId, intent, ids);
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('describing an intent does not change the floor either', () => {
    const f = deepFreeze(floor());
    const before = JSON.stringify(f);
    for (const [, intent] of INTENTS) describeIntent(intent, f);
    expect(JSON.stringify(f)).toBe(before);
  });
});

describe('addRoom builds a closed rectangle with its own walls', () => {
  const payload = () => {
    const command = buildCommand(
      {
        type: 'addRoom',
        name: 'Study',
        roomType: 'bedroom',
        x: 10,
        y: 5,
        width: 2.5,
        height: 3,
        wallThickness: 0.2,
        door: { offset: 0.8, width: 0.9 },
      },
      s.floorId,
      ids,
    );
    return command.payload as {
      room: { id: string; polygon: { x: number; y: number }[]; wallIds: string[] };
      walls: { id: string; start: { x: number; y: number }; end: { x: number; y: number } }[];
      openings: { wallId: string; type: string }[];
    };
  };

  it('closes the ring, uses four distinct walls and chains them end to start', () => {
    const p = payload();
    expect(p.room.polygon).toHaveLength(5);
    expect(p.room.polygon[0]).toEqual(p.room.polygon[4]);
    expect(new Set(p.room.wallIds).size).toBe(4);
    expect(p.walls.map((w) => w.id)).toEqual(p.room.wallIds);
    p.walls.forEach((w, n) => expect(w.end).toEqual(p.walls[(n + 1) % 4]!.start));
    expect(p.room.polygon[2]).toEqual({ x: 12.5, y: 8 });
  });

  it('puts the optional door in the first (bottom) wall', () => {
    const p = payload();
    expect(p.openings).toHaveLength(1);
    expect(p.openings[0]).toMatchObject({ type: 'door', wallId: p.room.wallIds[0] });
  });

  it('uses new ids that do not collide with the plan', () => {
    const p = payload();
    const existing = new Set([
      ...floor().rooms.map((r) => r.id),
      ...floor().walls.map((w) => w.id),
      ...floor().openings.map((o) => o.id),
    ]);
    for (const id of [p.room.id, ...p.room.wallIds]) expect(existing.has(id)).toBe(false);
  });
});

describe('describeIntent', () => {
  it('names the room and the amounts in plain language', () => {
    const f = floor();
    expect(
      describeIntent(
        {
          type: 'moveRoom',
          roomId: s.kitchen,
          deltaX: 0.5,
          deltaY: -0.25,
          neighborPolicy: 'reject',
        },
        f,
      ),
    ).toBe('Move Kitchen by +0.50 m across and −0.25 m up');
    expect(
      describeIntent(
        {
          type: 'resizeRoom',
          roomId: s.kitchen,
          scaleX: 1.1,
          scaleY: 0.95,
          neighborPolicy: 'reject',
        },
        f,
      ),
    ).toBe('Resize Kitchen to 110% wide and 95% deep');
    expect(
      describeIntent({ type: 'removeRoom', roomId: s.living, removeOrphanOpenings: true }, f),
    ).toBe('Remove Living room');
    expect(describeIntent({ type: 'removeOpening', openingId: s.windowKitchen }, f)).toBe(
      'Remove the window',
    );
    expect(describeIntent({ type: 'moveOpening', openingId: s.doorLiving, offset: 3 }, f)).toBe(
      'Move the door to 3 m along its wall',
    );
  });
});

describe('geometry helpers', () => {
  const f = floor();

  it('measures rooms and recognises rectangles', () => {
    const living = f.rooms[0]!;
    expect(roomBounds(living)).toEqual({ minX: 0, minY: 0, maxX: 5, maxY: 4 });
    expect(boundsWidth(roomBounds(living))).toBe(5);
    expect(boundsHeight(roomBounds(living))).toBe(4);
    expect(isRectangle(living)).toBe(true);
    expect(
      isRectangle({
        ...living,
        polygon: [...living.polygon.slice(0, 3), { x: 1, y: 3 }, living.polygon[0]!],
      }),
    ).toBe(false);
  });

  it('knows which walls a room shares with a neighbour', () => {
    const living = f.rooms[0]!;
    expect(exclusiveWallIds(f, living)).not.toContain(s.wShared);
    expect(exclusiveWallIds(f, living)).toContain(s.wLivingBottom);
    expect(exclusiveWallIds(f, f.rooms[2]!)).toHaveLength(4);
  });

  it('places and measures along a wall', () => {
    const bottom = f.walls[0]!;
    expect(wallLength(bottom)).toBe(5);
    expect(pointOnWall(bottom, 2)).toEqual({ x: 2, y: 0 });
    expect(offsetAlongWall(bottom, { x: 3.2, y: 1 })).toBe(3.2);
    expect(offsetAlongWall(bottom, { x: -4, y: 0 })).toBe(0);
    expect(offsetAlongWall(bottom, { x: 99, y: 0 })).toBe(5);
  });

  it('snaps to 5 cm', () => {
    expect(snap(1.2349)).toBe(1.25);
    expect(snap(-0.026)).toBe(-0.05);
    expect(snap(0.1 + 0.2)).toBe(0.3);
  });
});
