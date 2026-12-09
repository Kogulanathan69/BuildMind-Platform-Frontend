import { extraFrontageNote, isSavedAtAnAngle } from '../land/land-checks';
import { MeasurePipe } from '../../../shared/format/area.pipe';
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
import { Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, of, throwError } from 'rxjs';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { Icon } from '../../../shared/ui/icon/icon';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { StudioHeroHeader } from '../studio/studio-hero-header';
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
  LandEdge,
  LandGeometry,
  LayoutCandidate,
  RequirementsSnapshot,
} from '../customer-api';
import { AiAgentButton } from '../assistant/ai-agent-button';
import { LayoutCheck } from './layout-check';
import { OutdatedNotice, PlanCurrency, generationCurrency } from '../plans/plan-currency';

/** Translates backend V3 domain reason codes into clear, actionable customer guidance. */
export function friendlyGenerationError(
  reasonCode: string | null | undefined,
  fallback?: string,
): string {
  if (reasonCode?.startsWith('REGULATION_CHECK_FAILED_')) {
    return 'The layouts that could be drawn did not meet a setback rule for this land, so none are shown. Try fewer rooms, or review the road and side roles of your boundary, then generate again.';
  }
  switch (reasonCode) {
    case 'EDGE_ROLE_UNRESOLVED':
      return 'One or more land boundary edges do not have a role assigned (Road frontage, Side, or Rear). Open Land and location to assign every edge, then return here to generate layouts.';
    case 'PROJECT_CONTEXT_NOT_READY':
      return 'The buildable envelope needs a confirmed land boundary with a road frontage and side/rear roles on every edge.';
    case 'ENVELOPE_EMPTY':
      return 'No buildable area remained after applying setbacks to this plot. Check your boundary dimensions and edge roles.';
    case 'INSUFFICIENT_DIVERSITY':
      return 'The current plot and room program left no valid layout. Try reducing room counts or adding a floor, and check your boundary roles.';
    case 'REQUIREMENTS_INFEASIBLE':
      return 'Your saved requirements do not fit the buildable area of your land, so layouts cannot be generated yet. Open Home Requirements, choose one of the suggested selections or reduce rooms, and save again. Your draft is kept.';
    case 'REQUIREMENTS_DEPENDENCY_UNMET':
      return 'A staircase or balcony needs more floors than your requirements have. Open Home Requirements and add a floor or remove it, then save again. Your draft is kept.';
    case 'BUILDABLE_AREA_INSUFFICIENT':
      return 'The rooms you asked for do not fit inside the buildable area left after the setbacks. Open Home Requirements and reduce the number of rooms (or add a floor), then generate again. Your draft is kept.';
    case 'UPPER_FLOOR_LAYOUT_UNSATISFIABLE':
      return 'The upper floor cannot hold the rooms placed on it. Open Home Requirements and move or remove some rooms, then generate again. Your draft is kept.';
    case 'FOOTPRINT_EXCEEDS_CAPACITY':
      return 'The home would cover more of the land than the plot-coverage limit allows. Open Home Requirements and reduce the ground-floor rooms or add a floor, then generate again.';
    case 'GFA_EXCEEDS_CAPACITY':
      return 'The total floor area of the home would be above the floor-area limit for this land. Open Home Requirements and reduce the rooms or floors, then generate again.';
    case 'GENERATION_UNSUCCESSFUL':
      return 'BuildMind could not generate valid layouts for the current land and requirements. Check that every boundary edge has a role and that your room program fits the buildable area.';
    default:
      return (
        fallback ||
        'Layout generation could not be completed. Review your land and requirements and try again.'
      );
  }
}

@Component({
  selector: 'bm-generation-page',
  imports: [
    MeasurePipe,
    AiAgentButton,
    RouterLink,
    Button,
    Icon,
    FormAlert,
    ErrorState,
    Skeleton,
    StudioHeroHeader,
    CompareAlternatives,
    PlanCanvas,
    FeasibilityCard,
    EnvelopeViewer,
    V3Alternatives,
    OutdatedNotice,
    LayoutCheck,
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
  protected readonly edges = signal<readonly LandEdge[]>([]);
  protected readonly edgesLoaded = signal(false);
  protected readonly landConfirmed = signal(true);
  protected readonly requirements = signal<RequirementsSnapshot | null>(null);
  protected readonly job = signal<GenerationJob | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly actionDiagnostic = signal<string | null>(null);
  protected readonly generating = signal(false);
  protected readonly comparingAlternatives = signal(false);
  protected readonly selecting = signal<string | null>(null);
  /** WP06: the project's buildable envelope, or the reason it cannot be computed yet. */
  protected readonly envelope = signal<EnvelopeView | null>(null);
  protected readonly envelopeMessage = signal<string | null>(null);
  /** WP08: what the V3 engine reported for the finished run, in its own words. */
  protected readonly v3Outcome = signal<V3GenerationOutcome | null>(null);

  /** The saved programme, for the layout dry run before generating. */
  protected readonly layoutSelection = computed(() => {
    const r = this.requirements();
    if (!r || !this.land() || !this.rolesResolved() || this.job()) return null;
    return {
      floorCount: r.floorCount,
      catalogueVersion: r.catalogueVersion,
      rooms: r.groundFloorRooms,
      additionalSpaces: (r.additionalSpaces ?? []).map((s) => s.option),
    };
  });

  protected readonly unresolvedEdgeCount = computed(
    () => this.edges().filter((e) => !e.role || e.role === 'UNASSIGNED').length,
  );
  protected readonly hasRoadFrontage = computed(() =>
    this.edges().some((e) => e.role === 'ROAD_FRONTAGE'),
  );
  protected readonly frontageNote = computed(() => extraFrontageNote(this.edges()));
  protected readonly savedAtAnAngle = computed(() => isSavedAtAnAngle(this.land()?.exterior ?? []));
  protected readonly rolesResolved = computed(
    () =>
      !this.edgesLoaded() ||
      (this.edges().length > 0 && this.unresolvedEdgeCount() === 0 && this.hasRoadFrontage()),
  );
  protected readonly readyToGenerate = computed(() => !this.generationDisabledReason());
  protected readonly generationDisabledReason = computed(() => {
    if (this.loading()) return 'Checking planning prerequisites…';
    if (this.error()) return 'Planning prerequisites could not be loaded. Retry to check again.';
    if (this.generating()) return 'Layout generation is in progress.';
    if (!this.land() || !this.landConfirmed())
      return 'Confirm your land boundary before generating.';
    if (!this.rolesResolved())
      return 'Assign every boundary edge a role and mark the road frontage.';
    if (!this.requirements()) return 'Save your home requirements before generating.';
    return null;
  });
  protected readonly envelopeAreaM2 = computed<number | null>(() => {
    const env = this.envelope()?.envelope;
    const raw = env
      ? (env['buildableAreaM2'] ?? env['envelopeAreaM2'] ?? env['netBuildableAreaM2'])
      : null;
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
  });
  protected readonly coverageLimitM2 = computed<number | null>(() => {
    const raw = this.envelope()?.envelope.maxFootprintM2;
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
  });
  protected readonly floorAreaLimitM2 = computed<number | null>(() => {
    const raw = this.envelope()?.envelope.maxGrossFloorAreaM2;
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
  });
  protected readonly storeysAllowed = computed<number | null>(() => {
    const raw = this.envelope()?.envelope.maxFloors;
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
  });
  protected readonly syntheticRules = computed(
    () => this.envelope()?.envelope.syntheticEvidence === true,
  );
  protected readonly friendlyError = friendlyGenerationError;
  /** Whether the layouts on screen still match the current land, roles, requirements and rules. */
  protected readonly currency = signal<PlanCurrency | null>(null);
  protected readonly outdated = computed(() => this.currency()?.current === false);

  constructor() {
    // Load again when the route switches to another project on the same page.
    effect(() => {
      this.id();
      untracked(() => this.load());
    });
    effect(() => {
      this.job();
      untracked(() => this.checkCurrency());
    });
  }

  protected checkCurrency(): void {
    const job = this.job();
    this.currency.set(null);
    if (!job) return;
    generationCurrency(this.api, this.id(), job.jobId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((answer) => {
        if (this.job()?.jobId === job.jobId) this.currency.set(answer);
      });
  }
  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.actionError.set(null);
    this.actionDiagnostic.set(null);
    this.job.set(null);
    this.v3Outcome.set(null);
    const edges$ =
      typeof this.api.getLandEdges === 'function'
        ? this.api.getLandEdges(this.id()).pipe(catchError(() => of(null)))
        : of(null);
    const lifecycle$ =
      typeof this.api.getProjectLifecycle === 'function'
        ? this.api.getProjectLifecycle(this.id()).pipe(catchError(() => of(null)))
        : of(null);
    forkJoin({
      land: this.api
        .getLand(this.id())
        .pipe(
          catchError((error: AppError) =>
            error.kind === 'not-found' ? of(null) : throwError(() => error),
          ),
        ),
      edges: edges$,
      lifecycle: lifecycle$,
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
          if (value.edges !== null) {
            this.edges.set(value.edges);
            this.edgesLoaded.set(true);
          } else {
            this.edges.set([]);
            this.edgesLoaded.set(false);
          }
          if (value.lifecycle) {
            this.landConfirmed.set(
              value.lifecycle.milestones.some((m) => m.code === 'LAND_CONFIRMED' && m.satisfied),
            );
          } else {
            this.landConfirmed.set(!!value.land);
          }
          this.requirements.set(value.requirements);
          this.loading.set(false);
          this.restoreLatestRun(value.land, value.requirements);
          if (value.land) {
            if (this.edgesLoaded() && !this.rolesResolved()) {
              this.envelope.set(null);
              this.envelopeMessage.set(friendlyGenerationError('EDGE_ROLE_UNRESOLVED'));
            } else {
              this.loadEnvelope();
            }
          }
        },
        error: (error: AppError) => {
          this.error.set(error);
          this.loading.set(false);
        },
      });
  }
  /**
   * Shows the newest saved run again after a reload or a new sign-in, so the customer does not
   * regenerate (and spend a credit) for layouts that already exist. Only a run made from the
   * current land and requirements revisions is restored; a stale one is left for a fresh run.
   */
  private restoreLatestRun(
    land: LandGeometry | null,
    requirements: RequirementsSnapshot | null,
  ): void {
    if (!land || !requirements || this.job() || typeof this.api.listGenerationJobs !== 'function')
      return;
    const id = this.id();
    this.api
      .listGenerationJobs(id)
      .pipe(
        catchError(() => of([])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((jobs) => {
        const latest = jobs.find(
          (j) =>
            j.landRevisionId === land.landRevisionId &&
            j.requirementsRevisionId === requirements.revisionId &&
            // A run that produced no layouts has nothing to show again.
            (j.status ?? '').toLowerCase() !== 'failed' &&
            (j.outcome ?? '').toLowerCase() !== 'failed',
        );
        if (!latest || this.job() || this.id() !== id) return;
        this.api
          .getGeneration(id, latest.jobId)
          .pipe(
            catchError(() => of(null)),
            takeUntilDestroyed(this.destroyRef),
          )
          .subscribe((job) => {
            if (!job || this.job() || this.id() !== id) return;
            if (!this.isV3(job) && job.candidates.length === 0) return;
            this.job.set(job);
            if (this.isV3(job)) this.loadV3Outcome(job);
          });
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
            error.code === 'PROJECT_CONTEXT_NOT_READY' || error.kind === 'not-found'
              ? friendlyGenerationError('PROJECT_CONTEXT_NOT_READY')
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
    if (this.outdated()) return;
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
          if (error.code === 'STALE_PLANNING_INPUTS') this.checkCurrency();
        },
      });
  }

  protected roomTotal(): number {
    return this.requirements()?.groundFloorRooms.reduce((n, r) => n + r.count, 0) ?? 0;
  }
  protected generate(): void {
    const land = this.land(),
      requirements = this.requirements();
    if (!land || !requirements || !this.readyToGenerate() || this.generating()) return;
    this.generating.set(true);
    this.actionError.set(null);
    this.actionDiagnostic.set(null);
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
          setTimeout(
            () =>
              document
                .getElementById('generated-alternatives')
                ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }),
            120,
          );
        },
        error: (error: AppError) => {
          // The HTTP problem code is generic (GENERATION_UNSUCCESSFUL); the reason code says what actually happened.
          const code = error.reasonCode ?? error.code;
          this.actionError.set(friendlyGenerationError(code, error.message));
          this.actionDiagnostic.set(
            [error.code, error.reasonCode, error.message].filter(Boolean).join(' · ') || null,
          );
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
    if (this.outdated()) return;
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
          if (error.code === 'STALE_PLANNING_INPUTS') this.checkCurrency();
        },
      });
  }
}
