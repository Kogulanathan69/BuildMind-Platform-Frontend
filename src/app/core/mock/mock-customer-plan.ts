import { validateEditRequest } from '../../shared/plan/plan-command.schema';
import {
  PlanFloor,
  PlanRoom,
  PlanWall,
  Point,
  clean,
  exclusiveWallIds,
  wallLength,
} from '../../shared/plan/plan-geometry';
import { SAMPLE, samplePlan, uid } from '../../shared/plan/plan-sample';
import {
  MockHandler,
  MockReply,
  ok,
  problem,
  registerMockHandlers,
  registerMockReset,
} from './mock-backend';

/**
 * Demo plan editor for the mock build only. It follows the real flow (create a candidate, then apply
 * or reject it) with a deliberately small geometry engine, so the screens can be seen working. The
 * real previews, overlap checks and validation come from the Python planner service on the backend.
 */

type Plan = ReturnType<typeof samplePlan>;
interface Stored {
  readonly candidateId: string;
  readonly baseRevisionId: string;
  readonly geometry: Plan['geometry'];
  readonly summary: string;
  status: 'PENDING' | 'APPLIED' | 'REJECTED';
}

let plan: Plan = samplePlan();
let revisions: {
  revisionId: string;
  versionNumber: number;
  changeSummary: string | null;
  createdAtUtc: string;
}[] = [];
let candidates = new Map<string, Stored>();
let serial = 0;

const reset = (): void => {
  plan = samplePlan();
  revisions = [
    {
      revisionId: plan.revisionId,
      versionNumber: 1,
      changeSummary: 'Selected alternative',
      createdAtUtc: plan.createdAtUtc,
    },
  ];
  candidates = new Map();
  serial = 0;
};
reset();
registerMockReset(reset);

const next = (): string => uid(50000 + ++serial);

/**
 * Replaces the demo plan with another geometry as a brand new plan at version 1. Used when the demo
 * customer selects a generated alternative or creates a manual plan.
 */
export function replaceMockPlan(geometry: Plan['geometry'], changeSummary: string): Plan {
  const revisionId = next();
  const createdAtUtc = new Date().toISOString();
  plan = {
    ...plan,
    revisionId,
    versionNumber: 1,
    geometry: { ...structuredClone(geometry), planId: plan.planId, projectId: plan.projectId },
    geometryHash: `demo-${revisionId}`,
    confirmation: null,
    changeSummary,
    createdAtUtc,
  };
  revisions = [{ revisionId, versionNumber: 1, changeSummary, createdAtUtc }];
  candidates = new Map();
  return plan;
}

/** Thrown by the engine; becomes a problem+json reply with the same code the real planner uses. */
class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

const shift = (p: Point, dx: number, dy: number): Point => ({
  x: clean(p.x + dx),
  y: clean(p.y + dy),
});
const scaleAbout = (p: Point, a: Point, sx: number, sy: number): Point => ({
  x: clean(a.x + (p.x - a.x) * sx),
  y: clean(a.y + (p.y - a.y) * sy),
});

function overlap(a: PlanRoom, b: PlanRoom): boolean {
  const box = (r: PlanRoom) => ({
    x1: Math.min(...r.polygon.map((p) => p.x)),
    x2: Math.max(...r.polygon.map((p) => p.x)),
    y1: Math.min(...r.polygon.map((p) => p.y)),
    y2: Math.max(...r.polygon.map((p) => p.y)),
  });
  const p = box(a);
  const q = box(b);
  return p.x1 < q.x2 - 1e-9 && q.x1 < p.x2 - 1e-9 && p.y1 < q.y2 - 1e-9 && q.y1 < p.y2 - 1e-9;
}

type Mutable<T> = T extends object ? { -readonly [K in keyof T]: Mutable<T[K]> } : T;
type Floor = Mutable<PlanFloor>;

function applyCommand(floor: Floor, command: Record<string, unknown>): string {
  const type = command['commandType'] as string;
  const target = command['targetId'] as string | undefined;
  const payload = (command['payload'] ?? {}) as Record<string, unknown>;
  const room = () => {
    const r = floor.rooms.find((x) => x.id === target);
    if (!r) throw new Refusal(404, 'ROOM_NOT_FOUND');
    return r;
  };
  switch (type) {
    case 'moveRoom': {
      const r = room();
      const [dx, dy] = [payload['deltaX'] as number, payload['deltaY'] as number];
      const own = exclusiveWallIds(floor, r);
      if (own.length < r.wallIds.length && payload['neighborPolicy'] !== 'adjustAdjacent')
        throw new Refusal(422, 'UNSUPPORTED_TOPOLOGY');
      r.polygon = r.polygon.map((p) => shift(p, dx, dy));
      for (const w of floor.walls.filter((x) => r.wallIds.includes(x.id))) {
        w.start = shift(w.start, dx, dy);
        w.end = shift(w.end, dx, dy);
      }
      return `Moved ${r.name}`;
    }
    case 'resizeRoom': {
      const r = room();
      const xs = r.polygon.map((p) => p.x);
      const ys = r.polygon.map((p) => p.y);
      const anchor = {
        x: (payload['anchorX'] as number | null | undefined) ?? Math.min(...xs),
        y: (payload['anchorY'] as number | null | undefined) ?? Math.min(...ys),
      };
      const [sx, sy] = [payload['scaleX'] as number, payload['scaleY'] as number];
      if (
        exclusiveWallIds(floor, r).length < r.wallIds.length &&
        payload['neighborPolicy'] !== 'adjustAdjacent'
      )
        throw new Refusal(422, 'UNSUPPORTED_TOPOLOGY');
      r.polygon = r.polygon.map((p) => scaleAbout(p, anchor, sx, sy));
      for (const w of floor.walls.filter((x) => r.wallIds.includes(x.id))) {
        w.start = scaleAbout(w.start, anchor, sx, sy);
        w.end = scaleAbout(w.end, anchor, sx, sy);
      }
      for (const o of floor.openings) {
        const wall = floor.walls.find((w) => w.id === o.wallId);
        if (wall && r.wallIds.includes(wall.id) && o.offset + o.width > wallLength(wall))
          throw new Refusal(422, 'INVALID_OPENING_POSITION');
      }
      return `Resized ${r.name}`;
    }
    case 'removeRoom': {
      const r = room();
      const own = exclusiveWallIds(floor, r);
      floor.rooms = floor.rooms.filter((x) => x.id !== r.id);
      floor.walls = floor.walls.filter((w) => !own.includes(w.id));
      if (payload['removeOrphanOpenings'] !== false)
        floor.openings = floor.openings.filter((o) => !own.includes(o.wallId));
      return `Removed ${r.name}`;
    }
    case 'addRoom': {
      const p = payload as {
        room: PlanRoom;
        walls: PlanWall[];
        openings?: Plan['geometry']['floors'][0]['openings'];
      };
      const ids = new Set([...floor.rooms.map((x) => x.id), ...floor.walls.map((x) => x.id)]);
      if ([p.room.id, ...p.walls.map((w) => w.id)].some((i) => ids.has(i)))
        throw new Refusal(422, 'DUPLICATE_ENTITY_ID');
      floor.rooms.push(p.room as Mutable<PlanRoom>);
      floor.walls.push(...(p.walls as Mutable<PlanWall>[]));
      (floor.openings as unknown[]).push(...(p.openings ?? []));
      return `Added ${p.room.name}`;
    }
    case 'updateWall': {
      const w = floor.walls.find((x) => x.id === target);
      if (!w) throw new Refusal(404, 'WALL_NOT_FOUND');
      const set = (key: string) => (payload[key] as number | null | undefined) ?? undefined;
      w.start = { x: set('startX') ?? w.start.x, y: set('startY') ?? w.start.y };
      w.end = { x: set('endX') ?? w.end.x, y: set('endY') ?? w.end.y };
      w.thickness = set('thickness') ?? w.thickness;
      return 'Changed a wall';
    }
    case 'addOpening': {
      const o = payload['opening'] as Plan['geometry']['floors'][0]['openings'][0];
      const wall = floor.walls.find((w) => w.id === o.wallId);
      if (!wall) throw new Refusal(404, 'WALL_NOT_FOUND');
      if (o.offset + o.width > wallLength(wall)) throw new Refusal(422, 'INVALID_OPENING_POSITION');
      (floor.openings as unknown[]).push(o);
      return `Added a ${o.type}`;
    }
    case 'moveOpening': {
      const o = floor.openings.find((x) => x.id === target) as
        { offset: number; width: number; wallId: string } | undefined;
      if (!o) throw new Refusal(404, 'OPENING_NOT_FOUND');
      const wall = floor.walls.find((w) => w.id === o.wallId);
      if (!wall || (payload['offset'] as number) + o.width > wallLength(wall))
        throw new Refusal(422, 'INVALID_OPENING_POSITION');
      o.offset = payload['offset'] as number;
      return 'Moved an opening';
    }
    case 'removeOpening': {
      if (!floor.openings.some((x) => x.id === target)) throw new Refusal(404, 'OPENING_NOT_FOUND');
      floor.openings = floor.openings.filter((x) => x.id !== target);
      return 'Removed an opening';
    }
    default:
      throw new Refusal(422, 'UNSUPPORTED_EDIT_OPERATION');
  }
}

function validationFor(geometryHash: string) {
  return {
    validationId: next(),
    validatorVersion: 'demo-1',
    geometryHash,
    geometryValid: true,
    requirementsMatch: true,
    regulatoryEvidenceStatus: 'UNVERIFIED',
    hasBlockingIssues: false,
    validatedAtUtc: new Date().toISOString(),
  };
}

function createCandidate(body: unknown, projectId: string, planId: string): MockReply {
  const checked = validateEditRequest(body);
  if (!checked.valid) return problem(400, 'INVALID_EDIT_COMMAND');
  const request = body as Record<string, unknown> & { command: Record<string, unknown> };
  if (planId !== plan.planId || projectId !== plan.projectId) return problem(404, 'NOT_FOUND');
  if (request['baseRevisionId'] !== plan.revisionId) return problem(409, 'REVISION_CONFLICT');
  const geometry = structuredClone(plan.geometry) as Plan['geometry'];
  const floor = geometry.floors.find((f) => f.id === request.command['floorId']) as unknown as
    Floor | undefined;
  if (!floor) return problem(404, 'FLOOR_NOT_FOUND');
  try {
    const summary = applyCommand(floor, request.command);
    const moved =
      request.command['commandType'] === 'moveRoom' ||
      request.command['commandType'] === 'resizeRoom';
    const changed = floor.rooms.find((r) => r.id === request.command['targetId']);
    if (moved && changed && floor.rooms.some((r) => r.id !== changed.id && overlap(r, changed)))
      throw new Refusal(422, 'GEOMETRY_OVERLAP');
    const hash = `demo-${next()}`;
    const candidateId = next();
    candidates.set(candidateId, {
      candidateId,
      baseRevisionId: plan.revisionId,
      geometry,
      summary,
      status: 'PENDING',
    });
    return ok(
      {
        baseRevisionId: plan.revisionId,
        candidateGeometry: geometry,
        candidateId,
        createdAtUtc: new Date().toISOString(),
        diagnostics: [],
        expiresAtUtc: new Date(Date.now() + 15 * 60_000).toISOString(),
        geometryHash: hash,
        planId: plan.planId,
        projectId: plan.projectId,
        validation: validationFor(hash),
      },
      201,
    );
  } catch (e) {
    if (e instanceof Refusal) return problem(e.status, e.code);
    throw e;
  }
}

function decide(candidateId: string, action: 'apply' | 'reject', body: unknown): MockReply {
  const c = candidates.get(candidateId);
  if (!c) return problem(404, 'CANDIDATE_NOT_FOUND');
  if (c.status === 'APPLIED') return problem(409, 'CANDIDATE_ALREADY_APPLIED');
  if (c.status === 'REJECTED') return problem(409, 'CANDIDATE_ALREADY_REJECTED');
  if (action === 'reject') {
    c.status = 'REJECTED';
  } else {
    if (c.baseRevisionId !== plan.revisionId) return problem(409, 'REVISION_CONFLICT');
    if (!(body as { acknowledgedWarnings?: boolean } | null)?.acknowledgedWarnings)
      return problem(422, 'WARNING_ACKNOWLEDGEMENT_REQUIRED');
    c.status = 'APPLIED';
    const revisionId = next();
    plan = {
      ...plan,
      revisionId,
      versionNumber: plan.versionNumber + 1,
      geometry: c.geometry,
      geometryHash: `demo-${revisionId}`,
      confirmation: null,
      changeSummary: c.summary,
      createdAtUtc: new Date().toISOString(),
    };
    revisions.unshift({
      revisionId,
      versionNumber: plan.versionNumber,
      changeSummary: c.summary,
      createdAtUtc: plan.createdAtUtc,
    });
  }
  return ok({
    candidateId,
    planId: plan.planId,
    projectId: plan.projectId,
    status: c.status,
    revision: null,
  });
}

const handler: MockHandler = ({ path, method, body }) => {
  const m = /^projects\/([^/]+)\/plans\/([^/]+)(?:\/(.*))?$/.exec(path);
  if (!m || m[2] !== SAMPLE.planId) return null;
  const [, projectId, planId, rest] = m;
  if (!rest && method === 'GET') return ok(plan);
  if (rest === 'currency' && method === 'GET') return ok({ current: true, reasons: [] });
  if (rest === 'versions' && method === 'GET')
    return ok({
      nextCursor: null,
      revisions: revisions.map((r) => ({
        ...r,
        createdBy: 'demo',
        geometryHash: 'demo',
        geometrySchemaVersion: '0.1-draft',
        landRevisionId: plan.landRevisionId,
        parentRevisionId: null,
        requirementsRevisionId: plan.requirementsRevisionId,
        validationId: plan.validation.validationId,
      })),
    });
  if (rest === 'candidates' && method === 'POST') return createCandidate(body, projectId!, planId!);
  const d = /^candidates\/([^/]+)\/(apply|reject)$/.exec(rest ?? '');
  if (d && method === 'POST') return decide(d[1]!, d[2] as 'apply' | 'reject', body);
  return null;
};

registerMockHandlers(handler);
