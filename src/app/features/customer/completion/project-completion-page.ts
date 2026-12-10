import { displayMeasure } from '../../../shared/format/area.pipe';
import { MeasurePipe } from '../../../shared/format/area.pipe';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { Icon } from '../../../shared/ui/icon/icon';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { ErrorState } from '../../../shared/ui/states/error-state';
import {
  CustomerApi,
  LandGeometry,
  ProjectLifecycle,
  ProjectPlan,
  ProjectReport,
  ProjectSummary,
  RequirementsSnapshot,
} from '../customer-api';
import { PlanCanvas } from '../plans/plan-canvas';
import { AiAgentButton } from '../assistant/ai-agent-button';

@Component({
  selector: 'bm-project-completion-page',
  imports: [MeasurePipe, AiAgentButton, RouterLink, Button, Icon, Skeleton, ErrorState, PlanCanvas],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header
      class="bm-workspace-banner flex flex-wrap items-end justify-between gap-3 border-b border-border pb-3"
    >
      <div>
        <p class="text-xs font-semibold tracking-widest text-accent uppercase">
          Step 06 / 06 · Completion Overview
        </p>
        <h1 class="mt-1 text-2xl font-semibold text-text">Project Summary</h1>
        <p class="mt-1 text-sm text-muted">
          Confirmed preliminary plan preview, project facts and deliverable status.
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <bm-ai-agent />
        @if (!loading() && !error()) {
          <span
            class="rounded-pill border px-2.5 py-0.5 text-xs font-semibold"
            [class.border-success/60]="packageReady()"
            [class.bg-success/15]="packageReady()"
            [class.text-success]="packageReady()"
            [class.border-warning/60]="!packageReady()"
            [class.bg-warning/15]="!packageReady()"
            [class.text-warning]="!packageReady()"
          >
            {{ packageReady() ? 'Preliminary package ready' : 'In progress' }}
          </span>
        }
      </div>
    </header>

    @if (loading()) {
      <div class="mt-6"><bm-skeleton height="24rem" /></div>
    } @else if (error(); as failure) {
      <div class="mt-6"><bm-error-state [error]="failure" (retry)="load()" /></div>
    } @else {
      <div class="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(20rem,1fr)]">
        <div class="relative overflow-hidden rounded-xl border border-border/80 bg-surface">
          @if (confirmedPreview(); as preview) {
            <section class="p-4" aria-label="Confirmed floor plan preview">
              <h2 class="mb-3 font-semibold text-text">
                Confirmed floor plan · Revision {{ preview.versionNumber }}
              </h2>
              <bm-plan-canvas
                [floor]="preview.geometry.floors[0]"
                label="Confirmed floor plan"
                [compact]="true"
                class="[--bm-plan-preview-height:16rem]"
              />
              <div class="mt-3 flex flex-wrap gap-2">
                <a
                  bmButton
                  size="sm"
                  [routerLink]="['/app/projects', id(), 'plans', preview.planId]"
                  >Open in Design Studio</a
                >
                <a
                  bmButton
                  variant="secondary"
                  size="sm"
                  [routerLink]="['/app/projects', id(), 'gallery']"
                >
                  Open Gallery
                </a>
              </div>
            </section>
          } @else {
            <img
              src="assets/studio/villa-wide.webp"
              alt="Illustrative architectural villa reference"
              width="1200"
              height="640"
              class="h-64 w-full object-cover sm:h-80"
            />
            <div
              class="pointer-events-none absolute inset-0 bg-linear-to-t from-bg-deep via-bg-deep/20 to-transparent"
            ></div>
            <span
              class="absolute top-3 left-3 rounded-pill border border-border bg-bg-deep/85 px-3 py-1 text-[0.68rem] font-medium text-muted backdrop-blur"
            >
              Illustrative preview · Not a project-specific render
            </span>
            <div
              class="absolute right-4 bottom-4 left-4 flex flex-wrap items-center justify-between gap-2"
            >
              <div class="flex flex-wrap gap-2">
                <a bmButton size="sm" [routerLink]="['/app/projects', id(), 'gallery']">
                  <bm-icon name="grid" [size]="15" />Gallery
                </a>
                <a
                  bmButton
                  variant="secondary"
                  size="sm"
                  [routerLink]="['/app/projects', id(), 'reports']"
                >
                  <bm-icon name="file-text" [size]="15" />Reports &amp; Drawings
                </a>
              </div>
            </div>
          }
        </div>

        <section class="rounded-xl border border-border/80 bg-surface p-5">
          <h2 class="flex items-center gap-2 text-base font-semibold text-text">
            <bm-icon name="file-text" [size]="17" class="text-accent" />
            Project Facts
          </h2>
          <dl class="mt-4 divide-y divide-border/60 text-sm">
            <div class="flex items-center justify-between py-2.5">
              <dt class="text-muted">Project Name</dt>
              <dd class="font-semibold text-text">{{ project()?.name ?? '—' }}</dd>
            </div>
            <div class="flex items-center justify-between py-2.5">
              <dt class="text-muted">Land Area</dt>
              <dd class="font-semibold text-text tabular-nums">
                {{ land() ? (land()!.areaM2 | measure) + ' m²' : 'Not defined yet' }}
              </dd>
            </div>
            <div class="flex items-center justify-between py-2.5">
              <dt class="text-muted">Floors</dt>
              <dd class="font-semibold text-text">
                {{ requirements()?.floorCount ?? 'Not saved yet' }}
              </dd>
            </div>
            <div class="flex items-center justify-between py-2.5">
              <dt class="text-muted">Planned Rooms</dt>
              <dd class="font-semibold text-text">{{ totalRooms() || 'Not saved yet' }}</dd>
            </div>
            @if (confirmedPreview(); as preview) {
              <div class="flex items-center justify-between py-2.5">
                <dt class="text-muted">Confirmed Revision</dt>
                <dd class="font-semibold text-text">Revision {{ preview.versionNumber }}</dd>
              </div>
            }
            <div class="flex items-center justify-between py-2.5">
              <dt class="text-muted">Generated Reports</dt>
              <dd class="font-semibold text-text">{{ readyReportsCount() }} ready</dd>
            </div>
          </dl>
          <p class="mt-4 rounded-lg border border-border/70 bg-bg-deep/60 p-3 text-xs text-muted">
            Preliminary planning output only. BuildMind packages do not represent certified
            construction drawings or statutory municipal approval.
          </p>
        </section>
      </div>

      <section class="mt-5">
        <h2 class="flex items-center gap-2 text-base font-semibold text-text">
          <bm-icon name="layers" [size]="17" class="text-accent" />
          Deliverables Status
        </h2>
        <div class="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          @for (item of deliverables(); track item.label) {
            <a
              [routerLink]="['/app/projects', id(), item.segment]"
              class="flex flex-col justify-between rounded-xl border border-border/80 bg-surface p-4 no-underline transition hover:border-accent"
            >
              <div class="flex items-center justify-between gap-2">
                <span
                  class="flex size-9 items-center justify-center rounded-lg bg-bg-deep text-accent"
                >
                  <bm-icon [name]="item.icon" [size]="18" />
                </span>
                <span
                  class="rounded-pill px-2.5 py-0.5 text-[0.7rem] font-semibold"
                  [class.bg-success/15]="item.done"
                  [class.text-success]="item.done"
                  [class.bg-warning/15]="!item.done"
                  [class.text-warning]="!item.done"
                >
                  {{ item.done ? 'Ready' : 'Pending' }}
                </span>
              </div>
              <div class="mt-4">
                <p class="text-sm font-semibold text-text">{{ item.label }}</p>
                <p class="mt-0.5 text-xs text-muted">{{ item.detail }}</p>
              </div>
            </a>
          }
        </div>
      </section>

      <div
        class="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-surface px-4 py-3"
      >
        <a bmButton variant="ghost" size="sm" [routerLink]="['/app/projects', id(), 'manual-plan']">
          <bm-icon name="arrow-left" [size]="15" />Back to Design Studio
        </a>
        <div class="flex flex-wrap items-center gap-2">
          <a
            bmButton
            variant="secondary"
            size="sm"
            [routerLink]="['/app/projects', id(), 'review']"
          >
            <bm-icon name="users" [size]="15" />Architect Review
          </a>
          <a bmButton size="sm" [routerLink]="['/app/projects', id(), 'reports']">
            <bm-icon name="download" [size]="15" />Open Reports &amp; Drawings
          </a>
        </div>
      </div>
    }
  `,
})
export class ProjectCompletionPage {
  readonly id = input.required<string>();
  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly project = signal<ProjectSummary | null>(null);
  protected readonly lifecycle = signal<ProjectLifecycle | null>(null);
  protected readonly land = signal<LandGeometry | null>(null);
  protected readonly requirements = signal<RequirementsSnapshot | null>(null);
  protected readonly reports = signal<readonly ProjectReport[]>([]);
  protected readonly confirmedPreview = signal<ProjectPlan | null>(null);

  protected readonly readyReportsCount = computed(
    () => this.reports().filter((r) => r.status === 'Ready').length,
  );
  protected readonly totalRooms = computed(() =>
    (this.requirements()?.groundFloorRooms ?? []).reduce((sum, r) => sum + r.count, 0),
  );
  private hasMilestone(code: string): boolean {
    return !!this.lifecycle()?.milestones.some((m) => m.code === code && m.satisfied);
  }
  protected readonly packageReady = computed(
    () =>
      this.hasMilestone('LAND_CONFIRMED') &&
      this.hasMilestone('REQUIREMENTS_COMPLETED') &&
      this.hasMilestone('PLAN_CONFIRMED') &&
      this.readyReportsCount() > 0,
  );
  protected readonly deliverables = computed(() => {
    const landDone = this.hasMilestone('LAND_CONFIRMED');
    const reqDone = this.hasMilestone('REQUIREMENTS_COMPLETED');
    const planGenerated = this.hasMilestone('PLAN_GENERATED');
    const planConfirmed = this.hasMilestone('PLAN_CONFIRMED');
    return [
      {
        label: 'Land & Site Boundary',
        detail: this.land()
          ? `${displayMeasure(this.land()!.areaM2)} m² · Rev ${this.land()!.revisionNumber}`
          : 'Define plot boundary',
        done: landDone,
        segment: 'land',
        icon: 'map-pin' as const,
      },
      {
        label: 'Home Requirements',
        detail: this.requirements()
          ? `${this.requirements()!.floorCount} floor · ${this.totalRooms()} rooms`
          : 'Configure room program',
        done: reqDone,
        segment: 'requirements',
        icon: 'check-circle' as const,
      },
      {
        label: 'Floor Plans & Layouts',
        detail: planConfirmed
          ? 'Confirmed plan revision'
          : planGenerated
            ? 'Draft layouts available'
            : 'Generate or draw plan',
        done: planConfirmed,
        segment: 'generation',
        icon: 'sparkles' as const,
      },
      {
        label: 'Reports & Drawings',
        detail:
          this.readyReportsCount() > 0
            ? `${this.readyReportsCount()} report(s) ready`
            : 'No reports generated yet',
        done: this.readyReportsCount() > 0,
        segment: 'reports',
        icon: 'file-text' as const,
      },
    ];
  });

  constructor() {
    effect(() => {
      this.id();
      untracked(() => this.load());
    });
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    const projectId = this.id();
    forkJoin({
      project: this.api.getProject(projectId),
      lifecycle: this.api.getProjectLifecycle(projectId).pipe(catchError(() => of(null))),
      land: this.api.getLand(projectId).pipe(catchError(() => of(null))),
      requirements: this.api.getRequirements(projectId).pipe(catchError(() => of(null))),
      reports: this.api.listReports(projectId).pipe(catchError(() => of([] as ProjectReport[]))),
    })
      .pipe(
        switchMap((res) => {
          const report = res.reports.find((item) => item.status === 'Ready');
          if (!report) return of({ ...res, preview: null });
          return this.api.getPlan(projectId, report.planId).pipe(
            map((plan) => ({
              ...res,
              preview:
                plan.revisionId === report.planRevisionId &&
                plan.confirmation?.confirmationId === report.confirmationId &&
                plan.confirmation.confirmedRevisionId === plan.revisionId &&
                plan.confirmation.geometryHash === plan.geometryHash &&
                plan.geometry.floors.length > 0
                  ? plan
                  : null,
            })),
            catchError(() => of({ ...res, preview: null })),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (res) => {
          if (this.id() !== projectId) return;
          this.confirmedPreview.set(res.preview);
          this.project.set(res.project);
          this.lifecycle.set(res.lifecycle);
          this.land.set(res.land);
          this.requirements.set(res.requirements);
          this.reports.set(res.reports);
          this.loading.set(false);
        },
        error: (err: AppError) => {
          if (this.id() !== projectId) return;
          this.error.set(err);
          this.loading.set(false);
        },
      });
  }
}
