import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { SAMPLE, samplePlan, sampleFloor, uid } from '../../../shared/plan/plan-sample';
import { CustomerApi } from '../customer-api';
import { PlanEditApi } from './plan-edit-api';
import { PlanPage } from './plan-page';
import { V3Api } from './v3/v3-api';

/** A saved plan whose ground floor holds the sample rooms and whose first floor holds differently named ones. */
function twoFloorPlan() {
  const plan = samplePlan();
  const base = sampleFloor();
  const upper = {
    ...base,
    id: uid(11),
    level: 1,
    rooms: base.rooms.map((r, i) => ({ ...r, id: uid(400 + i), name: 'Upper ' + r.name })),
  };
  (plan.geometry.floors as unknown[]).push(upper);
  return plan;
}

describe('PlanPage floor tabs', () => {
  let fixture: ComponentFixture<PlanPage>;

  const createCandidate = vi.fn(() => NEVER);

  async function render(plan: ReturnType<typeof samplePlan>) {
    createCandidate.mockClear();
    const api = {
      getPlan: vi.fn(() => of(plan)),
      listPlanVersions: vi.fn(() => of([])),
    };
    TestBed.configureTestingModule({
      imports: [PlanPage],
      providers: [
        provideRouter([]),
        { provide: CustomerApi, useValue: api },
        { provide: PlanEditApi, useValue: { createCandidate } },
        {
          provide: V3Api,
          useValue: {
            revisions: () => throwError(() => new AppError({ kind: 'config', message: 'V3 off' })),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(PlanPage);
    fixture.componentRef.setInput('id', SAMPLE.projectId);
    fixture.componentRef.setInput('planId', SAMPLE.planId);
    await settle();
  }
  async function settle() {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const root = () => fixture.nativeElement as HTMLElement;
  const tabs = () => root().querySelector('[data-testid="floor-tabs"]');
  const tab = (label: string) =>
    [...(tabs()?.querySelectorAll('button') ?? [])].find((b) => b.textContent?.trim() === label);
  const roomNames = () =>
    [...root().querySelectorAll('polygon[aria-label^="Room "]')].map((p) =>
      p.getAttribute('aria-label')!.replace(/^Room /, ''),
    );

  it('has no floor tabs for a single-floor plan', async () => {
    await render(samplePlan());
    expect(tabs()).toBeNull();
  });

  it('shows the ground floor first, with both floors offered', async () => {
    await render(twoFloorPlan());
    expect(tab('Ground floor')?.getAttribute('aria-pressed')).toBe('true');
    expect(tab('First floor')?.getAttribute('aria-pressed')).toBe('false');
    expect(roomNames().some((n) => n.startsWith('Living room'))).toBe(true);
    expect(roomNames().some((n) => n.startsWith('Upper'))).toBe(false);
  });

  it('switches to the first floor and back', async () => {
    await render(twoFloorPlan());
    tab('First floor')!.click();
    await settle();
    expect(tab('First floor')?.getAttribute('aria-pressed')).toBe('true');
    expect(roomNames().every((n) => n.startsWith('Upper'))).toBe(true);
    expect(roomNames().length).toBeGreaterThan(0);

    tab('Ground floor')!.click();
    await settle();
    expect(roomNames().some((n) => n.startsWith('Upper'))).toBe(false);
    expect(roomNames().length).toBeGreaterThan(0);
  });

  async function nudge(roomName: string) {
    const polygon = root().querySelector(`polygon[aria-label^="Room ${roomName}"]`)!;
    polygon.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    polygon.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
    );
    await settle();
  }

  it('sends a ground-floor edit against the ground floor', async () => {
    await render(twoFloorPlan());
    await nudge('Bedroom');
    expect(createCandidate).toHaveBeenCalledTimes(1);
    const request = (createCandidate.mock.calls[0] as unknown as [string, { command: unknown }])[1];
    expect(request.command).toMatchObject({ floorId: SAMPLE.floorId, targetId: SAMPLE.bedroom });
  });

  it('sends a first-floor edit against the first floor, not the ground floor', async () => {
    await render(twoFloorPlan());
    tab('First floor')!.click();
    await settle();
    await nudge('Upper Bedroom');
    expect(createCandidate).toHaveBeenCalledTimes(1);
    const request = (createCandidate.mock.calls[0] as unknown as [string, { command: unknown }])[1];
    expect(request.command).toMatchObject({ floorId: uid(11), targetId: uid(402) });
  });
});
