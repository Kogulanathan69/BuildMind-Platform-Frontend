import { MeasurePipe } from '../../../shared/format/area.pipe';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import {
  AlternativeComparison,
  CustomerApi,
  GenerationJob,
  LayoutCandidate,
} from '../customer-api';
import { PlanCanvas } from '../plans/plan-canvas';

type Row = AlternativeComparison['alternatives'][number];

interface Column {
  readonly candidate: LayoutCandidate;
  readonly figures: Row | undefined;
}

const COMPARE_MESSAGES: Readonly<Record<string, string>> = {
  GENERATION_NOT_SUCCESSFUL: 'These layouts are not ready to compare yet.',
  NO_CANDIDATES_AVAILABLE: 'There are no layouts to compare.',
};

/**
 * Shows the generated alternatives side by side: each drawing with the planner's own figures
 * (`GET …/generation-jobs/{jobId}/compare`). It is a read-only geometric comparison. Nothing here
 * ranks the layouts as better or worse, and none is marked as approved.
 */
@Component({
  selector: 'bm-compare-alternatives',
  imports: [MeasurePipe, Button, FormAlert, Skeleton, PlanCanvas],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './compare-alternatives.html',
  styleUrl: './compare-alternatives.css',
})
export class CompareAlternatives {
  readonly projectId = input.required<string>();
  readonly job = input.required<GenerationJob>();
  readonly outdated = input(false);
  readonly selecting = input<string | null>(null);
  readonly choose = output<LayoutCandidate>();

  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly comparison = signal<AlternativeComparison | null>(null);
  protected readonly loading = signal(false);
  protected readonly failure = signal<string | null>(null);

  /** Figures are matched to drawings by alternative id; if the ids differ they are taken in order. */
  protected readonly columns = computed<Column[]>(() => {
    const rows = this.comparison()?.alternatives ?? [];
    const byId = new Map(rows.map((r) => [r.alternativeId, r]));
    const allMatch = this.job().candidates.every((c) => byId.has(c.candidateId));
    return this.job().candidates.map((candidate, i) => ({
      candidate,
      figures: allMatch ? byId.get(candidate.candidateId) : rows[i],
    }));
  });
  /** The largest total floor area, only when the alternatives actually differ. */
  protected readonly largest = computed(() => {
    const areas = (this.comparison()?.alternatives ?? []).map((r) => r.totalFloorAreaM2);
    return areas.length > 1 && Math.max(...areas) > Math.min(...areas) ? Math.max(...areas) : null;
  });

  protected load(): void {
    this.loading.set(true);
    this.failure.set(null);
    this.api
      .compareAlternatives(this.projectId(), this.job().jobId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (comparison) => {
          this.comparison.set(comparison);
          this.loading.set(false);
        },
        error: (error: AppError) => {
          this.failure.set((error.code && COMPARE_MESSAGES[error.code]) || error.message);
          this.loading.set(false);
        },
      });
  }
}
