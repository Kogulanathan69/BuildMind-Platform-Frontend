import { levelFloor, levelFloors, levelPoints, planAngle } from './planning-frame';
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
  qualitySummary,
  roomLabels,
  stairSymbols,
  wallPieces,
  windowSymbols,
} from './architectural-drawing';
import { PdfDocument, PdfPage, Pt, textWidthMm } from './pdf-writer';
import {
  HEIGHT_NOTE,
  PROJECTION_LEFT_GUTTER_MM,
  Projection,
  drawProjection,
  elevations,
  projectionSize,
  sections,
} from './building-drawings';
import { roofPlan } from './building-model';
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
  floor = levelFloor(floor);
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

export interface SiteElementShape {
  readonly kind: 'PARKING_BAY' | 'PEDESTRIAN_PATH' | 'DRIVEWAY';
  readonly polygon: readonly Point[];
}

/** What is drawn around the house, in the same frame as the land passed with it. Nothing here is invented. */
export interface SiteExtras {
  /** Clockwise from the drawing's up direction; null = not established. */
  readonly northBearingDeg?: number | null;
  readonly envelope?: readonly (readonly Point[])[] | null;
  readonly siteElements?: readonly SiteElementShape[] | null;
  /** Survey or customer notes per boundary side, in land order. */
  readonly edgeNotes?: readonly (readonly string[])[] | null;
  /** What the survey calls what lies beside each side (ROAD, LANE, PATH, ...), kept apart from the confirmed role. */
  readonly edgeKinds?: readonly (readonly string[])[] | null;
  /** Applied setbacks from the buildable-area calculation (`synthetic` marks a placeholder rule). */
  readonly setbacks?:
    readonly { edgeIndex: number; distanceM: number; synthetic?: boolean }[] | null;
  /** `combined` draws the interior floor plan inside the parcel. */
  readonly view?: 'site' | 'combined';
}

/** The middle of the first door in a wall that only one room owns, i.e. the way in from outside. */
export function entranceOf(ground: PlanFloor): Point | null {
  for (const o of ground.openings) {
    if (o.type !== 'door') continue;
    if (ground.rooms.filter((r) => r.wallIds.includes(o.wallId)).length !== 1) continue;
    const w = ground.walls.find((x) => x.id === o.wallId);
    if (!w) continue;
    const length = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y) || 1;
    const t = (o.offset + o.width / 2) / length;
    return {
      x: w.start.x + (w.end.x - w.start.x) * t,
      y: w.start.y + (w.end.y - w.start.y) * t,
    };
  }
  return null;
}

/** The ground floor on its parcel: boundary lengths, and the road only where the frontage is confirmed. */
export function sitePlanSvg(
  ground: PlanFloor,
  land: readonly Point[],
  roles: readonly string[] | null = null,
  extras: SiteExtras = {},
): string {
  const xs = land.map((p) => p.x);
  const ys = land.map((p) => p.y);
  const [minX, maxX, minY, maxY] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  const m = 8;
  const width = maxX - minX + 2 * m;
  const height = maxY - minY + 2 * m;
  const cx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
  const labels: string[] = [];
  const road: string[] = [];
  const clearance: string[] = [];
  const combined = extras.view === 'combined';
  const label = (x: number, y: number, text: string, size: number, extra = '') =>
    labels.push(
      `<text x="${x}" y="${-y}" font-size="${size}" dominant-baseline="middle"${extra}>${esc(text)}</text>`,
    );
  land.forEach((p, i) => {
    const q = land[(i + 1) % land.length]!;
    const length = Math.hypot(q.x - p.x, q.y - p.y);
    if (length < 0.01) return;
    const mx = (p.x + q.x) / 2;
    const my = (p.y + q.y) / 2;
    const away = Math.hypot(mx - cx, my - cy) || 1;
    const nx = (mx - cx) / away;
    const x = mx + nx * 0.9;
    const y = my + ((my - cy) / away) * 0.9;
    // Side edges read outwards from the line, so a long label never runs across the parcel.
    const anchor = ` text-anchor="${nx > 0.6 ? 'start' : nx < -0.6 ? 'end' : 'middle'}"`;
    label(x, y, `${formatMetres(length)} m`, 0.5, anchor);
    // Labels stack away from the parcel: upwards on a top side, downwards otherwise.
    const step = (my - cy) / away > 0.6 ? 0.75 : -0.75;
    let line = 1;
    if (roles?.[i] === 'FRONT') {
      // The confirmed role and the survey's own word for what is there stay separate: a lane or path is not
      // relabelled as a road just because its side is the frontage.
      const kinds = extras.edgeKinds?.[i] ?? [];
      const named = ['LANE', 'PATH'].filter((k) => kinds.includes(k));
      const text =
        kinds.includes('ROAD') || !named.length
          ? 'ROAD (confirmed frontage)'
          : `${named.join(' / ')} (survey) · confirmed frontage`;
      label(x, y + step * line++, text, 0.55, anchor);
      // Only the side is known to be the road, so this is an indication, not a surveyed road.
      const out = { x: (q.y - p.y) / length, y: (p.x - q.x) / length };
      const sign = out.x * (mx - cx) + out.y * (my - cy) < 0 ? -1 : 1;
      const at = (v: Point) => `${v.x + out.x * sign * 0.35},${-(v.y + out.y * sign * 0.35)}`;
      road.push(
        `<polyline points="${at(p)} ${at(q)}" fill="none" stroke="dimgray" stroke-width="0.35" stroke-dasharray="0.9 0.5"/>`,
      );
    }
    for (const note of extras.edgeNotes?.[i] ?? []) label(x, y + step * line++, note, 0.42, anchor);
    const back = [
      ...new Set((extras.setbacks ?? []).filter((s) => s.edgeIndex === i).map((s) => s.distanceM)),
    ];
    if (back.length) {
      const synthetic = (extras.setbacks ?? []).some((s) => s.edgeIndex === i && s.synthetic);
      label(
        x,
        y + step * line,
        `Setback ${back.map((d) => formatMetres(d)).join(' / ')} m${synthetic ? ' (synthetic rule)' : ''}`,
        0.42,
        anchor,
      );
    }
    // Measured clearance from the outer wall face to this boundary side.
    let best: { d: number; from: Point; to: Point } | null = null;
    for (const piece of wallPieces(ground).filter((w) => w.exterior))
      for (const v of pts(piece.points)) {
        const ex = q.x - p.x;
        const ey = q.y - p.y;
        const t = Math.max(
          0,
          Math.min(1, ((v.x - p.x) * ex + (v.y - p.y) * ey) / (length * length)),
        );
        const to = { x: p.x + ex * t, y: p.y + ey * t };
        const d = Math.hypot(v.x - to.x, v.y - to.y);
        if (!best || d < best.d) best = { d, from: v, to };
      }
    if (best && best.d > 0.05) {
      clearance.push(
        `<line x1="${best.from.x}" y1="${best.from.y}" x2="${best.to.x}" y2="${best.to.y}" stroke="dimgray" stroke-width="0.04" stroke-dasharray="0.15 0.12"/>`,
      );
      label(
        (best.from.x + best.to.x) / 2,
        (best.from.y + best.to.y) / 2 + 0.3,
        `${formatMetres(best.d)} m`,
        0.4,
        ' fill="dimgray"',
      );
    }
  });
  const rooms = ground.rooms.flatMap((r) => r.polygon);
  const wall = Math.max(0, ...ground.walls.map((w) => w.thickness)) / 2;
  if (rooms.length && !combined) {
    const bx = rooms.map((p) => p.x);
    const by = rooms.map((p) => p.y);
    label(
      (Math.min(...bx) + Math.max(...bx)) / 2,
      (Math.min(...by) + Math.max(...by)) / 2,
      `Building ${formatMetres(Math.max(...bx) - Math.min(...bx) + 2 * wall)} m × ${formatMetres(Math.max(...by) - Math.min(...by) + 2 * wall)} m`,
      0.45,
    );
  }
  if (combined)
    for (const r of ground.rooms) {
      const c = {
        x: r.polygon.reduce((a, v) => a + v.x, 0) / r.polygon.length,
        y: r.polygon.reduce((a, v) => a + v.y, 0) / r.polygon.length,
      };
      label(c.x, c.y, r.name, 0.38);
    }
  const entrance = entranceOf(ground);
  if (entrance) label(entrance.x, entrance.y - 0.8, 'ENTRANCE', 0.45, ' font-weight="bold"');
  const left = minX - m + 0.8;
  const bottom = minY - m + 1.6;
  const north = extras.northBearingDeg;
  const arrow: string[] = [];
  const nx0 = maxX + m - 1.8;
  const ny0 = maxY + m - 2;
  if (north == null)
    label(maxX + m - 0.5, ny0, 'North not established', 0.45, ' text-anchor="end"');
  else {
    arrow.push(
      `<g data-north="${north}" transform="translate(${nx0} ${-ny0}) rotate(${north})"><path d="M0,-1.2 L0.45,0.6 L0,0.25 L-0.45,0.6 Z" fill="black"/></g>`,
    );
    const a = (north * Math.PI) / 180;
    // Compass: the four directions turn with the drawing, so E, S and W always sit where they really are.
    [
      ['N', 0],
      ['E', 90],
      ['S', 180],
      ['W', 270],
    ].forEach(([letter, turn]) => {
      const t = a + ((turn as number) * Math.PI) / 180;
      label(
        nx0 + Math.sin(t) * 1.7,
        ny0 + Math.cos(t) * 1.7,
        letter as string,
        letter === 'N' ? 0.7 : 0.45,
        ' font-weight="bold"',
      );
    });
  }
  const sx = maxX + m - 6.5;
  if (!extras.siteElements?.some((e) => e.kind === 'PEDESTRIAN_PATH'))
    label(cx, minY - m + 1.3, 'No walking path is saved for this layout', 0.4);
  label(sx + 2.5, bottom + 0.7, '5 m', 0.45);
  label(left, bottom + 2.6, 'Legend', 0.45, ' text-anchor="start" font-weight="bold"');
  [
    'Dashed black: land boundary · Grey: house · Dashed grey band: road side (schematic)',
    'Dotted green: buildable area · Tan: walking path · Blue: parking · Triangle: entrance · Dotted line: clearance',
  ].forEach((t, i) => label(left, bottom + 1.8 - i * 0.7, t, 0.4, ' text-anchor="start"'));
  const ring = (points: readonly Point[], style: string) =>
    `<polygon points="${points.map((p) => `${p.x},${p.y}`).join(' ')}" ${style}/>`;
  label(cx, minY - m + 0.6, `Site plan · metres · ${CONCEPT_STATUS}`, 0.45);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX - m} ${-(maxY + m)} ${width} ${height}" width="${width * 25}" height="${height * 25}">`,
    '<title>Site plan</title>',
    `<rect x="${minX - m}" y="${-(maxY + m)}" width="100%" height="100%" fill="ivory"/>`,
    '<g transform="scale(1,-1)">',
    ...(extras.envelope ?? []).map((part) =>
      ring(
        part,
        'fill="honeydew" stroke="seagreen" stroke-width="0.07" stroke-dasharray="0.15 0.15"',
      ),
    ),
    `<polygon points="${land.map((p) => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="black" stroke-width="0.08" stroke-dasharray="0.6 0.25"/>`,
    ...(extras.siteElements ?? []).map((e) =>
      ring(
        e.polygon,
        `fill="${e.kind === 'PEDESTRIAN_PATH' ? 'tan' : e.kind === 'DRIVEWAY' ? 'gainsboro' : 'lightsteelblue'}" stroke="gray" stroke-width="0.04"`,
      ),
    ),
    ...ground.rooms.map(
      (r) =>
        `<polygon points="${r.polygon.map((p) => `${p.x},${p.y}`).join(' ')}" fill="${combined ? 'white' : 'gainsboro'}"/>`,
    ),
    ...wallPieces(ground)
      .filter((w) => combined || w.exterior)
      .map((w) => `<polygon points="${w.points}" fill="${w.exterior ? 'black' : 'dimgray'}"/>`),
    ...(combined
      ? doorSymbols(ground).flatMap((d) => [
          `<line x1="${d.hinge.x}" y1="${d.hinge.y}" x2="${d.leafEnd.x}" y2="${d.leafEnd.y}" stroke="black" stroke-width="0.04"/>`,
          `<path d="M ${d.leafEnd.x} ${d.leafEnd.y} A ${d.radius} ${d.radius} 0 0 ${d.sweep} ${d.arcEnd.x} ${d.arcEnd.y}" fill="none" stroke="black" stroke-width="0.02" stroke-dasharray="0.08 0.05"/>`,
        ])
      : []),
    ...clearance,
    ...(entrance
      ? [
          `<polygon points="${entrance.x},${entrance.y} ${entrance.x - 0.35},${entrance.y - 0.5} ${entrance.x + 0.35},${entrance.y - 0.5}" fill="darkred"/>`,
        ]
      : []),
    '</g>',
    ...road,
    ...arrow,
    `<rect x="${sx}" y="${-bottom}" width="5" height="0.2" fill="black"/>`,
    '<g font-family="Helvetica, Arial, sans-serif" fill="black" text-anchor="middle">',
    ...labels,
    '</g></svg>',
  ].join('\n');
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
  mark: 'A-ANNO-IDEN',
  room: 'A-AREA',
  siteBoundary: 'A-SITE-BNDY',
  siteEnvelope: 'A-SITE-ENVL',
  siteFrontage: 'A-SITE-FRNT',
  siteBuilding: 'A-SITE-BLDG',
  siteSetback: 'A-SITE-SETB',
  siteEntrance: 'A-SITE-ENTR',
  sitePath: 'A-SITE-PATH',
  siteNorth: 'A-SITE-NRTH',
} as const;

/** The parcel and what stands on it, in the drawing frame (see `siteContextSvg`), for the CAD file. */
export interface DxfSite extends SiteExtras {
  readonly land: readonly Point[];
  readonly roles?: readonly string[] | null;
}

/** One DXF with every floor on the same layers, upper floors offset along X so they sit side by side. */
export function plansDxf(floors: readonly PlanFloor[], site: DxfSite | null = null): string {
  floors = levelFloors(floors);
  const e: string[] = [];
  const marks = openingTypes(floors).markOf;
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
  if (site && site.land.length >= 3 && floors[0]) {
    const ground = [...floors].sort((a, b) => a.level - b.level)[0]!;
    poly(DXF_LAYERS.siteBoundary, site.land);
    site.land.forEach((a, i) => {
      const b = site.land[(i + 1) % site.land.length]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (site.roles?.[i] === 'FRONT') line(DXF_LAYERS.siteFrontage, a, b);
      text(
        DXF_LAYERS.dimension,
        { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        0.4,
        `${fmt(Math.round(len * 100) / 100)} m`,
        (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
      );
      for (const s of (site.setbacks ?? []).filter((x) => x.edgeIndex === i))
        text(
          DXF_LAYERS.siteSetback,
          { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 0.7 },
          0.3,
          `SETBACK ${fmt(s.distanceM)} m${s.synthetic ? ' (SYNTHETIC RULE)' : ''}`,
        );
    });
    for (const part of site.envelope ?? []) poly(DXF_LAYERS.siteEnvelope, part);
    for (const w of wallPieces(ground).filter((x) => x.exterior))
      poly(DXF_LAYERS.siteBuilding, pts(w.points));
    for (const el of site.siteElements ?? []) poly(DXF_LAYERS.sitePath, el.polygon);
    const door = entranceOf(ground);
    if (door) {
      poly(DXF_LAYERS.siteEntrance, [
        door,
        { x: door.x - 0.35, y: door.y - 0.5 },
        { x: door.x + 0.35, y: door.y - 0.5 },
      ]);
      text(DXF_LAYERS.siteEntrance, { x: door.x, y: door.y - 0.9 }, 0.3, 'ENTRANCE');
    }
    // North is drawn only when it is confirmed; otherwise the file says so.
    const top = {
      x: Math.max(...site.land.map((p) => p.x)) + 2,
      y: Math.max(...site.land.map((p) => p.y)),
    };
    if (site.northBearingDeg == null) text(DXF_LAYERS.siteNorth, top, 0.4, 'NORTH NOT ESTABLISHED');
    else {
      const a = (site.northBearingDeg * Math.PI) / 180;
      const tip = { x: top.x + Math.sin(a) * 2, y: top.y + Math.cos(a) * 2 };
      line(DXF_LAYERS.siteNorth, top, tip);
      text(
        DXF_LAYERS.siteNorth,
        { x: tip.x + Math.sin(a) * 0.5, y: tip.y + Math.cos(a) * 0.5 },
        0.5,
        'N',
      );
    }
    text(
      DXF_LAYERS.label,
      {
        x: Math.min(...site.land.map((p) => p.x)),
        y: Math.min(...site.land.map((p) => p.y)) - 1.5,
      },
      0.4,
      `SITE PLAN - METRES - ${CONCEPT_STATUS}`,
    );
    // The floor plans sit to the right of the site, in the same units.
    offset = Math.max(...site.land.map((p) => p.x)) + 12;
  }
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
    // Millimetre dimension chains (same as the PDF sheets) with oblique tick terminators.
    for (const d of dimensionChainsMm(floor)) {
      line(DXF_LAYERS.dimension, t(d.from), t(d.to));
      for (const x of d.extensions) line(DXF_LAYERS.dimension, t(x.from), t(x.to));
      for (const end of [d.from, d.to]) {
        const p = t(end);
        line(
          DXF_LAYERS.dimension,
          { x: p.x - 0.08, y: p.y - 0.08 },
          { x: p.x + 0.08, y: p.y + 0.08 },
        );
      }
      text(DXF_LAYERS.dimension, t(d.textAt), 0.18, d.text, d.vertical ? 90 : 0);
    }
    // Door and window type marks (building-wide, matching the type schedules).
    for (const lbl of openingMarkLabels(floor, marks))
      text(DXF_LAYERS.mark, t(lbl.at), 0.2, lbl.text);
    // One TEXT per label line, stacked about the label centre exactly as the SVG sheet does (never one merged string).
    for (const l of roomLabels(floor)) {
      const at = t(l.at);
      const step = 0.25 * 1.25;
      l.lines.forEach((line, i) =>
        text(
          DXF_LAYERS.label,
          { x: at.x, y: at.y + ((l.lines.length - 1) / 2 - i) * step },
          0.25,
          line,
        ),
      );
    }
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
  /** Bearing of north clockwise from plan +Y (grid north for CRS frames). null/undefined = not established. */
  readonly northBearingDeg?: number | null;
  /** Confirmed role per parcel edge (same order as `land`); UNKNOWN when not reviewed. */
  readonly edgeRoles?: readonly ('FRONT' | 'REAR' | 'SIDE' | 'UNKNOWN')[] | null;
  /** Buildable envelope parts from the V3 envelope engine, with its outcome. */
  readonly envelope?: readonly (readonly Point[])[] | null;
  readonly envelopeStatus?: string | null;
  /** Parking bays and pedestrian path from bm-geometry/3.0 `siteElements` (design defaults). */
  readonly siteElements?: readonly SiteElementShape[] | null;
  /** Survey or customer notes per boundary side, in land order. */
  readonly edgeNotes?: readonly (readonly string[])[] | null;
  readonly edgeKinds?: readonly (readonly string[])[] | null;
  readonly setbacks?: SiteExtras['setbacks'];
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
    ['Units', 'dimensions mm (wall centres), areas m²'],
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
  // Professional review boxes: always empty and unsigned. Software never fills or signs them.
  const ry = FRAME + 58;
  page.lineWidth(0.15).line({ x, y: ry + 12 }, { x: SHEET_W - FRAME, y: ry + 12 });
  page.text(x + 3, ry + 8, 'PROFESSIONAL REVIEW', 2.2);
  (['Architect', 'Engineer'] as const).forEach((who, i) => {
    const bx = x + 3 + i * ((BLOCK_W - 6) / 2);
    page.lineWidth(0.15).rect(bx, ry - 14, (BLOCK_W - 6) / 2 - 2, 18);
    page.text(bx + 1.5, ry + 1, who, 2.4, { bold: true });
    page.text(bx + 1.5, ry - 3, 'Not reviewed', 2.4);
  });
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

interface FloorContext {
  readonly floors: readonly PlanFloor[];
  readonly markOf: ReadonlyMap<string, string>;
  readonly northBearingDeg?: number | null;
}

/** North arrow with "N" (grid north when the frame comes from a projected CRS). */
function drawNorth(page: PdfPage, cx: number, cy: number, bearingDeg: number, size = 7): void {
  const { head, tip } = northArrow(bearingDeg);
  const P = (p: Point): Pt => ({ x: cx + p.x * size, y: cy + p.y * size });
  page
    .gray(0)
    .lineWidth(0.25)
    .ellipse({ x: cx, y: cy }, size * 1.05, size * 1.05);
  page.polygon(head.map(P), 'fill');
  const t = P(tip);
  page.text(t.x, t.y - 1.2, 'N', 3.2, { bold: true, align: 'center' });
}

function drawFloor(page: PdfPage, floor: PlanFloor, area: Area, ctx: FloorContext): number {
  const b = floorBounds(floor);
  const m = 3.4; // room for three dimension tiers and section bubbles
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
    page.lineWidth(0.25).line(T(s.arrowFrom), T(s.arrowTo)).lineWidth(0.12);
    const tip = T(s.arrowTo);
    const tail = T(s.arrowFrom);
    const ux = (tip.x - tail.x) / (Math.hypot(tip.x - tail.x, tip.y - tail.y) || 1);
    const uy = (tip.y - tail.y) / (Math.hypot(tip.x - tail.x, tip.y - tail.y) || 1);
    page.polygon(
      [
        tip,
        { x: tip.x - ux * 2 - uy * 0.9, y: tip.y - uy * 2 + ux * 0.9 },
        { x: tip.x - ux * 2 + uy * 0.9, y: tip.y - uy * 2 - ux * 0.9 },
      ],
      'fill',
    );
  }
  page.gray(0.25);
  for (const a of stairAnnotations(floor, ctx.floors)) {
    const at = T(a.at);
    page.text(at.x, at.y - 0.6, a.text, Math.max(1.6, Math.min(2.6, a.size * k)), {
      align: 'center',
      bold: a.text === 'UP' || a.text === 'DN',
    });
  }
  // walls: exterior poché black, interior dark grey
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
  // opening type marks (D1, W2 ...) matching the type schedules
  for (const lbl of openingMarkLabels(floor, ctx.markOf)) {
    const at = T(lbl.at);
    page.gray(0).text(at.x, at.y - 0.8, lbl.text, 2.3, { align: 'center', bold: true });
  }
  // dimension chains in millimetres, oblique tick terminators
  page.gray(0.35).lineWidth(0.1);
  for (const d of dimensionChainsMm(floor)) {
    page.line(T(d.from), T(d.to));
    for (const x of d.extensions) page.line(T(x.from), T(x.to));
    for (const end of [d.from, d.to]) {
      const p = T(end);
      page
        .lineWidth(0.25)
        .line({ x: p.x - 0.8, y: p.y - 0.8 }, { x: p.x + 0.8, y: p.y + 0.8 })
        .lineWidth(0.1);
    }
    const at = T(d.textAt);
    page
      .gray(0)
      .text(at.x, at.y - 0.8, d.text, 2.2, { align: 'center', rotate90: d.vertical })
      .gray(0.35);
  }
  // section cut markers, coordinated with the sections sheet
  for (const sm of sectionMarkers(ctx.floors)) {
    // Cut line drawn outside the building only (bubble to wall face) so it never crosses labels.
    const vertical = sm.from.x === sm.to.x;
    const inA = vertical ? { x: sm.from.x, y: b.minY } : { x: b.minX, y: sm.from.y };
    const inB = vertical ? { x: sm.to.x, y: b.maxY } : { x: b.maxX, y: sm.to.y };
    page.gray(0).lineWidth(0.3).dash(4, 1.2).line(T(sm.from), T(inA)).line(T(inB), T(sm.to)).dash();
    for (const end of [sm.from, sm.to]) {
      const c = T(end);
      page.gray(1).ellipse(c, 2.6, 2.6, 'fill');
      page.gray(0).lineWidth(0.3).ellipse(c, 2.6, 2.6);
      const tip = { x: c.x + sm.look.x * 4.2, y: c.y + sm.look.y * 4.2 };
      page.polygon(
        [
          tip,
          {
            x: c.x + sm.look.x * 2.4 - sm.look.y * 1.6,
            y: c.y + sm.look.y * 2.4 + sm.look.x * 1.6,
          },
          {
            x: c.x + sm.look.x * 2.4 + sm.look.y * 1.6,
            y: c.y + sm.look.y * 2.4 - sm.look.x * 1.6,
          },
        ],
        'fill',
      );
      page.text(c.x, c.y - 1.1, sm.id, 3, { align: 'center', bold: true });
    }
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
  if (ctx.northBearingDeg != null)
    drawNorth(page, area.x + area.w - 10, area.y + area.h - 12, ctx.northBearingDeg);
  else
    page.text(area.x + area.w, area.y + area.h - 4, 'North not established', 2.4, {
      align: 'right',
    });
  return scale;
}

/** Underlined view title with scale and area, as on professional sheets. */
function viewTitle(
  page: PdfPage,
  x: number,
  y: number,
  title: string,
  scale: string,
  area?: string,
): void {
  page.gray(0).text(x, y, title.toUpperCase(), 4.2, { bold: true });
  page
    .lineWidth(0.3)
    .line({ x, y: y - 1.2 }, { x: x + textWidthMm(title.toUpperCase(), 4.2), y: y - 1.2 });
  page.text(x, y - 5.4, `Scale: ${scale}`, 2.8);
  if (area) page.text(x, y - 9.4, area, 2.8);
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
  // Cells wrap within their column (no truncation); the row grows to the tallest cell.
  const row = (cells: string[], bold = false) => {
    const wrapped = cells.map((c, i) => wrap(c, 2.6, widths[i]! - 2));
    const lines = Math.max(1, ...wrapped.map((w) => w.length));
    let cx = x;
    wrapped.forEach((cellLines, i) => {
      const right = i > 0 && /^[\d.,\s×m²%-]+$/.test(cells[i]!);
      cellLines.forEach((l, li) =>
        page.text(right ? cx + widths[i]! - 1 : cx + 1, y - li * 3.4, l, 2.6, {
          bold,
          align: right ? 'right' : 'left',
        }),
      );
      cx += widths[i]!;
    });
    const bottom = y - (lines - 1) * 3.4;
    page
      .lineWidth(0.1)
      .gray(0.6)
      .line({ x, y: bottom - 1.6 }, { x: x + total, y: bottom - 1.6 })
      .gray(0);
    y = bottom - 5;
  };
  row(head, true);
  rows.forEach((r) => row(r));
  return y - 4;
}

/** A3 landscape concept sheets: site plan (when the parcel is known), one plan per floor, schedules. */
export function drawingSheets(input: SheetInput): Uint8Array {
  const doc = new PdfDocument(`${input.projectName} — concept drawings`);
  const floors = levelFloors(input.floors).sort((a, b) => a.level - b.level);
  let sheet = 0;
  const no = (prefix: string) => `${prefix}-${String(++sheet).padStart(2, '0')}`;

  const types = openingTypes(floors);
  const calc = input.land && input.land.length >= 3 ? coverageAndFar(floors, input.land) : null;
  // The parcel, its site shapes and north all turn with the building, so the site plan still lines up.
  const landTurn = planAngle(input.floors);
  const north =
    input.northBearingDeg == null ? null : (input.northBearingDeg + landTurn + 360) % 360;
  if (landTurn)
    input = {
      ...input,
      land: input.land && levelPoints(input.land, landTurn),
      envelope: input.envelope?.map((part) => levelPoints(part, landTurn)),
      siteElements: input.siteElements?.map((e) => ({
        ...e,
        polygon: levelPoints(e.polygon, landTurn),
      })),
    };

  if (input.land && input.land.length >= 3 && floors[0]) {
    const page = doc.addPage(SHEET_W, SHEET_H);
    const area = drawingArea();
    area.h -= 26; // calculation block under the drawing
    area.y += 26;
    const land = input.land;
    const roles =
      input.edgeRoles && input.edgeRoles.length === land.length ? input.edgeRoles : null;
    const xs = land.map((p) => p.x);
    const ys = land.map((p) => p.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const w = Math.max(...xs) - minX + 12;
    const h = Math.max(...ys) - minY + 12;
    const scale = fitScale(w, h, area);
    const k = scale ? 1000 / scale : Math.min(area.w / w, area.h / h);
    const ox = area.x + (area.w - (w - 12) * k) / 2;
    const oy = area.y + (area.h - (h - 12) * k) / 2;
    const T = (p: Point): Pt => ({ x: ox + (p.x - minX) * k, y: oy + (p.y - minY) * k });
    const cx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
    // buildable envelope (dashed) when the V3 engine supplied one
    if (input.envelope?.length) {
      page.gray(0.35).lineWidth(0.25).dash(1.6, 1);
      for (const part of input.envelope) page.polygon(part.map(T));
      page.dash();
    }
    page.gray(0).lineWidth(0.35).dash(3, 1.2).polygon(land.map(T)).dash();
    land.forEach((p, i) => {
      const q = land[(i + 1) % land.length]!;
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      if (len < 0.01) return;
      const mx = (p.x + q.x) / 2;
      const my = (p.y + q.y) / 2;
      const ux = (mx - cx) / (Math.hypot(mx - cx, my - cy) || 1);
      const uy = (my - cy) / (Math.hypot(mx - cx, my - cy) || 1);
      const lab = T({ x: mx + ux * 0.8, y: my + uy * 0.8 });
      page.gray(0).text(lab.x, lab.y - 1, `${formatMetres(len)} m`, 2.6, { align: 'center' });
      if (roles?.[i] === 'FRONT') {
        const road = T({ x: mx + ux * 3.2, y: my + uy * 3.2 });
        const kinds = input.edgeKinds?.[i] ?? [];
        const named = ['LANE', 'PATH'].filter((k) => kinds.includes(k));
        page.text(
          road.x,
          road.y - 1,
          kinds.includes('ROAD') || !named.length
            ? 'ROAD (confirmed frontage)'
            : `${named.join(' / ')} (survey) - confirmed frontage`,
          2.8,
          {
            align: 'center',
            bold: true,
          },
        );
      }
      const notes = T({ x: mx + ux * 3.2, y: my + uy * 3.2 });
      const back = [
        ...new Set((input.setbacks ?? []).filter((s) => s.edgeIndex === i).map((s) => s.distanceM)),
      ];
      [
        ...(input.edgeNotes?.[i] ?? []),
        ...(back.length ? [`Setback ${back.map((d) => formatMetres(d)).join(' / ')} m`] : []),
      ].forEach((note, n) =>
        page.text(notes.x, notes.y - 4.5 - n * 3, note, 2.2, { align: 'center' }),
      );
    });
    // site access (design defaults): pedestrian path hatched light, parking bays outlined with a bay cross
    for (const el of input.siteElements ?? []) {
      const poly = el.polygon.map(T);
      if (el.kind === 'PEDESTRIAN_PATH') page.gray(0.4, 0.93).lineWidth(0.15).polygon(poly, 'both');
      else if (el.kind === 'DRIVEWAY') page.gray(0.4).lineWidth(0.15).polygon(poly);
      else {
        page.gray(0).lineWidth(0.25).polygon(poly);
        page.lineWidth(0.1).line(poly[0]!, poly[2]!).line(poly[1]!, poly[3]!);
        const cx = poly.reduce((a, p) => a + p.x, 0) / poly.length;
        const cy = poly.reduce((a, p) => a + p.y, 0) / poly.length;
        page.gray(1, 1).rect(cx - 3.4, cy - 1.8, 6.8, 3.6, 'fill');
        page.gray(0).text(cx, cy - 0.9, 'P', 2.8, { bold: true, align: 'center' });
      }
    }
    page.gray(0.85);
    for (const r of floors[0].rooms) page.polygon(r.polygon.map(T), 'fill');
    for (const wp of wallPieces(floors[0]).filter((x) => x.exterior))
      page.gray(0).polygon(pts(wp.points).map(T), 'fill');
    // building-to-boundary offsets (measured, not regulatory)
    page.gray(0.2).lineWidth(0.12);
    // BL-14: an offset whose line would cross a parking bay or path is not drawn (the element is dimensioned by its legend).
    const blocked = (input.siteElements ?? []).map((el) => el.polygon);
    const crosses = (a: Point, b: Point) =>
      blocked.some((poly) =>
        poly.some((p, i) => {
          const q = poly[(i + 1) % poly.length]!;
          const d = (b.x - a.x) * (q.y - p.y) - (b.y - a.y) * (q.x - p.x);
          if (Math.abs(d) < 1e-12) return false;
          const t = ((p.x - a.x) * (q.y - p.y) - (p.y - a.y) * (q.x - p.x)) / d;
          const u = ((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / d;
          return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6;
        }),
      );
    for (const o of boundaryOffsets(groundOutline(floors[0]), land)) {
      if (o.distanceM < 0.05 || crosses(o.from, o.to)) continue;
      const a = T(o.from);
      const b = T(o.to);
      page.line(a, b);
      page.text((a.x + b.x) / 2 + 1, (a.y + b.y) / 2 + 0.6, formatMm(o.distanceM), 2.2);
    }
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
    if (north != null) drawNorth(page, area.x + area.w - 10, area.y + area.h - 12, north);
    // legend
    const lx = area.x;
    let ly = SHEET_H - FRAME - 30; // below the four note lines
    const legend: [string, () => void][] = [
      [
        'Parcel boundary (as confirmed)',
        () =>
          page
            .gray(0)
            .lineWidth(0.35)
            .dash(3, 1.2)
            .line({ x: lx, y: ly + 1 }, { x: lx + 10, y: ly + 1 })
            .dash(),
      ],
      [
        'Buildable envelope (V3 engine)',
        () =>
          page
            .gray(0.35)
            .lineWidth(0.25)
            .dash(1.6, 1)
            .line({ x: lx, y: ly + 1 }, { x: lx + 10, y: ly + 1 })
            .dash(),
      ],
      ['Building footprint', () => page.gray(0.85).rect(lx, ly, 10, 2, 'fill')],
      [
        'Parking bay (design default 2.5 x 5.0 m)',
        () => page.gray(0).lineWidth(0.25).rect(lx, ly, 10, 2),
      ],
      [
        'Pedestrian path (design default 1.2 m)',
        () => page.gray(0.4, 0.93).lineWidth(0.15).rect(lx, ly, 10, 2, 'both'),
      ],
    ];
    for (const [label, draw] of legend) {
      draw();
      page.gray(0).text(lx + 12, ly + 0.2, label, 2.4);
      ly -= 4;
    }
    // calculation block (coverage and FAR as calculations, not compliance)
    if (calc) {
      const bx = area.x;
      const by = area.y - 6;
      page
        .gray(0)
        .text(bx, by, 'PLOT COVERAGE AND FLOOR AREA RATIO (calculation)', 3, { bold: true });
      page.text(
        bx,
        by - 5,
        `Plot coverage = ${calc.footprintM2.toFixed(2)} / ${calc.landAreaM2.toFixed(2)} x 100 = ${calc.coveragePercent.toFixed(2)} %   (ground-floor gross / land area)`,
        2.6,
      );
      page.text(
        bx,
        by - 9.5,
        `Floor area ratio = ${calc.grossFloorAreaM2.toFixed(2)} / ${calc.landAreaM2.toFixed(2)} = ${calc.floorAreaRatio.toFixed(2)}   (total gross / land area)`,
        2.6,
      );
      page.text(
        bx,
        by - 14,
        'Limits: not established by a reviewed rule; no compliance is stated.',
        2.6,
      );
    }
    const notes: string[] = [];
    if (!roles?.includes('FRONT'))
      notes.push(
        'Road edge and north direction are not established for this parcel, so no access side is shown.',
      );
    if (north == null) notes.push('North not established: no north arrow is shown.');
    else
      notes.push(
        'North arrow shows grid north of the land coordinate frame (convergence not applied).',
      );
    notes.push(
      input.envelope?.length
        ? `Buildable envelope: ${input.envelopeStatus ?? 'status not supplied'}; setbacks from reviewed (or synthetic test) rules only.`
        : 'Setback lines are not shown: no reviewed regulatory setbacks apply to this project.',
    );
    notes.push(
      'Offsets (mm) are measured from the outer wall face to the boundary; they are not regulatory setbacks.',
    );
    notes.forEach((t, i) => page.text(area.x, SHEET_H - FRAME - 6 - i * 4, t, 2.5));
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
    const scale = drawFloor(page, floor, area, {
      floors,
      markOf: types.markOf,
      northBearingDeg: north,
    });
    const scaleText = scale ? `1:${scale} at A3` : 'Not to scale — use the dimensions';
    viewTitle(
      page,
      area.x,
      area.y + area.h + 9,
      `${levelName(floor.level)} plan`,
      scaleText,
      `Gross area: ${formatArea(areaBreakdown(floor).grossM2)}`,
    );
    frameAndTitleBlock(page, input, `${levelName(floor.level)} plan`, no('A1'), scaleText);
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
    const cellW = area.w / cols - 25 - PROJECTION_LEFT_GUTTER_MM; // room for datums and the level chain
    const cellH = area.h / rows - 14;
    const widest = Math.max(...views.map((v) => projectionSize(v).w));
    const tallest = Math.max(...views.map((v) => projectionSize(v).h));
    const scale = fitScale(widest, tallest, { w: cellW, h: cellH });
    const k = scale ? 1000 / scale : Math.min(cellW / widest, cellH / tallest);
    views.forEach((v, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const used = projectionSize(v).h * k;
      drawProjection(
        page,
        v,
        area.x + col * (area.w / cols),
        area.y + (rows - 1 - row) * (area.h / rows) + Math.max(6, (area.h / rows - used) / 2),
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
    const colX = x0 + 150;
    let y2 = y;
    if (index === 0) {
      y2 = table(
        page,
        colX,
        y2,
        'Door schedule (by type)',
        ['Type', 'Width', 'Height*', 'Description', 'Count', 'Area'],
        types.doors.map((d) => [
          d.mark,
          formatMm(d.widthM),
          formatMm(d.heightM),
          d.description,
          String(d.count),
          formatArea(d.unitAreaM2),
        ]),
        [14, 14, 16, 58, 12, 18],
      );
      y2 = table(
        page,
        colX,
        y2,
        'Window schedule (by type)',
        ['Type', 'Width', 'Height*', 'Sill*', 'Description', 'Count', 'Area'],
        types.windows.map((w) => [
          w.mark,
          formatMm(w.widthM),
          formatMm(w.heightM),
          formatMm(w.sillM),
          w.description,
          String(w.count),
          formatArea(w.unitAreaM2),
        ]),
        [14, 14, 16, 12, 46, 12, 18],
      );
      page.text(
        colX,
        y2,
        '* Heights and sills are concept-design defaults (mm); geometry does not model them.',
        2.4,
      );
      y2 -= 8;
      if (calc)
        y2 = table(
          page,
          colX,
          y2,
          'Plot coverage and FAR (calculation)',
          ['Quantity', 'Value'],
          [
            ['Land area', formatArea(calc.landAreaM2)],
            ['Ground-floor gross (footprint)', formatArea(calc.footprintM2)],
            ['Total gross floor area', formatArea(calc.grossFloorAreaM2)],
            ['Plot coverage', `${calc.coveragePercent.toFixed(2)} %`],
            ['Floor area ratio', calc.floorAreaRatio.toFixed(2)],
            ['Limits', 'not established'],
          ],
          [70, 40],
        );
    } else {
      const marks = new Map<string, number>();
      for (const o of floor.openings) {
        const mk = types.markOf.get(o.id);
        if (mk) marks.set(mk, (marks.get(mk) ?? 0) + 1);
      }
      y2 = table(
        page,
        colX,
        y2,
        'Openings on this floor',
        ['Type', 'Count'],
        [...marks.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([m, n]) => [m, String(n)]),
        [20, 20],
      );
      page.text(
        colX,
        y2,
        'See the door and window type schedules on the first schedules sheet.',
        2.4,
      );
      y2 -= 6;
    }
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
