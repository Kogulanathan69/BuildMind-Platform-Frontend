import { validatePayload } from '../../../shared/plan/plan-command.schema';
import { uid } from '../../../shared/plan/plan-sample';
import {
  DEFAULT_DEPTH_M,
  DEFAULT_ROOM_WIDTH_M,
  ZERO_GUID,
  buildManualGeometry,
  draftProblems,
  draftsFromRequirements,
} from './manual-plan';

const land = [
  { x: 2, y: 3 },
  { x: 22, y: 3 },
  { x: 22, y: 18 },
  { x: 2, y: 18 },
];
const system = {
  type: 'localCartesian',
  unit: 'm',
  origin: { x: 0, y: 0 },
  xDirection: 'right',
  yDirection: 'up',
};
let n = 0;
const ids = () => uid(9500 + ++n);
beforeEach(() => (n = 0));

const build = (
  rooms = draftsFromRequirements([
    { roomType: 'living', count: 1 },
    { roomType: 'bedroom', count: 2 },
  ]),
) =>
  buildManualGeometry(
    {
      projectId: uid(1),
      landRevisionId: uid(2),
      requirementsRevisionId: uid(3),
      coordinateSystem: system,
      exterior: land,
      rooms,
      settings: { depth: 3.5, wallThickness: 0.2 },
    },
    ids,
  );

describe('manual plan drafts', () => {
  it('make one room for every requested room, numbered when there are several', () => {
    const drafts = draftsFromRequirements([
      { roomType: 'bedroom', count: 2 },
      { roomType: 'kitchen', count: 1 },
      { roomType: 'store_room', count: 0 },
    ]);
    expect(drafts.map((d) => d.name)).toEqual(['Bedroom 1', 'Bedroom 2', 'Kitchen']);
    expect(drafts.map((d) => d.roomType)).toEqual(['bedroom', 'bedroom', 'kitchen']);
    expect(drafts.every((d) => d.width === DEFAULT_ROOM_WIDTH_M)).toBe(true);
    expect(new Set(drafts.map((d) => d.key)).size).toBe(3);
  });

  it('say what is wrong in plain words', () => {
    const rooms = draftsFromRequirements([{ roomType: 'bedroom', count: 1 }]);
    expect(draftProblems(rooms, { depth: 3, wallThickness: 0.2 })).toEqual([]);
    expect(draftProblems([], { depth: 3, wallThickness: 0.2 })).toEqual([
      'Add at least one room in your requirements first.',
    ]);
    expect(draftProblems([{ ...rooms[0]!, width: 0 }], { depth: 0, wallThickness: -1 })).toEqual([
      'The depth must be more than 0 m.',
      'The wall thickness must be more than 0 m.',
      'Bedroom needs a width of more than 0 m.',
    ]);
    expect(draftProblems(rooms, { depth: Number.NaN, wallThickness: 0.2 })).toHaveLength(1);
  });
});

describe('manual plan geometry', () => {
  it('is one ground floor, bound to the land and requirement revisions, with a placeholder plan id', () => {
    const g = build();
    expect(g.schemaVersion).toBe('0.1-draft');
    expect(g.planId).toBe(ZERO_GUID);
    expect([g.projectId, g.landRevisionId, g.requirementsRevisionId]).toEqual([
      uid(1),
      uid(2),
      uid(3),
    ]);
    expect(g.coordinateSystem).toEqual(system);
    expect(g.floors).toHaveLength(1);
    expect(g.floors[0]!.level).toBe(0);
    expect(g.floors[0]!.openings).toEqual([]);
  });

  it('starts at the lower-left corner of the land and lays rooms in a row', () => {
    const rooms = build().floors[0]!.rooms;
    expect(rooms.map((r) => r.polygon[0])).toEqual([
      { x: 2, y: 3 },
      { x: 5, y: 3 },
      { x: 8, y: 3 },
    ]);
    expect(rooms[2]!.polygon[2]).toEqual({ x: 11, y: 6.5 });
  });

  it('closes every ring and gives each room four walls that exist, with neighbours sharing one', () => {
    const f = build().floors[0]!;
    const wallIds = new Set(f.walls.map((w) => w.id));
    for (const room of f.rooms) {
      expect(room.polygon[0]).toEqual(room.polygon[4]);
      expect(room.wallIds).toHaveLength(4);
      for (const id of room.wallIds) expect(wallIds.has(id)).toBe(true);
    }
    expect(f.rooms[0]!.wallIds[1]).toBe(f.rooms[1]!.wallIds[3]);
    expect(f.walls).toHaveLength(4 + 2 * 3);
    expect(new Set(f.walls.map((w) => w.id)).size).toBe(f.walls.length);
  });

  it('every room passes the same wall and room contract as the plan editor', () => {
    const f = build().floors[0]!;
    for (const room of f.rooms) {
      const walls = f.walls.filter((w) => room.wallIds.includes(w.id));
      expect(validatePayload('addRoom', { room, walls }), room.name).toEqual({ valid: true });
    }
  });

  it('uses the widths and depth it was given, without floating point noise', () => {
    const rooms = draftsFromRequirements([{ roomType: 'living', count: 2 }]).map((r, i) => ({
      ...r,
      width: [3.1, 2.2][i]!,
    }));
    const g = build(rooms);
    expect(g.floors[0]!.rooms[1]!.polygon[1]).toEqual({ x: 7.3, y: 3 });
    expect(DEFAULT_DEPTH_M).toBeGreaterThan(0);
  });
});
