/**
 * View maths for the boundary editor. The page is drawn once, in document space; zoom, pan and rotation only change the
 * transform of one group, so stored coordinates never depend on the screen.
 */
import type { DocPoint } from './boundary-geometry';

export interface PageView {
  readonly zoom: number;
  readonly tx: number;
  readonly ty: number;
  /** Quarter turns clockwise, 0..3. */
  readonly turns: number;
}

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 12;

export const FIT_VIEW: PageView = { zoom: 1, tx: 0, ty: 0, turns: 0 };

export const clampZoom = (z: number): number => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** A page point turned about the page centre by quarter turns clockwise (screen, y down). */
export function turnPoint(p: DocPoint, width: number, height: number, turns: number): DocPoint {
  const cx = width / 2;
  const cy = height / 2;
  let x = p.x - cx;
  let y = p.y - cy;
  for (let i = 0; i < ((turns % 4) + 4) % 4; i++) [x, y] = [-y, x];
  return { x: cx + x, y: cy + y };
}

/** The SVG transform that applies the view to the page group. */
export function viewTransform(view: PageView, width: number, height: number): string {
  const cx = width / 2;
  const cy = height / 2;
  return `translate(${view.tx} ${view.ty}) translate(${cx} ${cy}) scale(${view.zoom}) translate(${-cx} ${-cy}) rotate(${(((view.turns % 4) + 4) % 4) * 90} ${cx} ${cy})`;
}

/** The viewBox that holds the page after the quarter turns (the page swaps width and height at 90 and 270 degrees). */
export function viewBoxOf(width: number, height: number, turns: number): string {
  const odd = (((turns % 4) + 4) % 4) % 2 === 1;
  const w = odd ? height : width;
  const h = odd ? width : height;
  return `${(width - w) / 2} ${(height - h) / 2} ${w} ${h}`;
}

/** A view that centres the given points with a margin. Returns null when there is nothing to show. */
export function zoomToPoints(
  points: readonly DocPoint[],
  width: number,
  height: number,
  turns: number,
  margin = 0.18,
): PageView | null {
  if (points.length === 0) return null;
  const turned = points.map((p) => turnPoint(p, width, height, turns));
  const xs = turned.map((p) => p.x);
  const ys = turned.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const odd = turns % 2 !== 0;
  const w = odd ? height : width;
  const h = odd ? width : height;
  const boxW = Math.max(maxX - minX, 1);
  const boxH = Math.max(maxY - minY, 1);
  const zoom = clampZoom(Math.min((w * (1 - margin)) / boxW, (h * (1 - margin)) / boxH));
  const cx = width / 2;
  const cy = height / 2;
  const bx = (minX + maxX) / 2;
  const by = (minY + maxY) / 2;
  return { zoom, tx: -zoom * (bx - cx), ty: -zoom * (by - cy), turns };
}
