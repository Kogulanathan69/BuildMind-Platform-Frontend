import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EMPTY, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { RuntimeConfigService } from '../../../core/config/runtime-config.service';
import { CustomerApi, LandEdge, LandGeometry } from '../customer-api';
import { V3Api } from '../plans/v3/v3-api';
import { thumbnailShape } from './edge-thumbnail';
import { LandPage } from './land-page';

/** An irregular five-sided plot, as the server reports its edges. */
const RING: [number, number][] = [
  [0, 0],
  [20, 0],
  [24, 12],
  [12, 20],
  [0, 15],
];
const EDGES = (roles: string[]): LandEdge[] =>
  RING.map((start, i) => {
    const end = RING[(i + 1) % RING.length]!;
    return {
      edgeId: `edge-${i + 1}`,
      start,
      end,
      lengthM: Math.hypot(end[0] - start[0], end[1] - start[1]),
      gridBearingDeg: 0,
      parentEdgeId: null,
      role: roles[i] ?? 'UNASSIGNED',
    } as LandEdge;
  });

const LAND = {
  landRevisionId: 'rev-1',
  projectId: 'proj-1',
  revisionNumber: 1,
  exterior: RING.map(([x, y]) => ({ x, y })),
  coordinateSystem: {
    type: 'LOCAL_METRIC',
    unit: 'METRE',
    origin: { x: 0, y: 0 },
    xDirection: 'EAST',
    yDirection: 'NORTH',
  },
  areaM2: 330,
  edgeCount: 5,
  surveyId: null,
  createdAtUtc: '2026-12-04T00:00:00Z',
  geometryDigest: 'sha256:abc',
  provenance: 'CUSTOMER_MANUAL',
} as unknown as LandGeometry;

describe('thumbnailShape', () => {
  it('draws any number of edges from the real geometry, with Y flipped for the screen', () => {
    const shape = thumbnailShape(EDGES([]));
    expect(shape?.segments).toHaveLength(5);
    expect(shape?.points.split(' ')).toHaveLength(5);
    expect(shape?.segments[2]).toMatchObject({ x1: 24, y1: -12, x2: 12, y2: -20 });
  });

  it('works for a triangle and for an eight-sided plot', () => {
    const ring = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        edgeId: `e${i}`,
        start: [10 * Math.cos((i / n) * 2 * Math.PI), 10 * Math.sin((i / n) * 2 * Math.PI)] as [
          number,
          number,
        ],
        end: [
          10 * Math.cos(((i + 1) / n) * 2 * Math.PI),
          10 * Math.sin(((i + 1) / n) * 2 * Math.PI),
        ] as [number, number],
      }));
    expect(thumbnailShape(ring(3))?.segments).toHaveLength(3);
    expect(thumbnailShape(ring(8))?.segments).toHaveLength(8);
  });

  it('draws nothing rather than guess when the edges cannot make an outline', () => {
    expect(thumbnailShape([])).toBeNull();
    expect(thumbnailShape(EDGES([]).slice(0, 2))).toBeNull();
    const broken = EDGES([]);
    (broken[0] as { start: number[] }).start = [Number.NaN, 0];
    expect(thumbnailShape(broken)).toBeNull();
  });
});

describe('Boundary role cards with land-shape thumbnails', () => {
  async function render(roles: string[]) {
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
            getLand: () => of(LAND),
            getLandEdges: () => of(EDGES(roles)),
            getProjectLifecycle: () =>
              of({ milestones: [{ code: 'LAND_CONFIRMED', satisfied: true }] }),
          },
        },
        { provide: V3Api, useValue: { envelope: () => EMPTY } },
      ],
    });
    const f = TestBed.createComponent(LandPage);
    f.componentRef.setInput('id', 'proj-1');
    await f.whenStable();
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement };
  }

  it('shows one thumbnail per edge, each with exactly one gold edge, for a five-sided plot', async () => {
    const { el } = await render([]);
    const cards = el.querySelectorAll('[data-testid^="edge-card-"]');
    expect(cards).toHaveLength(5);
    for (const card of Array.from(cards)) {
      expect(card.querySelectorAll('bm-edge-thumbnail line')).toHaveLength(5);
      expect(card.querySelectorAll('[data-testid="thumb-gold-edge"]')).toHaveLength(1);
    }
    const gold = (n: number) =>
      el.querySelector(`[data-testid="edge-card-${n}"] [data-testid="thumb-gold-edge"]`)!;
    // Card 3 highlights edge 3 (24,-12 -> 12,-20) and no other.
    expect(gold(3).getAttribute('x1')).toBe('24');
    expect(gold(3).getAttribute('y2')).toBe('-20');
    expect(gold(1).getAttribute('x1')).toBe('0');
  });

  it('shows the edge id and length on each card', async () => {
    const { el } = await render([]);
    const text = el.querySelector('[data-testid="edge-card-1"]')!.textContent ?? '';
    expect(text).toContain('E1');
    expect(text).toContain('20.0 m');
    expect(
      el.querySelector('[data-testid="edge-card-1"] [data-testid="edge-name"]')?.textContent,
    ).toBe('Side 1');
  });

  it('names sides by number and shows no compass direction without a confirmed orientation', async () => {
    const { el } = await render([]);
    const names = Array.from(el.querySelectorAll('[data-testid="edge-name"]')).map((n) =>
      n.textContent?.trim(),
    );
    expect(names).toEqual(['Side 1', 'Side 2', 'Side 3', 'Side 4', 'Side 5']);
    expect(el.querySelector('[data-testid="edge-card-1"]')?.textContent).not.toMatch(
      /North|South|East|West/,
    );
  });

  it('keeps the coordinate system in collapsed advanced details, not the default view', async () => {
    const { el } = await render([]);
    const adv = el.querySelector('[data-testid="advanced-land-details"]') as HTMLDetailsElement;
    expect(adv).toBeTruthy();
    expect(adv.open).toBe(false);
    expect(adv.querySelector('[data-testid="coordinate-system"]')?.textContent).toContain(
      'LOCAL_METRIC',
    );
    const clone = el.cloneNode(true) as HTMLElement;
    clone.querySelector('[data-testid="advanced-land-details"]')!.remove();
    expect(clone.textContent).not.toMatch(/Coordinate system|Xs*axis|NORTH|EAST/);
  });

  it('selecting a thumbnail highlights that card, and the same edge on the canvas', async () => {
    const { f, el } = await render([]);
    (el.querySelector('[data-testid="edge-card-4"] button.thumb') as HTMLButtonElement).click();
    f.detectChanges();
    const card = (n: number) => el.querySelector(`[data-testid="edge-card-${n}"]`)!;
    expect(card(4).classList.contains('border-accent')).toBe(true);
    expect(card(1).classList.contains('border-accent')).toBe(false);
    expect(card(4).querySelector('button.thumb')?.getAttribute('aria-pressed')).toBe('true');
    const canvasLines = Array.from(el.querySelectorAll('svg[role="img"] line.cursor-pointer'));
    const strokes = canvasLines.map((l) => l.getAttribute('stroke'));
    expect(strokes.filter((s) => s === 'var(--color-focus)')).toHaveLength(1);
    expect(strokes[3]).toBe('var(--color-focus)');
  });

  it('selecting an edge on the canvas highlights its role card and thumbnail', async () => {
    const { f, el } = await render([]);
    const lines = el.querySelectorAll('svg[role="img"] line.cursor-pointer');
    (lines[1] as SVGLineElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    f.detectChanges();
    const card = (n: number) => el.querySelector(`[data-testid="edge-card-${n}"]`)!;
    expect(card(2).classList.contains('border-accent')).toBe(true);
    expect(card(2).querySelector('button.thumb')?.getAttribute('aria-pressed')).toBe('true');
    expect(card(1).classList.contains('border-accent')).toBe(false);
  });

  it('shows a completion indicator only for edges that have a role', async () => {
    const { el } = await render(['ROAD_FRONTAGE', 'SIDE', 'UNASSIGNED', 'REAR', 'UNASSIGNED']);
    const status = (n: number) => el.querySelector(`[data-testid="edge-status-${n}"]`)!.textContent;
    expect(status(1)).toContain('Role assigned');
    expect(status(2)).toContain('Role assigned');
    expect(status(3)).toContain('Role needed');
    expect(status(4)).toContain('Role assigned');
    expect(status(5)).toContain('Role needed');
  });
});
