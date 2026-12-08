import type { LandEdge } from '../customer-api';

export type SheetEdgeRole = 'FRONT' | 'REAR' | 'SIDE' | 'UNKNOWN';

const TOLERANCE_M = 1e-3;

const near = (a: readonly number[], p: { readonly x: number; readonly y: number }) =>
  a.length >= 2 && Math.abs(a[0]! - p.x) <= TOLERANCE_M && Math.abs(a[1]! - p.y) <= TOLERANCE_M;

/**
 * The confirmed road/side/rear role of each boundary segment (vertex i to vertex i+1), in the order of the drawn ring,
 * so the exported site plan can show the road edge. Returns null when the saved edges do not line up with the ring
 * (the sheet then says the road edge is not established, exactly as before).
 */
export function edgeRolesForRing(
  ring: readonly { readonly x: number; readonly y: number }[],
  edges: readonly LandEdge[] | null | undefined,
): SheetEdgeRole[] | null {
  if (!edges?.length || ring.length < 3) return null;
  let matched = 0;
  const roles = ring.map((point, i): SheetEdgeRole => {
    const next = ring[(i + 1) % ring.length]!;
    const edge = edges.find((e) => near(e.start, point) && near(e.end, next));
    if (!edge) return 'UNKNOWN';
    matched++;
    return edge.role === 'ROAD_FRONTAGE'
      ? 'FRONT'
      : edge.role === 'REAR'
        ? 'REAR'
        : edge.role === 'SIDE'
          ? 'SIDE'
          : 'UNKNOWN';
  });
  return matched > 0 ? roles : null;
}
