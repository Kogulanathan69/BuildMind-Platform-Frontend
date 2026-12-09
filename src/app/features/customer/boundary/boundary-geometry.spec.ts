import { describe, expect, it } from 'vitest';
import {
  BoundaryHistory,
  calibrate,
  compareAreas,
  estimateScale,
  estimatedReference,
  isEstimatedReference,
  isSignificantAreaDifference,
  landNorthBearing,
  insertOnNearestSegment,
  metricSummary,
  snapToCandidates,
  toMetricExterior,
  validateDraftPolygon,
  type CalibrationReference,
  type DocPoint,
} from './boundary-geometry';

// A 200 x 100 pt rectangle on a page, y growing downwards as in a PDF page.
const RECT: DocPoint[] = [
  { x: 100, y: 100 },
  { x: 300, y: 100 },
  { x: 300, y: 200 },
  { x: 100, y: 200 },
];

const P = (i: number): DocPoint => RECT[i] as DocPoint;

const ref = (a: DocPoint, b: DocPoint, distance: number, unit: 'm' | 'ft' | 'cm' = 'm') =>
  ({ id: `${a.x},${a.y}-${b.x},${b.y}`, a, b, distance, unit }) satisfies CalibrationReference;

describe('draft polygon validation (document space)', () => {
  it('accepts irregular polygons with any corner count of three or more', () => {
    const l: DocPoint[] = [
      { x: 0, y: 0 },
      { x: 80, y: 0 },
      { x: 80, y: 40 },
      { x: 40, y: 40 },
      { x: 40, y: 90 },
      { x: 0, y: 90 },
    ];
    expect(validateDraftPolygon(l, true)).toEqual([]);
    expect(validateDraftPolygon(RECT.slice(0, 3), true)).toEqual([]);
  });

  it('reports too few corners, duplicates, zero-length sides and a degenerate shape', () => {
    expect(validateDraftPolygon(RECT.slice(0, 2), true).map((i) => i.code)).toContain(
      'TOO_FEW_CORNERS',
    );
    const dup = [...RECT.slice(0, 2), { ...P(1) }, P(2)];
    const codes = validateDraftPolygon(dup, true).map((i) => i.code);
    expect(codes).toContain('DUPLICATE_POINT');
    const line: DocPoint[] = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 20, y: 0 },
    ];
    expect(validateDraftPolygon(line, true).map((i) => i.code)).toContain('DEGENERATE');
  });

  it('detects a self-intersecting bow-tie but not a legitimate concave shape', () => {
    const bow: DocPoint[] = [
      { x: 0, y: 0 },
      { x: 100, y: 100 },
      { x: 100, y: 0 },
      { x: 0, y: 100 },
    ];
    expect(validateDraftPolygon(bow, true).map((i) => i.code)).toContain('SELF_INTERSECTION');
    const concave: DocPoint[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 50, y: 40 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    expect(validateDraftPolygon(concave, true)).toEqual([]);
  });

  it('does not validate closure issues while the boundary is still open', () => {
    expect(validateDraftPolygon(RECT.slice(0, 2), false).map((i) => i.code)).toEqual([]);
  });
});

describe('calibration', () => {
  it('has no scale without a reference', () => {
    const c = calibrate([]);
    expect(c.status).toBe('NONE');
    expect(c.metresPerUnit).toBeNull();
  });

  it('turns one customer-confirmed reference into a single-reference scale', () => {
    // 200 pt side is 20 m -> 0.1 m per pt
    const c = calibrate([ref(P(0), P(1), 20)]);
    expect(c.status).toBe('SINGLE');
    expect(c.metresPerUnit).toBeCloseTo(0.1, 10);
  });

  it('converts the stated unit explicitly (feet and centimetres) and never guesses one', () => {
    expect(calibrate([ref(P(0), P(1), 100, 'ft')]).metresPerUnit).toBeCloseTo(0.1524, 10);
    expect(calibrate([ref(P(0), P(1), 2000, 'cm')]).metresPerUnit).toBeCloseTo(0.1, 10);
  });

  it('is verified when independent references agree', () => {
    const c = calibrate([ref(P(0), P(1), 20), ref(P(1), P(2), 10.01)]);
    expect(c.status).toBe('VERIFIED');
    expect(c.metresPerUnit).toBeCloseTo(0.1, 2);
    expect(c.spreadPercent).toBeLessThan(1);
  });

  it('refuses to assume a uniform scale when references disagree', () => {
    const c = calibrate([ref(P(0), P(1), 20), ref(P(1), P(2), 14)]);
    expect(c.status).toBe('INCONSISTENT');
    expect(c.metresPerUnit).toBeNull();
    expect(c.spreadPercent).toBeGreaterThan(20);
  });

  it('ignores zero-length or non-positive references instead of dividing by zero', () => {
    const c = calibrate([ref(P(0), P(0), 20), ref(P(0), P(1), 0), ref(P(0), P(1), 20)]);
    expect(c.status).toBe('SINGLE');
    expect(c.rejected).toBe(2);
  });
});

describe('metric exterior and summary', () => {
  it('builds an anticlockwise local frame in metres with y pointing up', () => {
    const exterior = toMetricExterior(RECT, 0.1);
    expect(exterior).toHaveLength(4);
    const xs = exterior.map((p) => p.x);
    const ys = exterior.map((p) => p.y);
    expect(Math.min(...xs)).toBe(0);
    expect(Math.max(...xs)).toBe(20);
    expect(Math.min(...ys)).toBe(0);
    expect(Math.max(...ys)).toBe(10);
    expect(metricSummary(exterior).signedAreaPositive).toBe(true);
  });

  it('reports side lengths, perimeter and an area preview for an irregular polygon', () => {
    const s = metricSummary(toMetricExterior(RECT, 0.1));
    expect(s.areaM2).toBeCloseTo(200, 6);
    expect(s.perimeterM).toBeCloseTo(60, 6);
    expect(s.sidesM).toEqual([20, 10, 20, 10]);
    expect(s.corners).toBe(4);
  });
});

describe('reported versus calculated area', () => {
  it('shows the difference and never adjusts either value', () => {
    expect(compareAreas(701.58, 694.28)).toEqual({
      reportedM2: 701.58,
      calculatedM2: 694.28,
      differenceM2: -7.3,
      differencePercent: -1.04,
    });
  });

  it('returns null when either side is unknown or the reported area is not positive', () => {
    expect(compareAreas(null, 10)).toBeNull();
    expect(compareAreas(10, null)).toBeNull();
    expect(compareAreas(0, 10)).toBeNull();
  });
});

describe('editing helpers', () => {
  it('snaps to a detected corner only inside the radius', () => {
    const cands: DocPoint[] = [{ x: 100, y: 100 }];
    expect(snapToCandidates({ x: 103, y: 98 }, cands, 6)).toEqual({
      point: { x: 100, y: 100 },
      snapped: true,
    });
    expect(snapToCandidates({ x: 120, y: 98 }, cands, 6)).toEqual({
      point: { x: 120, y: 98 },
      snapped: false,
    });
  });

  it('inserts a point into the nearest side, including the closing side', () => {
    const near = insertOnNearestSegment(RECT, { x: 200, y: 98 }, true, 10);
    expect(near?.index).toBe(1);
    expect(near?.points).toHaveLength(5);
    const closing = insertOnNearestSegment(RECT, { x: 99, y: 150 }, true, 10);
    expect(closing?.index).toBe(4);
    expect(insertOnNearestSegment(RECT, { x: 200, y: 150 }, true, 10)).toBeNull();
  });

  it('undoes and redoes, and a new edit clears the redo stack', () => {
    const h = new BoundaryHistory<number[]>([]);
    h.push([1]);
    h.push([1, 2]);
    expect(h.current).toEqual([1, 2]);
    expect(h.undo()).toEqual([1]);
    expect(h.canRedo).toBe(true);
    expect(h.redo()).toEqual([1, 2]);
    h.undo();
    h.push([9]);
    expect(h.canRedo).toBe(false);
    expect(h.undo()).toEqual([1]);
    expect(h.undo()).toEqual([]);
    expect(h.undo()).toEqual([]);
    expect(h.canUndo).toBe(false);
  });
});

describe('isSignificantAreaDifference', () => {
  it('flags a difference beyond five percent in either direction', () => {
    expect(isSignificantAreaDifference(compareAreas(1000, 1060))).toBe(true);
    expect(isSignificantAreaDifference(compareAreas(1000, 900))).toBe(true);
  });
  it('accepts a small difference and a missing comparison', () => {
    expect(isSignificantAreaDifference(compareAreas(701.58, 694.28))).toBe(false);
    expect(isSignificantAreaDifference(null)).toBe(false);
  });
});

describe('estimated scale', () => {
  // A quadrilateral far from a square, reported 701.58 m², with a stated 1:500 scale.
  const LOT: DocPoint[] = [
    { x: 100, y: 100 },
    { x: 212, y: 100 },
    { x: 212, y: 271 },
    { x: 100, y: 271 },
  ];
  const sq = (n: number): DocPoint[] => [
    { x: 0, y: 0 },
    { x: n, y: 0 },
    { x: n, y: n },
    { x: 0, y: n },
  ];

  it('calibrates the polygon to the reported area and labels it estimated', () => {
    const e = estimateScale({ points: LOT, reportedAreaM2: 701.58, statedScale: null });
    expect(e).not.toBeNull();
    expect(e!.method).toBe('AREA');
    expect(e!.calculatedAreaM2).toBeCloseTo(701.58, 1);
    expect(e!.sidesM).toHaveLength(4);
    expect(e!.limitations.join(' ')).toContain('not independently verified');
  });

  it('reports a stated 1:500 scale that agrees with the area as corroboration', () => {
    const side = Math.sqrt(701.58) / ((500 * 0.0254) / 72);
    const e = estimateScale({ points: sq(side), reportedAreaM2: 701.58, statedScale: '1:500' });
    expect(e!.statedScale?.areaM2).toBeCloseTo(701.58, 0);
    expect(e!.statedScale?.differencePercent).toBeLessThan(1);
    expect(e!.confidence).toBe('MEDIUM');
  });

  it('reports a stated scale that disagrees instead of silently picking one', () => {
    const e = estimateScale({ points: LOT, reportedAreaM2: 701.58, statedScale: 'SCALE 1:500' });
    expect(e!.statedScale!.differencePercent).toBeGreaterThan(5);
    expect(e!.confidence).toBe('LOW');
    expect(e!.limitations.join(' ')).toContain('stated scale');
  });

  it('falls back to the stated scale only when no area is confirmed', () => {
    const e = estimateScale({ points: LOT, reportedAreaM2: null, statedScale: '1:500' });
    expect(e!.method).toBe('STATED_SCALE');
    expect(e!.metresPerUnit).toBeCloseTo((500 * 0.0254) / 72, 6);
  });

  it('gives no estimate without area or a parsable stated scale, or for an open polygon', () => {
    expect(estimateScale({ points: LOT, reportedAreaM2: null, statedScale: 'bar' })).toBeNull();
    expect(
      estimateScale({ points: LOT.slice(0, 2), reportedAreaM2: 700, statedScale: null }),
    ).toBeNull();
    expect(estimateScale({ points: LOT, reportedAreaM2: -5, statedScale: null })).toBeNull();
  });

  it('only notes which annotations resemble an estimated side, never assigns them', () => {
    const e = estimateScale({ points: LOT, reportedAreaM2: 701.58, statedScale: null })!;
    const near = e.sidesM[0]!;
    const notes = e.annotationNotes([near * 1.01, 999]);
    expect(notes[0]!.closeToSides).toEqual([0, 2]);
    expect(notes[1]!.closeToSides).toEqual([]);
  });

  it('an estimated reference gives status ESTIMATED, and a manual reference always wins', () => {
    const e = estimateScale({ points: LOT, reportedAreaM2: 701.58, statedScale: null })!;
    const ref = estimatedReference(LOT, e);
    expect(isEstimatedReference(ref)).toBe(true);
    const c = calibrate([ref]);
    expect(c.status).toBe('ESTIMATED');
    expect(c.metresPerUnit).toBeCloseTo(e.metresPerUnit, 6);
    const manual: CalibrationReference = {
      id: 'pick-1',
      a: { x: 0, y: 0 },
      b: { x: 100, y: 0 },
      distance: 10,
      unit: 'm',
    };
    const both = calibrate([ref, manual]);
    expect(both.status).toBe('SINGLE');
    expect(both.metresPerUnit).toBeCloseTo(0.1, 6);
  });
});

describe('A parcel drawn at an angle on the page', () => {
  // A 20 x 10 plot turned by the given angle, as a surveyor may draw it on the sheet.
  const turned = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return [
      [0, 0],
      [200, 0],
      [200, 100],
      [0, 100],
    ].map(([x, y]) => ({
      x: 400 + x! * Math.cos(a) - y! * Math.sin(a),
      y: 400 + x! * Math.sin(a) + y! * Math.cos(a),
    }));
  };

  it('is saved square to the axes, so layouts can use the whole buildable area', () => {
    for (const deg of [0, 7, 22, 44, 68, 113, 200, 331]) {
      const exterior = toMetricExterior(turned(deg), 0.1);
      const xs = exterior.map((p) => p.x);
      const ys = exterior.map((p) => p.y);
      const spans = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
      expect(spans.sort((m, n) => m - n)[0]).toBeCloseTo(10, 2);
      expect(spans[1]).toBeCloseTo(20, 2);
      expect(Math.min(...xs)).toBe(0);
      expect(Math.min(...ys)).toBe(0);
      expect(metricSummary(exterior).areaM2).toBeCloseTo(200, 2);
      expect(metricSummary(exterior).signedAreaPositive).toBe(true);
    }
  });

  it('keeps an irregular shape exactly: only turned, never squared up', () => {
    const odd = [
      { x: 100, y: 300 },
      { x: 280, y: 230 },
      { x: 330, y: 360 },
      { x: 210, y: 470 },
      { x: 120, y: 430 },
    ];
    const sides = odd
      .map((p, i) => Math.hypot(odd[(i + 1) % 5]!.x - p.x, odd[(i + 1) % 5]!.y - p.y) * 0.1)
      .sort((m, n) => m - n);
    const saved = metricSummary(toMetricExterior(odd, 0.1))
      .sidesM.slice()
      .sort((m, n) => m - n);
    saved.forEach((length, i) => expect(length).toBeCloseTo(sides[i]!, 2));
  });
});

describe('landNorthBearing', () => {
  it('turns the page direction of north by the same angle the boundary was squared by', () => {
    // A 20 x 10 plot whose long side rises 10 degrees (page Y points down).
    const c = Math.cos(Math.PI / 18);
    const s = Math.sin(Math.PI / 18);
    const page = [
      [0, 0],
      [20, 0],
      [20, 10],
      [0, 10],
    ].map(([x, y]) => ({ x: 100 + x! * c - y! * s, y: 100 - (x! * s + y! * c) }));
    expect(landNorthBearing(page, 0)).toBeCloseTo(10, 6);
    expect(landNorthBearing(page, 355)).toBeCloseTo(5, 6);
  });
});
