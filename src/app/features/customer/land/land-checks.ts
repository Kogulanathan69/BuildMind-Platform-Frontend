import { sideLean } from '../boundary/boundary-geometry';

/** Every road-frontage side takes the road-side setback, so more than one is worth saying out loud. */
export function extraFrontageNote(
  edges: readonly { readonly role?: string | null }[],
): string | null {
  const count = edges.filter((e) => e.role === 'ROAD_FRONTAGE').length;
  return count > 1
    ? `${count} sides are marked as road frontage, so each of them takes the larger road-side setback and less of your land can be built on. Keep this only for sides that really face a road; a path, lane or gate alone does not make one.`
    : null;
}

/**
 * Layouts are placed along the land's axes. Land saved with no side on an axis (an older survey boundary kept the angle
 * of the page) can be reported too small when it is not.
 */
export function isSavedAtAnAngle(
  exterior: readonly { readonly x: number; readonly y: number }[],
): boolean {
  const limit = (2 * Math.PI) / 180;
  return exterior.length >= 3 && exterior.every((_, i) => Math.abs(sideLean(exterior, i)) > limit);
}
