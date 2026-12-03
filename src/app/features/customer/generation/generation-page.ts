import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  signal,
  effect,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, of, throwError } from 'rxjs';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { PlanCanvas } from '../plans/plan-canvas';
import { formatArea } from '../../../shared/plan/architectural-drawing';
import { EnvelopeViewer } from '../envelope/envelope-viewer';
import { EnvelopeView, V3Alternative, V3Api, V3GenerationOutcome } from '../plans/v3/v3-api';
import { CompareAlternatives } from './compare-alternatives';
import { V3Alternatives } from './v3-alternatives';
import { FeasibilityCard } from './feasibility-card';
import {
  CustomerApi,
  GenerationJob,
  LandGeometry,
  LayoutCandidate,
  RequirementsSnapshot,
} from '../customer-api';

@Component({
  selector: 'bm-generation-page',
  imports: [
    RouterLink,
    Button,
    FormAlert,
    ErrorState,
    Skeleton,
    CompareAlternatives,
    PlanCanvas,
    FeasibilityCard,
    EnvelopeViewer,
    V3Alternatives,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './generation-page.html',
  styleUrl: './generation-page.css',
})
export class GenerationPage {
  readonly id = input.required<string>();
  protected readonly Math = Math;
  private readonly api = inject(CustomerApi);
  private readonly v3 = inject(V3Api);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  protected readonly land = signal<LandGeometry | null>(null);
  protected readonly requirements = signal<RequirementsSnapshot | null>(null);
  protected readonly job = signal<GenerationJob | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly generating = signal(false);
  protected readonly selecting = signal<string | null>(null);
  /** WP06: the project's buildable envelope, or the reason it cannot be computed yet. */
  protected readonly envelope = signal<EnvelopeView | null>(null);
  protected readonly envelopeMessage = signal<string | null>(null);
  /** WP08: what the V3 engine reported for the finished run, in its own words. */
  protected readonly v3Outcome = signal<V3GenerationOutcome | null>(null);
  constructor() {
    // Load again when the route switches to another project on the same page.
    effect(() => {
      this.id();
      untracked(() => this.load());
    });
  }
  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      land: this.api
        .getLand(this.id())
        .pipe(
          catchError((error: AppError) =>
            error.kind === 'not-found' ? of(null) : throwError(() => error),
          ),
        ),
      requirements: this.api
        .getRequirements(this.id())
        .pipe(
          catchError((error: AppError) =>
            error.kind === 'not-found' ? of(null) : throwError(() => error),
          ),
        ),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.land.set(value.land);
          this.requirements.set(value.requirements);
          this.loading.set(false);
          if (value.land) this.loadEnvelope();
        },
        error: (error: AppError) => {
          this.error.set(error);
          this.loading.set(false);
        },
      });
  }
  /** The envelope is read, never computed in the browser; a project that is not ready says why. */
  protected loadEnvelope(): void {
    this.envelopeMessage.set(null);
    this.v3
      .envelope(this.id())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (view) => this.envelope.set(view),
        error: (error: AppError) => {
          this.envelope.set(null);
          this.envelopeMessage.set(
            error.code === 'PROJECT_CONTEXT_NOT_READY'
              ? 'The buildable envelope needs a confirmed land boundary with a road frontage and side roles on every edge.'
              : error.message,
          );
        },
      });
  }

  /** True once a job reports the V3 engine: the V3 views are shown only for a V3 run. */
  protected isV3(job: GenerationJob): boolean {
    return (job.algorithmVersion ?? '').includes('/3');
  }

  protected loadV3Outcome(job: GenerationJob): void {
    this.v3
      .generationOutcome(this.id(), job.jobId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (outcome) => this.v3Outcome.set(outcome),
        error: () => this.v3Outcome.set(null),
      });
  }

  protected chooseV3(job: GenerationJob, alternative: V3Alternative): void {
    this.selecting.set(alternative.alternativeId);
    this.actionError.set(null);
    this.api
      .selectLayout(this.id(), job.jobId, alternative.planId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (plan) =>
          void this.router.navigate(['/app/projects', this.id(), 'plans', plan.planId]),
        error: (error: AppError) => {
          this.actionError.set(error.message);
          this.selecting.set(null);
        },
      });
  }

  protected roomTotal(): number {
    return this.requirements()?.groundFloorRooms.reduce((n, r) => n + r.count, 0) ?? 0;
  }
  protected generate(): void {
    const land = this.land(),
      requirements = this.requirements();
    if (!land || !requirements) return;
    this.generating.set(true);
    this.actionError.set(null);
    const key = crypto.randomUUID();
    this.api
      .startGeneration(
        this.id(),
        land.landRevisionId,
        requirements.revisionId,
        Math.floor(Math.random() * 2147483647),
        key,
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (job) => {
          this.job.set(job);
          this.generating.set(false);
          if (this.isV3(job)) this.loadV3Outcome(job);
        },
        error: (error: AppError) => {
          this.actionError.set(error.message);
          this.generating.set(false);
        },
      });
  }
  /** Level shown for each candidate (ground floor until the person switches). */
  protected readonly shownLevel = signal<Readonly<Record<string, number>>>({});
  protected firstFloor(candidate: LayoutCandidate) {
    const level = this.shownLevel()[candidate.candidateId] ?? 0;
    return candidate.geometry.floors.find((f) => f.level === level) ?? candidate.geometry.floors[0];
  }
  protected showLevel(candidate: LayoutCandidate, level: number): void {
    this.shownLevel.update((m) => ({ ...m, [candidate.candidateId]: level }));
  }
  /** Server value, shown cleanly (a legacy job may report 44.25000000000001). */
  protected grossArea(candidate: LayoutCandidate): string {
    return formatArea(candidate.metrics.floorAreaM2);
  }
  protected levelName(level: number): string {
    return level === 0 ? 'Ground floor' : level === 1 ? 'First floor' : `Floor ${level + 1}`;
  }
  protected points(points: readonly { x: number; y: number }[]): string {
    return points.map((p) => `${p.x},${p.y}`).join(' ');
  }
  protected centre(points: readonly { x: number; y: number }[]) {
    return points.length
      ? {
          x: points.reduce((n, p) => n + p.x, 0) / points.length,
          y: points.reduce((n, p) => n + p.y, 0) / points.length,
        }
      : { x: 0, y: 0 };
  }
  protected select(job: GenerationJob, candidate: LayoutCandidate): void {
    this.selecting.set(candidate.candidateId);
    this.actionError.set(null);
    this.api
      .selectLayout(this.id(), job.jobId, candidate.candidateId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (plan) =>
          void this.router.navigate(['/app/projects', this.id(), 'plans', plan.planId]),
        error: (error: AppError) => {
          this.actionError.set(error.message);
          this.selecting.set(null);
        },
      });
  }
}
