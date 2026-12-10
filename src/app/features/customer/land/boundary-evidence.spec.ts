import { describe, expect, it } from 'vitest';
import { toMetricExterior } from '../boundary/boundary-geometry';
import {
  matchEdgesToSides,
  planLabels,
  planRoles,
  sideEvidence,
  sideOfLabel,
  type FieldLike,
} from './boundary-evidence';

/**
 * Taken from the real survey reading of the uploaded plan (A4 page, 595 x 842 pt): the drawing's own closed outline
 * and the road and lane lettering the reader found, with the positions it gave them. On that plan "Lane" is written
 * just outside the top side; "Road(RDA)" is lettered along the drawing but the reader gave it no position; the legend
 * entries ("Street Line", "RDA") lie far to the right of the lot.
 */
const PAGE = { width: 595, height: 842 };
const OUTLINE: [number, number][] = [
  [0.2956, 0.2197],
  [0.2403, 0.3541],
  [0.4703, 0.4013],
  [0.5435, 0.268],
];
const CORNERS = OUTLINE.map(([x, y]) => ({ x: x * PAGE.width, y: y * PAGE.height }));
const FIELDS: FieldLike[] = [
  {
    key: 'street',
    value: 'Sampleturai Road',
    original_text: 'Bearing Assessment',
    page_number: 1,
    region: [0.28, 0.63, 0.7, 0.64],
  },
  {
    key: 'road_note',
    value: 'Street Line (50 feet)',
    original_text: 'Street Line (50 feet)',
    page_number: 1,
    region: [0.762, 0.451, 0.872, 0.459],
  },
  {
    key: 'access_lane',
    value: 'Lane',
    original_text: 'Lane',
    page_number: 1,
    region: [0.37264, 0.21858, 0.40351, 0.23124],
  },
  {
    key: 'road_authority',
    value: 'RDA',
    original_text: 'Road (RDA)',
    page_number: 1,
    region: [0.689, 0.466, 0.901, 0.474],
  },
  { key: 'road', value: 'Road(RDA)', original_text: 'Road(RDA)', page_number: 1, region: null },
];

const landEdges = (corners = CORNERS) => {
  const ring = toMetricExterior(corners, 0.3);
  return ring.map((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    return { edgeId: `e${i + 1}`, start: [p.x, p.y], end: [q.x, q.y] };
  });
};

const withRoles = <T extends { edgeId: string }>(edges: T[], roles: Record<string, string> = {}) =>
  edges.map((e) => ({ ...e, role: roles[e.edgeId] ?? 'UNASSIGNED' }) as T & { role: never });

describe('plan labels', () => {
  it('keeps only road, lane and similar lettering; a label with no position is reported as unplaced', () => {
    const { placed, unplaced } = planLabels(FIELDS, 1);
    expect(placed.map((l) => l.kind)).toEqual(['LANE']);
    expect(unplaced).toEqual([{ kind: 'ROAD', text: 'Road(RDA)' }]);
  });
});

describe('which side a label belongs to', () => {
  it('attaches a label that sits clearly beside one side', () => {
    const hit = sideOfLabel({ x: 0.388 * PAGE.width, y: 0.2249 * PAGE.height }, CORNERS);
    expect(hit?.side).toBe(3); // the side from the top-right corner back to the top-left corner
  });
  it('attaches nothing to a label far from the land, such as the legend', () => {
    expect(sideOfLabel({ x: 0.83 * PAGE.width, y: 0.45 * PAGE.height }, CORNERS)).toBeNull();
  });
  it('attaches nothing when a label is about as close to two sides', () => {
    expect(sideOfLabel({ x: CORNERS[0]!.x - 6, y: CORNERS[0]!.y - 6 }, CORNERS)).toBeNull();
  });
});

describe('matching land edges to the survey sides', () => {
  it('pairs every edge with its side, even when the ring was reversed', () => {
    const edges = landEdges();
    const sides = matchEdgesToSides(edges, CORNERS);
    expect(sides).not.toBeNull();
    expect([...sides!.values()].sort()).toEqual([0, 1, 2, 3]);
  });
  it('refuses when the land is not the confirmed corners (nothing is guessed)', () => {
    const base = landEdges();
    // One corner of the land moved by 3 m: the land is no longer the confirmed corners.
    const moved = base.map((e, i) =>
      i === 0
        ? { ...e, start: [e.start[0]! + 3, e.start[1]!] }
        : i === base.length - 1
          ? { ...e, end: [e.end[0]! + 3, e.end[1]!] }
          : e,
    );
    expect(matchEdgesToSides(moved, CORNERS)).toBeNull();
    expect(matchEdgesToSides(landEdges().slice(0, 3), CORNERS)).toBeNull();
  });
});

describe('evidence on the real plan', () => {
  const edges = landEdges();
  const result = sideEvidence({ edges, corners: CORNERS, page: 1, pageSize: PAGE, fields: FIELDS });
  const edgeOnSide = (side: number) =>
    [...matchEdgesToSides(edges, CORNERS)!.entries()].find(([, s]) => s === side)![0];

  it('puts the lane on the top side only, as detected evidence with the written word and its position', () => {
    expect(result.matched).toBe(true);
    const top = result.byEdge.get(edgeOnSide(3))!;
    expect(top.features).toHaveLength(1);
    expect(top.features[0]).toMatchObject({
      kind: 'LANE',
      source: 'DETECTED',
      text: 'Lane',
      page: 1,
    });
    expect(top.features[0]!.regionPt).toBeTruthy();
    for (const side of [0, 1, 2]) expect(result.byEdge.get(edgeOnSide(side))!.features).toEqual([]);
  });

  it('never turns a lane into road frontage by itself: it asks about that side', () => {
    const plan = planRoles(withRoles(edges), result);
    expect(plan.suggestions.size).toBe(0);
    expect(plan.question!.edgeIds).toEqual([edgeOnSide(3)]);
    expect(plan.question!.text).toContain('not treated as a road unless you say so');
  });

  it('does not attach the road named in the drawing, whose position was not read, to any side', () => {
    expect(result.unplaced).toEqual([{ kind: 'ROAD', text: 'Road(RDA)' }]);
  });

  it('shows nothing when the survey reading found no lettering at all', () => {
    const none = sideEvidence({ edges, corners: CORNERS, page: 1, pageSize: PAGE, fields: [] });
    expect([...none.byEdge.values()].every((e) => e.features.length === 0)).toBe(true);
  });

  it('reports no evidence when the land cannot be tied to the survey corners', () => {
    const r = sideEvidence({
      edges: edges.slice(0, 3),
      corners: CORNERS,
      page: 1,
      pageSize: PAGE,
      fields: FIELDS,
    });
    expect(r.matched).toBe(false);
    expect(r.byEdge.size).toBe(0);
  });

  it("shows the customer's own road mark as theirs, separate from what was detected", () => {
    const r = sideEvidence({
      edges,
      corners: CORNERS,
      page: 1,
      pageSize: PAGE,
      fields: FIELDS,
      marks: [
        { segment: 3, kind: 'ACCESS_LANE' },
        { segment: 1, kind: 'MAIN_ROAD' },
      ],
    });
    const top = r.byEdge.get(edgeOnSide(3))!.features;
    expect(top).toHaveLength(1); // the detected "Lane" is not repeated beside the customer's own mark
    expect(top[0]).toMatchObject({ kind: 'LANE', source: 'CUSTOMER' });
    expect(r.byEdge.get(edgeOnSide(1))!.features[0]).toMatchObject({
      kind: 'ROAD',
      source: 'CUSTOMER',
    });
  });

  it('treats a gate as a feature, never as a role or as access', () => {
    const gate: FieldLike = {
      key: 'gate',
      value: 'Gate',
      original_text: 'Gate',
      page_number: 1,
      region: [0.45, 0.228, 0.48, 0.238],
    };
    const r = sideEvidence({ edges, corners: CORNERS, page: 1, pageSize: PAGE, fields: [gate] });
    const top = r.byEdge.get(edgeOnSide(3))!;
    expect(top.features[0]).toMatchObject({ kind: 'GATE' });
    expect(planRoles(withRoles(edges), r).suggestions.size).toBe(0);
  });
});

describe('suggested roles from synthetic plans', () => {
  type Pt = [number, number];
  /** A plan is a ring of page points and the things written beside some of its sides. */
  const run = (
    ring: Pt[],
    beside: Record<number, string>,
    roles: Record<number, string> = {},
    turn = 0,
  ) => {
    const spin = ([x, y]: Pt) => {
      const a = (turn * Math.PI) / 180;
      return {
        x: 300 + (x - 300) * Math.cos(a) - (y - 400) * Math.sin(a),
        y: 400 + (x - 300) * Math.sin(a) + (y - 400) * Math.cos(a),
      };
    };
    const corners = ring.map(spin);
    const centre = {
      x: corners.reduce((s, p) => s + p.x, 0) / corners.length,
      y: corners.reduce((s, p) => s + p.y, 0) / corners.length,
    };
    const features = Object.entries(beside).map(([side, kind]) => {
      const a = corners[Number(side)]!;
      const b = corners[(Number(side) + 1) % corners.length]!;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const away = Math.hypot(mid.x - centre.x, mid.y - centre.y);
      const x = mid.x + ((mid.x - centre.x) / away) * 14;
      const y = mid.y + ((mid.y - centre.y) / away) * 14;
      return {
        id: `f${side}`,
        kind,
        text: kind,
        page_number: 1,
        method: 'PDF_TEXT',
        region: [(x - 6) / 600, (y - 4) / 800, (x + 6) / 600, (y + 4) / 800],
        rotation_deg: null,
        confidence: 'MEDIUM',
        classification: 'NEEDS_REVIEW',
        evidence: 'Text written on the plan',
        warnings: [],
      };
    });
    const edges = landEdges(corners);
    const evidence = sideEvidence({
      edges,
      corners,
      page: 1,
      pageSize: { width: 600, height: 800 },
      features: features as never,
    });
    const sides = matchEdgesToSides(edges, corners)!;
    const id = (side: number) => [...sides.entries()].find(([, s]) => s === side)![0];
    const saved = Object.fromEntries(Object.entries(roles).map(([s, r]) => [id(Number(s)), r]));
    const plan = planRoles(withRoles(edges, saved), evidence);
    return {
      plan,
      id,
      roles: ring.map((_, s) => plan.suggestions.get(id(s))?.role ?? null),
    };
  };
  const SQUARE: Pt[] = [
    [200, 300],
    [400, 300],
    [400, 500],
    [200, 500],
  ];
  const EXPECTED = ['ROAD_FRONTAGE', 'SIDE', 'REAR', 'SIDE'];

  it.each([0, 17, 90, 133, 245])('names all four sides from a road, turned %i degrees', (turn) => {
    const { roles, plan } = run(SQUARE, { 0: 'ROAD', 2: 'NEIGHBOUR' }, {}, turn);
    expect(roles).toEqual(EXPECTED);
    expect(plan.question).toBeNull();
  });

  it('names an irregular parcel from its shape', () => {
    const lot: Pt[] = [
      [210, 300],
      [390, 320],
      [430, 520],
      [180, 480],
    ];
    expect(run(lot, { 0: 'ROAD' }).roles).toEqual(EXPECTED);
  });

  it.each(['LANE', 'PATH'])('asks about a %s instead of calling it the road', (kind) => {
    const { roles, plan, id } = run(SQUARE, { 1: kind, 3: 'NEIGHBOUR' });
    expect(roles).toEqual([null, null, null, null]);
    expect(plan.question!.edgeIds).toEqual([id(1)]);
  });

  it('after the customer picks the path side, the rest follow', () => {
    const { roles, plan, id } = run(SQUARE, { 1: 'PATH' }, { 1: 'ROAD_FRONTAGE' });
    expect(roles).toEqual(['SIDE', null, 'SIDE', 'REAR']);
    expect(plan.question).toBeNull();
    expect(plan.suggestions.get(id(3))!.confidence).toBe('MEDIUM');
  });

  it('prefers a written road to a lane, and still says the lane is there', () => {
    const { roles, plan, id } = run(SQUARE, { 0: 'ROAD', 1: 'LANE' });
    expect(roles).toEqual(EXPECTED);
    expect(plan.suggestions.get(id(1))!.basis).toContain('lane is also written beside it');
  });

  it('asks which road is the front when there are two', () => {
    const { roles, plan } = run(SQUARE, { 0: 'ROAD', 1: 'ROAD' });
    expect(roles).toEqual([null, null, null, null]);
    expect(plan.question!.edgeIds).toHaveLength(2);
  });

  it('leaves a second road side to the customer once the front is chosen', () => {
    const { roles, plan, id } = run(SQUARE, { 0: 'ROAD', 1: 'ROAD' }, { 0: 'ROAD_FRONTAGE' });
    expect(roles[1]).toBeNull();
    expect(plan.asks.has(id(1))).toBe(true);
  });

  it('suggests nothing when the plan has no road, lane or path, however many walls and gates', () => {
    const { roles, plan } = run(SQUARE, { 0: 'GATE', 1: 'WALL', 2: 'FENCE', 3: 'NEIGHBOUR' });
    expect(roles).toEqual([null, null, null, null]);
    expect(plan.question!.edgeIds).toHaveLength(4);
  });

  it('leaves a side open when the shape does not settle it', () => {
    const bent: Pt[] = [
      [200, 300],
      [300, 300],
      [400, 330],
      [400, 500],
      [200, 500],
    ];
    const { roles, plan, id } = run(bent, { 0: 'ROAD' });
    expect(roles[1]).toBeNull();
    expect(plan.asks.has(id(1))).toBe(true);
  });
});
