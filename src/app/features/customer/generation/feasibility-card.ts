import { displayMeasure } from '../../../shared/format/area.pipe';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { CustomerApi, Feasibility } from '../customer-api';

interface StatusWording {
  readonly label: string;
  readonly detail: string;
}

/** Plain wording for the four statuses on develop. None of them says a layout is approved. */
const STATUS: Readonly<Record<string, StatusWording>> = {
  FEASIBLE: {
    label: 'Enough area (layout not checked)',
    detail:
      'The buildable area is at least the area your requested rooms need. This compares areas only: whether the rooms can be arranged inside the shape of your land is answered by the layout check.',
  },
  INFEASIBLE: {
    label: 'Looks too small',
    detail:
      'The buildable area is smaller than the area your requested rooms need. Fewer or smaller rooms may help.',
  },
  NEEDS_REVIEW: {
    label: 'Needs a closer look',
    detail: 'The check could not reach a clear answer. Review the notes below.',
  },
  UNSUPPORTED: {
    label: 'Cannot be checked yet',
    detail: 'This kind of plot or requirement is not supported by the area check.',
  },
};

const FAILURES: Readonly<Record<string, { heading: string; message: string; reload?: boolean }>> = {
  GENERATION_POLICY_UNAVAILABLE: {
    heading: 'The area check is not available yet',
    message:
      'The planner has no sizing policy configured, so it cannot estimate anything. Nothing was guessed.',
  },
  STALE_INPUT_REVISIONS: {
    heading: 'This changed since you opened it',
    message: 'Your land or requirements changed. Reload to check the latest.',
    reload: true,
  },
  LAND_REVISION_MISSING: {
    heading: 'Confirm your land first',
    message: 'The check needs a confirmed land boundary.',
  },
  REQUIREMENTS_REVISION_MISSING: {
    heading: 'Save your requirements first',
    message: 'The check needs a saved requirements revision.',
  },
};

const area = (value: number | null): string =>
  value === null ? 'Not checked' : `${displayMeasure(value)} m²`;

/**
 * A quick pre-design estimate: is the plot, after setbacks, big enough for the rooms asked for? Areas only. It is
 * read-only (nothing is saved) and not a plan or an approval.
 */
@Component({
  selector: 'bm-feasibility-card',
  imports: [Button, FormAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './feasibility-card.html',
  styleUrl: './feasibility-card.css',
})
export class FeasibilityCard {
  readonly projectId = input.required<string>();
  readonly landRevisionId = input.required<string>();
  readonly requirementsRevisionId = input.required<string>();
  readonly reload = output<void>();

  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly loading = signal(false);
  protected readonly result = signal<Feasibility | null>(null);
  protected readonly failure = signal<{
    heading: string;
    message: string;
    reload?: boolean;
  } | null>(null);
  protected readonly area = area;

  protected wording(status: string): StatusWording {
    return STATUS[status] ?? { label: 'Estimate returned', detail: status };
  }

  protected check(): void {
    this.loading.set(true);
    this.failure.set(null);
    this.api
      .assessFeasibility(this.projectId(), {
        landRevisionId: this.landRevisionId(),
        requirementsRevisionId: this.requirementsRevisionId(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.result.set(result);
          this.loading.set(false);
        },
        error: (error: AppError) => {
          this.loading.set(false);
          this.result.set(null);
          this.failure.set(
            (error.code && FAILURES[error.code]) ||
              (error.kind === 'conflict'
                ? FAILURES['STALE_INPUT_REVISIONS']!
                : { heading: 'The area check did not complete', message: error.message }),
          );
        },
      });
  }
}
