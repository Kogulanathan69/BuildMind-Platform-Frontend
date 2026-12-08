/**
 * What the uploaded survey plan itself shows about each side of the land.
 *
 * Nothing here is invented. The inputs are (1) the boundary features the survey reader found on the drawing, each with
 * its position on the page and the evidence it came from (older readings only have lettering fields, which are used
 * the same way), (2) the corners the customer confirmed on that page and (3) any side the customer marked as a road or
 * lane in the boundary editor. A feature is attached to a side only when it lies clearly closest to that one side;
 * otherwise it stays unplaced and the side reads "Not identified". A road, lane or gate is never treated as legal
 * access, and walls, neighbours and gates never suggest a front, side or rear role.
 */
import type { DrawingFeature, LandEdge, LandEdgeRole } from '../customer-api';

export type FeatureKind =
  | 'ROAD'
  | 'LANE'
  | 'GATE'
  | 'WALL'
  | 'FENCE'
  | 'NEIGHBOUR'
  | 'STREET_LINE'
  | 'RESERVATION'
  | 'UNKNOWN';

/** DETECTED is the reader's evidence; CUSTOMER is the customer's own mark in the boundary editor. */
export type EvidenceSource = 'DETECTED' | 'CUSTOMER';

export const FEATURE_LABEL: Record<FeatureKind, string> = {
  ROAD: 'Road',
  LANE: 'Lane',
  GATE: 'Gate',
  WALL: 'Boundary wall',
  FENCE: 'Fence',
  NEIGHBOUR: 'Neighbouring property',
  STREET_LINE: 'Street line',
  RESERVATION: 'Road reservation',
  UNKNOWN: 'Undefined boundary mark',
};

const KINDS = new Set<string>(Object.keys(FEATURE_LABEL));

/** Older readings only have these lettering fields. */
const FIELD_FEATURE: Readonly<Record<string, FeatureKind>> = {
  road: 'ROAD',
  access_lane: 'LANE',
  gate: 'GATE',
  boundary_wall: 'WALL',
  wall: 'WALL',
  fence: 'FENCE',
  neighbour: 'NEIGHBOUR',
  adjoining_lot: 'NEIGHBOUR',
};

/** How far from a side a feature may lie and still be attached to it, in page points (the reader uses the same). */
export const LABEL_REACH_PT = 40;
const SYMBOL_REACH_PT = 25;
const ROAD_REACH_PT = 60;
const STREET_LINE_REACH_PT = 60;
const MAX_PARALLEL_DEG = 8;
/** and only when the next closest side is clearly further away. */
const AMBIGUITY_RATIO = 1.5;
const AMBIGUITY_MARGIN_PT = 4;
/** Kept for callers that ask for the plain label reach. */
export const MAX_LABEL_DISTANCE_PT = LABEL_REACH_PT;

export interface FieldLike {
  readonly key: string;
  readonly value: string;
  readonly original_text: string;
  readonly page_number: number;
  readonly region?: readonly number[] | null;
}

export interface PagePoint {
  readonly x: number;
  readonly y: number;
}

/** One feature in a form the association understands, from the reader's features or from an older lettering field. */
export interface PlanFeature {
  readonly id: string;
  readonly kind: FeatureKind;
  readonly text: string;
  readonly page: number;
  /** Fractions of the page: [x0, y0, x1, y1]. */
  readonly region: readonly [number, number, number, number];
  readonly method: string;
  readonly confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  readonly evidence: string;
  readonly width: { readonly value: number; readonly unit: string; readonly text: string } | null;
  /** A drawn line (street line), as fractions of the page: [x0, y0, x1, y1]. */
  readonly line: readonly [number, number, number, number] | null;
  readonly warnings: readonly string[];
}

export interface SideFeature {
  readonly id: string;
  readonly kind: FeatureKind;
  readonly source: EvidenceSource;
  /** What the plan says, word for word, or what the customer marked. */
  readonly text: string;
  readonly page: number;
  /** The label's box in page points, for the source crop. Null for a customer's own mark. */
  readonly regionPt: readonly [number, number, number, number] | null;
  /** How far along the side the feature sits, 0 to 1. Used to place a gate symbol. */
  readonly along: number | null;
  readonly confidence: 'HIGH' | 'MEDIUM' | 'LOW' | null;
  /** How the reader knew: the word it read, or the legend that defines the mark. */
  readonly evidence: string;
  readonly width: PlanFeature['width'];
  readonly warnings: readonly string[];
}

export interface EdgeEvidence {
  readonly edgeId: string;
  readonly features: readonly SideFeature[];
  /** The side on the page this edge came from, as two page points; used for the source crop. */
  readonly sidePt: readonly [PagePoint, PagePoint] | null;
  /** A suggested role, only where the evidence supports one. Never a side or a rear. */
  readonly suggestedRole: LandEdgeRole | null;
}

export interface EvidenceResult {
  /** True when every land edge was matched to a side of the confirmed survey corners. */
  readonly matched: boolean;
  readonly byEdge: ReadonlyMap<string, EdgeEvidence>;
  /** Things the plan shows whose position did not settle on one side, so they are attached to no side. */
  readonly unplaced: readonly { kind: FeatureKind; text: string }[];
}

type Region = readonly [number, number, number, number];
const isRegion = (r: unknown): r is Region =>
  Array.isArray(r) && r.length === 4 && r.every((n) => typeof n === 'number' && Number.isFinite(n));

const confidenceOf = (c: string): PlanFeature['confidence'] =>
  c === 'HIGH' || c === 'LOW' ? c : 'MEDIUM';

/** The reader's features for one page, in the form association uses. A feature of an unknown kind is kept as UNKNOWN. */
export function planFeaturesOf(features: readonly DrawingFeature[], page: number): PlanFeature[] {
  const out: PlanFeature[] = [];
  for (const f of features) {
    if (f.page_number !== page || !isRegion(f.region)) continue;
    const kind = (KINDS.has(f.kind) ? f.kind : 'UNKNOWN') as FeatureKind;
    out.push({
      id: f.id,
      kind,
      text: f.text,
      page,
      region: f.region,
      method: f.method,
      confidence: confidenceOf(f.confidence),
      evidence: f.evidence,
      width: f.width ?? null,
      line: isRegion(f.line) ? f.line : null,
      warnings: f.warnings ?? [],
    });
  }
  return out;
}

/** Lettering fields of an older reading, as features. A label with no position cannot be placed, so it is unplaced. */
export function planLabels(
  fields: readonly FieldLike[],
  page: number,
): { placed: PlanFeature[]; unplaced: { kind: FeatureKind; text: string }[] } {
  const placed: PlanFeature[] = [];
  const unplaced: { kind: FeatureKind; text: string }[] = [];
  for (const [index, f] of fields.entries()) {
    const kind = FIELD_FEATURE[f.key];
    if (!kind) continue;
    const text = (f.value || f.original_text || '').trim();
    if (!text) continue;
    if (f.page_number === page && isRegion(f.region)) {
      placed.push({
        id: `field-${index}`,
        kind,
        text,
        page,
        region: f.region,
        method: 'PDF_TEXT',
        confidence: 'MEDIUM',
        evidence: 'Text written on the plan',
        width: null,
        line: null,
        warnings: [],
      });
    } else if (!unplaced.some((u) => u.kind === kind && u.text === text)) {
      unplaced.push({ kind, text });
    }
  }
  return { placed, unplaced };
}

function distanceToSegment(p: PagePoint, a: PagePoint, b: PagePoint): { d: number; t: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return { d: Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)), t };
}

function clearlyClosest(
  hits: readonly { i: number; d: number; t: number }[],
  reach: number,
): { side: number; along: number } | null {
  const sorted = [...hits].sort((m, n) => m.d - n.d);
  const best = sorted[0];
  const next = sorted[1];
  if (!best || !next || best.d > reach) return null;
  if (next.d < best.d * AMBIGUITY_RATIO + AMBIGUITY_MARGIN_PT) return null;
  return { side: best.i, along: best.t };
}

/** The side a point is clearly closest to, or null. */
export function sideOfLabel(
  centre: PagePoint,
  corners: readonly PagePoint[],
  reach = LABEL_REACH_PT,
): { side: number; along: number } | null {
  if (corners.length < 3) return null;
  return clearlyClosest(
    corners.map((a, i) => ({
      i,
      ...distanceToSegment(centre, a, corners[(i + 1) % corners.length] as PagePoint),
    })),
    reach,
  );
}

/** Like sideOfLabel for a block of text: it is as close to a side as its nearest edge or corner is. */
function sideOfBox(box: Region, corners: readonly PagePoint[], reach: number) {
  const [x0, y0, x1, y1] = box;
  const samples: PagePoint[] = [];
  for (const x of [x0, (x0 + x1) / 2, x1]) for (const y of [y0, (y0 + y1) / 2, y1]) samples.push({ x, y });
  return clearlyClosest(
    corners.map((a, i) => {
      const b = corners[(i + 1) % corners.length] as PagePoint;
      const best = samples
        .map((p) => distanceToSegment(p, a, b))
        .reduce((m, n) => (n.d < m.d ? n : m));
      return { i, d: best.d, t: best.t };
    }),
    reach,
  );
}

const angleOf = (a: PagePoint, b: PagePoint) =>
  ((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 180) % 180;

/** The one side a drawn line runs along: parallel, near, overlapping in length; two parallel candidates must differ clearly. */
function sideOfLine(a: PagePoint, b: PagePoint, corners: readonly PagePoint[]) {
  const found: { gap: number; i: number; t: number }[] = [];
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  corners.forEach((c, i) => {
    const d = corners[(i + 1) % corners.length] as PagePoint;
    const diff = Math.abs(angleOf(a, b) - angleOf(c, d));
    if (Math.min(diff, 180 - diff) > MAX_PARALLEL_DEG) return;
    const dx = d.x - c.x;
    const dy = d.y - c.y;
    const len = Math.hypot(dx, dy);
    if (!(len > 0)) return;
    const gap = Math.abs(dx * (c.y - mid.y) - (c.x - mid.x) * dy) / len;
    const ts = [a, b].map((p) => ((p.x - c.x) * dx + (p.y - c.y) * dy) / (len * len));
    if (gap <= STREET_LINE_REACH_PT && Math.max(...ts) > 0.1 && Math.min(...ts) < 0.9)
      found.push({ gap, i, t: Math.max(0, Math.min(1, (ts[0]! + ts[1]!) / 2)) });
  });
  found.sort((m, n) => m.gap - n.gap);
  const best = found[0];
  if (!best || (found.length > 1 && best.gap * 2 > found[1]!.gap)) return null;
  return { side: best.i, along: best.t };
}

function insidePolygon(p: PagePoint, corners: readonly PagePoint[]): boolean {
  let inside = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
    const a = corners[i] as PagePoint;
    const b = corners[j] as PagePoint;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** The side of the confirmed corners a feature belongs to, by its kind: a label, a mark, a block of text or a line. */
export function sideOfFeature(
  f: PlanFeature,
  corners: readonly PagePoint[],
  size: { width: number; height: number },
): { side: number; along: number } | null {
  const [x0, y0, x1, y1] = f.region;
  const box: Region = [x0 * size.width, y0 * size.height, x1 * size.width, y1 * size.height];
  const centre = { x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2 };
  if (f.line) {
    const [lx0, ly0, lx1, ly1] = f.line;
    return sideOfLine(
      { x: lx0 * size.width, y: ly0 * size.height },
      { x: lx1 * size.width, y: ly1 * size.height },
      corners,
    );
  }
  if (['ROAD', 'LANE', 'NEIGHBOUR'].includes(f.kind) && insidePolygon(centre, corners)) return null;
  if (f.kind === 'NEIGHBOUR') return sideOfBox(box, corners, LABEL_REACH_PT);
  if (f.method === 'LEGEND_SYMBOL') return sideOfLabel(centre, corners, SYMBOL_REACH_PT);
  return sideOfLabel(centre, corners, f.kind === 'ROAD' ? ROAD_REACH_PT : LABEL_REACH_PT);
}

/**
 * Pairs each land edge with the side of the confirmed survey corners it was made from. The land is the corners scaled
 * and flipped onto metres, so the pairing is checked geometrically rather than assumed from order (the order may have
 * been reversed). Returns null when any edge cannot be paired with certainty.
 */
export function matchEdgesToSides(
  edges: readonly Pick<LandEdge, 'edgeId' | 'start' | 'end'>[],
  corners: readonly PagePoint[],
): Map<string, number> | null {
  if (corners.length < 3 || edges.length !== corners.length) return null;
  const area = (pts: readonly PagePoint[]) =>
    Math.abs(
      pts.reduce((s, p, i) => {
        const q = pts[(i + 1) % pts.length] as PagePoint;
        return s + (p.x * q.y - q.x * p.y);
      }, 0),
    ) / 2;
  const landPts = edges.map((e) => ({ x: e.start[0] ?? NaN, y: e.start[1] ?? NaN }));
  const landArea = area(landPts);
  const pageArea = area(corners);
  if (!(landArea > 0) || !(pageArea > 0) || landPts.some((p) => !Number.isFinite(p.x + p.y)))
    return null;
  const scale = Math.sqrt(landArea / pageArea);
  const minX = Math.min(...corners.map((p) => p.x));
  const maxY = Math.max(...corners.map((p) => p.y));
  const metric = corners.map((p) => ({ x: (p.x - minX) * scale, y: (maxY - p.y) * scale }));
  const landMinX = Math.min(...landPts.map((p) => p.x));
  const landMinY = Math.min(...landPts.map((p) => p.y));
  const metricMinY = Math.min(...metric.map((p) => p.y));
  const shifted = metric.map((p) => ({ x: p.x + landMinX, y: p.y - metricMinY + landMinY }));
  const result = new Map<string, number>();
  const used = new Set<number>();
  for (const e of edges) {
    const a = { x: e.start[0] ?? NaN, y: e.start[1] ?? NaN };
    const b = { x: e.end[0] ?? NaN, y: e.end[1] ?? NaN };
    const tol = Math.max(0.05, Math.hypot(b.x - a.x, b.y - a.y) * 0.02);
    const side = shifted.findIndex((p, i) => {
      if (used.has(i)) return false;
      const q = shifted[(i + 1) % shifted.length] as PagePoint;
      const near = (u: PagePoint, v: PagePoint) => Math.hypot(u.x - v.x, u.y - v.y) <= tol;
      return (near(p, a) && near(q, b)) || (near(p, b) && near(q, a));
    });
    if (side < 0) return null;
    used.add(side);
    result.set(e.edgeId, side);
  }
  return result;
}

export interface CustomerMark {
  readonly segment: number;
  readonly kind: 'MAIN_ROAD' | 'ACCESS_LANE' | 'OTHER_ROAD' | 'UNKNOWN';
}

const MARK_FEATURE: Partial<Record<CustomerMark['kind'], FeatureKind>> = {
  MAIN_ROAD: 'ROAD',
  OTHER_ROAD: 'ROAD',
  ACCESS_LANE: 'LANE',
};
const MARK_TEXT: Partial<Record<CustomerMark['kind'], string>> = {
  MAIN_ROAD: 'You marked this side as the main road on your survey',
  OTHER_ROAD: 'You marked this side as a road on your survey',
  ACCESS_LANE: 'You marked this side as an access lane on your survey',
};

export interface EvidenceInput {
  readonly edges: readonly Pick<LandEdge, 'edgeId' | 'start' | 'end'>[];
  readonly corners: readonly PagePoint[];
  readonly page: number;
  readonly pageSize: { readonly width: number; readonly height: number };
  /** The reader's features. When present they are used instead of the lettering fields. */
  readonly features?: readonly DrawingFeature[];
  readonly fields?: readonly FieldLike[];
  readonly marks?: readonly CustomerMark[];
}

/** The evidence for every side of the land. Pure: the same inputs always give the same answer. */
export function sideEvidence(input: EvidenceInput): EvidenceResult {
  const fromReader = input.features !== undefined;
  const { placed, unplaced } = fromReader
    ? { placed: planFeaturesOf(input.features ?? [], input.page), unplaced: [] }
    : planLabels(input.fields ?? [], input.page);
  const sideOf = matchEdgesToSides(input.edges, input.corners);
  const byEdge = new Map<string, EdgeEvidence>();
  if (!sideOf) return { matched: false, byEdge, unplaced };

  const { width, height } = input.pageSize;
  const bySide = new Map<number, SideFeature[]>();
  const push = (side: number, f: SideFeature) => bySide.set(side, [...(bySide.get(side) ?? []), f]);
  const attached = new Set<PlanFeature>();

  for (const mark of input.marks ?? []) {
    const kind = MARK_FEATURE[mark.kind];
    if (kind && mark.segment >= 0 && mark.segment < input.corners.length)
      push(mark.segment, {
        id: `mark-${mark.segment}`,
        kind,
        source: 'CUSTOMER',
        text: MARK_TEXT[mark.kind] ?? '',
        page: input.page,
        regionPt: null,
        along: null,
        confidence: null,
        evidence: 'Marked by you in the boundary editor',
        width: null,
        warnings: [],
      });
  }
  for (const f of placed) {
    const hit = sideOfFeature(f, input.corners, input.pageSize);
    if (!hit) continue;
    attached.add(f);
    // The customer's own mark of the same thing on the same side already says it; do not repeat it as detected.
    if ((bySide.get(hit.side) ?? []).some((m) => m.source === 'CUSTOMER' && m.kind === f.kind)) continue;
    push(hit.side, {
      id: f.id,
      kind: f.kind,
      source: 'DETECTED',
      text: f.text,
      page: f.page,
      regionPt: [f.region[0] * width, f.region[1] * height, f.region[2] * width, f.region[3] * height],
      along: hit.along,
      confidence: f.confidence,
      evidence: f.evidence,
      width: f.width,
      warnings: f.warnings,
    });
  }

  for (const e of input.edges) {
    const side = sideOf.get(e.edgeId) as number;
    const features = bySide.get(side) ?? [];
    const a = input.corners[side] as PagePoint;
    const b = input.corners[(side + 1) % input.corners.length] as PagePoint;
    byEdge.set(e.edgeId, {
      edgeId: e.edgeId,
      features,
      sidePt: [a, b],
      // A road or a lane written beside a side supports "road frontage" only as a suggestion. Walls, fences, gates,
      // neighbours and street lines say nothing about front, side or rear, so they never suggest a role.
      suggestedRole: features.some((f) => f.kind === 'ROAD' || f.kind === 'LANE') ? 'ROAD_FRONTAGE' : null,
    });
  }
  // Only things a customer would look for beside the land are reported as unplaced: roads, lanes and street lines.
  const notable = new Set<FeatureKind>(['ROAD', 'LANE', 'STREET_LINE', 'RESERVATION']);
  const stillUnplaced = [
    ...unplaced,
    ...placed.filter((f) => !attached.has(f) && notable.has(f.kind)).map((f) => ({ kind: f.kind, text: f.text })),
  ].filter((u, i, all) => all.findIndex((v) => v.kind === u.kind && v.text === u.text) === i);
  return { matched: true, byEdge, unplaced: stillUnplaced };
}
