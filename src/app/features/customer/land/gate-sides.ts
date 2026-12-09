/** The edges whose survey evidence includes a gate. Side-level only: no position along the side is implied. */
export function gateEdgeIdsOf(
  edges: readonly { readonly edgeId: string }[],
  byEdge: ReadonlyMap<string, { readonly features: readonly { readonly kind: string }[] }>,
): string[] {
  return edges
    .filter((e) => byEdge.get(e.edgeId)?.features.some((f) => f.kind === 'GATE'))
    .map((e) => e.edgeId);
}
