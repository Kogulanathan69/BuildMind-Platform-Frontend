import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Observable, catchError, firstValueFrom, of } from 'rxjs';
import { CustomerApi } from '../customer-api';

/** Whether a generated layout or saved plan still matches the land, roles, requirements and rules. */
export interface PlanCurrency {
  readonly current: boolean;
  readonly reasons: readonly string[];
}

const CURRENT: PlanCurrency = { current: true, reasons: [] };
/** A check that did not answer is never read as "still current". */
const NOT_CHECKED: PlanCurrency = { current: false, reasons: ['CHECK_UNAVAILABLE'] };

const MESSAGES: Readonly<Record<string, string>> = {
  LAND_CHANGED: 'Your land boundary changed.',
  REQUIREMENTS_CHANGED: 'Your home requirements changed.',
  BOUNDARY_ROLES_CHANGED: 'Your boundary roles changed.',
  SITE_CONTEXT_CHANGED: 'Your site details changed.',
  RULES_CHANGED: 'The planning rules applied to your land changed.',
  PREFERENCES_CHANGED: 'Your design preferences changed.',
  OUTSIDE_CURRENT_ENVELOPE: 'The building no longer fits inside the current buildable area.',
  ENVELOPE_NOT_ESTABLISHED:
    'The buildable area cannot be worked out. Check your land boundary and edge roles.',
  CHECK_UNAVAILABLE: 'This could not be checked against your current land and requirements.',
};

export const outdatedMessages = (reasons: readonly string[]): string[] =>
  reasons.map((code) => MESSAGES[code] ?? 'Your planning inputs changed.');

export function planCurrency(
  api: CustomerApi,
  projectId: string,
  planId: string,
): Observable<PlanCurrency> {
  // Partial test doubles carry no currency reads; the server still refuses outdated writes.
  if (typeof api.getPlanCurrency !== 'function') return of(CURRENT);
  return api.getPlanCurrency(projectId, planId).pipe(catchError(() => of(NOT_CHECKED)));
}

export function generationCurrency(
  api: CustomerApi,
  projectId: string,
  jobId: string,
): Observable<PlanCurrency> {
  if (typeof api.getGenerationCurrency !== 'function') return of(CURRENT);
  return api.getGenerationCurrency(projectId, jobId).pipe(catchError(() => of(NOT_CHECKED)));
}

/** Asked again at the moment of an export: null when allowed, otherwise what to tell the customer. */
export async function currentPlanRefusal(
  api: CustomerApi,
  projectId: string,
  planId: string,
): Promise<string | null> {
  const answer = await firstValueFrom(planCurrency(api, projectId, planId));
  if (answer.current) return null;
  const why = outdatedMessages(answer.reasons).join(' ');
  return answer.reasons.includes('CHECK_UNAVAILABLE')
    ? `${why} Please try again.`
    : `Not exported: this plan is outdated. ${why} Generate new layouts to export a current plan.`;
}

/** The one warning shown wherever an outdated layout or plan is still on screen. */
@Component({
  selector: 'bm-outdated-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      role="alert"
      data-testid="outdated-notice"
      class="rounded-xl border border-warning/60 bg-warning/10 px-4 py-3 text-sm"
    >
      <p class="font-semibold text-text">{{ heading() }}</p>
      <ul class="mt-1 list-disc pl-5 text-muted">
        @for (message of messages(); track message) {
          <li>{{ message }}</li>
        }
      </ul>
      <p class="mt-1 text-muted">
        It is kept for your records, but cannot be selected, edited, confirmed or exported.
      </p>
      <button
        type="button"
        class="mt-2 font-semibold text-accent underline"
        (click)="recheck.emit()"
      >
        Check again
      </button>
    </div>
  `,
})
export class OutdatedNotice {
  readonly currency = input.required<PlanCurrency>();
  readonly subject = input('plan');
  readonly recheck = output<void>();
  protected readonly messages = computed(() => outdatedMessages(this.currency().reasons));
  protected readonly heading = computed(() =>
    this.currency().reasons.includes('CHECK_UNAVAILABLE')
      ? `This ${this.subject()} is on hold`
      : `This ${this.subject()} is outdated`,
  );
}
