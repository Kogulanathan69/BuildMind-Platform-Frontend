import { PlanFloor } from './plan-geometry';

/**
 * A small sample floor used by unit tests and by the demo (mock) backend. Not used by the
 * application itself. Three rectangular rooms: the living room and the kitchen share a wall.
 *
 *   y=9 ┌────────┐
 *       │ Bedroom│
 *   y=5 └────────┘
 *   y=4 ┌─────────┬────────┐
 *       │ Living  │Kitchen │
 *   y=0 └─────────┴────────┘
 *       x=0       x=5      x=9
 */

/** A GUID-shaped id that is stable across runs. */
export const uid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const SAMPLE = {
  projectId: uid(1),
  planId: uid(2),
  revisionId: uid(3),
  floorId: uid(10),
  landRevisionId: uid(4),
  requirementsRevisionId: uid(5),
  living: uid(100),
  kitchen: uid(101),
  bedroom: uid(102),
  /** Wall ids: living bottom/right(shared)/top/left, then kitchen bottom/right/top, then bedroom walls. */
  wLivingBottom: uid(200),
  wShared: uid(201),
  wLivingTop: uid(202),
  wLivingLeft: uid(203),
  wKitchenBottom: uid(204),
  wKitchenRight: uid(205),
  wKitchenTop: uid(206),
  wBedBottom: uid(207),
  wBedRight: uid(208),
  wBedTop: uid(209),
  wBedLeft: uid(210),
  doorLiving: uid(300),
  windowKitchen: uid(301),
  doorShared: uid(302),
} as const;

const pt = (x: number, y: number) => ({ x, y });
const ring = (x1: number, y1: number, x2: number, y2: number) => [
  pt(x1, y1),
  pt(x2, y1),
  pt(x2, y2),
  pt(x1, y2),
  pt(x1, y1),
];
const wall = (id: string, x1: number, y1: number, x2: number, y2: number, thickness = 0.2) => ({
  id,
  start: pt(x1, y1),
  end: pt(x2, y2),
  thickness,
});

/** Returns a fresh floor each time, so a test can never leak changes into another. */
export function sampleFloor(): PlanFloor {
  const s = SAMPLE;
  return {
    id: s.floorId,
    level: 0,
    rooms: [
      {
        id: s.living,
        name: 'Living room',
        type: 'living',
        polygon: ring(0, 0, 5, 4),
        wallIds: [s.wLivingBottom, s.wShared, s.wLivingTop, s.wLivingLeft],
      },
      {
        id: s.kitchen,
        name: 'Kitchen',
        type: 'kitchen',
        polygon: ring(5, 0, 9, 4),
        wallIds: [s.wKitchenBottom, s.wKitchenRight, s.wKitchenTop, s.wShared],
      },
      {
        id: s.bedroom,
        name: 'Bedroom',
        type: 'bedroom',
        polygon: ring(0, 5, 4, 9),
        wallIds: [s.wBedBottom, s.wBedRight, s.wBedTop, s.wBedLeft],
      },
    ],
    walls: [
      wall(s.wLivingBottom, 0, 0, 5, 0),
      wall(s.wShared, 5, 0, 5, 4),
      wall(s.wLivingTop, 5, 4, 0, 4),
      wall(s.wLivingLeft, 0, 4, 0, 0),
      wall(s.wKitchenBottom, 5, 0, 9, 0),
      wall(s.wKitchenRight, 9, 0, 9, 4),
      wall(s.wKitchenTop, 9, 4, 5, 4),
      wall(s.wBedBottom, 0, 5, 4, 5),
      wall(s.wBedRight, 4, 5, 4, 9),
      wall(s.wBedTop, 4, 9, 0, 9),
      wall(s.wBedLeft, 0, 9, 0, 5),
    ],
    openings: [
      { id: s.doorLiving, type: 'door', wallId: s.wLivingBottom, offset: 2, width: 0.9 },
      { id: s.windowKitchen, type: 'window', wallId: s.wKitchenRight, offset: 1.5, width: 1.2 },
      { id: s.doorShared, type: 'door', wallId: s.wShared, offset: 1.5, width: 0.9 },
    ],
  };
}

/** A whole plan record in the shape of GET /projects/{id}/plans/{planId}. */
export function samplePlan() {
  const s = SAMPLE;
  return {
    planId: s.planId,
    projectId: s.projectId,
    revisionId: s.revisionId,
    versionNumber: 1,
    geometryHash: 'sample-hash-1',
    landRevisionId: s.landRevisionId,
    requirementsRevisionId: s.requirementsRevisionId,
    geometry: {
      schemaVersion: '0.1-draft',
      projectId: s.projectId,
      planId: s.planId,
      landRevisionId: s.landRevisionId,
      requirementsRevisionId: s.requirementsRevisionId,
      coordinateSystem: {
        type: 'localCartesian',
        unit: 'm',
        origin: { x: 0, y: 0 },
        xDirection: 'right',
        yDirection: 'up',
      },
      floors: [sampleFloor()],
    },
    validation: {
      validationId: uid(400),
      validatorVersion: 'demo-1',
      geometryHash: 'sample-hash-1',
      geometryValid: true,
      requirementsMatch: true,
      regulatoryEvidenceStatus: 'UNVERIFIED',
      hasBlockingIssues: false,
      validatedAtUtc: '2026-11-25T08:00:00Z',
    },
    confirmation: null,
    createdAtUtc: '2026-11-25T08:00:00Z',
    changeSummary: 'Selected alternative',
    notice: 'Preliminary planning layout. Not an approved building drawing.',
  };
}
