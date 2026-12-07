import { LandGeometry } from '../customer-api';

export interface PlotPreview {
  readonly points: string;
  readonly viewBox: string;
  readonly areaM2: number;
}

export function plotPreview(land: LandGeometry | null): PlotPreview | undefined {
  if (!land || land.exterior.length < 3) return undefined;
  const xs = land.exterior.map((p) => p.x);
  const ys = land.exterior.map((p) => -p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  const width = Math.max(...xs) - x;
  const height = Math.max(...ys) - y;
  if (width <= 0 || height <= 0) return undefined;
  const pad = Math.max(width, height) * 0.08;
  return {
    points: land.exterior.map((point) => `${point.x},${-point.y}`).join(' '),
    viewBox: `${x - pad} ${y - pad} ${width + 2 * pad} ${height + 2 * pad}`,
    areaM2: land.areaM2,
  };
}
