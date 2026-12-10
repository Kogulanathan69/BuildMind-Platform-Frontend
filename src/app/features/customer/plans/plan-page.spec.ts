import { V3Api } from './v3/v3-api';
import { PLAN_MARGIN_M } from './plan-canvas';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { validateEditRequest } from '../../../shared/plan/plan-command.schema';
import { SAMPLE, samplePlan } from '../../../shared/plan/plan-sample';
import { CustomerApi, EditCandidate } from '../customer-api';
import { PlanEditApi } from './plan-edit-api';
import { PlanPage } from './plan-page';

@Component({ template: '' })
class ReportsStub {}

type Mut<T> = { -readonly [K in keyof T]: Mut<T[K]> };

const failure = (kind: AppError['kind'], code: string, status = 422) =>
  new AppError({ kind, message: code, code, status });

function candidateFor(
  plan: ReturnType<typeof samplePlan>,
  overrides: Record<string, unknown> = {},
) {
  const geometry = structuredClone(plan.geometry) as unknown as Mut<typeof plan.geometry>;
  const bedroom = geometry.floors[0]!.rooms[2]!;
  bedroom.polygon = bedroom.polygon.map((p) => ({ ...p, x: p.x + 1 }));
  return {
    baseRevisionId: plan.revisionId,
    candidateGeometry: geometry,
    candidateId: 'cand-1',
    createdAtUtc: '2026-11-30T00:00:00Z',
    diagnostics: [],
    expiresAtUtc: '2026-11-30T00:15:00Z',
    geometryHash: 'cand-hash',
    planId: plan.planId,
    projectId: plan.projectId,
    validation: {
      geometryHash: 'cand-hash',
      geometryValid: true,
      hasBlockingIssues: false,
      regulatoryEvidenceStatus: 'UNVERIFIED',
      requirementsMatch: true,
      validatedAtUtc: '2026-11-30T00:00:00Z',
      validationId: 'val-1',
      validatorVersion: 'test',
    },
    ...overrides,
  } as unknown as EditCandidate;
}

describe('PlanPage editing', () => {
  let plan = samplePlan();
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let edits: { createCandidate: ReturnType<typeof vi.fn> };
  let fixture: ComponentFixture<PlanPage>;

  async function render(createCandidate?: () => Observable<EditCandidate>, overrides = {}) {
    api = {
      getPlan: vi.fn(() => of(plan)),
      listPlanVersions: vi.fn(() => of([])),
      applyEditCandidate: vi.fn(() => of({})),
      rejectEditCandidate: vi.fn(() => of({})),
      confirmPlan: vi.fn(() => of({ confirmationId: 'conf-1' })),
      createReport: vi.fn(() => of({})),
      proposeAiEdit: vi.fn(),
      revertPlan: vi.fn(() => of({})),
      ...overrides,
    };
    edits = { createCandidate: vi.fn(createCandidate ?? (() => of(candidateFor(plan)))) };
    TestBed.configureTestingModule({
      imports: [PlanPage],
      providers: [
        provideRouter([{ path: 'app/projects/:id/reports', component: ReportsStub }]),
        { provide: CustomerApi, useValue: api },
        { provide: PlanEditApi, useValue: edits },
        // V3 studio dependency: V3 is not enabled in these tests (honest unavailable state)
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
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const root = () => fixture.nativeElement as HTMLElement;
  const text = () => root().textContent?.replace(/\s+/g, ' ') ?? '';
  const button = (label: RegExp | string) =>
    [...root().querySelectorAll('button')].find((b) =>
      typeof label === 'string' ? b.textContent?.trim() === label : label.test(b.textContent ?? ''),
    ) as HTMLButtonElement | undefined;
  const room = (name: string) =>
    root().querySelector(`polygon[aria-label^="Room ${name}"]`) as SVGElement;
  async function settle() {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  async function click(b: HTMLElement | undefined) {
    expect(b, 'button exists').toBeTruthy();
    b!.click();
    await settle();
  }
  async function select(name: string) {
    room(name).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
  }
  async function nudgeBedroom() {
    room('Bedroom').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
    );
    await settle();
  }
  const input = (label: RegExp) =>
    [...root().querySelectorAll('label')]
      .find((l) => label.test(l.textContent ?? ''))
      ?.querySelector('input') as HTMLInputElement;
  async function type(el: HTMLInputElement, value: string) {
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  }

  beforeEach(() => {
    plan = samplePlan();
  });

  describe('preview → validate → explicit apply or reject', () => {
    it('only previews when an edit is requested: nothing is saved or applied', async () => {
      await render();
      await nudgeBedroom();
      expect(edits.createCandidate).toHaveBeenCalledTimes(1);
      expect(api['applyEditCandidate']).not.toHaveBeenCalled();
      expect(api['rejectEditCandidate']).not.toHaveBeenCalled();
      expect(api['getPlan']).toHaveBeenCalledTimes(1);
      expect(text()).toContain('Review this change');
      expect(text()).toContain('Preview · not saved');
    });

    it('sends a request that matches the backend command contract, bound to the revision on screen', async () => {
      await render();
      await nudgeBedroom();
      const [projectId, request] = edits.createCandidate.mock.calls[0]!;
      expect(projectId).toBe(SAMPLE.projectId);
      expect(validateEditRequest(request)).toEqual({ valid: true });
      expect(request.baseRevisionId).toBe(plan.revisionId);
      expect(request.planId).toBe(plan.planId);
      expect(request.command).toMatchObject({
        commandType: 'moveRoom',
        targetId: SAMPLE.bedroom,
        floorId: SAMPLE.floorId,
        payload: { deltaX: 0.1, deltaY: 0, neighborPolicy: 'reject' },
      });
    });

    it('shows the validation result and holds Apply until the warning is acknowledged', async () => {
      await render();
      await nudgeBedroom();
      expect(text()).toContain('geometry valid');
      expect(text()).toContain('requirements match');
      const apply = button('Apply this change')!;
      expect(apply.disabled).toBe(true);
      (
        root().querySelector('input[aria-label="Acknowledge edit warnings"]') as HTMLInputElement
      ).click();
      await settle();
      expect(button('Apply this change')!.disabled).toBe(false);
    });

    it('applies the exact candidate with the acknowledgement, then reloads the plan', async () => {
      await render();
      await nudgeBedroom();
      (
        root().querySelector('input[aria-label="Acknowledge edit warnings"]') as HTMLInputElement
      ).click();
      await settle();
      await click(button('Apply this change'));
      expect(api['applyEditCandidate']).toHaveBeenCalledWith(
        SAMPLE.projectId,
        plan.planId,
        'cand-1',
        true,
      );
      expect(api['getPlan']).toHaveBeenCalledTimes(2);
      expect(text()).not.toContain('Review this change');
      expect(text()).toContain('Edit the plan');
    });

    it('rejecting discards the preview and changes nothing', async () => {
      await render();
      await nudgeBedroom();
      await click(button('Reject'));
      expect(api['rejectEditCandidate']).toHaveBeenCalledWith(
        SAMPLE.projectId,
        plan.planId,
        'cand-1',
      );
      expect(api['applyEditCandidate']).not.toHaveBeenCalled();
      expect(api['getPlan']).toHaveBeenCalledTimes(1);
      expect(text()).not.toContain('Review this change');
    });

    it('blocking validation problems can never be applied, even when acknowledged', async () => {
      const blocked = candidateFor(plan);
      await render(() =>
        of({ ...blocked, validation: { ...blocked.validation, hasBlockingIssues: true } }),
      );
      await nudgeBedroom();
      expect(text()).toContain('cannot be applied');
      (
        root().querySelector('input[aria-label="Acknowledge edit warnings"]') as HTMLInputElement
      ).click();
      await settle();
      expect(button('Apply this change')!.disabled).toBe(true);
      expect(button('Reject')!.disabled).toBe(false);
    });

    it('applies without a warning box when the evidence is verified and requirements match', async () => {
      const clean = candidateFor(plan);
      await render(() =>
        of({ ...clean, validation: { ...clean.validation, regulatoryEvidenceStatus: 'VERIFIED' } }),
      );
      await nudgeBedroom();
      expect(root().querySelector('input[aria-label="Acknowledge edit warnings"]')).toBeNull();
      expect(button('Apply this change')!.disabled).toBe(false);
    });

    it('allows one preview at a time: the forms and the canvas are locked while it is open', async () => {
      await render();
      await nudgeBedroom();
      await nudgeBedroom();
      expect(edits.createCandidate).toHaveBeenCalledTimes(1);
      expect(root().querySelector('bm-plan-command-panel')).toBeNull();
    });

    it('shows the preview beside the saved plan', async () => {
      await render();
      await nudgeBedroom();
      expect(root().querySelectorAll('bm-plan-canvas')).toHaveLength(2);
      expect(root().querySelector('svg[aria-label="Preview of the change"]')).toBeTruthy();
    });
  });

  describe('every command from the forms', () => {
    it('previews a room move typed into the form', async () => {
      await render();
      await select('Bedroom');
      await type(input(/Move across/)!, '0.5');
      await type(input(/Move up/)!, '-0.25');
      await click(button('Preview move'));
      expect(edits.createCandidate.mock.calls[0]![1].command).toMatchObject({
        commandType: 'moveRoom',
        payload: { deltaX: 0.5, deltaY: -0.25 },
      });
    });

    it('previews a resize anchored at the room corner (not 0.5, 0.5)', async () => {
      await render();
      await select('Bedroom');
      await type(input(/Width \(%\)/)!, '120');
      await click(button('Preview resize'));
      expect(edits.createCandidate.mock.calls[0]![1].command.payload).toEqual({
        scaleX: 1.2,
        scaleY: 1,
        anchorX: 0,
        anchorY: 5,
        neighborPolicy: 'reject',
      });
    });

    it('previews removing a room, with its doors and windows', async () => {
      await render();
      await select('Bedroom');
      await click(button('Preview removing this room'));
      expect(edits.createCandidate.mock.calls[0]![1].command).toMatchObject({
        commandType: 'removeRoom',
        targetId: SAMPLE.bedroom,
        payload: { removeOrphanOpenings: true },
      });
    });

    it('previews adding a room with a door', async () => {
      await render();
      await click(button('Preview adding this room'));
      const command = edits.createCandidate.mock.calls[0]![1].command;
      expect(command.commandType).toBe('addRoom');
      expect(command.payload.room).toMatchObject({ name: 'New room', type: 'bedroom' });
      expect(command.payload.walls).toHaveLength(4);
      expect(command.payload.openings).toHaveLength(1);
    });

    it('previews a wall thickness change, sending only what changed', async () => {
      await render();
      root()
        .querySelector(`line[aria-label^="Wall"]`)!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle();
      await type(input(/Thickness/)!, '0.3');
      await click(button('Preview wall change'));
      expect(edits.createCandidate.mock.calls[0]![1].command).toMatchObject({
        commandType: 'updateWall',
        payload: { thickness: 0.3 },
      });
      expect(Object.keys(edits.createCandidate.mock.calls[0]![1].command.payload)).toEqual([
        'thickness',
      ]);
    });

    it('previews adding, moving and removing an opening', async () => {
      await render();
      const wall = () => root().querySelector(`line[aria-label^="Wall"]`)!;
      wall().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle();
      await click(button('Preview adding it'));
      expect(edits.createCandidate.mock.calls[0]![1].command.commandType).toBe('addOpening');
      await click(button('Reject'));

      const door = root().querySelector(
        'line[aria-label="Door, 0.9 metres wide, in Living room"]',
      )!;
      door.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle();
      await type(input(/Distance along/)!, '3');
      await click(button('Preview move'));
      expect(edits.createCandidate.mock.calls[1]![1].command).toMatchObject({
        commandType: 'moveOpening',
        targetId: SAMPLE.doorLiving,
        payload: { offset: 3 },
      });
      await click(button('Reject'));

      door.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle();
      await click(button('Preview removing it'));
      expect(edits.createCandidate.mock.calls[2]![1].command).toMatchObject({
        commandType: 'removeOpening',
        targetId: SAMPLE.doorLiving,
        payload: {},
      });
    });
  });

  describe('canvas drag', () => {
    it('a drag releases into a preview request and does not change the drawn plan', async () => {
      await render();
      const svg = root().querySelector('bm-plan-canvas svg')!;
      svg.getBoundingClientRect = () =>
        ({ left: 0, top: 0, width: 120, height: 120 }) as unknown as DOMRect;
      const m = PLAN_MARGIN_M;
      const k = 120 / (9 + 2 * m); // the sample floor spans 0..9 m plus the drawing margin
      const at = (x: number, y: number) => ({ clientX: (x + m) * k, clientY: (9 + m - y) * k });
      const fire = (el: Element, type: string, p: object) =>
        el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...p }));
      const pointsOf = () => room('Bedroom').getAttribute('points');
      const before = pointsOf();
      fire(room('Bedroom'), 'pointerdown', at(2, 7));
      fire(svg, 'pointermove', at(3, 7));
      fire(svg, 'pointerup', at(3, 7));
      await settle();
      expect(edits.createCandidate).toHaveBeenCalledTimes(1);
      expect(edits.createCandidate.mock.calls[0]![1].command.payload).toMatchObject({
        deltaX: 1,
        deltaY: 0,
      });
      // The saved plan is drawn exactly as before the drag: only the preview canvas shows the move.
      expect(pointsOf()).toBe(before);
      expect(api['applyEditCandidate']).not.toHaveBeenCalled();
    });
  });

  describe('failures', () => {
    it('explains a refused preview in plain language, without a retry', async () => {
      await render(() => throwError(() => failure('validation', 'GEOMETRY_OVERLAP')));
      await nudgeBedroom();
      expect(text()).toContain('Rooms would overlap');
      expect(text()).not.toContain('GEOMETRY_OVERLAP');
      expect(button('Reload the plan')).toBeUndefined();
      expect(text()).toContain('Edit the plan');
      expect(edits.createCandidate).toHaveBeenCalledTimes(1);
    });

    it('409 says this changed since you opened it and offers Reload, never retrying by itself', async () => {
      await render(() => throwError(() => failure('conflict', 'REVISION_CONFLICT', 409)));
      await nudgeBedroom();
      expect(text()).toContain('This changed since you opened it');
      expect(edits.createCandidate).toHaveBeenCalledTimes(1);
      expect(api['getPlan']).toHaveBeenCalledTimes(1);
      await click(button('Reload the plan'));
      expect(api['getPlan']).toHaveBeenCalledTimes(2);
      expect(text()).not.toContain('This changed since you opened it');
      expect(edits.createCandidate).toHaveBeenCalledTimes(1);
    });

    it('a conflict while applying discards the preview on Reload', async () => {
      await render(undefined, {
        applyEditCandidate: vi.fn(() =>
          throwError(() => failure('conflict', 'REVISION_CONFLICT', 409)),
        ),
      });
      await nudgeBedroom();
      (
        root().querySelector('input[aria-label="Acknowledge edit warnings"]') as HTMLInputElement
      ).click();
      await settle();
      await click(button('Apply this change'));
      expect(text()).toContain('This changed since you opened it');
      expect(api['applyEditCandidate']).toHaveBeenCalledTimes(1);
      await click(button('Reload the plan'));
      expect(text()).not.toContain('Review this change');
      expect(text()).toContain('Edit the plan');
    });

    it('403 and a contract failure are reported without raw codes', async () => {
      await render(() =>
        throwError(() => failure('forbidden', 'UNAUTHORIZED_PROJECT_ACCESS', 403)),
      );
      await nudgeBedroom();
      expect(text()).toContain('Not allowed');
      expect(text()).not.toContain('UNAUTHORIZED_PROJECT_ACCESS');
    });

    it('shows a load error with Retry', async () => {
      await render(undefined, {
        getPlan: vi.fn(() =>
          throwError(() => new AppError({ kind: 'server', message: 'Down', status: 500 })),
        ),
      });
      expect(text()).toContain('Down');
      expect(root().querySelector('bm-plan-canvas')).toBeNull();
    });

    it('drops a selection that is no longer in the reloaded plan', async () => {
      await render();
      await select('Bedroom');
      expect(text()).toContain('Room: Bedroom');
      const floor = plan.geometry.floors[0]!;
      plan = {
        ...plan,
        geometry: {
          ...plan.geometry,
          floors: [{ ...floor, rooms: floor.rooms.filter((r) => r.id !== SAMPLE.bedroom) }],
        },
      };
      api['getPlan']!.mockReturnValue(of(plan));
      fixture.componentInstance['load']();
      await settle();
      expect(text()).not.toContain('Room: Bedroom');
    });
  });

  describe('confirmation and report', () => {
    it('holds confirmation until the preliminary-layout warning is acknowledged, then uses the exact confirmation', async () => {
      await render();
      const confirm = () => button('Confirm this revision')!;
      expect(confirm().disabled).toBe(true);
      const ack = [...root().querySelectorAll('input[type="checkbox"]')].find((c) =>
        /preliminary planning layout/.test(c.closest('label')?.textContent ?? ''),
      ) as HTMLInputElement;
      ack.click();
      await settle();
      await click(confirm());
      expect(api['confirmPlan']).toHaveBeenCalledWith(SAMPLE.projectId, plan, true);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      await click(button('Create preliminary PDF report'));
      expect(api['createReport']).toHaveBeenCalledWith(SAMPLE.projectId, plan, 'conf-1');
      expect(navigate).toHaveBeenCalledWith(['/app/projects', SAMPLE.projectId, 'reports']);
    });

    it('restores the report action for an already-confirmed revision', async () => {
      plan = {
        ...plan,
        confirmation: {
          confirmationId: 'conf-9',
          projectId: plan.projectId,
          planId: plan.planId,
          confirmedRevisionId: plan.revisionId,
          geometryHash: plan.geometryHash,
          validationId: plan.validation.validationId,
          confirmedAtUtc: '2026-11-30T00:00:00Z',
          warningAcknowledgement: true,
          publication: 'NONE',
          notice: 'n',
        },
      } as unknown as typeof plan;
      await render();
      expect(text()).toContain('This exact plan revision is confirmed.');
      expect(button('Create preliminary PDF report')).toBeTruthy();
      expect(button('Confirm this revision')).toBeUndefined();
    });
  });

  describe('wording', () => {
    it('never calls the layout approved or compliant', async () => {
      await render();
      await nudgeBedroom();
      // Scope change (Team Captain directive, 2026-12-02): a concept 3D model is now in scope; the page must
      // still never claim approval, compliance, Vastu or cost.
      expect(text()).not.toMatch(/\b(approved by|compliant|vastu|cost)\b/i);
      expect(text()).toContain('not a structural design');
      expect(text()).toContain('not an approved building drawing');
    });
  });
});
