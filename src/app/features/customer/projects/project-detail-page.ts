import { MeasurePipe } from '../../../shared/format/area.pipe';
import { DatePipe } from '@angular/common';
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
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { Icon } from '../../../shared/ui/icon/icon';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import {
  CustomerApi,
  ProjectLifecycle,
  ProjectSummary,
  LandGeometry,
  RequirementsSnapshot,
} from '../customer-api';
import {
  LandFacts,
  friendlyCode,
  friendlyStatus,
  journeySteps,
  nextActionFor,
  projectTypeLabel,
  recommendedAction,
  studioStages,
} from '../studio/journey';
import { ProjectActions } from './project-actions';
import { plotPreview } from './plot-preview';
import { AiAgentButton } from '../assistant/ai-agent-button';

interface Tool {
  readonly label: string;
  readonly description: string;
  readonly segment: string;
}

/** The four shortcuts under the progress panel; every other tool is in the sidebar. */
const TOOLS: readonly Tool[] = [
  { label: 'Land & Location', description: 'Map pin and boundary roles', segment: 'land' },
  {
    label: 'Home Requirements',
    description: 'Spaces, storeys and preferences',
    segment: 'requirements',
  },
  { label: 'AI Layouts', description: 'Generate and compare options', segment: 'generation' },
  {
    label: 'Reports & Drawings',
    description: 'Planning report and drawing exports',
    segment: 'reports',
  },
];

/** C08 project planning studio: journey, recommended next step and every planning tool. */
@Component({
  selector: 'bm-project-detail-page',
  imports: [
    MeasurePipe,
    AiAgentButton,
    DatePipe,
    RouterLink,
    Button,
    Icon,
    ErrorState,
    Skeleton,
    ProjectActions,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-detail-page.html',
  styleUrl: './project-detail-page.css',
})
export class ProjectDetailPage {
  readonly id = input.required<string>();
  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fragment = toSignal(inject(ActivatedRoute).fragment, { initialValue: null });
  protected readonly project = signal<ProjectSummary | null>(null);
  protected readonly lifecycle = signal<ProjectLifecycle | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly tools = TOOLS;
  protected readonly typeLabel = projectTypeLabel;
  protected readonly statusLabel = friendlyStatus;
  protected readonly codeLabel = friendlyCode;
  protected readonly manageOpen = computed(() => this.fragment() === 'manage');
  /** Location and boundary facts from the land endpoint (null until loaded or when unavailable). */
  protected readonly landFacts = signal<LandFacts | null>(null);
  protected readonly steps = computed(() => journeySteps(this.lifecycle(), this.landFacts()));
  protected readonly next = computed(() => {
    const l = this.lifecycle();
    return l ? recommendedAction(l, this.landFacts()) : null;
  });
  protected readonly studio = computed(() => studioStages(this.lifecycle()));
  protected readonly land = signal<LandGeometry | null>(null);
  protected readonly requirements = signal<RequirementsSnapshot | null>(null);
  protected readonly latestPlan = signal<{ id: string; version: number } | null>(null);
  protected readonly groundFloorRoomCount = computed(
    () => this.requirements()?.groundFloorRooms.reduce((sum, room) => sum + room.count, 0) ?? 0,
  );
  protected readonly plot = computed(() => plotPreview(this.land()));

  constructor() {
    // Load again when the route switches to another project on the same page.
    effect(() => {
      this.id();
      untracked(() => this.load());
    });
  }
  protected load(): void {
    const id = this.id();
    this.loading.set(true);
    this.error.set(null);
    this.lifecycle.set(null);
    this.land.set(null);
    this.landFacts.set(null);
    this.requirements.set(null);
    this.latestPlan.set(null);
    this.api
      .getProject(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (project) => {
          if (this.id() !== id) return;
          this.project.set(project);
          this.loading.set(false);
        },
        error: (error: AppError) => {
          if (this.id() !== id) return;
          this.error.set(error);
          this.loading.set(false);
        },
      });
    this.api
      .getProjectLifecycle(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (lifecycle) => {
          if (this.id() === id) this.lifecycle.set(lifecycle);
        },
        error: () => {
          if (this.id() === id) this.lifecycle.set(null);
        },
      });
    this.api
      .getRequirements(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (requirements) => {
          if (this.id() === id) this.requirements.set(requirements);
        },
        error: () => {
          if (this.id() === id) this.requirements.set(null);
        },
      });
    this.api
      .listProjectPlans(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ plans }) => {
          if (this.id() !== id) return;
          const latest = plans
            .filter(
              (plan) =>
                plan.headRevisionId && plan.headVersionNumber !== null && plan.headCreatedAtUtc,
            )
            .sort((a, b) => (b.headCreatedAtUtc ?? '').localeCompare(a.headCreatedAtUtc ?? ''))[0];
          if (latest?.headVersionNumber != null)
            this.latestPlan.set({ id: latest.planId, version: latest.headVersionNumber });
        },
        error: () => {
          if (this.id() === id) this.latestPlan.set(null);
        },
      });
    if (typeof this.api.getLand === 'function') {
      this.api
        .getLand(id)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (land) => {
            if (this.id() !== id) return;
            this.land.set(land);
            this.landFacts.set({ hasBoundary: !!land, hasLocation: !!land?.location });
          },
          error: (e: AppError) => {
            if (this.id() === id && e.kind === 'not-found')
              this.landFacts.set({ hasBoundary: false, hasLocation: false });
          },
        });
    }
  }

  protected staleCount(lifecycle: ProjectLifecycle): number {
    return Object.values(lifecycle.stale).reduce((total, count) => total + count, 0);
  }

  protected actionLink(action: string): { id: string; segment: string; label: string } | null {
    const item = nextActionFor(action);
    return item ? { id: this.id(), segment: item.segment, label: item.cta } : null;
  }
}
