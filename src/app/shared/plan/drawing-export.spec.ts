import sample from './fixtures/architectural-engine-sample.json';
import {
  doorSymbols,
  openingSchedules,
  roomLabels,
  wallPieces,
  windowSymbols,
} from './architectural-drawing';
import {
  DXF_LAYERS,
  drawingSheets,
  fitScale,
  floorSvg,
  plansDxf,
  sitePlanSvg,
} from './drawing-export';
import { pdfText } from './pdf-writer';
import { PlanFloor } from './plan-geometry';

const single = sample.single[0]!.floors as unknown as PlanFloor[];
const twoStorey = sample.twoStorey[0]!.floors as unknown as PlanFloor[];
const latin1 = (bytes: Uint8Array): string => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 8192)
    out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return out;
};

const input = (floors: PlanFloor[], land: { x: number; y: number }[] | null = null) => ({
  projectName: 'Demo house',
  projectRef: 'BM-TEST-0001',
  revision: 'P1',
  date: '2026-12-02',
  floors,
  land,
  regulatoryStatus: 'NOT ESTABLISHED (synthetic setbacks only)',
});

describe('drawing exports', () => {
  it('writes a structurally valid PDF whose xref offsets point at every object', () => {
    const pdf = latin1(drawingSheets(input(twoStorey)));
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true);
    const xrefAt = Number(/startxref\n(\d+)/.exec(pdf)![1]);
    expect(pdf.slice(xrefAt, xrefAt + 4)).toBe('xref');
    const offsets = [...pdf.slice(xrefAt).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) =>
      Number(m[1]),
    );
    offsets.forEach((o, i) => expect(pdf.slice(o).startsWith(`${i + 1} 0 obj`)).toBe(true));
    for (const m of pdf.matchAll(/<< \/Length (\d+) >>\nstream\n/g)) {
      const start = m.index! + m[0].length;
      expect(pdf.slice(start + Number(m[1]), start + Number(m[1]) + 10)).toBe('\nendstream');
    }
  });

  it('has one plan sheet per floor plus schedules, with title block and concept status', () => {
    const pdf = latin1(drawingSheets(input(twoStorey)));
    expect(/\/Count (\d+)/.exec(pdf)![1]).toBe('7'); // 2 plans + elevations + sections + roof + 2 schedules
    for (const text of [
      'Ground floor plan',
      'First floor plan',
      'NOT FOR CONSTRUCTION',
      'BM-TEST-0001',
      'Door schedule',
      'Window schedule',
      'Area schedule',
      'NOT ESTABLISHED',
    ])
      expect(pdf).toContain(pdfText(text));
    expect(pdf).not.toMatch(/approved|certified/i);
  });

  it('adds a site plan sheet when the confirmed parcel is known', () => {
    const land = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 30 },
      { x: 0, y: 30 },
    ];
    const pdf = latin1(drawingSheets(input(single, land)));
    expect(/\/Count (\d+)/.exec(pdf)![1]).toBe('6'); // site + plan + elevations + sections + roof + schedules
    expect(pdf).toContain(pdfText('Site plan'));
    expect(pdf).toContain(pdfText('20.00 m'));
    expect(pdf).toContain(pdfText('north direction are not established'));
  });

  it('prints a scale only when it is physically exact', () => {
    expect(fitScale(16, 15, { w: 290, h: 257 })).toBe(100);
    expect(fitScale(40, 30, { w: 290, h: 257 })).toBe(200);
    const pdf = latin1(drawingSheets(input(single)));
    expect(pdf).toContain(pdfText('1:100 at A3'));
  });

  it('encodes m² and × for WinAnsi and never drops unknown characters silently', () => {
    expect(pdfText('18.6 m²')).toBe('18.6 m\\262');
    expect(pdfText('4.20 × 4.80')).toBe('4.20 \\327 4.80');
    expect(pdfText('(a)\\')).toBe('\\(a\\)\\\\');
    expect(pdfText('அ')).toBe('?');
  });

  it('numbers doors and windows and uses declared default heights', () => {
    const { doors, windows } = openingSchedules(single[0]!, '0');
    expect(doors.length).toBe(single[0]!.openings.filter((o) => o.type === 'door').length);
    expect(windows.length).toBe(single[0]!.openings.filter((o) => o.type === 'window').length);
    expect(doors.filter((d) => d.kind === 'Entrance')).toHaveLength(1);
    expect(doors[0]!.mark).toBe('D0-01');
    expect(new Set(windows.map((w) => w.mark)).size).toBe(windows.length);
    const bath = windows.find((w) => w.room.startsWith('Bathroom'));
    expect(bath?.sillM).toBe(1.5);
  });

  it('writes a DXF in metres with architectural layers and the same entities as the drawing', () => {
    const dxf = plansDxf(single);
    const lines = dxf.split('\n');
    expect(lines.slice(0, 4)).toEqual(['0', 'SECTION', '2', 'HEADER']);
    expect(dxf).toContain('$INSUNITS\n70\n6'); // metres
    for (const layer of Object.values(DXF_LAYERS)) expect(dxf).toContain(`LAYER\n2\n${layer}`);
    const count = (name: string) =>
      lines.filter((l, i) => l === name && lines[i - 1] === '0').length;
    expect(count('ARC')).toBe(doorSymbols(single[0]!).length);
    expect(count('POLYLINE')).toBe(count('SEQEND'));
    const wallPolys = dxf
      .split('POLYLINE\n8\n')
      .filter(
        (s) => s.startsWith(DXF_LAYERS.wallExterior) || s.startsWith(DXF_LAYERS.wallInterior),
      );
    expect(wallPolys.length).toBe(wallPieces(single[0]!).length);
    expect(dxf.trimEnd().endsWith('EOF')).toBe(true);
    expect([...dxf].every((c) => c === '\n' || (c >= ' ' && c <= '~'))).toBe(true); // pure ASCII
  });

  it('writes every line of a room label as its own stacked TEXT entity', () => {
    const dxf = plansDxf(single);
    const texts = dxf
      .split('\n0\nTEXT\n')
      .slice(1)
      .map((chunk) => {
        const rows = chunk.split('\n');
        const at = (code: string): string => rows[rows.indexOf(code) + 1] ?? '';
        return { layer: at('8'), x: Number(at('10')), y: Number(at('20')), value: at('1') };
      })
      .filter((t) => t.layer === DXF_LAYERS.label);
    const ascii = (v: string): string =>
      v.replace(/[^\x20-\x7e]/g, (c) => (c === '²' ? '2' : c === '×' ? 'x' : '?'));
    const labelled = roomLabels(single[0]!).filter((l) => l.lines.length > 1);
    expect(labelled.length).toBeGreaterThan(0);
    for (const label of labelled) {
      const mine = label.lines.map((line) => texts.filter((t) => t.value === ascii(line)));
      // every line has its own entity, none merged into another
      for (const found of mine) expect(found.length).toBeGreaterThan(0);
      const first = mine.map((found) => found[0]!);
      const sameColumn = first.every((t) => Math.abs(t.x - first[0]!.x) < 1e-9);
      const stackedDown = first.every((t, i) => i === 0 || t.y < first[i - 1]!.y);
      if (mine.every((found) => found.length === 1)) {
        expect(sameColumn).toBe(true);
        expect(stackedDown).toBe(true);
      }
    }
    // no entity carries a whole multi-line label joined by spaces
    const joined = labelled.map((l) => ascii(l.lines.join('  ')));
    expect(texts.some((t) => joined.includes(t.value))).toBe(false);
  });

  it('places upper floors side by side in one DXF', () => {
    const dxf = plansDxf(twoStorey);
    expect(dxf).toContain('Ground floor - concept');
    expect(dxf).toContain('First floor - concept');
  });

  it('exports a standalone SVG with the same walls, doors and windows', () => {
    const svg = floorSvg(single[0]!, 'Ground floor plan');
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    const walls = wallPieces(single[0]!).length;
    const polygons = doc.querySelectorAll('polygon').length;
    expect(polygons).toBe(walls + single[0]!.rooms.length);
    expect(doc.querySelectorAll('path').length).toBe(doorSymbols(single[0]!).length);
    expect(svg).toContain('NOT FOR CONSTRUCTION');
    expect(windowSymbols(single[0]!).length).toBeGreaterThan(0);
    expect(svg).not.toMatch(/var\(--/); // standalone: no theme variables
  });
});

describe('site context drawing', () => {
  const land = [
    { x: 0, y: 0 },
    { x: 14, y: 0 },
    { x: 14, y: 16 },
    { x: 0, y: 16 },
  ];
  const ground = {
    id: 'g',
    level: 0,
    rooms: [
      {
        id: 'r',
        name: 'Living',
        type: 'living',
        wallIds: ['w'],
        polygon: [
          { x: 3, y: 4 },
          { x: 9, y: 4 },
          { x: 9, y: 10 },
          { x: 3, y: 10 },
        ],
      },
    ],
    walls: [{ id: 'w', start: { x: 3, y: 4 }, end: { x: 9, y: 4 }, thickness: 0.2 }],
    openings: [{ id: 'd', type: 'door', wallId: 'w', offset: 2, width: 1 }],
  };

  it('shows road, entrance, survey notes, scale and legend, and no north arrow until north is known', () => {
    const svg = sitePlanSvg(ground, land, ['FRONT', 'SIDE', 'REAR', 'SIDE'], {
      edgeNotes: [[], ['Lane (survey): 10 ft'], [], []],
    });
    for (const text of [
      'ROAD (confirmed frontage)',
      'Lane (survey): 10 ft',
      'ENTRANCE',
      '5 m',
      'Legend',
      'North not established',
      'Building 6.20 m × 6.20 m',
    ])
      expect(svg).toContain(text);
    expect(svg).not.toContain('data-north');
  });

  it('draws the confirmed north', () => {
    expect(sitePlanSvg(ground, land, null, { northBearingDeg: 90 })).toContain('data-north="90"');
  });

  it('keeps a surveyed lane or path as such on a confirmed frontage, with setbacks and clearances', () => {
    const svg = sitePlanSvg(ground, land, ['FRONT', 'SIDE', 'REAR', 'SIDE'], {
      edgeKinds: [['PATH'], [], [], []],
      setbacks: [{ edgeIndex: 0, distanceM: 3, synthetic: true }],
    });
    expect(svg).toContain('PATH (survey) · confirmed frontage');
    expect(svg).not.toContain('ROAD (confirmed frontage)');
    expect(svg).toContain('Setback 3.00 m (synthetic rule)');
    expect(svg).toContain('stroke-dasharray="0.15 0.12"');
  });

  it('draws the room names inside the parcel in the combined view, and compass letters when north is known', () => {
    const svg = sitePlanSvg(ground, land, null, { view: 'combined', northBearingDeg: 0 });
    expect(svg).toContain('Living');
    expect(svg).not.toContain('Building 6.20');
    for (const letter of ['>N<', '>E<', '>S<', '>W<']) expect(svg).toContain(letter);
  });

  it('writes the site into the DXF on its own layers, and no north arrow unless north is known', () => {
    const dxf = plansDxf([ground], { land, roles: ['FRONT', 'SIDE', 'REAR', 'SIDE'] });
    for (const layer of ['A-SITE-BNDY', 'A-SITE-FRNT', 'A-SITE-BLDG', 'A-SITE-ENTR'])
      expect(dxf).toContain(layer);
    expect(dxf).toContain('NORTH NOT ESTABLISHED');
    expect(plansDxf([ground], { land, northBearingDeg: 90 })).not.toContain(
      'NORTH NOT ESTABLISHED',
    );
    expect(plansDxf([ground])).not.toContain('SITE PLAN');
  });
});
