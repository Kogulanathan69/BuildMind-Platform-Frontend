/**
 * Exports of the canonical plan geometry: standalone SVG, DXF (R12, metres) and A3 PDF drawing sheets.
 *
 * Every export is built from the same server geometry and the same drawing model as the on-screen plan
 * (architectural-drawing.ts), so the browser, PDF and CAD outputs show the same walls, openings and rooms.
 * Outputs are preliminary concept drawings: they state that they need professional review, carry no
 * approval stamp or signature, and show a printed scale only where it is physically exact.
 */
import {
  CIRCULATION_TYPES,
  areaBreakdown,
  dimensionLines,
  doorSymbols,
  formatArea,
  formatMetres,
  furnitureLayout,
  furnitureMarks,
  openingSchedules,
  qualitySummary,
  roomLabels,
  stairSymbols,
  wallPieces,
  windowSymbols,
} from './architectural-drawing';
import { PdfDocument, PdfPage, Pt, textWidthMm } from './pdf-writer';
import {
  HEIGHT_NOTE,
  Projection,
  drawProjection,
  elevations,
  projectionSize,
  sections,
} from './building-drawings';
import { roofPlan } from './building-model';
import { PlanFloor, Point, floorBounds, roomBounds } from './plan-geometry';

export const CONCEPT_STATUS = 'PRELIMINARY CONCEPT — NOT FOR CONSTRUCTION';
export const REVIEW_NOTE =
  'Generated concept. Requires review by a qualified architect/engineer. No regulatory compliance is established.';

export const levelName = (level: number): string =>
  level === 0
    ? 'Ground floor'
    : level === 1
      ? 'First floor'
      : level === 2
        ? 'Second floor'
        : `Floor ${level + 1}`;

const pts = (points: string): Point[] =>
  points.split(' ').map((p) => {
    const [x, y] = p.split(',').map(Number);
    return { x: x!, y: y! };
  });
const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ------------------------------------------------------------------ SVG
/** Standalone SVG of one floor (named colours so it renders anywhere, units = metres). */
export function floorSvg(floor: PlanFloor, title: string): string {
  const b = floorBounds(floor);
  const m = 2.8;
  const vb = `${b.minX - m} ${-(b.maxY + m)} ${b.maxX - b.minX + 2 * m} ${b.maxY - b.minY + 2 * m}`;
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${(b.maxX - b.minX + 2 * m) * 50}" height="${(b.maxY - b.minY + 2 * m) * 50}">`,
    `<title>${esc(title)}</title>`,
    `<rect x="${b.minX - m}" y="${-(b.maxY + m)}" width="100%" height="100%" fill="ivory"/>`,
    '<g transform="scale(1,-1)">',
  ];
  for (const r of floor.rooms)
    out.push(
      `<polygon points="${r.polygon.map((p) => `${p.x},${p.y}`).join(' ')}" fill="${CIRCULATION_TYPES.has(r.type) ? 'whitesmoke' : 'white'}"/>`,
    );
  const furn = furnitureLayout(floor);
  const rooms = new Map(floor.rooms.map((r) => [r.id, r]));
  out.push('<g fill="none" stroke="gray" stroke-width="0.025">');
  for (const mk of furn.items.flatMap((i) => furnitureMarks(i, rooms.get(i.roomId)!))) {
    if (mk.kind === 'rect')
      out.push(
        `<rect x="${mk.r.x0}" y="${mk.r.y0}" width="${mk.r.x1 - mk.r.x0}" height="${mk.r.y1 - mk.r.y0}"/>`,
      );
    else if (mk.kind === 'line')
      out.push(`<line x1="${mk.from.x}" y1="${mk.from.y}" x2="${mk.to.x}" y2="${mk.to.y}"/>`);
    else out.push(`<ellipse cx="${mk.c.x}" cy="${mk.c.y}" rx="${mk.rx}" ry="${mk.ry}"/>`);
  }
  out.push('</g><g stroke="dimgray" stroke-width="0.025">');
  for (const s of stairSymbols(floor))
    for (const t of s.treads)
      out.push(`<line x1="${t.from.x}" y1="${t.from.y}" x2="${t.to.x}" y2="${t.to.y}"/>`);
  out.push('</g>');
  for (const w of wallPieces(floor))
    out.push(`<polygon points="${w.points}" fill="${w.exterior ? 'black' : 'dimgray'}"/>`);
  out.push('<g fill="none" stroke="black">');
  for (const d of doorSymbols(floor)) {
    out.push(
      `<line x1="${d.hinge.x}" y1="${d.hinge.y}" x2="${d.leafEnd.x}" y2="${d.leafEnd.y}" stroke-width="0.04"/>`,
    );
    out.push(
      `<path d="M ${d.leafEnd.x} ${d.leafEnd.y} A ${d.radius} ${d.radius} 0 0 ${d.sweep} ${d.arcEnd.x} ${d.arcEnd.y}" stroke-width="0.02" stroke-dasharray="0.08 0.05"/>`,
    );
  }
  for (const w of windowSymbols(floor))
    for (const l of w.lines)
      out.push(
        `<line x1="${l.from.x}" y1="${l.from.y}" x2="${l.to.x}" y2="${l.to.y}" stroke-width="0.02"/>`,
      );
  out.push('</g><g stroke="dimgray" stroke-width="0.018">');
  const dims = dimensionLines(floor);
  for (const d of dims) {
    out.push(`<line x1="${d.from.x}" y1="${d.from.y}" x2="${d.to.x}" y2="${d.to.y}"/>`);
    for (const e of d.extensions)
      out.push(`<line x1="${e.from.x}" y1="${e.from.y}" x2="${e.to.x}" y2="${e.to.y}"/>`);
  }
  out.push(
    '</g></g><g font-family="Helvetica, Arial, sans-serif" fill="black" text-anchor="middle">',
  );
  for (const l of roomLabels(floor))
    l.lines.forEach((line, i) =>
      out.push(
        `<text x="${l.at.x}" y="${-l.at.y + (i - (l.lines.length - 1) / 2) * l.size * 1.25}" font-size="${l.size}" dominant-baseline="middle"${i === 0 ? ' font-weight="600"' : ''}>${esc(line)}</text>`,
      ),
    );
  for (const d of dims)
    out.push(
      `<text x="${d.textAt.x}" y="${-d.textAt.y}" font-size="0.24" dominant-baseline="middle"${d.vertical ? ` transform="rotate(-90 ${d.textAt.x} ${-d.textAt.y})"` : ''}>${d.text}</text>`,
    );
  out.push(
    `<text x="${b.minX}" y="${-(b.minY - m + 0.4)}" font-size="0.22" text-anchor="start">${esc(title)} · metres, to wall centres · ${esc(CONCEPT_STATUS)}</text>`,
  );
  out.push('</g></svg>');
  return out.join('\n');
}

// ------------------------------------------------------------------ DXF (AutoCAD R12, ASCII)
export const DXF_LAYERS = {
  wallExterior: 'A-WALL-EXTR',
  wallInterior: 'A-WALL-INTR',
  door: 'A-DOOR',
  window: 'A-GLAZ',
  furniture: 'A-FURN',
  stair: 'A-FLOR-STRS',
  dimension: 'A-ANNO-DIMS',
  label: 'A-ANNO-TEXT',
  room: 'A-AREA',
} as const;

/** One DXF with every floor on the same layers, upper floors offset along X so they sit side by side. */
export function plansDxf(floors: readonly PlanFloor[]): string {
  const e: string[] = [];
  const g = (code: number, value: string | number) =>
    e.push(String(code), typeof value === 'number' ? fmt(value) : value);
  const fmt = (v: number) => (Math.round(v * 10000) / 10000).toString();
  const line = (layer: string, a: Point, b: Point) => {
    g(0, 'LINE');
    g(8, layer);
    g(10, a.x);
    g(20, a.y);
    g(30, 0);
    g(11, b.x);
    g(21, b.y);
    g(31, 0);
  };
  const poly = (layer: string, points: readonly Point[]) => {
    g(0, 'POLYLINE');
    g(8, layer);
    g(66, 1);
    g(70, 1);
    for (const p of points) {
      g(0, 'VERTEX');
      g(8, layer);
      g(10, p.x);
      g(20, p.y);
      g(30, 0);
    }
    g(0, 'SEQEND');
    g(8, layer);
  };
  const text = (layer: string, at: Point, h: number, value: string, rotation = 0) => {
    g(0, 'TEXT');
    g(8, layer);
    g(10, at.x);
    g(20, at.y);
    g(30, 0);
    g(40, h);
    g(
      1,
      value.replace(/[^\x20-\x7e]/g, (c) => (c === '²' ? '2' : c === '×' ? 'x' : '?')),
    );
    if (rotation) g(50, rotation);
    g(72, 1);
    g(11, at.x);
    g(21, at.y);
    g(31, 0);
  };
  let offset = 0;
  for (const floor of [...floors].sort((a, b) => a.level - b.level)) {
    const b = floorBounds(floor);
    const dx = offset - b.minX;
    const t = (p: Point): Point => ({ x: p.x + dx, y: p.y });
    for (const r of floor.rooms) poly(DXF_LAYERS.room, r.polygon.slice(0, -1).map(t));
    for (const w of wallPieces(floor))
      poly(w.exterior ? DXF_LAYERS.wallExterior : DXF_LAYERS.wallInterior, pts(w.points).map(t));
    for (const d of doorSymbols(floor)) {
      line(DXF_LAYERS.door, t(d.hinge), t(d.leafEnd));
      const a1 = (Math.atan2(d.leafEnd.y - d.hinge.y, d.leafEnd.x - d.hinge.x) * 180) / Math.PI;
      const a2 = (Math.atan2(d.arcEnd.y - d.hinge.y, d.arcEnd.x - d.hinge.x) * 180) / Math.PI;
      // DXF arcs run counter-clockwise from start to end angle
      const [start, end] = d.sweep === 1 ? [a1, a2] : [a2, a1];
      const c = t(d.hinge);
      g(0, 'ARC');
      g(8, DXF_LAYERS.door);
      g(10, c.x);
      g(20, c.y);
      g(30, 0);
      g(40, d.radius);
      g(50, (start + 360) % 360);
      g(51, (end + 360) % 360);
    }
    for (const w of windowSymbols(floor))
      for (const l of w.lines) line(DXF_LAYERS.window, t(l.from), t(l.to));
    const rooms = new Map(floor.rooms.map((r) => [r.id, r]));
    for (const mk of furnitureLayout(floor).items.flatMap((i) =>
      furnitureMarks(i, rooms.get(i.roomId)!),
    )) {
      if (mk.kind === 'rect')
        poly(DXF_LAYERS.furniture, [
          t({ x: mk.r.x0, y: mk.r.y0 }),
          t({ x: mk.r.x1, y: mk.r.y0 }),
          t({ x: mk.r.x1, y: mk.r.y1 }),
          t({ x: mk.r.x0, y: mk.r.y1 }),
        ]);
      else if (mk.kind === 'line') line(DXF_LAYERS.furniture, t(mk.from), t(mk.to));
      else {
        const c = t(mk.c);
        g(0, 'CIRCLE');
        g(8, DXF_LAYERS.furniture);
        g(10, c.x);
        g(20, c.y);
        g(30, 0);
        g(40, Math.min(mk.rx, mk.ry));
      }
    }
    for (const s of stairSymbols(floor)) {
      for (const tr of s.treads) line(DXF_LAYERS.stair, t(tr.from), t(tr.to));
      line(DXF_LAYERS.stair, t(s.arrowFrom), t(s.arrowTo));
    }
    for (const d of dimensionLines(floor)) {
      line(DXF_LAYERS.dimension, t(d.from), t(d.to));
      for (const x of d.extensions) line(DXF_LAYERS.dimension, t(x.from), t(x.to));
      text(DXF_LAYERS.dimension, t(d.textAt), 0.22, d.text, d.vertical ? 90 : 0);
    }
    for (const l of roomLabels(floor)) text(DXF_LAYERS.label, t(l.at), 0.25, l.lines.join('  '));
    text(
      DXF_LAYERS.label,
      t({ x: b.minX, y: b.minY - 3.2 }),
      0.35,
      `${levelName(floor.level)} - concept, not for construction`,
    );
    offset += b.maxX - b.minX + 8;
  }
  const head: string[] = [];
  const h = (code: number, value: string | number) => head.push(String(code), String(value));
  h(0, 'SECTION');
  h(2, 'HEADER');
  h(9, '$ACADVER');
  h(1, 'AC1009');
  h(9, '$INSUNITS');
  h(70, 6);
  h(0, 'ENDSEC');
  h(0, 'SECTION');
  h(2, 'TABLES');
  h(0, 'TABLE');
  h(2, 'LAYER');
  h(70, Object.keys(DXF_LAYERS).length);
  const colours: Record<string, number> = {
    wallExterior: 7,
    wallInterior: 8,
    door: 1,
    window: 5,
    furniture: 9,
    stair: 3,
    dimension: 2,
    label: 7,
    room: 252,
  };
  for (const [key, name] of Object.entries(DXF_LAYERS)) {
    h(0, 'LAYER');
    h(2, name);
    h(70, 0);
    h(62, colours[key] ?? 7);
    h(6, 'CONTINUOUS');
  }
  h(0, 'ENDTAB');
  h(0, 'ENDSEC');
  h(0, 'SECTION');
  h(2, 'ENTITIES');
  return [...head, ...e, '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
}

// ------------------------------------------------------------------ PDF drawing sheets
export interface SheetInput {
  readonly projectName: string;
  readonly projectRef: string;
  readonly revision: string;
  readonly date: string; // ISO date
  readonly floors: readonly PlanFloor[];
  readonly land?: readonly Point[] | null; // confirmed parcel exterior in the plan frame, if known
  readonly regulatoryStatus: string;
}

const SHEET_W = 420;
const SHEET_H = 297;
const FRAME = 10;
const BLOCK_W = 92;
const SCALES = [50, 100, 200, 250, 500, 1000];

interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

function frameAndTitleBlock(
  page: PdfPage,
  input: SheetInput,
  title: string,
  number: string,
  scale: string,
): void {
  page
    .gray(0)
    .lineWidth(0.5)
    .rect(FRAME, FRAME, SHEET_W - 2 * FRAME, SHEET_H - 2 * FRAME);
  const x = SHEET_W - FRAME - BLOCK_W;
  page.lineWidth(0.35).line({ x, y: FRAME }, { x, y: SHEET_H - FRAME });
  let y = SHEET_H - FRAME - 12;
  page.text(x + 5, y, 'BuildMind', 6, { bold: true });
  y -= 6;
  page.text(x + 5, y, 'AI-assisted residential concept planning', 2.6);
  const rows: [string, string][] = [
    ['Project', input.projectName],
    ['Project ref.', input.projectRef],
    ['Drawing', title],
    ['Drawing no.', number],
    ['Revision', input.revision],
    ['Date', input.date],
    ['Scale', scale],
    ['Units', 'metres, dimensions to wall centres'],
  ];
  y -= 10;
  for (const [label, value] of rows) {
    page.lineWidth(0.15).line({ x, y: y + 5.5 }, { x: SHEET_W - FRAME, y: y + 5.5 });
    page.text(x + 3, y + 1.4, label.toUpperCase(), 2.2);
    page.text(x + 3, y - 2.6, clip(value, 2.9, BLOCK_W - 6), 2.9, { bold: true });
    y -= 11;
  }
  page.lineWidth(0.15).line({ x, y: y + 5.5 }, { x: SHEET_W - FRAME, y: y + 5.5 });
  page.text(x + 3, y - 1, 'STATUS', 2.2);
  page.text(x + 3, y - 6, 'PRELIMINARY CONCEPT', 3.4, { bold: true });
  page.text(x + 3, y - 11, 'NOT FOR CONSTRUCTION', 3.4, { bold: true });
  wrap(REVIEW_NOTE, 2.4, BLOCK_W - 6).forEach((l, i) => page.text(x + 3, y - 18 - i * 3.4, l, 2.4));
  wrap(`Regulatory evidence: ${input.regulatoryStatus}`, 2.4, BLOCK_W - 6).forEach((l, i) =>
    page.text(x + 3, FRAME + 16 - i * 3.4, l, 2.4),
  );
  page.text(x + 3, FRAME + 4, 'No approval stamp, signature or certification is implied.', 2.1);
}

const drawingArea = (): Area => ({
  x: FRAME + 6,
  y: FRAME + 6,
  w: SHEET_W - 2 * FRAME - BLOCK_W - 12,
  h: SHEET_H - 2 * FRAME - 20,
});

function wrap(text: string, size: number, maxMm: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (textWidthMm(next, size) > maxMm && cur) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}
const clip = (text: string, size: number, maxMm: number): string => {
  let t = text;
  while (t.length > 3 && textWidthMm(t, size) > maxMm) t = t.slice(0, -2);
  return t === text ? t : `${t}…`.replace('…', '...');
};

/** Largest standard scale at which the extents fit the area, so the printed scale is physically exact. */
export function fitScale(widthM: number, heightM: number, area: { w: number; h: number }): number {
  return SCALES.find((s) => (widthM * 1000) / s <= area.w && (heightM * 1000) / s <= area.h) ?? 0;
}

function drawFloor(page: PdfPage, floor: PlanFloor, area: Area): number {
  const b = floorBounds(floor);
  const m = 2.8;
  const scale = fitScale(b.maxX - b.minX + 2 * m, b.maxY - b.minY + 2 * m, area);
  const k = scale
    ? 1000 / scale
    : Math.min(area.w / (b.maxX - b.minX + 2 * m), area.h / (b.maxY - b.minY + 2 * m));
  const ox = area.x + (area.w - (b.maxX - b.minX) * k) / 2;
  const oy = area.y + (area.h - (b.maxY - b.minY) * k) / 2;
  const T = (p: Point): Pt => ({ x: ox + (p.x - b.minX) * k, y: oy + (p.y - b.minY) * k });
  // furniture and stairs under the walls
  const rooms = new Map(floor.rooms.map((r) => [r.id, r]));
  page.gray(0.55).lineWidth(0.12).dash();
  for (const mk of furnitureLayout(floor).items.flatMap((i) =>
    furnitureMarks(i, rooms.get(i.roomId)!),
  )) {
    if (mk.kind === 'rect')
      page.polygon([
        T({ x: mk.r.x0, y: mk.r.y0 }),
        T({ x: mk.r.x1, y: mk.r.y0 }),
        T({ x: mk.r.x1, y: mk.r.y1 }),
        T({ x: mk.r.x0, y: mk.r.y1 }),
      ]);
    else if (mk.kind === 'line') page.line(T(mk.from), T(mk.to));
    else page.ellipse(T(mk.c), mk.rx * k, mk.ry * k);
  }
  page.gray(0.35).lineWidth(0.12);
  for (const s of stairSymbols(floor)) {
    for (const t of s.treads) page.line(T(t.from), T(t.to));
    page.lineWidth(0.2).line(T(s.arrowFrom), T(s.arrowTo));
  }
  for (const w of wallPieces(floor))
    page.gray(w.exterior ? 0 : 0.3).polygon(pts(w.points).map(T), 'fill');
  page.gray(0).lineWidth(0.2);
  for (const d of doorSymbols(floor)) {
    page.dash().line(T(d.hinge), T(d.leafEnd));
    page
      .lineWidth(0.12)
      .dash(0.6, 0.4)
      .quarterArc(T(d.hinge), T(d.leafEnd), T(d.arcEnd))
      .dash()
      .lineWidth(0.2);
  }
  page.lineWidth(0.12);
  for (const w of windowSymbols(floor)) for (const l of w.lines) page.line(T(l.from), T(l.to));
  page.gray(0.35).lineWidth(0.1);
  for (const d of dimensionLines(floor)) {
    page.line(T(d.from), T(d.to));
    for (const x of d.extensions) page.line(T(x.from), T(x.to));
    for (const end of [d.from, d.to]) {
      const p = T(end);
      page
        .lineWidth(0.25)
        .line({ x: p.x - 0.9, y: p.y - 0.9 }, { x: p.x + 0.9, y: p.y + 0.9 })
        .lineWidth(0.1);
    }
    const at = T(d.textAt);
    page
      .gray(0)
      .text(at.x, at.y - 0.9, d.text, 2.4, { align: 'center', rotate90: d.vertical })
      .gray(0.35);
  }
  page.gray(0);
  for (const l of roomLabels(floor)) {
    const size = Math.max(2.2, Math.min(3.4, l.size * k * 0.9));
    const at = T(l.at);
    l.lines.forEach((line, i) =>
      page.text(
        at.x,
        at.y + ((l.lines.length - 1) / 2 - i) * size * 1.3 - size * 0.35,
        line,
        size,
        {
          align: 'center',
          bold: i === 0,
        },
      ),
    );
  }
  // graphic scale bar (always true to the drawing)
  const barM = [1, 2, 5, 10].find((v) => v * k >= 18) ?? 10;
  const bx = area.x;
  const by = area.y + 2;
  page.gray(0).lineWidth(0.2);
  page.rect(bx, by, barM * k, 1.6);
  page.rect(bx, by, (barM * k) / 2, 1.6, 'fill');
  page
    .text(bx, by + 2.6, '0', 2.2)
    .text(bx + barM * k, by + 2.6, `${barM} m`, 2.2, { align: 'center' });
  return scale;
}

function table(
  page: PdfPage,
  x: number,
  y: number,
  title: string,
  head: string[],
  rows: string[][],
  widths: number[],
): number {
  page.gray(0).text(x, y, title, 3.6, { bold: true });
  y -= 6;
  const total = widths.reduce((a, b) => a + b, 0);
  const row = (cells: string[], bold = false) => {
    let cx = x;
    cells.forEach((c, i) => {
      const right = i > 0 && /^[\d.,\s×m²%-]+$/.test(c);
      page.text(right ? cx + widths[i]! - 1 : cx + 1, y, clip(c, 2.6, widths[i]! - 2), 2.6, {
        bold,
        align: right ? 'right' : 'left',
      });
      cx += widths[i]!;
    });
    page
      .lineWidth(0.1)
      .gray(0.6)
      .line({ x, y: y - 1.6 }, { x: x + total, y: y - 1.6 })
      .gray(0);
    y -= 5;
  };
  row(head, true);
  rows.forEach((r) => row(r));
  return y - 4;
}

/** A3 landscape concept sheets: site plan (when the parcel is known), one plan per floor, schedules. */
export function drawingSheets(input: SheetInput): Uint8Array {
  const doc = new PdfDocument(`${input.projectName} — concept drawings`);
  const floors = [...input.floors].sort((a, b) => a.level - b.level);
  let sheet = 0;
  const no = (prefix: string) => `${prefix}-${String(++sheet).padStart(2, '0')}`;

  if (input.land && input.land.length >= 3 && floors[0]) {
    const page = doc.addPage(SHEET_W, SHEET_H);
    const area = drawingArea();
    const land = input.land;
    const xs = land.map((p) => p.x);
    const ys = land.map((p) => p.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const w = Math.max(...xs) - minX + 8;
    const h = Math.max(...ys) - minY + 8;
    const scale = fitScale(w, h, area);
    const k = scale ? 1000 / scale : Math.min(area.w / w, area.h / h);
    const ox = area.x + (area.w - (w - 8) * k) / 2;
    const oy = area.y + (area.h - (h - 8) * k) / 2;
    const T = (p: Point): Pt => ({ x: ox + (p.x - minX) * k, y: oy + (p.y - minY) * k });
    page.gray(0).lineWidth(0.35).dash(3, 1.2).polygon(land.map(T)).dash();
    land.forEach((p, i) => {
      const q = land[(i + 1) % land.length]!;
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      if (len < 0.01) return;
      const mid = T({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
      page.text(mid.x, mid.y + 1.2, `${formatMetres(len)} m`, 2.6, { align: 'center' });
    });
    for (const w of wallPieces(floors[0]).filter((x) => x.exterior))
      page.gray(0).polygon(pts(w.points).map(T), 'fill');
    page.gray(0.85);
    for (const r of floors[0].rooms) page.polygon(r.polygon.map(T), 'fill');
    for (const w of wallPieces(floors[0]).filter((x) => x.exterior))
      page.gray(0).polygon(pts(w.points).map(T), 'fill');
    const gfp = areaBreakdown(floors[0]).grossM2;
    const fb = roomBounds({
      id: '',
      name: '',
      type: '',
      wallIds: [],
      polygon: floors[0].rooms.flatMap((r) => r.polygon),
    });
    const c = T({ x: (fb.minX + fb.maxX) / 2, y: (fb.minY + fb.maxY) / 2 });
    page.gray(0).text(c.x, c.y, `Building footprint ${formatArea(gfp)}`, 2.8, {
      align: 'center',
      bold: true,
    });
    const notes = [
      'Parcel boundary (dashed) as confirmed by the customer. Building footprint to the outer wall face.',
      'Road edge and north direction are not established for this parcel, so no access side or north arrow is shown.',
      'Setback lines are not shown: no reviewed regulatory setbacks apply to this project.',
    ];
    notes.forEach((t, i) => page.text(area.x, area.y + area.h + 8 - i * 4, t, 2.6));
    frameAndTitleBlock(
      page,
      input,
      'Site plan',
      no('A0'),
      scale ? `1:${scale} at A3` : 'Not to scale — use the dimensions',
    );
  }

  for (const floor of floors) {
    const page = doc.addPage(SHEET_W, SHEET_H);
    const area = drawingArea();
    const scale = drawFloor(page, floor, area);
    page.text(area.x, area.y + area.h + 8, `${levelName(floor.level)} plan`, 5, { bold: true });
    frameAndTitleBlock(
      page,
      input,
      `${levelName(floor.level)} plan`,
      no('A1'),
      scale ? `1:${scale} at A3` : 'Not to scale — use the dimensions',
    );
  }

  // elevations (2 x 2) and sections (1 x 2) at one exact scale per sheet
  const gridSheet = (
    title: string,
    prefix: string,
    views: Projection[],
    cols: number,
    rows: number,
  ) => {
    const page = doc.addPage(SHEET_W, SHEET_H);
    const area = drawingArea();
    const cellW = area.w / cols - 30; // room for level labels
    const cellH = area.h / rows - 14;
    const widest = Math.max(...views.map((v) => projectionSize(v).w));
    const tallest = Math.max(...views.map((v) => projectionSize(v).h));
    const scale = fitScale(widest, tallest, { w: cellW, h: cellH });
    const k = scale ? 1000 / scale : Math.min(cellW / widest, cellH / tallest);
    views.forEach((v, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      drawProjection(
        page,
        v,
        area.x + col * (area.w / cols),
        area.y + (rows - 1 - row) * (area.h / rows) + 6,
        k,
      );
    });
    page.text(area.x, area.y + area.h + 8, title, 5, { bold: true });
    page.text(area.x, area.y - 2, HEIGHT_NOTE, 2.4);
    frameAndTitleBlock(
      page,
      input,
      title,
      no(prefix),
      scale ? `1:${scale} at A3` : 'Not to scale — use the levels',
    );
  };
  if (floors.length) {
    gridSheet('Elevations', 'A2', elevations(floors), 2, 2);
    gridSheet('Sections', 'A3', sections(floors), 2, 1);
    // roof plan
    const page = doc.addPage(SHEET_W, SHEET_H);
    const area = drawingArea();
    const roofs = roofPlan(floors);
    const rects = roofs.flatMap((r) => r.rects);
    const minX = Math.min(...rects.map((r) => r.x0));
    const minY = Math.min(...rects.map((r) => r.y0));
    const w = Math.max(...rects.map((r) => r.x1)) - minX;
    const h = Math.max(...rects.map((r) => r.y1)) - minY;
    const scale = fitScale(w + 6, h + 6, area);
    const k = scale ? 1000 / scale : Math.min(area.w / (w + 6), area.h / (h + 6));
    const ox = area.x + (area.w - w * k) / 2;
    const oy = area.y + (area.h - h * k) / 2;
    roofs.forEach((roof, i) => {
      for (const r of roof.rects)
        page
          .gray(0, i === 0 ? 0.85 : 0.95)
          .lineWidth(0.3)
          .rect(
            ox + (r.x0 - minX) * k,
            oy + (r.y0 - minY) * k,
            (r.x1 - r.x0) * k,
            (r.y1 - r.y0) * k,
            'both',
          );
      const r = roof.rects[0]!;
      page
        .gray(0)
        .text(
          ox + ((r.x0 + r.x1) / 2 - minX) * k,
          oy + ((r.y0 + r.y1) / 2 - minY) * k,
          `${roof.label} ${formatArea(roof.areaM2)}, top +${formatMetres(roof.topZ)}`,
          2.6,
          { align: 'center' },
        );
    });
    page.text(area.x, area.y + area.h + 8, 'Roof plan', 5, { bold: true });
    page.text(
      area.x,
      area.y - 2,
      'Flat roof with parapet (concept). Falls, drainage, waterproofing and structure need professional design.',
      2.4,
    );
    frameAndTitleBlock(
      page,
      input,
      'Roof plan',
      no('A4'),
      scale ? `1:${scale} at A3` : 'Not to scale',
    );
  }

  // schedules (one page per floor keeps every table on a single sheet for typical houses)
  const totals = floors.map((f) => ({ f, a: areaBreakdown(f) }));
  floors.forEach((floor, index) => {
    const page = doc.addPage(SHEET_W, SHEET_H);
    const x0 = FRAME + 8;
    let y = SHEET_H - FRAME - 14;
    page.text(x0, y, `Schedules — ${levelName(floor.level)}`, 5, { bold: true });
    y -= 10;
    if (index === 0)
      y = table(
        page,
        x0,
        y,
        'Area schedule (all floors)',
        ['Floor', 'Gross', 'Rooms (net)', 'Corridors', 'Stairs', 'Walls'],
        [
          ...totals.map(({ f, a }) => [
            levelName(f.level),
            formatArea(a.grossM2),
            formatArea(a.netRoomM2),
            formatArea(a.circulationM2),
            formatArea(a.stairM2),
            formatArea(a.wallM2),
          ]),
          [
            'Total',
            ...(['grossM2', 'netRoomM2', 'circulationM2', 'stairM2', 'wallM2'] as const).map((k) =>
              formatArea(totals.reduce((s, t) => s + t.a[k], 0)),
            ),
          ],
        ],
        [38, 26, 26, 26, 22, 22],
      );
    const a = areaBreakdown(floor);
    const roomsY = table(
      page,
      x0,
      y,
      'Room schedule',
      ['Room', 'Type', 'Size (m)', 'Clear area'],
      a.rooms.map((r) => [
        r.name,
        r.type,
        `${formatMetres(r.widthM)} × ${formatMetres(r.depthM)}`,
        formatArea(r.clearAreaM2),
      ]),
      [44, 30, 34, 26],
    );
    const { doors, windows } = openingSchedules(floor, String(floor.level));
    const colX = x0 + 150;
    let y2 = table(
      page,
      colX,
      y,
      'Door schedule',
      ['Mark', 'Type', 'Width', 'Height*', 'Between'],
      doors.map((d) => [
        d.mark,
        d.kind,
        formatMetres(d.widthM),
        formatMetres(d.heightM),
        d.between,
      ]),
      [18, 20, 16, 16, 60],
    );
    y2 = table(
      page,
      colX,
      y2,
      'Window schedule',
      ['Mark', 'Room', 'Width', 'Height*', 'Sill*'],
      windows.map((w) => [
        w.mark,
        w.room,
        formatMetres(w.widthM),
        formatMetres(w.heightM),
        formatMetres(w.sillM),
      ]),
      [18, 52, 16, 22, 22],
    );
    page.text(
      colX,
      y2,
      '* Heights and sills are concept-design defaults; the plan geometry does not model them.',
      2.4,
    );
    let y3 = Math.min(roomsY, y2 - 8);
    y3 = table(
      page,
      x0,
      y3,
      'Architectural quality (measured from the geometry)',
      ['Indicator', 'Value'],
      qualitySummary(floor).map((q) => [q.label, q.value]),
      [90, 30],
    );
    page.text(x0, y3, `Regulatory evidence: ${input.regulatoryStatus}`, 2.8, { bold: true });
    wrap(REVIEW_NOTE, 2.6, 280).forEach((l, i) => page.text(x0, y3 - 5 - i * 4, l, 2.6));
    frameAndTitleBlock(
      page,
      input,
      `Schedules — ${levelName(floor.level)}`,
      no('A6'),
      'Not applicable',
    );
  });
  return doc.toBytes();
}
