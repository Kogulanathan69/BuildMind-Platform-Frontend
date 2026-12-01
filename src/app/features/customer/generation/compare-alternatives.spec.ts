import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { sampleFloor, uid } from '../../../shared/plan/plan-sample';
import { AlternativeComparison, CustomerApi, GenerationJob } from '../customer-api';
import { CompareAlternatives } from './compare-alternatives';

const candidate = (i: number, over: Record<string, unknown> = {}) => ({
  candidateId: uid(100 + i),
  diversitySignature: `s${i}`,
  geometry: {
    schemaVersion: '0.1-draft',
    projectId: 'p',
    planId: 'pl',
    landRevisionId: 'l',
    requirementsRevisionId: 'r',
    coordinateSystem: {
      type: 't',
      unit: 'm',
      origin: { x: 0, y: 0 },
      xDirection: 'right',
      yDirection: 'up',
    },
    floors: [sampleFloor()],
  },
  geometryHash: `h${i}`,
  metrics: { floorAreaM2: 50, footprintAreaM2: 50, roomCount: 3 },
  ordinal: i,
  rank: i,
  validation: {
    diagnostics: [],
    geometryValid: true,
    hasBlockingIssues: false,
    regulatoryEvidenceStatus: 'UNVERIFIED',
    requirementsMatch: true,
    validationId: 'v',
    validatorVersion: '1',
  },
  ...over,
});
const job = (count = 3, over: Record<string, unknown> = {}) =>
  ({
    jobId: uid(1),
    candidates: Array.from({ length: count }, (_, i) => candidate(i + 1)),
    ...over,
  }) as unknown as GenerationJob;

const row = (i: number, total: number) => ({
  alternativeId: uid(100 + i),
  supportedAreaM2: total,
  totalFloorAreaM2: total,
  roomCount: 3,
  wallCount: 11,
  openingCount: 3,
  roomBreakdown: [
    { roomType: 'living', count: 1, totalAreaM2: total / 2 },
    { roomType: 'kitchen', count: 1, totalAreaM2: total / 2 },
  ],
});
const comparison = (rows = [row(1, 40), row(2, 55), row(3, 48)]): AlternativeComparison => ({
  schemaVersion: '1',
  jobId: uid(1),
  projectId: 'p',
  landRevisionId: 'l',
  requirementsRevisionId: 'r',
  alternatives: rows,
  notice: 'Read-only geometric comparison of candidate alternatives; not a regulatory approval.',
});

describe('CompareAlternatives', () => {
  let fixture: ComponentFixture<CompareAlternatives>;
  let api: { compareAlternatives: ReturnType<typeof vi.fn> };
  let chosen: unknown[];

  async function render(
    j: GenerationJob,
    compare?: () => unknown,
    selecting: string | null = null,
  ) {
    TestBed.resetTestingModule();
    api = { compareAlternatives: vi.fn(compare ?? (() => of(comparison()))) };
    TestBed.configureTestingModule({
      imports: [CompareAlternatives],
      providers: [{ provide: CustomerApi, useValue: api }],
    });
    fixture = TestBed.createComponent(CompareAlternatives);
    fixture.componentRef.setInput('projectId', 'p');
    fixture.componentRef.setInput('job', j);
    fixture.componentRef.setInput('selecting', selecting);
    chosen = [];
    fixture.componentInstance.choose.subscribe((c) => chosen.push(c));
    await settle();
  }
  async function settle() {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const root = () => fixture.nativeElement as HTMLElement;
  const text = () => root().textContent?.replace(/\s+/g, ' ') ?? '';
  const button = (label: RegExp) =>
    [...root().querySelectorAll('button')].find((b) =>
      label.test(b.textContent ?? ''),
    ) as HTMLButtonElement;

  it('is hidden when there is nothing to compare', async () => {
    await render(job(1));
    expect(root().querySelector('section')).toBeNull();
    await render(job(0));
    expect(root().querySelector('section')).toBeNull();
  });

  it('asks the planner only when the person asks, then shows every alternative side by side', async () => {
    await render(job());
    expect(api.compareAlternatives).not.toHaveBeenCalled();
    button(/Compare alternatives/).click();
    await settle();
    expect(api.compareAlternatives).toHaveBeenCalledWith('p', uid(1));
    expect(root().querySelectorAll('[role="listitem"]')).toHaveLength(3);
    expect(root().querySelectorAll('bm-plan-canvas')).toHaveLength(3);
    expect(text()).toContain('Alternative 1');
    expect(text()).toContain('Alternative 3');
    expect(text()).toContain('40 m²');
    expect(text()).toContain('55 m²');
    expect(text()).toContain('1 × living');
    expect(root().querySelector('button')?.textContent).not.toContain('Compare alternatives');
  });

  it('marks the largest floor area but never calls any layout better or approved', async () => {
    await render(job());
    button(/Compare alternatives/).click();
    await settle();
    expect(text().match(/· largest/g)).toHaveLength(1);
    const columns = [...root().querySelectorAll('[role="listitem"]')];
    expect(columns[1]!.textContent).toContain('· largest');
    expect(text()).not.toMatch(/\b(best|recommended|approved by|compliant)\b/i);
    expect(text()).toContain('not a regulatory approval');
  });

  it('marks no layout as largest when they are all the same size', async () => {
    await render(job(), () => of(comparison([row(1, 50), row(2, 50), row(3, 50)])));
    button(/Compare alternatives/).click();
    await settle();
    expect(text()).not.toContain('largest');
  });

  it('matches figures to drawings by id, and falls back to order when ids differ', async () => {
    const swapped = comparison([row(3, 48), row(1, 40), row(2, 55)]);
    await render(job(), () => of(swapped));
    button(/Compare alternatives/).click();
    await settle();
    expect([...root().querySelectorAll('[role="listitem"]')][0]!.textContent).toContain('40 m²');
    await render(job(), () =>
      of(
        comparison([
          { ...row(1, 10), alternativeId: 'other-1' },
          { ...row(2, 20), alternativeId: 'other-2' },
          { ...row(3, 30), alternativeId: 'other-3' },
        ]),
      ),
    );
    button(/Compare alternatives/).click();
    await settle();
    expect([...root().querySelectorAll('[role="listitem"]')][2]!.textContent).toContain('30 m²');
  });

  it('says so when an alternative has no figures', async () => {
    await render(job(), () => of(comparison([row(1, 40), row(2, 55)])));
    button(/Compare alternatives/).click();
    await settle();
    expect(text()).toContain('No figures were returned for this alternative.');
  });

  it('selecting from the comparison hands the alternative back, and blocked ones cannot be selected', async () => {
    const j = job(3);
    (
      j.candidates[2] as unknown as { validation: { hasBlockingIssues: boolean } }
    ).validation.hasBlockingIssues = true;
    await render(j);
    button(/Compare alternatives/).click();
    await settle();
    const buttons = [...root().querySelectorAll('button')].filter((b) =>
      /Select this layout/.test(b.textContent ?? ''),
    );
    expect(buttons.map((b) => b.disabled)).toEqual([false, false, true]);
    buttons[1]!.click();
    expect(chosen).toHaveLength(1);
    expect((chosen[0] as { ordinal: number }).ordinal).toBe(2);
  });

  it('explains a refusal in plain words', async () => {
    await render(job(), () =>
      throwError(
        () =>
          new AppError({
            kind: 'conflict',
            message: 'raw',
            code: 'GENERATION_NOT_SUCCESSFUL',
            status: 409,
          }),
      ),
    );
    button(/Compare alternatives/).click();
    await settle();
    expect(text()).toContain('These layouts are not ready to compare yet.');
    expect(text()).not.toContain('GENERATION_NOT_SUCCESSFUL');
    expect(api.compareAlternatives).toHaveBeenCalledTimes(1);
    expect(button(/Compare alternatives/)).toBeTruthy();
  });

  it('shows other failures with the server message', async () => {
    await render(job(), () =>
      throwError(() => new AppError({ kind: 'server', message: 'Planner offline', status: 503 })),
    );
    button(/Compare alternatives/).click();
    await settle();
    expect(text()).toContain('Planner offline');
  });
});
