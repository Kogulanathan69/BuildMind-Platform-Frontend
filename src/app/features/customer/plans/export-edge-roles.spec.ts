import { describe, expect, it } from 'vitest';
import { edgeRolesForRing } from './export-edge-roles';

const ring = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 8 },
  { x: 0, y: 8 },
];
const edge = (a: number[], b: number[], role: string) =>
  ({
    edgeId: 'e',
    start: a,
    end: b,
    lengthM: 1,
    gridBearingDeg: 0,
    parentEdgeId: null,
    role,
  }) as never;

describe('edgeRolesForRing', () => {
  it('maps the confirmed roles onto the ring order', () => {
    const roles = edgeRolesForRing(ring, [
      edge([0, 0], [10, 0], 'ROAD_FRONTAGE'),
      edge([10, 0], [10, 8], 'SIDE'),
      edge([10, 8], [0, 8], 'REAR'),
      edge([0, 8], [0, 0], 'UNASSIGNED'),
    ]);
    expect(roles).toEqual(['FRONT', 'SIDE', 'REAR', 'UNKNOWN']);
  });

  it('gives no roles when the saved edges do not line up with the ring', () => {
    expect(edgeRolesForRing(ring, [edge([1, 1], [2, 2], 'ROAD_FRONTAGE')])).toBeNull();
    expect(edgeRolesForRing(ring, [])).toBeNull();
    expect(edgeRolesForRing(ring, null)).toBeNull();
  });
});
