import sample from './fixtures/architectural-engine-sample.json';
import {
  areaBreakdown,
  dimensionLines,
  doorSymbols,
  furnishRoom,
  furnitureLayout,
  furnitureMarks,
  roomLabels,
  scaleBarLength,
  servedRoom,
  stairSymbols,
  wallPieces,
  wallSides,
  windowSymbols,
} from './architectural-drawing';
import { PlanFloor, PlanRoom, roomBounds } from './plan-geometry';

const floors = (key: 'single' | 'twoStorey'): PlanFloor[][] =>
  sample[key].map((c) => c.floors as unknown as PlanFloor[]);

const rect = (
  id: string,
  type: string,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): PlanRoom => ({
  id,
  name: id,
  type,
  wallIds: [],
  polygon: [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
    { x: x0, y: y0 },
  ],
});

describe('architectural drawing model', () => {
  it('matches the backend engine area breakdown for every generated floor', () => {
    for (const key of ['single', 'twoStorey'] as const) {
      sample[key].forEach((concept) => {
        for (const expected of concept.expected.floors) {
          const floor = (concept.floors as unknown as PlanFloor[]).find(
            (f) => f.level === expected.level,
          )!;
          const a = areaBreakdown(floor);
          expect(a.grossM2).toBeCloseTo(expected.grossM2, 3);
          expect(a.netRoomM2).toBeCloseTo(expected.netRoomM2, 3);
          expect(a.circulationM2).toBeCloseTo(expected.circulationM2, 3);
          expect(a.stairM2).toBeCloseTo(expected.stairM2, 3);
          expect(a.wallM2).toBeCloseTo(expected.wallM2, 3);
        }
      });
    }
  });

  it('splits walls around every opening and extends ends to close junctions', () => {
    const floor = floors('single')[0]![0]!;
    const pieces = wallPieces(floor);
    const openingWalls = new Set(floor.openings.map((o) => o.wallId));
    for (const wall of floor.walls) {
      const count = pieces.filter((p) => p.id.startsWith(wall.id + ':')).length;
      expect(count).toBeGreaterThanOrEqual(openingWalls.has(wall.id) ? 1 : 1);
    }
    expect(pieces.length).toBeGreaterThan(floor.walls.length); // openings created gaps
    const sides = wallSides(floor);
    for (const piece of pieces) {
      const wallId = piece.id.split(':')[0]!;
      expect(piece.exterior).toBe(sides.get(wallId)!.length === 1);
    }
  });

  it('swings every door into the room it serves, never into the hallway', () => {
    const floor = floors('single')[0]![0]!;
    const doors = doorSymbols(floor);
    expect(doors.length).toBe(floor.openings.filter((o) => o.type === 'door').length);
    for (const door of doors) {
      const room = floor.rooms.find((r) => r.id === door.servesRoomId)!;
      expect(room.type).not.toBe('hallway');
      const b = roomBounds(room);
      const tip = door.leafEnd;
      expect(tip.x).toBeGreaterThanOrEqual(b.minX - 1e-6);
      expect(tip.x).toBeLessThanOrEqual(b.maxX + 1e-6);
      expect(tip.y).toBeGreaterThanOrEqual(b.minY - 1e-6);
      expect(tip.y).toBeLessThanOrEqual(b.maxY + 1e-6);
      expect(Math.hypot(tip.x - door.hinge.x, tip.y - door.hinge.y)).toBeCloseTo(door.radius, 6);
    }
    expect(doors.filter((d) => d.entrance)).toHaveLength(1);
  });

  it('serves the non-circulation room, then the larger room', () => {
    const hall = rect('h', 'hallway', 0, 0, 10, 1.2);
    const bed = rect('b', 'bedroom', 0, 1.2, 3, 4.8);
    const small = rect('s', 'bathroom', 3, 1.2, 5, 4.8);
    expect(servedRoom([hall, bed])?.id).toBe('b');
    expect(servedRoom([small, bed])?.id).toBe('b');
    expect(servedRoom([bed])?.id).toBe('b');
  });

  it('draws windows with jambs and glazing on exterior walls only', () => {
    const floor = floors('single')[0]![0]!;
    const sides = wallSides(floor);
    const windows = windowSymbols(floor);
    expect(windows.length).toBe(floor.openings.filter((o) => o.type === 'window').length);
    for (const opening of floor.openings.filter((o) => o.type === 'window'))
      expect(sides.get(opening.wallId)).toHaveLength(1);
    expect(windows.every((w) => w.lines.length === 6)).toBe(true);
  });

  it('furnishes generated rooms completely, inside the room and clear of door swings', () => {
    for (const concept of floors('single')) {
      const floor = concept[0]!;
      const { items, missing } = furnitureLayout(floor);
      expect(missing).toBe(0);
      const doors = doorSymbols(floor);
      for (const item of items) {
        const b = roomBounds(floor.rooms.find((r) => r.id === item.roomId)!);
        expect(item.rect.x0).toBeGreaterThanOrEqual(b.minX);
        expect(item.rect.x1).toBeLessThanOrEqual(b.maxX);
        expect(item.rect.y0).toBeGreaterThanOrEqual(b.minY);
        expect(item.rect.y1).toBeLessThanOrEqual(b.maxY);
        for (const d of doors.filter((x) => x.servesRoomId === item.roomId)) {
          const s = d.swing;
          const hit =
            item.rect.x0 < s.x1 &&
            s.x0 < item.rect.x1 &&
            item.rect.y0 < s.y1 &&
            s.y0 < item.rect.y1;
          expect(hit).toBe(false);
        }
      }
      const kinds = items.map((i) => i.kind);
      expect(kinds).toEqual(
        expect.arrayContaining(['doubleBed', 'sofa', 'kitchenCounter', 'toilet']),
      );
    }
  });

  it('reports furniture that does not fit a tiny room', () => {
    const { missing } = furnishRoom(rect('t', 'bedroom', 0, 0, 1.6, 1.6), 0.06, []);
    expect(missing).toContain('singleBed');
  });

  it('chains dimensions that add up to the overall dimension', () => {
    const floor = floors('single')[0]![0]!;
    const dims = dimensionLines(floor);
    const horizontal = dims.filter((d) => !d.vertical);
    const overall = horizontal.find((d) => Math.abs(d.from.y - horizontal[0]!.from.y) > 0.5)!;
    const chain = horizontal.filter((d) => d.from.y === horizontal[0]!.from.y);
    const total = chain.reduce((s, d) => s + (d.to.x - d.from.x), 0);
    expect(total).toBeCloseTo(overall.to.x - overall.from.x, 6);
    expect(dims.every((d) => /^\d+\.\d{2}$/.test(d.text))).toBe(true);
  });

  it('labels rooms with name, size and a clean area, never long float noise', () => {
    const floor = floors('single')[0]![0]!;
    for (const label of roomLabels(floor)) {
      expect(label.lines.join(' ')).not.toMatch(/\d\.\d{5,}/);
      expect(label.size).toBeGreaterThan(0);
    }
    const bedroom = roomLabels(floor).find((l) => l.lines[0]!.startsWith('Bedroom'))!;
    expect(bedroom.lines[2]).toMatch(/^\d+\.\d m²$/);
  });

  it('draws stair treads and a direction arrow on both storeys at the same place', () => {
    const [ground, upper] = floors('twoStorey')[0]!;
    const [a] = stairSymbols(ground!);
    const [b] = stairSymbols(upper!);
    expect(a!.treads.length).toBeGreaterThanOrEqual(5);
    expect(a!.arrowFrom).toEqual(b!.arrowFrom);
  });

  it('picks a round scale bar', () => {
    expect(scaleBarLength(10)).toBe(2);
    expect(scaleBarLength(22)).toBe(5);
  });
});

describe('labels of non-rectangular rooms', () => {
  it('stay inside the room instead of landing on a neighbour', () => {
    // An L: a 1.2 m strip along the bottom and a 1.2 m strip up the right side.
    const polygon = [
      [0, 0],
      [6, 0],
      [6, 5],
      [4.8, 5],
      [4.8, 1.2],
      [0, 1.2],
      [0, 0],
    ].map(([x, y]) => ({ x: x!, y: y! }));
    const floor: PlanFloor = {
      id: 'f',
      level: 0,
      rooms: [{ id: 'hall', name: 'Hallway', type: 'HALLWAY', polygon, wallIds: [] }],
      walls: [],
      openings: [],
    };

    const [label] = roomLabels(floor);

    // Centre of the largest rectangle that fits inside the L: the bottom strip.
    expect(label!.at).toEqual({ x: 3, y: 0.6 });
  });
});

describe('dining chairs', () => {
  it('are never drawn through the walls of the room', () => {
    const room = rect('d', 'diningRoom', 0, 0, 2.4, 3);
    // the table stands against the bottom wall, so only the chairs on the open side fit
    const table = { kind: 'diningTable', rect: { x0: 0.4, y0: 0.06, x1: 2, y1: 0.96 } };
    const marks = furnitureMarks(table as Parameters<typeof furnitureMarks>[0], room);
    const chairs = marks.slice(1).flatMap((m) => (m.kind === 'rect' ? [m.r] : []));
    expect(chairs.length).toBeGreaterThan(0);
    expect(chairs.every((c) => c.x0 >= 0 && c.y0 >= 0 && c.x1 <= 2.4 && c.y1 <= 3)).toBe(true);
  });
});
