/**
 * Editable suggestions taken from the drawing analysis the server already produced. Nothing is invented: lines that
 * do not close stay open, and they are offered only as places a corner may snap to.
 */
import type { DocPoint } from './boundary-geometry';

export interface BoundarySuggestions {
  /** A closed outline the analysis found, as editable corners; null when the lines do not close. */
  readonly outline: DocPoint[] | null;
  readonly snapTargets: DocPoint[];
  readonly openSegments: { a: DocPoint; b: DocPoint }[];
  /** Shapes offered for the customer to choose from; none of them is assumed to be the land. */
  readonly candidates: { points: DocPoint[]; matchesExtent: boolean }[];
  /** Why no outline was chosen, in the analysis's own words. */
  readonly reason: string | null;
}

interface DrawingLike {
  readonly outline?: {
    readonly status?: unknown;
    readonly points?: unknown;
    readonly open_segments?: unknown;
    readonly candidates?: readonly { points?: unknown; matches_extent?: unknown }[] | null;
    readonly reason?: unknown;
  } | null;
}

const unit = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

function pushUnique(list: DocPoint[], p: DocPoint): void {
  if (!list.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.5)) list.push(p);
}

export function suggestionsFrom(
  drawing: DrawingLike | null | undefined,
  pageWidth: number,
  pageHeight: number,
): BoundarySuggestions {
  const none: BoundarySuggestions = {
    outline: null,
    snapTargets: [],
    openSegments: [],
    candidates: [],
    reason: null,
  };
  const outline = drawing?.outline;
  if (!outline) return none;
  const snapTargets: DocPoint[] = [];
  const openSegments: { a: DocPoint; b: DocPoint }[] = [];
  const at = (x: number, y: number): DocPoint => ({ x: x * pageWidth, y: y * pageHeight });

  const closed: DocPoint[] = [];
  if (outline.status === 'DRAFT_CLOSED' && Array.isArray(outline.points)) {
    for (const p of outline.points)
      if (Array.isArray(p) && unit(p[0]) && unit(p[1])) closed.push(at(p[0], p[1]));
  }
  if (Array.isArray(outline.open_segments)) {
    for (const s of outline.open_segments) {
      if (!Array.isArray(s) || s.length < 4 || !s.slice(0, 4).every(unit)) continue;
      const a = at(s[0] as number, s[1] as number);
      const b = at(s[2] as number, s[3] as number);
      openSegments.push({ a, b });
      pushUnique(snapTargets, a);
      pushUnique(snapTargets, b);
    }
  }
  for (const p of closed) pushUnique(snapTargets, p);

  const candidates: BoundarySuggestions['candidates'] = [];
  for (const candidate of outline.candidates ?? []) {
    if (!Array.isArray(candidate.points)) continue;
    const points = candidate.points.flatMap((p) =>
      Array.isArray(p) && unit(p[0]) && unit(p[1]) ? [at(p[0], p[1])] : [],
    );
    if (points.length < 3) continue;
    candidates.push({ points, matchesExtent: candidate.matches_extent === true });
    for (const p of points) pushUnique(snapTargets, p);
  }
  return {
    outline: closed.length >= 3 ? closed : null,
    snapTargets,
    openSegments,
    candidates,
    reason: typeof outline.reason === 'string' ? outline.reason : null,
  };
}
