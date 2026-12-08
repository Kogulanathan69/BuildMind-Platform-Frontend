import { describe, expect, it } from 'vitest';
import {
  clampZoom,
  FIT_VIEW,
  MAX_ZOOM,
  MIN_ZOOM,
  turnPoint,
  viewBoxOf,
  viewTransform,
  zoomToPoints,
} from './boundary-view';

describe('boundary view maths', () => {
  it('turns a page point clockwise about the centre and returns to the start after four turns', () => {
    const p = { x: 100, y: 50 };
    const once = turnPoint(p, 400, 200, 1);
    expect(once.x).toBeCloseTo(250, 9);
    expect(once.y).toBeCloseTo(0, 9);
    const full = turnPoint(p, 400, 200, 4);
    expect(full.x).toBeCloseTo(100, 9);
    expect(full.y).toBeCloseTo(50, 9);
    expect(turnPoint(p, 400, 200, -1).x).toBeCloseTo(turnPoint(p, 400, 200, 3).x, 9);
  });

  it('swaps the viewBox dimensions on quarter turns only', () => {
    expect(viewBoxOf(400, 200, 0)).toBe('0 0 400 200');
    expect(viewBoxOf(400, 200, 1)).toBe('100 -100 200 400');
    expect(viewBoxOf(400, 200, 2)).toBe('0 0 400 200');
  });

  it('writes one transform that carries zoom, pan and rotation', () => {
    expect(viewTransform(FIT_VIEW, 400, 200)).toContain('scale(1)');
    expect(viewTransform({ zoom: 2, tx: 5, ty: -3, turns: 1 }, 400, 200)).toContain(
      'rotate(90 200 100)',
    );
  });

  it('limits zoom to the supported range', () => {
    expect(clampZoom(0.001)).toBe(MIN_ZOOM);
    expect(clampZoom(1000)).toBe(MAX_ZOOM);
  });

  it('centres a boundary: the box centre lands on the page centre after zoom to boundary', () => {
    const pts = [
      { x: 100, y: 60 },
      { x: 180, y: 60 },
      { x: 180, y: 100 },
      { x: 100, y: 100 },
    ];
    const v = zoomToPoints(pts, 400, 200, 0);
    expect(v).not.toBeNull();
    // box centre (140,80) -> page centre (200,100): c + z*(b - c) + t = c
    const z = v!.zoom;
    expect(200 + z * (140 - 200) + v!.tx).toBeCloseTo(200, 6);
    expect(100 + z * (80 - 100) + v!.ty).toBeCloseTo(100, 6);
    expect(zoomToPoints([], 400, 200, 0)).toBeNull();
  });
});
