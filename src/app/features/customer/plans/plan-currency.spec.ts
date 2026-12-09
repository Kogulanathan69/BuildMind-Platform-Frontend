import { TestBed } from '@angular/core/testing';
import { Observable, firstValueFrom, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { samplePlan } from '../../../shared/plan/plan-sample';
import { CustomerApi, ProjectPlan } from '../customer-api';
import { currentPlanRefusal, outdatedMessages, planCurrency } from './plan-currency';
import { PlanExports } from './plan-exports';
import { V3Api } from './v3/v3-api';

const outdated = { current: false, reasons: ['BOUNDARY_ROLES_CHANGED'] };

const apiWith = (answer: () => Observable<unknown>) =>
  ({ getPlanCurrency: vi.fn(answer) }) as unknown as CustomerApi;

describe('plan currency', () => {
  it('says in plain words what changed', () => {
    expect(outdatedMessages(['BOUNDARY_ROLES_CHANGED', 'OUTSIDE_CURRENT_ENVELOPE'])).toEqual([
      'Your boundary roles changed.',
      'The building no longer fits inside the current buildable area.',
    ]);
  });

  it('never treats a failed check as current', async () => {
    const api = apiWith(() => throwError(() => new AppError({ kind: 'server', message: 'x' })));
    const answer = await firstValueFrom(planCurrency(api, 'p', 'plan'));
    expect(answer.current).toBe(false);
    expect(answer.reasons).toEqual(['CHECK_UNAVAILABLE']);
    expect(await currentPlanRefusal(api, 'p', 'plan')).toContain('could not be checked');
  });

  it('does not export a saved plan that no longer matches the planning inputs', async () => {
    const blobs: unknown[] = [];
    const original = URL.createObjectURL;
    URL.createObjectURL = (blob: Blob) => (blobs.push(blob), 'blob:x');
    try {
      TestBed.configureTestingModule({
        imports: [PlanExports],
        providers: [
          { provide: CustomerApi, useValue: apiWith(() => of(outdated)) },
          { provide: V3Api, useValue: null },
        ],
      });
      const fixture = TestBed.createComponent(PlanExports);
      fixture.componentRef.setInput('plan', samplePlan() as unknown as ProjectPlan);
      fixture.detectChanges();
      for (const button of fixture.nativeElement.querySelectorAll('button')) {
        button.click();
        await new Promise((resolve) => setTimeout(resolve));
      }
      await fixture.whenStable();
      fixture.detectChanges();
      expect(blobs).toEqual([]);
      expect(fixture.nativeElement.textContent).toContain('Your boundary roles changed.');
    } finally {
      URL.createObjectURL = original;
    }
  });
});
