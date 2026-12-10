/**
 * Which sides of the parcel the survey (or the customer) says carry a gate. Only the side is known:
 * where along it the gate sits is not drawn in 3D, so the whole side is marked and the legend says so.
 */
export function gateSideIndexes(
  kinds: readonly (readonly string[])[] | null | undefined,
  sideCount: number,
): number[] {
  if (!kinds) return [];
  const sides: number[] = [];
  for (let i = 0; i < Math.min(kinds.length, sideCount); i++) {
    if (kinds[i]?.includes('GATE')) sides.push(i);
  }
  return sides;
}
