import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { CustomerApi, Feasibility } from '../customer-api';
import { FeasibilityCard } from './feasibility-card';

const result = (over: Partial<Feasibility> = {}): Feasibility => ({
  schemaVersion: '1',
  projectId: 'p1',
  landRevisionId: 'l1',
  requirementsRevisionId: 'r1',
  status: 'FEASIBLE',
  landAreaM2: 300,
  buildableAreaM2: 198,
  requiredAreaM2: 52,
  regulatoryEvidenceStatus: 'UNVERIFIED',
  ruleSetVersion: null,
  feasibilityPolicyVersion: 'p-1',
  diagnostics: [],
  persisted: false,
  notice: 'Pre-design area feasibility estimate; not an architectural plan or legal approval.',
  ...over,
});

describe('FeasibilityCard', () => {
  let fixture: ComponentFixture<FeasibilityCard>;
  let api: { assessFeasibility: ReturnType<typeof vi.fn> };
  let reloads = 0;

  async function render(assess: () => unknown = () => of(result())) {
    api = { assessFeasibility: vi.fn(assess) };
    reloads = 0;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FeasibilityCard],
      providers: [{ provide: CustomerApi, useValue: api }],
    });
    fixture = TestBed.createComponent(FeasibilityCard);
    fixture.componentRef.setInput('projectId', 'p1');
    fixture.componentRef.setInput('landRevisionId', 'l1');
    fixture.componentRef.setInput('requirementsRevisionId', 'r1');
    fixture.componentInstance.reload.subscribe(() => reloads++);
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
  async function check() {
    button(/Check area feasibility|Check again/).click();
    await settle();
  }

  it('asks nothing until the person asks, and says it saves nothing', async () => {
    await render();
    expect(api.assessFeasibility).not.toHaveBeenCalled();
    expect(text()).toContain('Nothing is saved');
    expect(text()).toContain('not a plan or an approval');
  });

  it('sends the exact revisions on screen and shows the areas', async () => {
    await render();
    await check();
    expect(api.assessFeasibility).toHaveBeenCalledWith('p1', {
      landRevisionId: 'l1',
      requirementsRevisionId: 'r1',
    });
    expect(text()).toContain('Enough area (layout not checked)');
    expect(text()).toContain('300 m²');
    expect(text()).toContain('198 m²');
    expect(text()).toContain('52 m²');
    expect(text()).toContain('not an architectural plan or legal approval');
    expect(button(/Check again/)).toBeTruthy();
  });

  it('says plainly when the plot looks too small, without claiming anything is approved or rejected by an authority', async () => {
    await render(() => of(result({ status: 'INFEASIBLE', buildableAreaM2: 30 })));
    await check();
    expect(text()).toContain('Looks too small');
    expect(text()).not.toMatch(/\b(approved|compliant|rejected|illegal)\b/i);
  });

  it('shows "Not checked" for areas the server left empty, and notes unverified setbacks', async () => {
    await render(() =>
      of(result({ status: 'NEEDS_REVIEW', buildableAreaM2: null, requiredAreaM2: null })),
    );
    await check();
    expect(text()).toContain('Needs a closer look');
    expect(text().match(/Not checked/g)).toHaveLength(2);
    expect(text()).toContain('not verified against official regulations');
  });

  it('does not add a setback caveat when the evidence is verified, and lists server notes', async () => {
    await render(() =>
      of(
        result({
          regulatoryEvidenceStatus: 'VERIFIED',
          diagnostics: [{ code: 'D1', severity: 'INFO', message: 'Corner plot' }],
        }),
      ),
    );
    await check();
    expect(text()).not.toContain('not verified against official regulations');
    expect(text()).toContain('Corner plot');
  });

  it('explains an unavailable policy and a stale revision in plain words', async () => {
    await render(() =>
      throwError(
        () =>
          new AppError({
            kind: 'server',
            message: 'raw',
            code: 'GENERATION_POLICY_UNAVAILABLE',
            status: 503,
          }),
      ),
    );
    await check();
    expect(text()).toContain('The area check is not available yet');
    expect(text()).not.toContain('GENERATION_POLICY_UNAVAILABLE');
    await render(() =>
      throwError(
        () =>
          new AppError({
            kind: 'conflict',
            message: 'raw',
            code: 'STALE_INPUT_REVISIONS',
            status: 409,
          }),
      ),
    );
    await check();
    expect(text()).toContain('This changed since you opened it');
    button(/Reload land and requirements/).click();
    expect(reloads).toBe(1);
    expect(api.assessFeasibility).toHaveBeenCalledTimes(1);
  });

  it('shows other failures with the server message and keeps no stale result', async () => {
    await render(() =>
      throwError(() => new AppError({ kind: 'server', message: 'Planner offline', status: 503 })),
    );
    await check();
    expect(text()).toContain('Planner offline');
    expect(text()).not.toContain('Enough area (layout not checked)');
  });
});
