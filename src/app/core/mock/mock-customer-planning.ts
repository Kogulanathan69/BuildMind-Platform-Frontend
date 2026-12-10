import { PlanFloor } from '../../shared/plan/plan-geometry';
import { areaBreakdown } from '../../shared/plan/architectural-drawing';
import engineSample from '../../shared/plan/fixtures/architectural-engine-sample.json';
import { SAMPLE, uid } from '../../shared/plan/plan-sample';
import { replaceMockPlan } from './mock-customer-plan';
import {
  MockHandler,
  MockReply,
  ok,
  problem,
  registerMockHandlers,
  registerMockReset,
} from './mock-backend';

/**
 * Demo land, requirements, generation, comparison and manual plan creation for the mock build only.
 * The replies follow the develop contracts; the numbers are demo values, never real planning output.
 */

const PROJECT = SAMPLE.projectId;
const COORDINATES = {
  type: 'localCartesian',
  unit: 'm',
  origin: { x: 0, y: 0 },
  xDirection: 'right',
  yDirection: 'up',
};
const CATALOGUE_VERSION = 'demo-catalogue-1';
const LAND_BOX = { width: 20, depth: 15 };

const seedLand = () => ({
  landRevisionId: SAMPLE.landRevisionId as string,
  projectId: PROJECT,
  revisionNumber: 1,
  exterior: [
    { x: 0, y: 0 },
    { x: LAND_BOX.width, y: 0 },
    { x: LAND_BOX.width, y: LAND_BOX.depth },
    { x: 0, y: LAND_BOX.depth },
  ],
  coordinateSystem: COORDINATES,
  areaM2: LAND_BOX.width * LAND_BOX.depth,
  edgeCount: 4,
  surveyId: null as string | null,
  location: null as Record<string, unknown> | null,
  reportedArea: null as Record<string, unknown> | null,
  createdAtUtc: '2026-11-25T08:00:00Z',
  geometryDigest: 'demo-land-digest',
  provenance: 'DEMO',
});
let LAND = seedLand();

const CATALOGUE = {
  version: CATALOGUE_VERSION,
  schemaVersion: '1',
  floorCountBounds: { minimum: 1, maximum: 2 },
  rooms: [
    { roomType: 'living', bounds: { minimum: 1, maximum: 2 }, required: true },
    { roomType: 'kitchen', bounds: { minimum: 1, maximum: 1 }, required: true },
    { roomType: 'bedroom', bounds: { minimum: 1, maximum: 4 }, required: true },
  ],
  additionalSpaces: [],
  relationships: [],
  designMethods: ['AI_GENERATED', 'MANUAL'],
  designMethodPolicyAvailable: true,
  designMethodRequired: true,
};

interface Requirements {
  revisionId: string;
  projectId: string;
  revisionNumber: number;
  schemaVersion: string;
  catalogueVersion: string;
  floorCount: number;
  groundFloorRooms: { count: number; roomType: string }[];
  additionalSpaces: unknown[];
  relationships: unknown[];
  designMethod: string | null;
  createdAtUtc: string;
}

const seedRequirements = (): Requirements => ({
  revisionId: SAMPLE.requirementsRevisionId,
  projectId: PROJECT,
  revisionNumber: 1,
  schemaVersion: '1',
  catalogueVersion: CATALOGUE_VERSION,
  floorCount: 1,
  groundFloorRooms: [
    { count: 1, roomType: 'living' },
    { count: 1, roomType: 'kitchen' },
    { count: 1, roomType: 'bedroom' },
  ],
  additionalSpaces: [],
  relationships: [],
  designMethod: null,
  createdAtUtc: '2026-11-25T08:00:00Z',
});

let requirements = seedRequirements();
let job: ReturnType<typeof makeJob> | null = null;
let serial = 0;
const next = (): string => uid(70000 + ++serial);

const reset = (): void => {
  LAND = seedLand();
  requirements = seedRequirements();
  job = null;
  serial = 0;
};
registerMockReset(reset);

const area = (room: PlanFloor['rooms'][number]): number => {
  const xs = room.polygon.map((p) => p.x);
  const ys = room.polygon.map((p) => p.y);
  return (
    Math.round((Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)) * 100) /
    100
  );
};

/**
 * Demo candidates: three concepts produced offline by the backend architectural engine
 * (bm-architectural-engine/2, synthetic programme). Mock mode only; never evidence of live generation.
 */
const ENGINE_SINGLE = engineSample.single.map((c) => c.floors as unknown as PlanFloor[]);
const ENGINE_TWO_STOREY = engineSample.twoStorey.map((c) => c.floors as unknown as PlanFloor[]);

function makeJob() {
  const concepts = requirements.floorCount >= 2 ? ENGINE_TWO_STOREY : ENGINE_SINGLE;
  const geometry = (floors: PlanFloor[]) => ({
    schemaVersion: '0.1-draft',
    projectId: PROJECT,
    planId: SAMPLE.planId,
    landRevisionId: LAND.landRevisionId,
    requirementsRevisionId: requirements.revisionId,
    coordinateSystem: COORDINATES,
    floors,
  });
  return {
    jobId: uid(60001),
    projectId: PROJECT,
    status: 'Succeeded',
    outcome: 'Success',
    reasonCode: null,
    algorithmVersion: 'bm-architectural-engine/2 (demo fixture)',
    evidenceMode: 'UNVERIFIED',
    evidencePackId: null,
    seed: 1234,
    landRevisionId: LAND.landRevisionId,
    requirementsRevisionId: requirements.revisionId,
    createdAtUtc: '2026-11-25T08:05:00Z',
    completedAtUtc: '2026-11-25T08:05:02Z',
    diagnostics: [],
    notice: 'Preliminary planning layouts. Not approved building drawings.',
    candidates: concepts.map((floors, i) => ({
      candidateId: uid(61000 + i),
      diversitySignature: `demo-${i + 1}`,
      geometry: geometry(floors),
      geometryHash: `demo-hash-${i + 1}`,
      metrics: {
        floorAreaM2:
          Math.round(floors.reduce((n, f) => n + areaBreakdown(f).grossM2, 0) * 100) / 100,
        footprintAreaM2: Math.round(areaBreakdown(floors[0]!).grossM2 * 100) / 100,
        roomCount: floors.reduce((n, f) => n + f.rooms.length, 0),
      },
      ordinal: i + 1,
      rank: i + 1,
      validation: {
        diagnostics: [],
        geometryValid: true,
        hasBlockingIssues: false,
        regulatoryEvidenceStatus: 'UNVERIFIED',
        requirementsMatch: true,
        validationId: uid(62000 + i),
        validatorVersion: 'demo-1',
      },
    })),
  };
}

function compare(j: NonNullable<typeof job>) {
  return {
    schemaVersion: '1',
    jobId: j.jobId,
    projectId: j.projectId,
    landRevisionId: j.landRevisionId,
    requirementsRevisionId: j.requirementsRevisionId,
    alternatives: j.candidates.map((c) => {
      const floor = c.geometry.floors[0]!;
      const byType = new Map<string, { count: number; total: number }>();
      for (const room of floor.rooms) {
        const entry = byType.get(room.type) ?? { count: 0, total: 0 };
        byType.set(room.type, { count: entry.count + 1, total: entry.total + area(room) });
      }
      const total = [...byType.values()].reduce((n, e) => n + e.total, 0);
      return {
        alternativeId: c.candidateId,
        supportedAreaM2: Math.round(total * 100) / 100,
        totalFloorAreaM2: Math.round(total * 100) / 100,
        // like the backend comparison: generated hallways are not customer rooms
        roomCount: floor.rooms.filter((r) => r.type !== 'hallway').length,
        wallCount: floor.walls.length,
        openingCount: floor.openings.length,
        roomBreakdown: [...byType].map(([roomType, e]) => ({
          roomType,
          count: e.count,
          totalAreaM2: Math.round(e.total * 100) / 100,
        })),
      };
    }),
    notice: 'Read-only geometric comparison of candidate alternatives; not a regulatory approval.',
  };
}

function selected(plan: ReturnType<typeof replaceMockPlan>): MockReply {
  return ok(
    {
      planId: plan.planId,
      projectId: plan.projectId,
      revisionId: plan.revisionId,
      versionNumber: plan.versionNumber,
      geometryHash: plan.geometryHash,
      landRevisionId: plan.landRevisionId,
      requirementsRevisionId: plan.requirementsRevisionId,
      validation: plan.validation,
      createdAtUtc: plan.createdAtUtc,
      changeSummary: plan.changeSummary,
      notice: plan.notice,
    },
    201,
  );
}

interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
const boxOf = (points: readonly { x: number; y: number }[]): Box => ({
  x1: Math.min(...points.map((p) => p.x)),
  y1: Math.min(...points.map((p) => p.y)),
  x2: Math.max(...points.map((p) => p.x)),
  y2: Math.max(...points.map((p) => p.y)),
});

/** Demo rule: the rooms must match the requirements and sit inside the land boundary. */
function manualPlan(body: unknown): MockReply {
  const geometry = (
    body as {
      geometry?: { floors?: PlanFloor[]; landRevisionId?: string; requirementsRevisionId?: string };
    }
  ).geometry;
  const floors = geometry?.floors;
  if (!geometry || !floors?.length) return problem(422, 'MANUAL_PLAN_GEOMETRY_REQUIRED');
  if (floors.length !== 1 || floors[0]!.level !== 0) return problem(422, 'FLOOR_SCOPE_UNSUPPORTED');
  if (
    geometry.landRevisionId !== LAND.landRevisionId ||
    geometry.requirementsRevisionId !== requirements.revisionId
  )
    return problem(409, 'STALE_INPUT_REVISIONS');
  const floor = floors[0]!;
  const wanted = new Map(requirements.groundFloorRooms.map((r) => [r.roomType, r.count]));
  const got = new Map<string, number>();
  for (const room of floor.rooms) got.set(room.type, (got.get(room.type) ?? 0) + 1);
  const matches =
    [...wanted].every(([type, count]) => got.get(type) === count) && got.size === wanted.size;
  const inside = floor.rooms.every((r) => {
    const b = boxOf(r.polygon);
    return b.x1 >= 0 && b.y1 >= 0 && b.x2 <= LAND_BOX.width && b.y2 <= LAND_BOX.depth;
  });
  if (!matches || !inside) return problem(422, 'MANUAL_PLAN_VALIDATION_FAILED');
  return selected(replaceMockPlan(geometry as never, 'Manual 2D draft floor plan'));
}

interface LocationBody {
  localityId?: string | null;
  localityName?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  source?: string | null;
  verificationStatus?: string | null;
  verificationProvider?: string | null;
  verifiedAtUtc?: string | null;
}

/**
 * Demo land replace. Mirrors develop `PlanningServices.ReplaceLand`: stale revision → 409, a location must be
 * placed by the customer (or read from a linked survey), is never verified, and every replace is a new revision.
 */
function replaceLand(body: unknown): MockReply {
  const b = (body ?? {}) as {
    exterior?: { x: number; y: number }[];
    expectedCurrentLandRevisionId?: string | null;
    surveyId?: string | null;
    location?: LocationBody | null;
    reportedArea?: Record<string, unknown> | null;
  };
  if ((b.expectedCurrentLandRevisionId ?? null) !== LAND.landRevisionId)
    return problem(409, 'REVISION_CONFLICT');
  const exterior = b.exterior ?? [];
  if (exterior.length < 3 || exterior.some((p) => !Number.isFinite(p?.x) || !Number.isFinite(p?.y)))
    return problem(400, 'VALIDATION_FAILED');
  let location: Record<string, unknown> | null = null;
  const l = b.location;
  if (l) {
    if (l.source !== 'UserSelected' && l.source !== 'SurveyDocument')
      return problem(422, 'LAND_LOCATION_SOURCE_FORBIDDEN');
    if (
      (l.verificationStatus && l.verificationStatus !== 'NotVerified') ||
      l.verificationProvider ||
      l.verifiedAtUtc
    )
      return problem(422, 'LAND_LOCATION_VERIFICATION_FORBIDDEN');
    const name = (l.localityName ?? '').trim();
    const hasLat = typeof l.latitude === 'number';
    const hasLng = typeof l.longitude === 'number';
    if (
      !name ||
      name.length > 200 ||
      hasLat !== hasLng ||
      (hasLat && (l.latitude! < -90 || l.latitude! > 90)) ||
      (hasLng && (l.longitude! < -180 || l.longitude! > 180))
    )
      return problem(400, 'LAND_LOCATION_INVALID');
    if (l.source === 'SurveyDocument' && !b.surveyId) return problem(404, 'SURVEY_NOT_FOUND');
    location = {
      localityId: null,
      localityName: name,
      latitude: hasLat ? l.latitude : null,
      longitude: hasLng ? l.longitude : null,
      source: l.source,
      verificationStatus: 'NotVerified',
      verificationProvider: null,
      verifiedAtUtc: null,
    };
  }
  const area = Math.abs(
    exterior.reduce((sum, p, i) => {
      const q = exterior[(i + 1) % exterior.length]!;
      return sum + p.x * q.y - q.x * p.y;
    }, 0) / 2,
  );
  LAND = {
    ...LAND,
    landRevisionId: next(),
    revisionNumber: LAND.revisionNumber + 1,
    exterior: exterior.map((p) => ({ x: p.x, y: p.y })),
    areaM2: Math.round(area * 100) / 100,
    edgeCount: exterior.length,
    surveyId: b.surveyId ?? null,
    location,
    reportedArea: b.reportedArea ?? null,
    createdAtUtc: new Date().toISOString(),
  };
  return ok(LAND);
}

interface Georeference {
  sourceCrs?: string;
  sourceExterior?: { x: number; y: number }[];
}

/**
 * Demo stand-in for the server's PROJ transform: a flat projection around the first corner. Mock
 * builds only; the live backend projects to EPSG:5235.
 */
function projectDemo(geo: Georeference): { x: number; y: number }[] | null {
  const pts = geo.sourceExterior ?? [];
  if (geo.sourceCrs !== 'EPSG:4326' || pts.length < 3) return null;
  const [lng0, lat0] = [pts[0]!.x, pts[0]!.y];
  const k = Math.cos((lat0 * Math.PI) / 180);
  return pts.map((p) => ({
    x: Math.round((p.x - lng0) * 111320 * k * 100) / 100,
    y: Math.round((p.y - lat0) * 110540 * 100) / 100,
  }));
}

/** PUT with a georeference: the server computes the exterior (sending both is rejected). */
function withLocalExterior(body: unknown): unknown {
  const b = (body ?? {}) as { georeference?: Georeference; exterior?: unknown };
  if (!b.georeference) return body;
  if (b.exterior) return { ...b, exterior: [] };
  return { ...b, exterior: projectDemo(b.georeference) ?? [] };
}

const DEMO_ROLES = ['ROAD_FRONTAGE', 'SIDE', 'REAR', 'SIDE'];

function edgesOf(exterior: { x: number; y: number }[]) {
  return exterior.map((p, i) => {
    const q = exterior[(i + 1) % exterior.length]!;
    const bearing = ((Math.atan2(q.x - p.x, q.y - p.y) * 180) / Math.PI + 360) % 360;
    return {
      edgeId: `E${i + 1}`,
      start: [p.x, p.y],
      end: [q.x, q.y],
      lengthM: Math.round(Math.hypot(q.x - p.x, q.y - p.y) * 100) / 100,
      gridBearingDeg: Math.round(bearing * 10) / 10,
      parentEdgeId: null,
      role: 'UNASSIGNED',
    };
  });
}

function validateLand(body: unknown): MockReply {
  const ext = ((body ?? {}) as { exterior?: { x: number; y: number }[] }).exterior ?? [];
  const finite =
    ext.length >= 3 && ext.every((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y));
  const area = finite
    ? Math.abs(
        ext.reduce(
          (s, p, i) => s + p.x * ext[(i + 1) % ext.length]!.y - ext[(i + 1) % ext.length]!.x * p.y,
          0,
        ) / 2,
      )
    : 0;
  const valid = finite && area > 0;
  return ok({
    valid,
    code: valid ? 'VALID' : 'POLYGON_INVALID',
    areaM2: valid ? Math.round(area * 100) / 100 : null,
    edgeCount: valid ? ext.length : null,
    persisted: false,
  });
}

/** The revisions the demo project is on now, so other demo endpoints can check what a request expected. */
export function currentMockRevisions(): {
  landRevisionId: string;
  requirementsRevisionId: string;
  designMethod: string | null;
} {
  return {
    landRevisionId: LAND.landRevisionId,
    requirementsRevisionId: requirements.revisionId,
    designMethod: requirements.designMethod,
  };
}

const handler: MockHandler = ({ path, method, body }) => {
  const m = /^projects\/([^/]+)\/(.*)$/.exec(path);
  if (!m || m[1] !== PROJECT) return null;
  const rest = m[2]!;
  if (rest === 'land' && method === 'GET') return ok(LAND);
  if (rest === 'land' && method === 'PUT') return replaceLand(withLocalExterior(body));
  if (rest === 'land/edges' && method === 'GET')
    // The demo parcel is confirmed, so it carries the boundary roles that confirmation leads to.
    return ok({
      landRevisionId: LAND.landRevisionId,
      edges: edgesOf(LAND.exterior).map((edge, i) => ({ ...edge, role: DEMO_ROLES[i] ?? 'SIDE' })),
    });
  if (rest === 'land/orientation' && method === 'GET')
    return ok({ landRevisionId: LAND.landRevisionId, northBearingDeg: null, source: null });
  if (rest === 'land/orientation' && method === 'PUT') {
    const b = (body ?? {}) as { northBearingDeg?: number | null; source?: string };
    return ok({
      landRevisionId: LAND.landRevisionId,
      northBearingDeg: b.northBearingDeg ?? null,
      source: b.northBearingDeg == null ? null : b.source,
    });
  }
  if (rest === 'land/validate' && method === 'POST') return validateLand(body);
  if (rest === 'land/confirm' && method === 'POST') return replaceLand(body);
  if (rest === 'land/transform-preview' && method === 'POST') {
    const local = projectDemo((body ?? {}) as Georeference);
    if (!local) return problem(400, 'GEOREFERENCE_INVALID');
    return ok({
      crs: 'DEMO-EQUIRECTANGULAR',
      anchor: null,
      localExterior: local,
      geometryDigest: null,
      edges: [],
      persisted: false,
    });
  }
  if (rest === 'requirements/catalogue' && method === 'GET') return ok(CATALOGUE);
  if (rest === 'requirements' && method === 'GET') return ok(requirements);
  if (rest === 'requirements' && method === 'PUT') {
    const input = body as Partial<Requirements> & { expectedRevisionId: string | null };
    if (input.expectedRevisionId !== null && input.expectedRevisionId !== requirements.revisionId)
      return problem(409, 'REVISION_CONFLICT');
    requirements = {
      ...requirements,
      revisionId: next(),
      revisionNumber: requirements.revisionNumber + 1,
      floorCount: input.floorCount ?? 1,
      groundFloorRooms: input.groundFloorRooms ?? requirements.groundFloorRooms,
      designMethod: input.designMethod ?? null,
      createdAtUtc: new Date().toISOString(),
    };
    return ok(requirements);
  }
  if (rest === 'design-method' && method === 'PUT') {
    const input = body as {
      expectedRevisionId?: string;
      catalogueVersion?: string;
      designMethod?: string | null;
    };
    if (input.expectedRevisionId !== requirements.revisionId)
      return problem(409, 'REVISION_CONFLICT');
    if (input.catalogueVersion !== CATALOGUE_VERSION)
      return problem(409, 'CATALOGUE_VERSION_MISMATCH');
    if (input.designMethod == null || !CATALOGUE.designMethods.includes(input.designMethod))
      return problem(400, 'VALIDATION_FAILED');
    requirements = {
      ...requirements,
      revisionId: next(),
      revisionNumber: requirements.revisionNumber + 1,
      designMethod: input.designMethod,
      createdAtUtc: new Date().toISOString(),
    };
    return ok(requirements);
  }
  if (rest === 'generation-jobs' && method === 'POST') {
    job = makeJob();
    return ok(job, 201);
  }
  const g = /^generation-jobs\/([^/]+)(?:\/(compare|select|currency))?$/.exec(rest);
  if (g) {
    if (!job || g[1] !== job.jobId) return problem(404, 'NOT_FOUND');
    if (!g[2] && method === 'GET') return ok(job);
    if (g[2] === 'compare' && method === 'GET') return ok(compare(job));
    if (g[2] === 'currency' && method === 'GET') return ok({ current: true, reasons: [] });
    if (g[2] === 'select' && method === 'POST') {
      const chosen = job.candidates.find(
        (c) => c.candidateId === (body as { alternativeId?: string }).alternativeId,
      );
      if (!chosen) return problem(404, 'NOT_FOUND');
      return selected(
        replaceMockPlan(
          chosen.geometry as never,
          `Saved generated alternative ${chosen.ordinal} (preliminary)`,
        ),
      );
    }
  }
  if (rest === 'plans/manual' && method === 'POST') return manualPlan(body);
  return null;
};

registerMockHandlers(handler);
