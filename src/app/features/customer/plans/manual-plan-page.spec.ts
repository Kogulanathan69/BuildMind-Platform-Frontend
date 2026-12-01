import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { SAMPLE, uid } from '../../../shared/plan/plan-sample';
import { CustomerApi } from '../customer-api';
import { ManualPlanPage } from './manual-plan-page';

@Component({ template: '' })
class Stub {}

const land = {
  landRevisionId: SAMPLE.landRevisionId,
  projectId: SAMPLE.projectId,
  revisionNumber: 1,
  exterior: [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 15 },
    { x: 0, y: 15 },
  ],
  coordinateSystem: {
    type: 'localCartesian',
    unit: 'm',
    origin: { x: 0, y: 0 },
    xDirection: 'right',
    yDirection: 'up',
  },
  areaM2: 300,
  edgeCount: 4,
  surveyId: null,
  createdAtUtc: 'x',
  geometryDigest: 'd',
  provenance: 'DEMO',
};
const requirements = {
  revisionId: SAMPLE.requirementsRevisionId,
  projectId: SAMPLE.projectId,
  revisionNumber: 1,
  schemaVersion: '1',
  catalogueVersion: 'c',
  floorCount: 1,
  groundFloorRooms: [
    { roomType: 'living', count: 1 },
    { roomType: 'bedroom', count: 2 },
  ],
  additionalSpaces: [],
  relationships: [],
  designMethod: 'MANUAL',
  createdAtUtc: 'x',
};
const notFound = () => new AppError({ kind: 'not-found', message: 'nf', status: 404 });

describe('ManualPlanPage', () => {
  let fixture: ComponentFixture<ManualPlanPage>;
  let api: Record<string, ReturnType<typeof vi.fn>>;

  async function render(overrides: Record<string, unknown> = {}) {
    api = {
      getLand: vi.fn(() => of(land)),
      getRequirements: vi.fn(() => of(requirements)),
      createManualPlan: vi.fn(() => of({ planId: uid(777) })),
      ...overrides,
    };
    TestBed.configureTestingModule({
      imports: [ManualPlanPage],
      providers: [
        provideRouter([{ path: '**', component: Stub }]),
        { provide: CustomerApi, useValue: api },
      ],
    });
    fixture = TestBed.createComponent(ManualPlanPage);
    fixture.componentRef.setInput('id', SAMPLE.projectId);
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
    [...root().querySelectorAll('button')].find((b) => label.test(b.textContent ?? '')) as
      HTMLButtonElement | undefined;
  const widthInput = (n: number) => root().querySelectorAll<HTMLInputElement>('ul input')[n]!;
  async function type(el: HTMLInputElement, value: string) {
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  }

  it('lists one width field per requested room and draws the draft without saving anything', async () => {
    await render();
    expect(root().querySelectorAll('ul input')).toHaveLength(3);
    expect(text()).toContain('Bedroom 1 width (m)');
    expect(text()).toContain('Bedroom 2 width (m)');
    expect(root().querySelectorAll('polygon[role="button"]')).toHaveLength(3);
    expect(text()).toContain('not saved');
    expect(api['createManualPlan']).not.toHaveBeenCalled();
  });

  it('redraws when a width changes', async () => {
    await render();
    const right = () =>
      root().querySelectorAll('polygon[role="button"]')[2]!.getAttribute('points');
    const before = right();
    await type(widthInput(0), '5');
    expect(right()).not.toBe(before);
  });

  it('sends the geometry for the exact revisions on screen, then opens the plan editor', async () => {
    await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    button(/Check and open in the editor/)!.click();
    await settle();
    const [projectId, geometry, summary] = api['createManualPlan']!.mock.calls[0]!;
    expect(projectId).toBe(SAMPLE.projectId);
    expect(geometry.landRevisionId).toBe(SAMPLE.landRevisionId);
    expect(geometry.requirementsRevisionId).toBe(SAMPLE.requirementsRevisionId);
    expect(geometry.floors[0].rooms).toHaveLength(3);
    expect(summary).toBe('Manual 2D draft floor plan');
    expect(navigate).toHaveBeenCalledWith(['/app/projects', SAMPLE.projectId, 'plans', uid(777)]);
  });

  it('will not send an unusable draft', async () => {
    await render();
    await type(widthInput(1), '0');
    expect(text()).toContain('Bedroom 1 needs a width of more than 0 m.');
    expect(button(/Check and open in the editor/)!.disabled).toBe(true);
  });

  it('explains a refused layout in plain language and keeps the draft', async () => {
    await render({
      createManualPlan: vi.fn(() =>
        throwError(
          () =>
            new AppError({
              kind: 'validation',
              message: 'raw',
              code: 'MANUAL_PLAN_VALIDATION_FAILED',
              status: 422,
            }),
        ),
      ),
    });
    button(/Check and open in the editor/)!.click();
    await settle();
    expect(text()).toContain('The planner could not accept this layout');
    expect(text()).not.toContain('MANUAL_PLAN_VALIDATION_FAILED');
    expect(button(/Reload land and requirements/)).toBeUndefined();
    expect(root().querySelectorAll('ul input')).toHaveLength(3);
  });

  it('409 says this changed since you opened it and reloads only when asked', async () => {
    await render({
      createManualPlan: vi.fn(() =>
        throwError(
          () =>
            new AppError({
              kind: 'conflict',
              message: 'x',
              code: 'STALE_INPUT_REVISIONS',
              status: 409,
            }),
        ),
      ),
    });
    button(/Check and open in the editor/)!.click();
    await settle();
    expect(text()).toContain('This changed since you opened it');
    expect(api['createManualPlan']).toHaveBeenCalledTimes(1);
    expect(api['getLand']).toHaveBeenCalledTimes(1);
    button(/Reload land and requirements/)!.click();
    await settle();
    expect(api['getLand']).toHaveBeenCalledTimes(2);
    expect(api['createManualPlan']).toHaveBeenCalledTimes(1);
  });

  it('shows what is missing when there is no land or no requirements', async () => {
    await render({ getLand: vi.fn(() => throwError(notFound)) });
    expect(text()).toContain('Planning prerequisites are incomplete');
    expect(text()).toContain('Required · Confirmed land');
    expect(text()).toContain('Complete · Requirements');
    expect(root().querySelector('bm-plan-canvas')).toBeNull();
  });

  it('shows a load failure with Retry', async () => {
    await render({
      getRequirements: vi.fn(() =>
        throwError(() => new AppError({ kind: 'server', message: 'Down', status: 500 })),
      ),
    });
    expect(text()).toContain('Down');
  });
});
