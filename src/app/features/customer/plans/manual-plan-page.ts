import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
  effect,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, of, throwError } from 'rxjs';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { CustomerApi, LandGeometry, RequirementsSnapshot } from '../customer-api';
import {
  DEFAULT_DEPTH_M,
  DEFAULT_WALL_THICKNESS_M,
  ManualRoomDraft,
  buildManualGeometry,
  draftFloor,
  draftProblems,
  draftsFromRequirements,
} from './manual-plan';
import { ManualPlanFailure, manualPlanFailure } from './manual-plan-messages';
import { PlanCanvas } from './plan-canvas';

/**
 * Starts a manual plan. The person sets each room's width and the shared depth; the server checks the
 * result against the land and the requirements (`POST …/plans/manual`) and, when it accepts, the same
 * plan editor opens so every further change goes through preview, validation and apply.
 */
@Component({
  selector: 'bm-manual-plan-page',
  imports: [FormsModule, RouterLink, Button, FormAlert, ErrorState, Skeleton, PlanCanvas],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './manual-plan-page.html',
  styleUrl: './manual-plan-page.css',
})
export class ManualPlanPage {
  readonly id = input.required<string>();
  private readonly api = inject(CustomerApi);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly land = signal<LandGeometry | null>(null);
  protected readonly requirements = signal<RequirementsSnapshot | null>(null);
  protected readonly rooms = signal<readonly ManualRoomDraft[]>([]);
  protected readonly depth = signal(DEFAULT_DEPTH_M);
  protected readonly thickness = signal(DEFAULT_WALL_THICKNESS_M);
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly saving = signal(false);
  protected readonly failure = signal<ManualPlanFailure | null>(null);

  protected readonly settings = computed(() => ({
    depth: this.depth(),
    wallThickness: this.thickness(),
  }));
  protected readonly problems = computed(() => draftProblems(this.rooms(), this.settings()));
  private readonly geometry = computed(() => {
    const land = this.land();
    const requirements = this.requirements();
    if (!land || !requirements || this.problems().length) return null;
    return buildManualGeometry({
      projectId: this.id(),
      landRevisionId: land.landRevisionId,
      requirementsRevisionId: requirements.revisionId,
      coordinateSystem: land.coordinateSystem,
      exterior: land.exterior,
      rooms: this.rooms(),
      settings: this.settings(),
    });
  });
  /** Ids change on every build, so the canvas redraws from a stable copy while the inputs are unchanged. */
  protected readonly floor = computed(() => {
    const g = this.geometry();
    return g ? draftFloor(g) : undefined;
  });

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
    this.failure.set(null);
    const orNull = (error: AppError) =>
      error.kind === 'not-found' ? of(null) : throwError(() => error);
    forkJoin({
      land: this.api.getLand(this.id()).pipe(catchError(orNull)),
      requirements: this.api.getRequirements(this.id()).pipe(catchError(orNull)),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ land, requirements }) => {
          this.land.set(land);
          this.requirements.set(requirements);
          this.rooms.set(draftsFromRequirements(requirements?.groundFloorRooms ?? []));
          this.loading.set(false);
        },
        error: (error: AppError) => {
          this.error.set(error);
          this.loading.set(false);
        },
      });
  }

  protected setWidth(index: number, value: number | null): void {
    this.rooms.update((rooms) =>
      rooms.map((room, i) => (i === index ? { ...room, width: Number(value) } : room)),
    );
  }

  protected save(): void {
    const geometry = this.geometry();
    if (!geometry || this.saving()) return;
    this.saving.set(true);
    this.failure.set(null);
    this.api
      .createManualPlan(this.id(), geometry, 'Manual 2D draft floor plan')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (plan) =>
          void this.router.navigate(['/app/projects', this.id(), 'plans', plan.planId]),
        error: (error: AppError) => {
          this.failure.set(manualPlanFailure(error));
          this.saving.set(false);
        },
      });
  }
}
