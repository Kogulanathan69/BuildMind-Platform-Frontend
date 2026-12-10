/**
 * Pure geometry for the survey boundary editor.
 *
 * Points live in DOCUMENT space: PDF page points of one page, y growing downwards. They are not metres and not
 * geographic coordinates. Metres exist only after a customer-confirmed calibration, and even then the result is a
 * local frame for the backend to validate: nothing here is authoritative, and nothing here is placed on a map.
 */

export interface DocPoint {
  readonly x: number;
  readonly y: number;
}

export type LengthUnit = 'm' | 'ft' | 'cm';

/** Metres per stated unit. A unit is only ever applied when the customer stated it. */
export const METRES_PER_UNIT: Readonly<Record<LengthUnit, number>> = { m: 1, ft: 0.3048, cm: 0.01 };

export interface CalibrationReference {
  readonly id: string;
  readonly a: DocPoint;
  readonly b: DocPoint;
  /** The real-world distance between a and b, in `unit`, as confirmed by the customer. */
  readonly distance: number;
  readonly unit: LengthUnit;
}

export type CalibrationStatus = 'NONE' | 'SINGLE' | 'VERIFIED' | 'INCONSISTENT' | 'ESTIMATED';

export interface Calibration {
  readonly status: CalibrationStatus;
  /** Metres per document point; null unless one scale can be justified. */
  readonly metresPerUnit: number | null;
  /** Spread of the scales the references imply, as a percentage of their mean (null with fewer than two). */
  readonly spreadPercent: number | null;
  readonly used: number;
  readonly rejected: number;
}

/**
 * How far independent references may disagree before one uniform scale is refused. This is a check on how
 * precisely points can be placed on a scan: it is NOT a survey tolerance and says nothing about legal accuracy.
 */
export const CALIBRATION_AGREEMENT_PERCENT = 2;

const EPS = 1e-6;
const DUPLICATE_PT = 0.5;

/** Indexed read for an index already known to be in range. */
const at = <T>(items: readonly T[], index: number): T => items[index] as T;

const dist = (a: DocPoint, b: DocPoint): number => Math.hypot(a.x - b.x, a.y - b.y);
const round = (v: number, places: number): number => {
  const f = 10 ** places;
  return Math.round(v * f) / f;
};

export interface DraftIssue {
  readonly code: 'TOO_FEW_CORNERS' | 'DUPLICATE_POINT' | 'DEGENERATE' | 'SELF_INTERSECTION';
  readonly message: string;
  readonly indexes?: readonly number[];
}

function orient(a: DocPoint, b: DocPoint, c: DocPoint): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}
function onSegment(a: DocPoint, b: DocPoint, p: DocPoint): boolean {
  return (
    Math.min(a.x, b.x) - EPS <= p.x &&
    p.x <= Math.max(a.x, b.x) + EPS &&
    Math.min(a.y, b.y) - EPS <= p.y &&
    p.y <= Math.max(a.y, b.y) + EPS
  );
}
function segmentsIntersect(a: DocPoint, b: DocPoint, c: DocPoint, d: DocPoint): boolean {
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  if (
    ((o1 > EPS && o2 < -EPS) || (o1 < -EPS && o2 > EPS)) &&
    ((o3 > EPS && o4 < -EPS) || (o3 < -EPS && o4 > EPS))
  )
    return true;
  return (
    (Math.abs(o1) <= EPS && onSegment(a, b, c)) ||
    (Math.abs(o2) <= EPS && onSegment(a, b, d)) ||
    (Math.abs(o3) <= EPS && onSegment(c, d, a)) ||
    (Math.abs(o4) <= EPS && onSegment(c, d, b))
  );
}

export function signedArea(points: readonly DocPoint[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const p = at(points, i);
    const q = at(points, (i + 1) % points.length);
    sum += p.x * q.y - q.x * p.y;
  }
  return sum / 2;
}

/**
 * Checks a draft in document space. Closure-dependent checks run only once the boundary is closed, so a
 * half-drawn outline is never reported as broken.
 */
export function validateDraftPolygon(points: readonly DocPoint[], closed: boolean): DraftIssue[] {
  const issues: DraftIssue[] = [];
  const dup: number[] = [];
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++)
      if (dist(at(points, i), at(points, j)) < DUPLICATE_PT) dup.push(i, j);
  if (dup.length)
    issues.push({
      code: 'DUPLICATE_POINT',
      message: 'Two corners are at the same place.',
      indexes: dup,
    });
  if (!closed) return issues;
  if (points.length < 3) {
    issues.push({ code: 'TOO_FEW_CORNERS', message: 'A boundary needs at least three corners.' });
    return issues;
  }
  if (Math.abs(signedArea(points)) < 1e-3)
    issues.push({ code: 'DEGENERATE', message: 'The corners enclose no area.' });
  const n = points.length;
  const crossing: number[] = [];
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const adjacent = j === i + 1 || (i === 0 && j === n - 1);
      if (adjacent) continue;
      if (
        segmentsIntersect(
          at(points, i),
          at(points, (i + 1) % n),
          at(points, j),
          at(points, (j + 1) % n),
        )
      )
        crossing.push(i, j);
    }
  if (crossing.length)
    issues.push({
      code: 'SELF_INTERSECTION',
      message: 'The boundary crosses itself.',
      indexes: crossing,
    });
  return issues;
}

/** One uniform scale from independent references; refuses (rather than averages) when they disagree. */
export function calibrate(allReferences: readonly CalibrationReference[]): Calibration {
  // Distances the customer confirmed always outrank an estimate: the estimate is only used on its own.
  const manual = allReferences.filter((r) => !isEstimatedReference(r));
  const references = manual.length > 0 ? manual : allReferences;
  const scales: number[] = [];
  let rejected = 0;
  for (const r of references) {
    const length = dist(r.a, r.b);
    const real = r.distance * METRES_PER_UNIT[r.unit];
    if (!(length > EPS) || !(r.distance > 0) || !Number.isFinite(real)) {
      rejected++;
      continue;
    }
    scales.push(real / length);
  }
  if (scales.length === 0)
    return { status: 'NONE', metresPerUnit: null, spreadPercent: null, used: 0, rejected };
  if (manual.length === 0)
    return {
      status: 'ESTIMATED',
      metresPerUnit: at(scales, 0),
      spreadPercent: null,
      used: 1,
      rejected,
    };
  if (scales.length === 1)
    return {
      status: 'SINGLE',
      metresPerUnit: at(scales, 0),
      spreadPercent: null,
      used: 1,
      rejected,
    };
  const mean = scales.reduce((a, b) => a + b, 0) / scales.length;
  const spread = ((Math.max(...scales) - Math.min(...scales)) / mean) * 100;
  const spreadPercent = round(spread, 2);
  if (spread > CALIBRATION_AGREEMENT_PERCENT)
    return {
      status: 'INCONSISTENT',
      metresPerUnit: null,
      spreadPercent,
      used: scales.length,
      rejected,
    };
  return { status: 'VERIFIED', metresPerUnit: mean, spreadPercent, used: scales.length, rejected };
}

/**
 * The local metric frame handed to the backend: x east of the leftmost corner, y above the lowest corner (the page's
 * y axis is flipped), anticlockwise. It is document-relative: north is not implied.
 */
interface Xy {
  readonly x: number;
  readonly y: number;
}

/** How far side `i` leans from the nearest axis, in radians (between -45 and +45 degrees). */
export function sideLean(ring: readonly Xy[], i: number): number {
  const a = at(ring, i);
  const b = at(ring, (i + 1) % ring.length);
  const quarter = Math.PI / 2;
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  return angle - Math.round(angle / quarter) * quarter;
}

/** Turns a ring by `-lean` and puts its lowest corner values at zero. Lengths, angles and area are unchanged. */
export function turnedSquare(ring: readonly Xy[], lean: number): { x: number; y: number }[] {
  const cos = Math.cos(lean);
  const sin = Math.sin(lean);
  const turned = ring.map((p) => ({ x: p.x * cos + p.y * sin, y: p.y * cos - p.x * sin }));
  const minX = Math.min(...turned.map((p) => p.x));
  const minY = Math.min(...turned.map((p) => p.y));
  return turned.map((p) => ({ x: p.x - minX, y: p.y - minY }));
}

function longestSide(ring: readonly Xy[]): number {
  let best = 0;
  for (let i = 1; i < ring.length; i++)
    if (
      dist(at(ring, i), at(ring, (i + 1) % ring.length)) >
      dist(at(ring, best), at(ring, (best + 1) % ring.length))
    )
      best = i;
  return best;
}

/** The corners in metres with Y upwards, before turning or re-ordering. */
function flipped(points: readonly DocPoint[], metresPerUnit: number): { x: number; y: number }[] {
  const minX = Math.min(...points.map((p) => p.x));
  const maxY = Math.max(...points.map((p) => p.y));
  return points.map((p) => ({ x: (p.x - minX) * metresPerUnit, y: (maxY - p.y) * metresPerUnit }));
}

/**
 * Page corners to the land's local metres. The angle a parcel is drawn at on the sheet means nothing (the land has no
 * surveyed north), and layouts are placed along the axes, so the ring is turned until its longest side lies on an axis.
 */
export function toMetricExterior(
  points: readonly DocPoint[],
  metresPerUnit: number,
): { x: number; y: number }[] {
  const flat = flipped(points, metresPerUnit);
  const out = turnedSquare(flat, sideLean(flat, longestSide(flat))).map((p) => ({
    x: round(p.x, 4),
    y: round(p.y, 4),
  }));
  return signedArea(out) < 0 ? out.reverse() : out;
}

/** North as a bearing on the saved land: the page direction, turned by the same angle the ring was squared by. */
export function landNorthBearing(points: readonly DocPoint[], pageAngleDeg: number): number {
  const flat = flipped(points, 1);
  const lean = (sideLean(flat, longestSide(flat)) * 180) / Math.PI;
  return round((((pageAngleDeg + lean) % 360) + 360) % 360, 4) % 360;
}

/** Which side of the saved ring is page side `segment` (corner `segment` to the next): the ring may run the other way. */
export function exteriorSideOf(points: readonly DocPoint[], segment: number): number {
  const n = points.length;
  return signedArea(flipped(points, 1)) < 0 ? (n - 2 - segment + n) % n : segment;
}

export interface MetricSummary {
  readonly corners: number;
  readonly sidesM: number[];
  readonly perimeterM: number;
  /** A preview for the screen. The backend's validation is the authoritative area. */
  readonly areaM2: number;
  readonly signedAreaPositive: boolean;
}

export function metricSummary(exterior: readonly { x: number; y: number }[]): MetricSummary {
  const sides = exterior.map((p, i) => round(dist(p, at(exterior, (i + 1) % exterior.length)), 4));
  const signed = signedArea(exterior);
  return {
    corners: exterior.length,
    sidesM: sides,
    perimeterM: round(
      sides.reduce((a, b) => a + b, 0),
      4,
    ),
    areaM2: round(Math.abs(signed), 4),
    signedAreaPositive: signed > 0,
  };
}

export interface AreaComparison {
  readonly reportedM2: number;
  readonly calculatedM2: number;
  readonly differenceM2: number;
  readonly differencePercent: number;
}

/** Reported and calculated area side by side. Neither is ever adjusted to match the other. */
export function compareAreas(
  reportedM2: number | null,
  calculatedM2: number | null,
): AreaComparison | null {
  if (reportedM2 === null || calculatedM2 === null || !(reportedM2 > 0) || !(calculatedM2 >= 0))
    return null;
  const difference = calculatedM2 - reportedM2;
  return {
    reportedM2,
    calculatedM2,
    differenceM2: round(difference, 2),
    differencePercent: round((difference / reportedM2) * 100, 2),
  };
}

/** Beyond this the survey's stated area and the drawn boundary describe different land, or the scale is wrong. */
export const AREA_DISCREPANCY_PERCENT = 5;

export function isSignificantAreaDifference(c: AreaComparison | null): boolean {
  return c !== null && Math.abs(c.differencePercent) > AREA_DISCREPANCY_PERCENT;
}

export function snapToCandidates(
  point: DocPoint,
  candidates: readonly DocPoint[],
  radius: number,
): { point: DocPoint; snapped: boolean } {
  let best: DocPoint | null = null;
  let bestD = radius;
  for (const c of candidates) {
    const d = dist(point, c);
    if (d <= bestD) {
      best = c;
      bestD = d;
    }
  }
  return best ? { point: best, snapped: true } : { point, snapped: false };
}

function projectOnSegment(
  p: DocPoint,
  a: DocPoint,
  b: DocPoint,
): { point: DocPoint; distance: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 < EPS ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  const q = { x: a.x + t * dx, y: a.y + t * dy };
  return { point: q, distance: dist(p, q) };
}

/** Inserts a corner on the side nearest `p` (within `maxDistance`), including the closing side when closed. */
export function insertOnNearestSegment(
  points: readonly DocPoint[],
  p: DocPoint,
  closed: boolean,
  maxDistance: number,
): { index: number; points: DocPoint[] } | null {
  const sides = closed ? points.length : points.length - 1;
  let best: { i: number; point: DocPoint; distance: number } | null = null;
  for (let i = 0; i < sides; i++) {
    const hit = projectOnSegment(p, at(points, i), at(points, (i + 1) % points.length));
    if (hit.distance <= maxDistance && (!best || hit.distance < best.distance))
      best = { i, ...hit };
  }
  if (!best) return null;
  const next = [...points];
  next.splice(best.i + 1, 0, best.point);
  return { index: best.i + 1, points: next };
}

/** Linear undo/redo over whole snapshots; a new edit discards the redo branch. */
export class BoundaryHistory<T> {
  private readonly stack: T[];
  private cursor = 0;

  constructor(
    initial: T,
    private readonly limit = 200,
  ) {
    this.stack = [initial];
  }

  get current(): T {
    return at(this.stack, this.cursor);
  }
  get canUndo(): boolean {
    return this.cursor > 0;
  }
  get canRedo(): boolean {
    return this.cursor < this.stack.length - 1;
  }

  push(snapshot: T): void {
    this.stack.splice(this.cursor + 1);
    this.stack.push(snapshot);
    if (this.stack.length > this.limit) this.stack.shift();
    this.cursor = this.stack.length - 1;
  }
  undo(): T {
    if (this.canUndo) this.cursor--;
    return this.current;
  }
  redo(): T {
    if (this.canRedo) this.cursor++;
    return this.current;
  }
}

// ------------------------------------------------------------------ estimated scale

/** An estimated scale is kept in the draft as a reference whose id starts with this prefix. */
export const ESTIMATED_REFERENCE_PREFIX = 'estimated:';
export const isEstimatedReference = (r: CalibrationReference): boolean =>
  r.id.startsWith(ESTIMATED_REFERENCE_PREFIX);

const POINTS_PER_INCH = 72;
const METRES_PER_INCH = 0.0254;
/** How close an annotation must be to an estimated side length to be mentioned (never assigned). */
const ANNOTATION_NEAR_PERCENT = 5;

export type EstimateMethod = 'AREA' | 'STATED_SCALE';
export type EstimateConfidence = 'MEDIUM' | 'LOW';

export interface AnnotationNote {
  readonly value: number;
  /** Sides whose estimated length is within a few percent of the annotation read as metres. Information only. */
  readonly closeToSides: readonly number[];
}

export interface ScaleEstimate {
  readonly method: EstimateMethod;
  /** Metres per document point. */
  readonly metresPerUnit: number;
  readonly sidesM: readonly number[];
  readonly calculatedAreaM2: number;
  readonly reportedAreaM2: number | null;
  /** What the page's stated ratio would imply, when it states one: an independent cross-check. */
  readonly statedScale: {
    readonly ratio: number;
    readonly metresPerUnit: number;
    readonly areaM2: number;
    readonly differencePercent: number | null;
  } | null;
  readonly confidence: EstimateConfidence;
  readonly limitations: readonly string[];
  annotationNotes(values: readonly number[]): AnnotationNote[];
}

/** "1:500" or "SCALE 1:500" -> 500. Anything else (a bar scale, text) is not read. */
export function parseStatedRatio(text: string | null | undefined): number | null {
  const m = /(?:^|[^\d.])1\s*:\s*(\d+(?:\.\d+)?)(?!\d)/.exec(text ?? '');
  const ratio = m ? Number(m[1]) : NaN;
  return Number.isFinite(ratio) && ratio > 0 ? ratio : null;
}

/**
 * Suggests a scale for the page from evidence already in hand, never from an assumed dimension unit.
 * Reported area (confirmed by the customer) is divided by the polygon's page area; a stated ratio such as 1:500
 * is only a cross-check, since a scan or a reprint can change the page size. Without a confirmed area the stated
 * ratio alone is offered. Either way it is an ESTIMATE: it cannot tell one side's length from another's.
 */
export function estimateScale(input: {
  points: readonly DocPoint[];
  reportedAreaM2: number | null;
  statedScale: string | null;
}): ScaleEstimate | null {
  const pts = input.points;
  if (pts.length < 3 || validateDraftPolygon(pts, true).length > 0) return null;
  const docArea = Math.abs(signedArea(pts));
  if (!(docArea > EPS)) return null;
  const reported =
    input.reportedAreaM2 !== null &&
    input.reportedAreaM2 > 0 &&
    Number.isFinite(input.reportedAreaM2)
      ? input.reportedAreaM2
      : null;
  const ratio = parseStatedRatio(input.statedScale);
  const statedMpu = ratio === null ? null : (ratio * METRES_PER_INCH) / POINTS_PER_INCH;
  if (reported === null && statedMpu === null) return null;
  const method: EstimateMethod = reported !== null ? 'AREA' : 'STATED_SCALE';
  const mpu = reported !== null ? Math.sqrt(reported / docArea) : (statedMpu as number);
  const sidesM = pts.map((p, i) => dist(p, at(pts, (i + 1) % pts.length)) * mpu);
  const calculatedAreaM2 = docArea * mpu * mpu;
  const statedAreaM2 = statedMpu === null ? null : docArea * statedMpu * statedMpu;
  const differencePercent =
    statedAreaM2 === null || reported === null
      ? null
      : round((Math.abs(statedAreaM2 - reported) / reported) * 100, 2);
  const agrees = differencePercent !== null && differencePercent <= AREA_DISCREPANCY_PERCENT;
  const confidence: EstimateConfidence = method === 'AREA' && agrees ? 'MEDIUM' : 'LOW';
  const limitations: string[] = [
    method === 'AREA'
      ? 'Estimated from the area you confirmed and the shape you traced; not independently verified. The calculated area equals the reported area by construction, so it cannot confirm it.'
      : 'Estimated from the stated scale alone; not independently verified. A scan or reprint can change the page size, and no area was confirmed to check it.',
    'Side lengths assume the traced corners are accurate and the drawing is to one uniform scale.',
    'Suitable for preliminary planning only, not for regulatory compliance or construction.',
  ];
  if (statedMpu !== null && differencePercent !== null && !agrees)
    limitations.push(
      `The stated scale (1:${ratio}) would give ${round(statedAreaM2 as number, 2)} m², ${differencePercent}% away from the reported area. The page may have been resized, or the area or the traced corners need checking.`,
    );
  return {
    method,
    metresPerUnit: mpu,
    sidesM,
    calculatedAreaM2,
    reportedAreaM2: reported,
    statedScale:
      statedMpu === null
        ? null
        : {
            ratio: ratio as number,
            metresPerUnit: statedMpu,
            areaM2: statedAreaM2 as number,
            differencePercent,
          },
    confidence,
    limitations,
    annotationNotes: (values) =>
      values.map((value) => ({
        value,
        closeToSides: sidesM.flatMap((s, i) =>
          value > 0 && (Math.abs(s - value) / value) * 100 <= ANNOTATION_NEAR_PERCENT ? [i] : [],
        ),
      })),
  };
}

/** The estimate as one draft reference, spanning the longest side so the calibration maths stays unchanged. */
export function estimatedReference(
  points: readonly DocPoint[],
  estimate: ScaleEstimate,
): CalibrationReference {
  let best = 0;
  estimate.sidesM.forEach((s, i) => {
    if (s > at(estimate.sidesM, best)) best = i;
  });
  return {
    id: `${ESTIMATED_REFERENCE_PREFIX}${estimate.method.toLowerCase()}`,
    a: { ...at(points, best) },
    b: { ...at(points, (best + 1) % points.length) },
    distance: at(estimate.sidesM, best),
    unit: 'm',
  };
}
