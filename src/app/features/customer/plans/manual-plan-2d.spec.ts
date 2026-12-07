import { validatePayload } from '../../../shared/plan/plan-command.schema';
import { uid } from '../../../shared/plan/plan-sample';
import { edgeGeometryKey, edgeSideOfPlot } from '../land/land-page';
import {
  buildManual2DGeometry,
  draftsFromRequirements,
  manual2DProblems,
  packRoomsIntoLand,
} from './manual-plan';

const rectPlot = [
  { x: 0, y: 0 },
  { x: 30, y: 0 },
  { x: 30, y: 20 },
  { x: 0, y: 20 },
];

describe('Master CX — Outward side-of-plot normals & 2D Manual Design Studio', () => {
  it('distinguishes outward side of land from edge travel bearing on CCW rectangle', () => {
    expect(edgeSideOfPlot({ start: [0, 0], end: [30, 0], gridBearingDeg: 90 }, rectPlot)).toBe(
      'South side',
    );
    expect(edgeSideOfPlot({ start: [30, 0], end: [30, 20], gridBearingDeg: 0 }, rectPlot)).toBe(
      'East side',
    );
    expect(edgeSideOfPlot({ start: [30, 20], end: [0, 20], gridBearingDeg: 270 }, rectPlot)).toBe(
      'North side',
    );
    expect(edgeSideOfPlot({ start: [0, 20], end: [0, 0], gridBearingDeg: 180 }, rectPlot)).toBe(
      'West side',
    );
    expect(edgeGeometryKey({ start: [0, 0], end: [30, 0] })).toBe('0,0->30,0');
  });

  it('packs requested rooms into a non-overlapping 2D block inside the land boundary', () => {
    const drafts = draftsFromRequirements([
      { roomType: 'livingRoom', count: 1 },
      { roomType: 'kitchen', count: 1 },
      { roomType: 'bedroom', count: 3 },
      { roomType: 'bathroom', count: 2 },
    ]);
    const packed = packRoomsIntoLand(drafts, rectPlot);
    expect(packed).toHaveLength(7);
    const check = manual2DProblems(packed, rectPlot, 0.2);
    expect(check.messages).toEqual([]);
    expect(check.invalidKeys.size).toBe(0);
    // Multi-row packing: not all rooms sit on the same Y row
    expect(new Set(packed.map((r) => r.y)).size).toBeGreaterThan(1);
  });

  it('detects room overlaps and out-of-bounds rooms immediately', () => {
    const overlapping = [
      { key: 'r1', name: 'Living', roomType: 'living', x: 2, y: 2, width: 4, depth: 4 },
      { key: 'r2', name: 'Bedroom 1', roomType: 'bedroom', x: 4, y: 2, width: 4, depth: 4 },
      { key: 'r3', name: 'Kitchen', roomType: 'kitchen', x: 28, y: 18, width: 4, depth: 4 },
    ];
    const check = manual2DProblems(overlapping, rectPlot, 0.2);
    expect(check.messages.some((m) => m.includes('overlaps'))).toBe(true);
    expect(check.messages.some((m) => m.includes('extends outside'))).toBe(true);
    expect(check.invalidKeys.has('r1')).toBe(true);
    expect(check.invalidKeys.has('r2')).toBe(true);
    expect(check.invalidKeys.has('r3')).toBe(true);
  });

  it('builds valid 0.1-draft geometry with shared coincident walls passing editor schema', () => {
    let n = 0;
    const rooms = [
      { key: 'r1', name: 'Living', roomType: 'living', x: 3, y: 3, width: 4, depth: 4 },
      { key: 'r2', name: 'Kitchen', roomType: 'kitchen', x: 7, y: 3, width: 3, depth: 4 },
    ];
    const g = buildManual2DGeometry(
      {
        projectId: uid(1),
        landRevisionId: uid(2),
        requirementsRevisionId: uid(3),
        coordinateSystem: {
          type: 'localCartesian',
          unit: 'm',
          origin: { x: 0, y: 0 },
          xDirection: 'right',
          yDirection: 'up',
        },
        rooms,
        wallThickness: 0.2,
      },
      () => uid(9700 + ++n),
    );
    const floor = g.floors[0]!;
    // Two adjacent rooms share their middle wall: 7 unique walls instead of 8
    expect(floor.walls).toHaveLength(7);
    for (const room of floor.rooms) {
      const walls = floor.walls.filter((w) => room.wallIds.includes(w.id));
      expect(validatePayload('addRoom', { room, walls })).toEqual({ valid: true });
    }
  });
});
