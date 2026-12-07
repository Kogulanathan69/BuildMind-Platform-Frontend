/**
 * The editor's work-in-progress document. Everything is in DOCUMENT space (page points of one page). Nothing here is a
 * confirmed boundary: the draft carries the customer's decisions so they can resume, and the backend still validates
 * the geometry before any land revision exists.
 */
import {
  METRES_PER_UNIT,
  type CalibrationReference,
  type DocPoint,
  type LengthUnit,
} from './boundary-geometry';

export type PointOrigin = 'DETECTED' | 'CUSTOMER' | 'CORRECTED';
export type DimensionAction = 'CONFIRM' | 'CORRECT' | 'REJECT';
export type FrontageKind = 'MAIN_ROAD' | 'ACCESS_LANE' | 'OTHER_ROAD' | 'UNKNOWN';
export type NorthStatus = 'UNKNOWN' | 'FROM_SYMBOL' | 'MANUAL';

export interface DraftPoint extends DocPoint {
  readonly origin: PointOrigin;
}
/** What the customer decided about one extracted dimension candidate (by its position in the extraction). */
export interface DimensionDecision {
  readonly index: number;
  readonly action: DimensionAction;
  readonly value: number | null;
  /** Never assumed: null until the customer states it. */
  readonly unit: LengthUnit | null;
  /** The side (index of its first corner) this value measures, if the customer tied it to one. */
  readonly segment: number | null;
}
export interface FrontageDecision {
  readonly segment: number;
  readonly kind: FrontageKind;
}
export interface NorthDecision {
  readonly status: NorthStatus;
  /** Clockwise degrees from the top of the page to north, as the CUSTOMER decided. Not a geographic bearing. */
  readonly pageAngleDeg: number | null;
}

export interface BoundaryDraft {
  readonly schema: 1;
  readonly page: number;
  readonly closed: boolean;
  readonly points: readonly DraftPoint[];
  readonly references: readonly CalibrationReference[];
  readonly dimensions: readonly DimensionDecision[];
  readonly frontage: readonly FrontageDecision[];
  readonly north: NorthDecision;
  readonly note: string;
}

export const MAX_POINTS = 500;

export const emptyDraft = (page: number): BoundaryDraft => ({
  schema: 1,
  page,
  closed: false,
  points: [],
  references: [],
  dimensions: [],
  frontage: [],
  north: { status: 'UNKNOWN', pageAngleDeg: null },
  note: '',
});

export const sideCount = (d: Pick<BoundaryDraft, 'points' | 'closed'>): number =>
  d.closed ? d.points.length : Math.max(0, d.points.length - 1);

export function addPoint(d: BoundaryDraft, p: DocPoint, origin: PointOrigin): BoundaryDraft {
  if (d.closed || d.points.length >= MAX_POINTS) return d;
  return { ...d, points: [...d.points, { x: p.x, y: p.y, origin }] };
}

export function movePoint(d: BoundaryDraft, index: number, to: DocPoint): BoundaryDraft {
  const old = d.points[index];
  if (!old) return d;
  const origin: PointOrigin = old.origin === 'DETECTED' ? 'CORRECTED' : old.origin;
  return { ...d, points: d.points.map((p, i) => (i === index ? { x: to.x, y: to.y, origin } : p)) };
}

export function setClosed(d: BoundaryDraft, closed: boolean): BoundaryDraft {
  if (closed && d.points.length < 3) return d;
  return { ...d, closed };
}

const remap = <T extends { segment: number | null }>(
  items: readonly T[],
  map: (s: number) => number | null,
): T[] => items.map((x) => (x.segment === null ? x : { ...x, segment: map(x.segment) }));

/** Inserts a corner so that `index` is the new corner; the side it splits loses its assignments. */
export function insertPoint(d: BoundaryDraft, index: number, p: DocPoint): BoundaryDraft {
  if (index < 1 || index > d.points.length || d.points.length >= MAX_POINTS) return d;
  const split = index - 1;
  const map = (s: number): number | null => (s === split ? null : s > split ? s + 1 : s);
  const points = [...d.points];
  points.splice(index, 0, { x: p.x, y: p.y, origin: 'CUSTOMER' });
  return {
    ...d,
    points,
    dimensions: remap(d.dimensions, map),
    frontage: d.frontage.flatMap((f) => {
      const s = map(f.segment);
      return s === null ? [] : [{ ...f, segment: s }];
    }),
  };
}

/** Removes a corner; the two sides that met there become one and lose their assignments. */
export function removePoint(d: BoundaryDraft, index: number): BoundaryDraft {
  if (index < 0 || index >= d.points.length) return d;
  const n = d.points.length;
  const gone = new Set<number>();
  if (d.closed) {
    gone.add(index);
    gone.add((index - 1 + n) % n);
  } else {
    if (index < n - 1) gone.add(index);
    if (index > 0) gone.add(index - 1);
  }
  const map = (s: number): number | null => (gone.has(s) ? null : s > index ? s - 1 : s);
  const points = d.points.filter((_, i) => i !== index);
  return {
    ...d,
    points,
    closed: d.closed && points.length >= 3,
    dimensions: remap(d.dimensions, map),
    frontage: d.frontage.flatMap((f) => {
      const s = map(f.segment);
      return s === null ? [] : [{ ...f, segment: s }];
    }),
  };
}

/** Calibration references: the customer's own picked pairs, plus every confirmed dimension tied to a side with a stated unit. */
export function referencesOf(d: BoundaryDraft): CalibrationReference[] {
  const fromDimensions: CalibrationReference[] = [];
  const sides = sideCount(d);
  for (const m of d.dimensions) {
    if (
      m.action === 'REJECT' ||
      m.unit === null ||
      m.segment === null ||
      m.value === null ||
      !(m.value > 0)
    )
      continue;
    if (m.segment < 0 || m.segment >= sides) continue;
    const a = d.points[m.segment];
    const b = d.points[(m.segment + 1) % d.points.length];
    if (!a || !b) continue;
    fromDimensions.push({
      id: `dimension-${m.index}`,
      a: { x: a.x, y: a.y },
      b: { x: b.x, y: b.y },
      distance: m.value,
      unit: m.unit,
    });
  }
  return [...d.references, ...fromDimensions];
}

// ------------------------------------------------------------------ persistence shape

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const UNITS = new Set<string>(Object.keys(METRES_PER_UNIT));
const ORIGINS = new Set<string>(['DETECTED', 'CUSTOMER', 'CORRECTED']);
const ACTIONS = new Set<string>(['CONFIRM', 'CORRECT', 'REJECT']);
const KINDS = new Set<string>(['MAIN_ROAD', 'ACCESS_LANE', 'OTHER_ROAD', 'UNKNOWN']);
const NORTHS = new Set<string>(['UNKNOWN', 'FROM_SYMBOL', 'MANUAL']);

const intOrNull = (v: unknown): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null;

export function serializeDraft(d: BoundaryDraft): Record<string, unknown> {
  return JSON.parse(JSON.stringify(d)) as Record<string, unknown>;
}

/** Reads stored content defensively. Unknown keys are dropped; malformed geometry makes the whole draft unusable. */
export function parseDraft(raw: unknown): BoundaryDraft | null {
  if (!isObj(raw) || raw['schema'] !== 1) return null;
  const page = raw['page'];
  if (typeof page !== 'number' || !Number.isInteger(page) || page < 1 || page > 200) return null;
  const rawPoints = raw['points'];
  if (!Array.isArray(rawPoints) || rawPoints.length > MAX_POINTS) return null;
  const points: DraftPoint[] = [];
  for (const p of rawPoints) {
    if (!isObj(p) || !isNum(p['x']) || !isNum(p['y'])) return null;
    const origin =
      typeof p['origin'] === 'string' && ORIGINS.has(p['origin'])
        ? (p['origin'] as PointOrigin)
        : 'CUSTOMER';
    points.push({ x: p['x'], y: p['y'], origin });
  }
  const references: CalibrationReference[] = [];
  for (const r of Array.isArray(raw['references']) ? raw['references'] : []) {
    if (
      !isObj(r) ||
      !isObj(r['a']) ||
      !isObj(r['b']) ||
      !isNum(r['distance']) ||
      !(r['distance'] > 0)
    )
      continue;
    const a = r['a'];
    const b = r['b'];
    if (!isNum(a['x']) || !isNum(a['y']) || !isNum(b['x']) || !isNum(b['y'])) continue;
    if (typeof r['unit'] !== 'string' || !UNITS.has(r['unit']) || typeof r['id'] !== 'string')
      continue;
    references.push({
      id: r['id'].slice(0, 64),
      a: { x: a['x'], y: a['y'] },
      b: { x: b['x'], y: b['y'] },
      distance: r['distance'],
      unit: r['unit'] as LengthUnit,
    });
  }
  const dimensions: DimensionDecision[] = [];
  for (const m of Array.isArray(raw['dimensions']) ? raw['dimensions'] : []) {
    const index = isObj(m) ? intOrNull(m['index']) : null;
    if (!isObj(m) || index === null || typeof m['action'] !== 'string' || !ACTIONS.has(m['action']))
      continue;
    dimensions.push({
      index,
      action: m['action'] as DimensionAction,
      value: isNum(m['value']) ? m['value'] : null,
      unit:
        typeof m['unit'] === 'string' && UNITS.has(m['unit']) ? (m['unit'] as LengthUnit) : null,
      segment: intOrNull(m['segment']),
    });
  }
  const frontage: FrontageDecision[] = [];
  for (const f of Array.isArray(raw['frontage']) ? raw['frontage'] : []) {
    const segment = isObj(f) ? intOrNull(f['segment']) : null;
    if (!isObj(f) || segment === null || typeof f['kind'] !== 'string' || !KINDS.has(f['kind']))
      continue;
    frontage.push({ segment, kind: f['kind'] as FrontageKind });
  }
  const n = raw['north'];
  const north: NorthDecision =
    isObj(n) && typeof n['status'] === 'string' && NORTHS.has(n['status'])
      ? {
          status: n['status'] as NorthStatus,
          pageAngleDeg: isNum(n['pageAngleDeg']) ? n['pageAngleDeg'] : null,
        }
      : { status: 'UNKNOWN', pageAngleDeg: null };
  return {
    schema: 1,
    page,
    closed: raw['closed'] === true && points.length >= 3,
    points,
    references,
    dimensions,
    frontage,
    north,
    note: typeof raw['note'] === 'string' ? raw['note'].slice(0, 500) : '',
  };
}
