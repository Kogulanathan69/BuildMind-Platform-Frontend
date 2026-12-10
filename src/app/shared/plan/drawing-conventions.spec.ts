import sample from './fixtures/architectural-engine-sample.json';
import { areaBreakdown } from './architectural-drawing';
import { buildingBoxes, elevation, section } from './building-model';
import { levelMm } from './building-drawings';
import {
  boundaryOffsets,
  coverageAndFar,
  dimensionChainsMm,
  formatMm,
  groundOutline,
  northArrow,
  openingMarkLabels,
  openingTypes,
  sectionMarkers,
  stairAnnotations,
} from './drawing-conventions';
import { DXF_LAYERS, drawingSheets, plansDxf } from './drawing-export';
import { pdfText } from './pdf-writer';
import { PlanFloor, floorBounds } from './plan-geometry';

const single = sample.single[0]!.floors as unknown as PlanFloor[];
const twoStorey = sample.twoStorey[0]!.floors as unknown as PlanFloor[];
const latin1 = (bytes: Uint8Array): string => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 8192)
    out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return out;
};
const LAND = [
  { x: -3, y: -4 },
  { x: 16, y: -4 },
  { x: 16, y: 18 },
  { x: -3, y: 18 },
];

describe('drawing conventions', () => {
  it('groups openings into building-wide types with consistent marks and counts', () => {
    const { markOf, doors, windows } = openingTypes(twoStorey);
    const all = twoStorey.flatMap((f) => f.openings);
    expect(markOf.size).toBe(all.length);
    expect(doors.reduce((s, d) => s + d.count, 0)).toBe(
      all.filter((o) => o.type === 'door').length,
    );
    expect(windows.reduce((s, w) => s + w.count, 0)).toBe(
      all.filter((o) => o.type === 'window').length,
    );
    expect(doors[0]!.exterior).toBe(true); // entrance type first, as in the backend contract
    expect(doors.map((d) => d.mark)).toEqual(doors.map((_, i) => `D${i + 1}`));
    // one mark ⇔ one (width, height, sill)
    const sig = new Map<string, string>();
    for (const t of [...doors, ...windows]) {
      const key = `${t.kind}${t.widthM}/${t.heightM}/${t.sillM}/${t.exterior}`;
      expect(sig.has(key)).toBe(false);
      sig.set(key, t.mark);
    }
    expect(windows.find((w) => w.sillM === 1.5)?.description).toContain('wet room');
  });

  it('places a mark for every opening on the plan', () => {
    const { markOf } = openingTypes(single);
    const labels = openingMarkLabels(single[0]!, markOf);
    expect(labels).toHaveLength(single[0]!.openings.length);
    const b = floorBounds(single[0]!);
    for (const l of labels) {
      expect(l.at.x).toBeGreaterThan(b.minX - 1);
      expect(l.at.x).toBeLessThan(b.maxX + 1);
    }
  });

  it('dimensions in whole millimetres with chains that add up to the overall size', () => {
    const floor = single[0]!;
    const b = floorBounds(floor);
    const chains = dimensionChainsMm(floor);
    expect(chains.every((d) => /^\d+$/.test(d.text))).toBe(true);
    const horizontal = chains.filter((d) => !d.vertical);
    const tiers = [...new Set(horizontal.map((d) => d.from.y))].sort((a, c) => c - a);
    const overall = horizontal.filter((d) => d.from.y === tiers[tiers.length - 1]);
    expect(overall).toHaveLength(1);
    expect(overall[0]!.text).toBe(formatMm(b.maxX - b.minX));
    for (const y of tiers) {
      const sum = horizontal.filter((d) => d.from.y === y).reduce((s, d) => s + Number(d.text), 0);
      expect(Math.abs(sum - Number(formatMm(b.maxX - b.minX)))).toBeLessThanOrEqual(
        horizontal.length,
      );
    }
  });

  it('puts section markers exactly where the sections are cut', () => {
    const markers = sectionMarkers(twoStorey);
    expect(markers.map((m) => m.id)).toEqual(['A', 'B']);
    expect(markers[0]!.from.x).toBe(section(twoStorey, 'x').at);
    expect(markers[1]!.from.y).toBe(section(twoStorey, 'y').at);
  });

  it('draws entrance doors in elevations without changing the 3D viewer boxes', () => {
    expect(buildingBoxes(twoStorey).some((b) => b.kind === 'door')).toBe(false); // 3D input unchanged (freeze)
    const front = elevation(twoStorey, 'front');
    expect(front.some((s) => s.kind === 'door')).toBe(true);
    expect(levelMm(0)).toBe('±0');
    expect(levelMm(3.45)).toBe('+3450');
  });

  it('writes the same type marks and mm dimensions to DXF as to the PDF', () => {
    const dxf = plansDxf(twoStorey);
    const { doors, windows } = openingTypes(twoStorey);
    // Parse DXF group-code pairs and collect TEXT values per layer.
    const lines = dxf.split('\n');
    const texts: { layer: string; value: string }[] = [];
    for (let k = 0; k < lines.length - 1; k += 2) {
      if (lines[k] !== '0' || lines[k + 1] !== 'TEXT') continue;
      let layer = '';
      let value = '';
      for (let m = k + 2; m < lines.length - 1 && lines[m] !== '0'; m += 2) {
        if (lines[m] === '8') layer = lines[m + 1]!;
        if (lines[m] === '1') value = lines[m + 1]!;
      }
      texts.push({ layer, value });
    }
    const marks = texts.filter((t) => t.layer === DXF_LAYERS.mark).map((t) => t.value);
    expect(new Set(marks)).toEqual(new Set([...doors, ...windows].map((t) => t.mark)));
    const total = formatMm(floorBounds(twoStorey[0]!).maxX - floorBounds(twoStorey[0]!).minX);
    expect(texts.some((t) => t.layer === DXF_LAYERS.dimension && t.value === total)).toBe(true);
  });

  it('never cuts a section along a wall parallel to the cut plane', () => {
    for (const axis of ['x', 'y'] as const) {
      const at = section(twoStorey, axis).at;
      for (const f of twoStorey)
        for (const w of f.walls) {
          const parallel =
            axis === 'x'
              ? Math.abs(w.start.x - w.end.x) < 1e-6
              : Math.abs(w.start.y - w.end.y) < 1e-6;
          if (parallel)
            expect(Math.abs(at - (axis === 'x' ? w.start.x : w.start.y))).toBeGreaterThanOrEqual(
              w.thickness / 2 + 0.3 - 1e-9,
            );
        }
    }
  });

  it('numbers stair treads and marks UP below the top floor', () => {
    const ground = stairAnnotations(twoStorey[0]!, twoStorey);
    const top = stairAnnotations(twoStorey[1]!, twoStorey);
    expect(ground.some((a) => a.text === 'UP')).toBe(true);
    expect(top.some((a) => a.text === 'DN')).toBe(true);
    expect(ground.filter((a) => /^\d+$/.test(a.text))[0]!.text).toBe('1');
  });

  it('computes coverage and FAR from gross areas, as calculations only', () => {
    const c = coverageAndFar(twoStorey, LAND)!;
    expect(c.landAreaM2).toBeCloseTo(19 * 22, 6);
    const g0 = areaBreakdown(twoStorey[0]!).grossM2;
    const g1 = areaBreakdown(twoStorey[1]!).grossM2;
    expect(c.footprintM2).toBeCloseTo(g0, 6);
    expect(c.grossFloorAreaM2).toBeCloseTo(g0 + g1, 6);
    expect(c.coveragePercent).toBeCloseTo((g0 / 418) * 100, 6);
    expect(coverageAndFar(twoStorey, [])).toBeNull();
  });

  it('rotates the north arrow by the bearing and measures boundary offsets', () => {
    expect(northArrow(0).tip.y).toBeCloseTo(1.45, 6);
    expect(northArrow(90).tip.x).toBeCloseTo(1.45, 6); // north to the plan's right
    const offsets = boundaryOffsets(groundOutline(single[0]!), LAND);
    expect(offsets).toHaveLength(4);
    const b = floorBounds(single[0]!);
    const t = Math.max(...single[0]!.walls.map((w) => w.thickness)) / 2;
    expect(offsets[0]!.distanceM).toBeCloseTo(b.minY - t - -4, 6);
  });

  it('renders the professional conventions into the PDF without claiming approval', () => {
    const pdf = latin1(
      drawingSheets({
        projectName: 'Demo house',
        projectRef: 'BM-TEST-0002',
        revision: 'P2',
        date: '2026-12-02',
        floors: twoStorey,
        land: LAND,
        regulatoryStatus: 'NOT ESTABLISHED (synthetic)',
        northBearingDeg: 0,
        edgeRoles: ['FRONT', 'SIDE', 'REAR', 'SIDE'],
        envelope: [
          [
            { x: -2, y: -1 },
            { x: 15, y: -1 },
            { x: 15, y: 16 },
            { x: -2, y: 16 },
          ],
        ],
        envelopeStatus: 'REVIEW_REQUIRED',
        siteElements: [
          {
            kind: 'PARKING_BAY',
            polygon: [
              { x: 10, y: -4 },
              { x: 12.5, y: -4 },
              { x: 12.5, y: 1 },
              { x: 10, y: 1 },
            ],
          },
        ],
      }),
    );
    for (const text of [
      'ROAD (confirmed frontage)',
      'PROFESSIONAL REVIEW',
      'Not reviewed',
      'Door schedule (by type)',
      'Window schedule (by type)',
      'D1',
      'W1',
      'UP',
      'PLOT COVERAGE AND FLOOR AREA RATIO (calculation)',
      'Limits: not established by a reviewed rule; no compliance is stated.',
      'GROUND FLOOR PLAN',
      'Buildable envelope: REVIEW_REQUIRED',
      'grid north',
      'Parking bay (design default 2.5 x 5.0 m)',
      'High-level window, wet room',
    ])
      expect(pdf).toContain(pdfText(text));
    expect(pdf).not.toContain(pdfText('North not established'));
    expect(pdf).not.toContain(pdfText('(co...'));
    expect(pdf).not.toMatch(/approved|certified|compliant/i);
  });
});
