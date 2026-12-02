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
import { IconName } from '../../../shared/ui/icon/icon-paths';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { CustomerApi, ProjectLifecycle, ProjectSummary } from '../customer-api';
import {
  LandFacts,
  friendlyCode,
  friendlyStatus,
  journeySteps,
  nextActionFor,
  projectTypeLabel,
  recommendedAction,
} from '../studio/journey';
import { JourneyStepper } from '../studio/journey-stepper';
import { ProjectActions } from './project-actions';

interface Tool {
  readonly label: string;
  readonly description: string;
  readonly segment: string;
  readonly icon: IconName;
}

/** Every planning page of a project, in journey order. */
const TOOLS: readonly Tool[] = [
  {
    label: 'Survey plan',
    description: 'Upload your survey plan and check its measurements',
    segment: 'survey',
    icon: 'upload',
  },
  {
    label: 'Land workspace',
    description: 'Locate your land and define its boundary',
    segment: 'land',
    icon: 'map-pin',
  },
  {
    label: 'Home requirements',
    description: 'Choose your rooms, spaces and preferences',
    segment: 'requirements',
    icon: 'check-circle',
  },
  {
    label: 'AI layouts',
    description: 'Generate and compare floor plan options',
    segment: 'generation',
    icon: 'sparkles',
  },
  {
    label: 'Draw your own',
    description: 'Sketch a layout yourself on the land',
    segment: 'manual-plan',
    icon: 'edit',
  },
  {
    label: 'Reports',
    description: 'Planning reports for your confirmed design',
    segment: 'reports',
    icon: 'file-text',
  },
  {
    label: 'Regulation evidence',
    description: 'Sources behind each planning check',
    segment: 'regulations',
    icon: 'shield',
  },
  {
    label: 'Architect review',
    description: 'Ask a registered architect for guidance',
    segment: 'review',
    icon: 'users',
  },
];

/** C08 project planning studio: journey, recommended next step and every planning tool. */
@Component({
  selector: 'bm-project-detail-page',
  imports: [
    DatePipe,
    RouterLink,
    Button,
    Icon,
    ErrorState,
    Skeleton,
    ProjectActions,
    JourneyStepper,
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
  protected readonly position = computed(() => {
    const steps = this.steps();
    const i = steps.findIndex((s) => s.current);
    return i < 0 ? null : { index: i + 1, total: steps.length };
  });
  /** "BuildMind Residence" → lead "BuildMind", accent "Residence". */
  protected readonly title = computed(() => {
    const name = this.project()?.name.trim() ?? '';
    const cut = name.lastIndexOf(' ');
    return cut > 0
      ? { lead: name.slice(0, cut), accent: name.slice(cut + 1) }
      : { lead: '', accent: name };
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
    this.api
      .getProject(this.id())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (project) => {
          this.project.set(project);
          this.loading.set(false);
        },
        error: (error: AppError) => {
          this.error.set(error);
          this.loading.set(false);
        },
      });
    this.api
      .getProjectLifecycle(this.id())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (lifecycle) => this.lifecycle.set(lifecycle),
      });
    if (typeof this.api.getLand === 'function') {
      this.api
        .getLand(this.id())
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (land) =>
            this.landFacts.set({ hasBoundary: !!land, hasLocation: !!land?.location }),
          error: (e: AppError) => {
            if (e.kind === 'not-found')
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
