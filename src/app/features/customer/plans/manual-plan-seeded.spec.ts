import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { SAMPLE, sampleFloor, uid } from '../../../shared/plan/plan-sample';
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
  floorCount: 2,
  groundFloorRooms: [{ roomType: 'living', count: 1 }],
  additionalSpaces: [],
  relationships: [],
  designMethod: 'MANUAL',
  createdAtUtc: 'x',
};
const generatedPlanId = uid(900);
const job = {
  jobId: uid(50),
  candidates: [
    {
      candidateId: uid(60),
      rank: 1,
      ordinal: 1,
      metrics: { floorAreaM2: 120 },
      validation: { geometryValid: true, hasBlockingIssues: false },
      geometry: {
        planId: generatedPlanId,
        floors: [sampleFloor(), { ...sampleFloor(), id: uid(11), level: 1 }],
      },
    },
  ],
};
const summary = {
  jobId: job.jobId,
  status: 'Completed',
  outcome: 'Success',
  algorithmVersion: 'bm-architectural-engine/3',
  landRevisionId: SAMPLE.landRevisionId,
  requirementsRevisionId: SAMPLE.requirementsRevisionId,
  createdAtUtc: 'x',
};

describe('ManualPlanPage seeded from the generated layout', () => {
  let fixture: ComponentFixture<ManualPlanPage>;
  let api: Record<string, ReturnType<typeof vi.fn>>;

  async function render(overrides: Record<string, unknown> = {}) {
    api = {
      getLand: vi.fn(() => of(land)),
      getRequirements: vi.fn(() => of(requirements)),
      listGenerationJobs: vi.fn(() => of([summary])),
      getGeneration: vi.fn(() => of(job)),
      selectLayout: vi.fn(() => of({ planId: generatedPlanId })),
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
  const testId = (id: string) => root().querySelector(`[data-testid="${id}"]`);

  it('shows the engine layout read-only, not the browser grid', async () => {
    await render();
    expect(api['getGeneration']).toHaveBeenCalledWith(SAMPLE.projectId, job.jobId);
    expect(text()).toContain('Generated architectural layout');
    expect(testId('seed-rooms')?.querySelectorAll('li').length).toBe(3);
    expect(testId('seed-valid')).not.toBeNull();
    expect(button(/Auto-arrange/)).toBeUndefined();
    expect(button(/Open this layout in the editor/)).toBeDefined();
  });

  it('offers both floors and switches the room list between them', async () => {
    await render();
    expect(button(/Ground floor/)?.getAttribute('aria-pressed')).toBe('true');
    button(/First floor/)!.click();
    await settle();
    expect(button(/First floor/)?.getAttribute('aria-pressed')).toBe('true');
    expect(text()).toContain('First floor · 3 rooms');
  });

  it('opens the saved layout without redrawing it', async () => {
    await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    button(/Open this layout in the editor/)!.click();
    await settle();
    expect(api['selectLayout']).toHaveBeenCalledWith(
      SAMPLE.projectId,
      job.jobId,
      job.candidates[0]!.candidateId,
    );
    expect(api['createManualPlan']).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith([
      '/app/projects',
      SAMPLE.projectId,
      'plans',
      generatedPlanId,
    ]);
  });

  it('continues in the already-saved plan when the layout was opened before', async () => {
    await render({
      selectLayout: vi.fn(() =>
        throwError(
          () =>
            new AppError({
              kind: 'conflict',
              message: 'c',
              status: 409,
              code: 'PLAN_ALREADY_SAVED',
            }),
        ),
      ),
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    button(/Open this layout in the editor/)!.click();
    await settle();
    expect(navigate).toHaveBeenCalledWith([
      '/app/projects',
      SAMPLE.projectId,
      'plans',
      generatedPlanId,
    ]);
  });

  it('falls back to the grid, with a notice, when there is no current successful run', async () => {
    await render({
      listGenerationJobs: vi.fn(() => of([{ ...summary, landRevisionId: uid(999) }])),
    });
    expect(api['getGeneration']).not.toHaveBeenCalled();
    expect(testId('grid-notice')).not.toBeNull();
    expect(testId('seed-rooms')).toBeNull();
  });

  it('lets the customer choose the simple grid instead', async () => {
    await render();
    button(/Use a simple room grid instead/)!.click();
    await settle();
    expect(testId('seed-rooms')).toBeNull();
    expect(button(/Use the generated layout/)).toBeDefined();
  });
});
