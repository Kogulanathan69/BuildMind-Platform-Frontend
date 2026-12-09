import { levelFloors } from './planning-frame';
/**
 * Elevations, sections and roof plan drawn from the building model (SVG for the screen, PDF for sheets).
 * Heights are concept-design defaults (see BUILDING_DEFAULTS); drawings carry that note.
 */
import {
  BUILDING_DEFAULTS,
  FACING_LABEL,
  Facing,
  Shape2D,
  buildingHeightM,
  elevation,
  levelZ,
  roofPlan,
  section,
} from './building-model';
import { formatArea, formatMetres } from './architectural-drawing';
import { PdfPage } from './pdf-writer';
import { PlanFloor } from './plan-geometry';

export const HEIGHT_NOTE = `Heights are concept defaults: plinth ${BUILDING_DEFAULTS.plinthM} m, floor to floor ${BUILDING_DEFAULTS.floorToFloorM} m, parapet ${BUILDING_DEFAULTS.parapetM} m. Not a structural design.`;

const FILL: Partial<Record<Shape2D['kind'], string>> = {
  'wall-ext': 'white',
  glass: 'lightsteelblue',
  parapet: 'white',
  roof: 'gainsboro',
  slab: 'gainsboro',
  cut: 'black',
  'wall-int': 'white',
  stair: 'white',
};

export interface Projection {
  readonly title: string;
  readonly shapes: readonly Shape2D[];
  readonly levels: readonly { name: string; z: number }[];
}

const levelMarks = (floors: readonly PlanFloor[]) => [
  { name: 'Ground level', z: 0 },
  ...[...floors]
    .sort((a, b) => a.level - b.level)
    .map((f) => ({
      name: f.level === 0 ? 'Ground FFL' : `Level ${f.level} FFL`,
      z: levelZ(f.level),
    })),
  { name: 'Parapet top', z: buildingHeightM(floors) },
];

/** Level in millimetres with sign, as printed on datum symbols (e.g. "+3450", "±0"). */
export const levelMm = (z: number): string =>
  Math.abs(z) < 5e-4 ? '±0' : `${z > 0 ? '+' : '−'}${Math.round(Math.abs(z) * 1000)}`;

export function elevations(floors: readonly PlanFloor[]): Projection[] {
  floors = levelFloors(floors);
  return (['front', 'rear', 'left', 'right'] as Facing[]).map((f) => ({
    title: FACING_LABEL[f],
    shapes: elevation(floors, f),
    levels: levelMarks(floors),
  }));
}

export function sections(floors: readonly PlanFloor[]): Projection[] {
  floors = levelFloors(floors);
  const a = section(floors, 'x');
  const b = section(floors, 'y');
  return [
    {
      title: `Section A-A (cut at x = ${formatMetres(a.at)} m, looking along X)`,
      shapes: a.shapes,
      levels: levelMarks(floors),
    },
    {
      title: `Section B-B (cut at y = ${formatMetres(b.at)} m, looking along Y)`,
      shapes: b.shapes,
      levels: levelMarks(floors),
    },
  ];
}

const extent = (p: Projection) => {
  const xs = p.shapes.flatMap((s) => [s.x0, s.x1]);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    maxZ: Math.max(...p.shapes.map((s) => s.z1), 0),
  };
};

/** Standalone SVG (metres; y flipped so z is up). */
export function projectionSvg(p: Projection): string {
  const e = extent(p);
  const pad = 2.5;
  const w = e.maxX - e.minX + pad * 2 + 3;
  const h = e.maxZ + pad * 2;
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${e.minX - pad} ${-(e.maxZ + pad)} ${w} ${h}" width="${w * 40}" height="${h * 40}" role="img" aria-label="${p.title}">`,
    `<rect x="${e.minX - pad}" y="${-(e.maxZ + pad)}" width="${w}" height="${h}" fill="ivory"/>`,
  ];
  for (const s of p.shapes)
    out.push(
      `<rect x="${s.x0}" y="${-s.z1}" width="${s.x1 - s.x0}" height="${s.z1 - s.z0}" fill="${FILL[s.kind] ?? 'white'}" stroke="black" stroke-width="${s.kind === 'cut' ? 0 : 0.02}"/>`,
    );
  out.push(
    `<line x1="${e.minX - 1}" y1="0" x2="${e.maxX + 1}" y2="0" stroke="black" stroke-width="0.05"/>`,
  );
  for (const l of p.levels) {
    out.push(
      `<line x1="${e.maxX + 0.3}" y1="${-l.z}" x2="${e.maxX + 1.2}" y2="${-l.z}" stroke="dimgray" stroke-width="0.02"/>`,
    );
    out.push(
      `<text x="${e.maxX + 1.3}" y="${-l.z + 0.08}" font-size="0.22" font-family="Helvetica, Arial, sans-serif">${l.name}</text>`,
    );
  }
  out.push(
    `<text x="${e.minX}" y="${pad - 0.6}" font-size="0.28" font-family="Helvetica, Arial, sans-serif" font-weight="600">${p.title}</text>`,
  );
  out.push(
    `<text x="${e.minX}" y="${pad - 0.2}" font-size="0.18" font-family="Helvetica, Arial, sans-serif">${HEIGHT_NOTE}</text>`,
  );
  out.push('</svg>');
  return out.join('\n');
}

/** Quartered-circle level datum symbol with name above and level (mm) below the reference line. */
function datum(
  page: PdfPage,
  x: number,
  y: number,
  name: string,
  level: string,
  left = false,
): void {
  const r = 1.6;
  page.gray(0).lineWidth(0.15).ellipse({ x, y }, r, r);
  page.polygon(
    [
      { x, y },
      { x: x + r, y },
      { x: x + r * 0.92, y: y + r * 0.38 },
      { x: x + r * 0.7, y: y + r * 0.7 },
      { x: x + r * 0.38, y: y + r * 0.92 },
      { x, y: y + r },
    ],
    'fill',
  );
  page.polygon(
    [
      { x, y },
      { x: x - r, y },
      { x: x - r * 0.92, y: y - r * 0.38 },
      { x: x - r * 0.7, y: y - r * 0.7 },
      { x: x - r * 0.38, y: y - r * 0.92 },
      { x, y: y - r },
    ],
    'fill',
  );
  const tx = left ? x - r - 1 : x + r + 1;
  const align = left ? 'right' : 'left';
  page.text(tx, y + 0.6, name, 2.2, { align });
  page.text(tx, y - 2.6, level, 2.2, { bold: true, align });
}

/** Window or door drawn with frame, glazing line, mullion/leaf and sill, as on professional elevations. */
function opening(
  page: PdfPage,
  s: Shape2D,
  X: (u: number) => number,
  Z: (z: number) => number,
  k: number,
): void {
  const x0 = X(s.x0);
  const x1 = X(s.x1);
  const z0 = Z(s.z0);
  const z1 = Z(s.z1);
  const inset = Math.max(0.5, 0.06 * k);
  page
    .gray(0, 1)
    .lineWidth(0.25)
    .rect(x0, z0, x1 - x0, z1 - z0, 'both');
  page.lineWidth(0.1).rect(x0 + inset, z0 + inset, x1 - x0 - 2 * inset, z1 - z0 - 2 * inset);
  if (s.kind === 'door') {
    // opening direction: hinge side to the handle side (convention: chevron towards the hinge)
    page
      .dash(0.8, 0.6)
      .line({ x: x1 - inset, y: z0 + inset }, { x: x0 + inset, y: (z0 + z1) / 2 })
      .line({ x: x0 + inset, y: (z0 + z1) / 2 }, { x: x1 - inset, y: z1 - inset })
      .dash();
    return;
  }
  if (s.x1 - s.x0 > 1.0)
    page.line({ x: (x0 + x1) / 2, y: z0 + inset }, { x: (x0 + x1) / 2, y: z1 - inset });
  page.lineWidth(0.35).line({ x: x0 - 0.06 * k, y: z0 }, { x: x1 + 0.06 * k, y: z0 }); // projecting sill
}

/** Paper space reserved left of a projection for the ground datum and the vertical dimension chain. */
export const PROJECTION_LEFT_GUTTER_MM = 24;

/** Draws a projection into a PDF frame at scale k (mm per metre). */
export function drawProjection(
  page: PdfPage,
  p: Projection,
  x: number,
  y: number,
  k: number,
): void {
  const e = extent(p);
  const X = (u: number) => x + PROJECTION_LEFT_GUTTER_MM + (u - e.minX) * k;
  const Z = (z: number) => y + z * k;
  for (const s of p.shapes) {
    if (s.kind === 'glass' || s.kind === 'door') {
      opening(page, s, X, Z, k);
      continue;
    }
    const fill = s.kind === 'cut' ? 0 : s.kind === 'roof' || s.kind === 'slab' ? 0.88 : 1;
    page
      .gray(0, fill)
      .lineWidth(s.kind === 'cut' ? 0 : s.kind === 'wall-ext' || s.kind === 'parapet' ? 0.25 : 0.12)
      .rect(
        X(s.x0),
        Z(s.z0),
        (s.x1 - s.x0) * k,
        (s.z1 - s.z0) * k,
        s.kind === 'cut' ? 'fill' : 'both',
      );
  }
  // ground line with hatch below (earth)
  page
    .gray(0)
    .lineWidth(0.45)
    .line({ x: X(e.minX) - 4, y: Z(0) }, { x: X(e.maxX) + 4, y: Z(0) });
  page.lineWidth(0.1);
  for (let gx = X(e.minX) - 4; gx < X(e.maxX) + 3; gx += 2.2)
    page.line({ x: gx, y: Z(0) - 1.6 }, { x: gx + 1.6, y: Z(0) });
  // level datums at the right, vertical mm chain at the left
  const levels = [...p.levels].sort((a, b) => a.z - b.z);
  // Floor datums on the right; the ground-level datum on the left at the ground line, so labels never collide.
  for (const l of levels) {
    const ly = Z(l.z);
    if (Math.abs(l.z) < 5e-4) {
      datum(page, X(e.minX) - 10, ly, l.name, levelMm(l.z), true);
      continue;
    }
    page
      .gray(0.4)
      .lineWidth(0.1)
      .dash(1.2, 0.8)
      .line({ x: X(e.maxX) + 1, y: ly }, { x: X(e.maxX) + 6, y: ly })
      .dash();
    datum(page, X(e.maxX) + 8, ly, l.name, levelMm(l.z));
  }
  const cx = X(e.minX) - 5;
  page
    .gray(0.35)
    .lineWidth(0.1)
    .line({ x: cx, y: Z(levels[0]!.z) }, { x: cx, y: Z(levels[levels.length - 1]!.z) });
  levels.forEach((l, i) => {
    const p0 = { x: cx, y: Z(l.z) };
    page
      .lineWidth(0.25)
      .line({ x: p0.x - 0.8, y: p0.y - 0.8 }, { x: p0.x + 0.8, y: p0.y + 0.8 })
      .lineWidth(0.1);
    const next = levels[i + 1];
    if (next && next.z - l.z > 0.05)
      page
        .gray(0)
        .text(cx - 1.2, (Z(l.z) + Z(next.z)) / 2, String(Math.round((next.z - l.z) * 1000)), 2.1, {
          align: 'center',
          rotate90: true,
        })
        .gray(0.35);
  });
  page.gray(0).text(X(e.minX), Z(e.maxZ) + 5, p.title, 3.2, { bold: true });
}

export const projectionSize = (p: Projection) => {
  const e = extent(p);
  return { w: e.maxX - e.minX, h: e.maxZ };
};

/** Roof plan SVG (top view). */
export function roofPlanSvg(floors: readonly PlanFloor[]): string {
  floors = levelFloors(floors);
  const areas = roofPlan(floors);
  const rects = areas.flatMap((a) => a.rects);
  const minX = Math.min(...rects.map((r) => r.x0)) - 2;
  const minY = Math.min(...rects.map((r) => r.y0)) - 2;
  const maxX = Math.max(...rects.map((r) => r.x1)) + 2;
  const maxY = Math.max(...rects.map((r) => r.y1)) + 3;
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${-maxY} ${maxX - minX} ${maxY - minY}" width="${(maxX - minX) * 40}" height="${(maxY - minY) * 40}" role="img" aria-label="Roof plan">`,
    `<rect x="${minX}" y="${-maxY}" width="100%" height="100%" fill="ivory"/>`,
  ];
  areas.forEach((a, i) => {
    for (const r of a.rects)
      out.push(
        `<rect x="${r.x0}" y="${-r.y1}" width="${r.x1 - r.x0}" height="${r.y1 - r.y0}" fill="${i === 0 ? 'gainsboro' : 'whitesmoke'}" stroke="black" stroke-width="0.04"/>`,
      );
    const r = a.rects[0]!;
    out.push(
      `<text x="${(r.x0 + r.x1) / 2}" y="${-(r.y0 + r.y1) / 2}" font-size="0.3" text-anchor="middle" font-family="Helvetica, Arial, sans-serif">${a.label} · ${formatArea(a.areaM2)} · top +${formatMetres(a.topZ)}</text>`,
    );
  });
  out.push(
    `<text x="${minX + 0.5}" y="${-maxY + 0.6}" font-size="0.3" font-weight="600" font-family="Helvetica, Arial, sans-serif">Roof plan — flat concrete roof with parapet (concept only; falls, drainage and structure need professional design)</text>`,
  );
  out.push('</svg>');
  return out.join('\n');
}
