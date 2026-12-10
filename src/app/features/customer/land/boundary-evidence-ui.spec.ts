import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { EMPTY, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { RuntimeConfigService } from '../../../core/config/runtime-config.service';
import { toMetricExterior } from '../boundary/boundary-geometry';
import { CustomerApi, LandEdge, LandGeometry } from '../customer-api';
import { V3Api } from '../plans/v3/v3-api';
import { matchEdgesToSides } from './boundary-evidence';
import { sideContext, thumbnailShape } from './edge-thumbnail';
import { LandPage } from './land-page';

/** The real plan's closed outline and lettering, as the survey reader returned them (see boundary-evidence.spec). */
const PAGE = { width: 595, height: 842 };
const CORNERS = (
  [
    [0.2956, 0.2197],
    [0.2403, 0.3541],
    [0.4703, 0.4013],
    [0.5435, 0.268],
  ] as const
).map(([x, y]) => ({ x: x * PAGE.width, y: y * PAGE.height }));

const field = (key: string, value: string, region: number[] | null) => ({
  key,
  value,
  original_text: value,
  page_number: 1,
  method: 'PDF_TEXT',
  region,
  classification: 'NEEDS_REVIEW',
});

function edgesWith(roles: Record<string, string> = {}): LandEdge[] {
  const ring = toMetricExterior(CORNERS, 0.3);
  return ring.map((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    return {
      edgeId: `edge-${i + 1}`,
      start: [p.x, p.y],
      end: [q.x, q.y],
      lengthM: Math.hypot(q.x - p.x, q.y - p.y),
      gridBearingDeg: 0,
      parentEdgeId: null,
      role: roles[`edge-${i + 1}`] ?? 'UNASSIGNED',
    } as LandEdge;
  });
}

const LAND = {
  landRevisionId: 'rev-1',
  projectId: 'proj-1',
  revisionNumber: 1,
  exterior: toMetricExterior(CORNERS, 0.3),
  coordinateSystem: {
    type: 'LOCAL_METRIC',
    unit: 'METRE',
    origin: { x: 0, y: 0 },
    xDirection: 'EAST',
    yDirection: 'NORTH',
  },
  areaM2: 700,
  edgeCount: 4,
  surveyId: 'survey-1',
  createdAtUtc: '2026-12-04T00:00:00Z',
  geometryDigest: 'sha256:abc',
  provenance: 'SURVEY_BOUNDARY',
} as unknown as LandGeometry;

const draftContent = (frontage: unknown[] = []) => ({
  schema: 1,
  page: 1,
  closed: true,
  points: CORNERS.map((p) => ({ ...p, origin: 'DETECTED' })),
  references: [],
  dimensions: [],
  frontage,
  north: { status: 'UNKNOWN', pageAngleDeg: null },
  note: '',
});

interface Setup {
  fields?: ReturnType<typeof field>[];
  features?: unknown[];
  withSurvey?: boolean;
  frontage?: unknown[];
  roles?: Record<string, string>;
  /** No traced corners were saved; the reading may still carry the outline it detected. */
  noDraft?: boolean;
  outline?: readonly { x: number; y: number }[];
}

async function render(opts: Setup = {}) {
  const fields = opts.fields ?? [
    field('access_lane', 'Lane', [0.37264, 0.21858, 0.40351, 0.23124]),
    field('road', 'Road(RDA)', null),
  ];
  let roles = opts.roles ?? {};
  const setLandEdgeRole = vi.fn((_p: string, edgeId: string, _rev: string, role: string) => {
    roles = { ...roles, [edgeId]: role };
    return of(edgesWith(roles));
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: RuntimeConfigService,
        useValue: { config: () => ({ map: { provider: 'none', publicToken: '' } }) },
      },
      {
        provide: CustomerApi,
        useValue: {
          getLand: () => of(opts.withSurvey === false ? { ...LAND, surveyId: null } : LAND),
          getLandEdges: () => of(edgesWith(roles)),
          getProjectLifecycle: () =>
            of({ milestones: [{ code: 'LAND_CONFIRMED', satisfied: true }] }),
          setLandEdgeRole,
          getSurveyExtraction: () =>
            of({
              extraction: {
                createdAtUtc: '',
                extractionId: 'x1',
                method: 'PDF',
                outcome: 'COMPLETED',
                evidence: {
                  fields,
                  pages: [
                    {
                      page_number: 1,
                      width: PAGE.width,
                      height: PAGE.height,
                      text_source: 'PDF_TEXT',
                    },
                  ],
                  ...(opts.features || opts.outline
                    ? {
                        drawing: {
                          ...(opts.features ? { features: opts.features } : {}),
                          ...(opts.outline
                            ? {
                                page_number: 1,
                                outline: {
                                  status: 'DRAFT_CLOSED',
                                  points: opts.outline.map((p) => [
                                    p.x / PAGE.width,
                                    p.y / PAGE.height,
                                  ]),
                                },
                              }
                            : {}),
                        },
                      }
                    : {}),
                },
              },
            }),
          getSurveyBoundaryDraft: () =>
            of(
              opts.noDraft
                ? { version: 0, draft: null }
                : {
                    version: 1,
                    draft: {
                      extractionId: 'x1',
                      updatedAtUtc: '',
                      content: draftContent(opts.frontage),
                    },
                  },
            ),
          getSurveyPageImage: () => EMPTY,
        },
      },
      { provide: V3Api, useValue: { envelope: () => EMPTY } },
    ],
  });
  const f = TestBed.createComponent(LandPage);
  f.componentRef.setInput('id', 'proj-1');
  await f.whenStable();
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  // The card number of the side the plan's "Lane" is beside: the side from the third corner back to the first.
  const sides = matchEdgesToSides(edgesWith(), CORNERS)!;
  const topEdge = [...sides.entries()].find(([, s]) => s === 3)![0];
  const topCard = Number(topEdge.split('-')[1]);
  return { f, el, setLandEdgeRole, topCard, topEdge };
}

const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('Survey evidence on the boundary role cards', () => {
  it('shows the lane as detected evidence and asks about it instead of suggesting a role', async () => {
    const { el, topCard } = await render();
    const card = el.querySelector(`[data-testid="edge-evidence-${topCard}"]`)!;
    expect(text(card)).toContain('Detected from survey');
    expect(text(card)).toContain('“Lane” beside this side');
    expect(el.querySelector('[data-testid^="suggestion-confirm-"]')).toBeNull();
    expect(text(el.querySelector('[data-testid="frontage-question"]'))).toContain(
      `Side ${topCard}`,
    );
    expect(el.querySelector('[data-testid="confirm-all"]')).toBeNull();
    expect(
      el.querySelector(`[data-testid="edge-card-${topCard}"] [data-testid="thumb-lane"]`),
    ).toBeTruthy();
  });

  it('answering the question saves that side, and the rest can be confirmed together', async () => {
    const { f, el, setLandEdgeRole, topEdge } = await render();
    (el.querySelector('[data-testid="frontage-question"] button') as HTMLButtonElement).click();
    await f.whenStable();
    f.detectChanges();
    expect(setLandEdgeRole).toHaveBeenCalledWith('proj-1', topEdge, 'rev-1', 'ROAD_FRONTAGE');
    expect(el.querySelectorAll('[data-testid^="suggestion-confirm-"]')).toHaveLength(3);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    (el.querySelector('[data-testid="confirm-all"] button') as HTMLButtonElement).click();
    await f.whenStable();
    f.detectChanges();
    expect(setLandEdgeRole.mock.calls.map((c) => c[3]).sort()).toEqual([
      'REAR',
      'ROAD_FRONTAGE',
      'SIDE',
      'SIDE',
    ]);
    expect(navigate).toHaveBeenCalledWith(['/app/projects', 'proj-1', 'requirements']);
  });

  it('says "Not identified — please confirm manually" for every other side and never invents a feature', async () => {
    const { el, topCard } = await render();
    for (const n of [1, 2, 3, 4].filter((n) => n !== topCard)) {
      expect(text(el.querySelector(`[data-testid="not-identified-${n}"]`))).toBe(
        'Not identified — please confirm manually',
      );
      expect(
        el.querySelector(`[data-testid="edge-card-${n}"] [data-testid="thumb-unknown"]`),
      ).toBeTruthy();
      expect(el.querySelector(`[data-testid="suggestion-${n}"]`)).toBeNull();
    }
    expect(el.querySelector('[data-testid="thumb-road"]')).toBeNull();
  });

  it('Confirm saves the suggested role through the existing role call, then reads as confirmed by the customer', async () => {
    const { f, el, setLandEdgeRole, topCard, topEdge } = await render({
      features: [feature('r1', 'ROAD', 'Road', [0.37264, 0.21858, 0.40351, 0.23124])],
    });
    (
      el.querySelector(`[data-testid="suggestion-confirm-${topCard}"]`) as HTMLButtonElement
    ).click();
    await f.whenStable();
    f.detectChanges();
    expect(setLandEdgeRole).toHaveBeenCalledWith('proj-1', topEdge, 'rev-1', 'ROAD_FRONTAGE');
    expect(setLandEdgeRole).toHaveBeenCalledTimes(1);
    expect(text(el.querySelector(`[data-testid="suggestion-confirmed-${topCard}"]`))).toContain(
      'Confirmed by customer',
    );
    expect(el.querySelector(`[data-testid="suggestion-confirm-${topCard}"]`)).toBeNull();
  });

  it('Change saves nothing and moves the customer to the role choice', async () => {
    const { f, el, setLandEdgeRole, topCard } = await render({
      features: [feature('r1', 'ROAD', 'Road', [0.37264, 0.21858, 0.40351, 0.23124])],
    });
    (el.querySelector(`[data-testid="suggestion-change-${topCard}"]`) as HTMLButtonElement).click();
    await f.whenStable();
    f.detectChanges();
    expect(setLandEdgeRole).not.toHaveBeenCalled();
    expect(el.querySelector(`[data-testid="suggestion-${topCard}"]`)).toBeTruthy();
  });

  it('shows a gate as an entrance feature on the thumbnail and suggests no role for it', async () => {
    const { el, topCard } = await render({
      fields: [field('gate', 'Gate', [0.45, 0.228, 0.48, 0.238])],
    });
    expect(
      el.querySelector(`[data-testid="edge-card-${topCard}"] [data-testid="thumb-gate"]`),
    ).toBeTruthy();
    expect(text(el.querySelector(`[data-testid="edge-evidence-${topCard}"]`))).toContain(
      'A gate is an entrance, not a boundary role.',
    );
    expect(el.querySelector(`[data-testid="suggestion-${topCard}"]`)).toBeNull();
  });

  it("shows the customer's own road mark as theirs", async () => {
    const { el, topCard } = await render({
      fields: [],
      frontage: [{ segment: 3, kind: 'MAIN_ROAD' }],
    });
    const card = el.querySelector(`[data-testid="edge-evidence-${topCard}"]`)!;
    expect(text(card)).toContain('Confirmed by customer');
    expect(text(card)).not.toContain('Detected from survey');
    expect(
      el.querySelector(`[data-testid="edge-card-${topCard}"] [data-testid="thumb-road"]`),
    ).toBeTruthy();
    expect(
      el.querySelector(`[data-testid="edge-card-${topCard}"] [data-testid="thumb-lane-marking"]`),
    ).toBeTruthy();
  });

  it('does not offer to confirm a role the customer already chose differently', async () => {
    const top = [...matchEdgesToSides(edgesWith(), CORNERS)!.entries()].find(
      ([, side]) => side === 3,
    )![0];
    const { el, topCard } = await render({ roles: { [top]: 'REAR' } });
    expect(el.querySelector(`[data-testid="edge-evidence-${topCard}"]`)).toBeTruthy();
    expect(el.querySelector(`[data-testid="suggestion-${topCard}"]`)).toBeNull();
    expect(el.querySelector(`[data-testid="suggestion-confirmed-${topCard}"]`)).toBeNull();
    expect(el.querySelector(`[data-testid="not-identified-${topCard}"]`)).toBeNull();
  });

  it('uses the detected outline when the traced corners were never saved', async () => {
    const { el, topCard } = await render({ noDraft: true, outline: CORNERS });
    expect(text(el.querySelector(`[data-testid="edge-evidence-${topCard}"]`))).toContain(
      '“Lane” beside this side',
    );
    expect(el.querySelector('[data-testid="frontage-question"]')).toBeTruthy();
  });

  it('attaches nothing when the detected outline is not the shape of the saved land', async () => {
    const other = CORNERS.map((p, i) => (i === 2 ? { x: p.x + 60, y: p.y + 40 } : p));
    const { el } = await render({ noDraft: true, outline: other });
    expect(el.querySelector('[data-testid^="edge-evidence-"]')).toBeNull();
    expect(el.querySelector('[data-testid^="suggestion-"]')).toBeNull();
    expect(el.querySelector('[data-testid="frontage-question"]')).toBeNull();
  });

  it('shows no plan evidence at all when the land did not come from a survey', async () => {
    const { el } = await render({ withSurvey: false });
    expect(el.querySelector('[data-testid^="edge-evidence-"]')).toBeNull();
    expect(el.querySelector('[data-testid="thumb-unknown"]')).toBeNull();
    expect(el.querySelectorAll('[data-testid^="edge-card-"]')).toHaveLength(4);
  });
});

describe('Matching plan corners to land sides', () => {
  /** A land saved before boundaries were turned square: page Y flipped and scaled, nothing else. */
  const asDrawn = CORNERS.map((p) => ({
    x: (p.x - Math.min(...CORNERS.map((q) => q.x))) * 0.3,
    y: (Math.max(...CORNERS.map((q) => q.y)) - p.y) * 0.3,
  }));
  const edgesOf = (ring: readonly { x: number; y: number }[]) =>
    ring.map((p, i) => ({
      edgeId: `e${i}`,
      start: [p.x, p.y],
      end: [ring[(i + 1) % ring.length]!.x, ring[(i + 1) % ring.length]!.y],
    }));

  it('works for land saved as drawn and for land saved square to the axes, with the same sides', () => {
    const before = matchEdgesToSides(edgesOf(asDrawn), CORNERS)!;
    const after = matchEdgesToSides(edgesOf(toMetricExterior(CORNERS, 0.3)), CORNERS)!;
    expect(before).not.toBeNull();
    expect(after).not.toBeNull();
    // The same page side has the same length in both.
    const lengths = (edges: ReturnType<typeof edgesOf>, sides: Map<string, number>) =>
      edges
        .map((e) => [
          sides.get(e.edgeId)!,
          Math.hypot(e.end[0]! - e.start[0]!, e.end[1]! - e.start[1]!),
        ])
        .sort((m, n) => m[0]! - n[0]!)
        .map((x) => x[1]!);
    const a = lengths(edgesOf(asDrawn), before);
    const b = lengths(edgesOf(toMetricExterior(CORNERS, 0.3)), after);
    a.forEach((length, i) => expect(b[i]).toBeCloseTo(length, 2));
  });
});

describe('Side symbols on the thumbnail', () => {
  const shape = thumbnailShape(edgesWith(), 0.32)!;
  const id = 'edge-1';

  it('a road is a wide strip with lane markings; a lane is a narrower strip without them', () => {
    const road = sideContext(shape, id, [{ kind: 'ROAD', along: null }], true)!;
    const lane = sideContext(shape, id, [{ kind: 'LANE', along: null }], true)!;
    expect(road.strip?.kind).toBe('ROAD');
    expect(road.strip?.mark).not.toBeNull();
    expect(lane.strip?.kind).toBe('LANE');
    expect(lane.strip?.mark).toBeNull();
    const width = (points: string) => {
      const p = points.split(' ').map((s) => s.split(',').map(Number) as [number, number]);
      return Math.hypot(p[3]![0] - p[0]![0], p[3]![1] - p[0]![1]);
    };
    expect(width(road.strip!.points)).toBeGreaterThan(width(lane.strip!.points) * 2);
  });

  it('the symbols lie outside the land, so the land shape and the gold edge are untouched', () => {
    const ctx = sideContext(shape, id, [{ kind: 'ROAD', along: null }], true)!;
    const poly = shape.points.split(' ').map((s) => s.split(',').map(Number) as [number, number]);
    const inside = (x: number, y: number) => {
      let c = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i]!;
        const [xj, yj] = poly[j]!;
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
      }
      return c;
    };
    const pts = ctx
      .strip!.points.split(' ')
      .map((s) => s.split(',').map(Number) as [number, number]);
    expect(pts.every(([x, y]) => !inside(x, y))).toBe(true);
  });

  it('wall, fence, neighbour and gate each get their own symbol; an unread side gets only a question mark', () => {
    const ctx = sideContext(
      shape,
      id,
      [
        { kind: 'WALL', along: null },
        { kind: 'NEIGHBOUR', along: null },
        { kind: 'GATE', along: 0.3 },
      ],
      true,
    )!;
    expect(ctx.wall).not.toBeNull();
    expect(ctx.neighbour).not.toBeNull();
    expect(ctx.gates).toHaveLength(1);
    expect(ctx.fence).toBeNull();
    expect(ctx.unknown).toBeNull();
    expect(sideContext(shape, id, [{ kind: 'FENCE', along: null }], true)!.fence).not.toBeNull();
    const none = sideContext(shape, id, [], true)!;
    expect(none.unknown).not.toBeNull();
    expect(none.strip).toBeNull();
  });

  it('draws no question mark when the plan was not read', () => {
    expect(sideContext(shape, id, [], false)!.unknown).toBeNull();
  });
});

const feature = (
  id: string,
  kind: string,
  text: string,
  region: number[],
  extra: Record<string, unknown> = {},
) => ({
  id,
  kind,
  text,
  page_number: 1,
  method: kind === 'WALL' ? 'LEGEND_SYMBOL' : 'PDF_TEXT',
  region,
  rotation_deg: null,
  confidence: 'MEDIUM',
  classification: 'NEEDS_REVIEW',
  evidence: kind === 'WALL' ? 'Mark defined by the plan legend' : 'Text written on the plan',
  warnings: [],
  ...extra,
});

describe('Several features from the survey reader on one side', () => {
  // Real-plan positions: the lane and two gates above the top side, wall marks on the top side, "Road(RDA)" turned
  // beside the right side, an owner label to the left.
  const FEATURES = [
    feature('f1', 'LANE', 'Lane', [0.37264, 0.21858, 0.40351, 0.23124]),
    feature('f2', 'GATE', 'Gate', [0.353, 0.24, 0.377, 0.247]),
    feature('f3', 'WALL', 'W', [0.43, 0.246, 0.438, 0.253]),
    feature('f4', 'WALL', 'W', [0.5, 0.261, 0.509, 0.267], { confidence: 'HIGH' }),
    feature('f5', 'ROAD', 'Road(RDA)', [0.5447, 0.3317, 0.5791, 0.3768], {
      rotation_deg: -69.7,
      confidence: 'LOW',
    }),
    feature('f6', 'NEIGHBOUR', 'Firstname Placeholder', [0.165, 0.269, 0.26, 0.289], {
      confidence: 'LOW',
    }),
  ];

  it('shows a lane, a gate and a wall together on the side they are beside, wall marks counted once', async () => {
    const { el, topCard } = await render({ features: FEATURES });
    const card = el.querySelector(`[data-testid="edge-card-${topCard}"]`)!;
    for (const kind of ['lane', 'gate', 'wall']) {
      expect(card.querySelector(`[data-testid="feature-${topCard}-${kind}"]`)).toBeTruthy();
      expect(card.querySelector(`[data-testid="thumb-${kind}"]`)).toBeTruthy();
    }
    expect(text(card.querySelector(`[data-testid="feature-${topCard}-wall"]`))).toContain('×2');
    expect(text(card)).toContain('A gate is an entrance, not a boundary role.');
    // Only the written road makes a frontage; the lane side follows from the shape like the others.
    expect(el.querySelectorAll('[data-testid^="suggestion-confirm-"]')).toHaveLength(4);
    expect(text(card)).not.toContain('Road frontage.');
    expect(el.querySelector('[data-testid="confirm-all"]')).toBeTruthy();
  });

  it('attaches the turned road to its own side and the owner label to another, never both to one', async () => {
    const { el, topCard } = await render({ features: FEATURES });
    const where = (kind: string) =>
      [1, 2, 3, 4].filter((n) => el.querySelector(`[data-testid="feature-${n}-${kind}"]`));
    expect(where('road')).toHaveLength(1);
    expect(where('neighbour')).toHaveLength(1);
    expect(where('road')[0]).not.toBe(topCard);
    expect(where('road')[0]).not.toBe(where('neighbour')[0]);
    expect(text(el.querySelector(`[data-testid="feature-${where('road')[0]}-road"]`))).toContain(
      'This does not show legal access',
    );
    expect(
      text(el.querySelector(`[data-testid="feature-${where('neighbour')[0]}-neighbour"]`)),
    ).toContain('not verified ownership');
    expect(text(el.querySelector(`[data-testid="feature-${where('road')[0]}-road"]`))).toContain(
      'Low confidence',
    );
  });

  it('reads the features in preference to the older lettering fields and shows no re-read note', async () => {
    const { el } = await render({ features: FEATURES });
    expect(el.querySelector('[data-testid="evidence-reread"]')).toBeNull();
  });

  it('with an older reading, offers to read the same plan again without changing anything', async () => {
    const { el, setLandEdgeRole } = await render();
    expect(text(el.querySelector('[data-testid="evidence-reread"]'))).toContain(
      'Read the same plan again',
    );
    expect(setLandEdgeRole).not.toHaveBeenCalled();
  });

  it('says what the plan shows but could not place on one side, instead of guessing', async () => {
    const { el } = await render({
      features: [feature('f9', 'ROAD', 'Road', [0.9, 0.1, 0.95, 0.12])],
    });
    expect(text(el.querySelector('[data-testid="evidence-unplaced"]'))).toContain('Road “Road”');
    expect(el.querySelector('[data-testid^="suggestion-confirm-"]')).toBeNull();
  });
});

describe('Symbols for the new feature kinds and for several features on one side', () => {
  const shape = thumbnailShape(edgesWith(), 0.4)!;
  const id = 'edge-1';
  const f = (kind: string, along: number | null = null) => ({ kind, along }) as never;

  it('a street line, a reservation and an undefined mark each get their own symbol', () => {
    const ctx = sideContext(shape, id, [f('STREET_LINE'), f('RESERVATION'), f('UNKNOWN')], true)!;
    expect(ctx.streetLine).not.toBeNull();
    expect(ctx.reservation).not.toBeNull();
    expect(ctx.undefinedMark).not.toBeNull();
    expect(ctx.strip).toBeNull();
    expect(ctx.unknown).toBeNull();
  });

  it('a road, a wall, a gate and a neighbour on one side are stacked outward and never overlap', () => {
    const ctx = sideContext(
      shape,
      id,
      [f('ROAD'), f('WALL'), f('GATE', 0.4), f('NEIGHBOUR')],
      true,
    )!;
    expect(ctx.strip?.kind).toBe('ROAD');
    expect(ctx.wall).not.toBeNull();
    expect(ctx.gates).toHaveLength(1);
    expect(ctx.neighbour).not.toBeNull();
    const dist = (x: number, y: number) => {
      const s = shape.segments.find((q) => q.edgeId === id)!;
      const dx = s.x2 - s.x1;
      const dy = s.y2 - s.y1;
      return Math.abs(dx * (s.y1 - y) - (s.x1 - x) * dy) / Math.hypot(dx, dy);
    };
    const first = (points: string) =>
      points.split(' ').map((p) => p.split(',').map(Number) as [number, number]);
    const stripNear = Math.min(...first(ctx.strip!.points).map(([x, y]) => dist(x, y)));
    const stripFar = Math.max(...first(ctx.strip!.points).map(([x, y]) => dist(x, y)));
    const neighbourNear = Math.min(...first(ctx.neighbour!).map(([x, y]) => dist(x, y)));
    const wallAt = dist(ctx.wall!.x1, ctx.wall!.y1);
    expect(wallAt).toBeLessThan(stripNear);
    expect(neighbourNear).toBeGreaterThanOrEqual(stripFar - 1e-6);
  });
});

describe('Presentation: canvas symbols, compact cards and collapsed evidence', () => {
  const FEATURES = [
    feature('f1', 'LANE', 'Lane', [0.37264, 0.21858, 0.40351, 0.23124]),
    feature('f2', 'GATE', 'Gate', [0.353, 0.24, 0.377, 0.247]),
    feature('f3', 'WALL', 'W', [0.43, 0.246, 0.438, 0.253]),
    feature('f5', 'ROAD', 'Road(RDA)', [0.5447, 0.3317, 0.5791, 0.3768], {
      rotation_deg: -69.7,
      confidence: 'LOW',
    }),
    feature('f6', 'NEIGHBOUR', 'Firstname Placeholder', [0.165, 0.269, 0.26, 0.289], {
      confidence: 'LOW',
    }),
  ];

  it('draws what the plan shows on the main canvas, beside the sides it was matched to, with a key', async () => {
    const { el } = await render({ features: FEATURES });
    const canvas = el.querySelector('svg[role="img"][aria-label^="Authoritative land boundary"]')!;
    const groups = canvas.querySelectorAll('g.bm-sym');
    // The lane/gate/wall side, the road side and the neighbour side: three sides, never one group for the whole plan.
    expect(groups.length).toBe(3);
    expect(canvas.querySelectorAll('.sym-strip').length).toBe(2);
    expect(canvas.querySelectorAll('.sym-gate').length).toBe(1);
    expect(canvas.querySelectorAll('.sym-wall').length).toBe(1);
    expect(canvas.querySelectorAll('.sym-neighbour').length).toBe(1);
    const key = text(el.querySelector('[data-testid="canvas-key"]'));
    expect(key).toContain('Road');
    expect(key).toContain('Lane');
    expect(key).toContain('Gate');
    expect(key).toContain('no legal access');
  });

  it('draws only the lettering an older reading found, and no gate or wall it never recognised', async () => {
    const { el } = await render();
    expect(el.querySelectorAll('g.bm-sym').length).toBe(1);
    expect(el.querySelectorAll('.sym-gate, .sym-wall').length).toBe(0);
  });

  it('keeps warnings visible and puts the long wording and crops in a collapsed section', async () => {
    const { el, topCard } = await render({ features: FEATURES });
    const card = el.querySelector(`[data-testid="edge-card-${topCard}"]`)!;
    const details = card.querySelector(
      `[data-testid="evidence-details-${topCard}"]`,
    ) as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(text(details.querySelector('summary'))).toContain('View survey evidence');
    // The warnings are outside the collapsed section.
    const summary = card.querySelector(`[data-testid="feature-${topCard}-gate"]`)!;
    expect(details.contains(summary)).toBe(false);
    expect(text(summary)).toContain('entrance, not a boundary role');
    // The long wording is inside it.
    expect(text(details)).toContain('beside this side (page 1)');
    expect(text(details)).toContain('Detected from survey');
    // Confirm and Change stay outside it.
    const confirm = card.querySelector(`[data-testid="suggestion-confirm-${topCard}"]`)!;
    expect(details.contains(confirm)).toBe(false);
  });

  it('marks the canvas column to stay in view on a desktop-size window', async () => {
    const { el } = await render({ features: FEATURES });
    expect(
      el
        .querySelector('[data-testid="land-canvas-column"]')
        ?.classList.contains('bm-canvas-column'),
    ).toBe(true);
  });
});

describe('Land Intelligence card', () => {
  const FEATURES = [
    feature('f1', 'LANE', 'Lane', [0.37264, 0.21858, 0.40351, 0.23124]),
    feature('f2', 'GATE', 'Gate', [0.353, 0.24, 0.377, 0.247]),
    feature('f2b', 'GATE', 'Gate', [0.36, 0.25, 0.38, 0.257]),
    feature('f3', 'WALL', 'W', [0.43, 0.246, 0.438, 0.253]),
    feature('f5', 'ROAD', 'Road(RDA)', [0.5447, 0.3317, 0.5791, 0.3768], {
      rotation_deg: -69.7,
      confidence: 'LOW',
    }),
  ];
  const stat = (el: HTMLElement, key: string) =>
    el.querySelector(`[data-testid="land-stat-${key}"]`)?.textContent?.trim();

  it('counts what this project’s own survey reading found, and the sides of its own land', async () => {
    const { el } = await render({ features: FEATURES });
    expect(stat(el, 'sides')).toBe('4');
    expect(stat(el, 'roads')).toBe('1');
    expect(stat(el, 'lanes')).toBe('1');
    expect(stat(el, 'gates')).toBe('2');
    expect(stat(el, 'walls')).toBe('1');
    // Nothing found for neighbours, so no neighbour tile is invented.
    expect(stat(el, 'neighbours')).toBeUndefined();
  });

  it('shows only the side count and roles set when no survey reading is available', async () => {
    const { el } = await render({ features: [] });
    expect(stat(el, 'sides')).toBe('4');
    expect(stat(el, 'gates')).toBeUndefined();
  });

  it('labels the picture as decorative, not a generated design', async () => {
    const { el } = await render({ features: FEATURES });
    const card = el.querySelector('[data-testid="land-intelligence"]')!;
    const img = card.querySelector('img')!;
    expect(img.getAttribute('alt')).toBe('');
    expect(img.getAttribute('src')).toContain('/media/workspace/');
    expect(text(card)).toContain('Illustration');
    expect(text(card.querySelector('[data-testid="land-intelligence-note"]'))).toContain(
      'decorative, not a design generated',
    );
  });
});
