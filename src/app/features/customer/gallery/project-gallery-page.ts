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
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, firstValueFrom, forkJoin, of } from 'rxjs';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { Icon } from '../../../shared/ui/icon/icon';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { CustomerApi, LandGeometry, ProjectReport, ProjectSummary } from '../customer-api';
import { StudioHeroHeader } from '../studio/studio-hero-header';
import { V3Api } from '../plans/v3/v3-api';
import { revisionSheets, sanitizedDrawing } from '../plans/v3/drawing-preview';
import { primarySheetIndex } from '../plans/v3/svg-sheet';

interface GalleryAsset {
  readonly id: string;
  readonly title: string;
  readonly category: 'Drawings' | 'Reference';
  readonly imageUrl: string;
  readonly badge: string;
  readonly caption: string;
  readonly illustrative: boolean;
}

const REFERENCE_ASSETS: readonly GalleryAsset[] = [
  {
    id: 'ref-exterior',
    title: 'Tropical Modern Exterior (Reference)',
    category: 'Reference',
    imageUrl: 'assets/cinematic/residence-exterior-desktop.png',
    badge: 'Illustrative',
    caption:
      'Illustrative Sri Lankan residential design direction — not generated from your specific floor plan.',
    illustrative: true,
  },
  {
    id: 'ref-approach',
    title: 'Architectural Approach (Reference)',
    category: 'Reference',
    imageUrl: 'assets/cinematic/residence-approach.png',
    badge: 'Illustrative',
    caption: 'Illustrative tropical dusk lighting and material mood study.',
    illustrative: true,
  },
  {
    id: 'ref-interior',
    title: 'Living & Courtyard Flow (Reference)',
    category: 'Reference',
    imageUrl: 'assets/cinematic/residence-interior-reveal.png',
    badge: 'Illustrative',
    caption: 'Illustrative interior daylight and cross-ventilation study.',
    illustrative: true,
  },
];

@Component({
  selector: 'bm-project-gallery-page',
  imports: [MeasurePipe, RouterLink, Button, Icon, Skeleton, ErrorState, StudioHeroHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <bm-studio-hero-header
      eyebrow="Visual Showcase"
      lead="Project"
      accent="Gallery"
      subtitle="Browse your project drawings and illustrative architectural mood references."
      [backLink]="['/app/projects', id(), 'completion']"
      backLabel="Back"
    />

    @if (loading()) {
      <div class="mt-6"><bm-skeleton height="24rem" /></div>
    } @else if (error(); as failure) {
      <div class="mt-6"><bm-error-state [error]="failure" (retry)="load()" /></div>
    } @else {
      <div class="mt-4 flex flex-wrap items-center gap-2">
        @for (cat of categories(); track cat.key) {
          <button
            type="button"
            class="rounded-pill border px-4 py-1.5 text-xs font-semibold transition"
            [class.border-accent]="selectedCategory() === cat.key"
            [class.bg-accent]="selectedCategory() === cat.key"
            [class.text-on-accent]="selectedCategory() === cat.key"
            [class.border-border]="selectedCategory() !== cat.key"
            [class.bg-surface]="selectedCategory() !== cat.key"
            [class.text-muted]="selectedCategory() !== cat.key"
            [attr.aria-pressed]="selectedCategory() === cat.key"
            (click)="selectCategory(cat.key)"
          >
            {{ cat.label }} ({{ cat.count }})
          </button>
        }
      </div>

      @if (drawingMessage(); as message) {
        <p class="mt-3 text-sm text-muted" role="status">{{ message }}</p>
      }
      @if (filteredAssets().length === 0) {
        <section class="mt-5 rounded-xl border border-border/80 bg-surface p-8 text-center">
          <p class="text-base font-semibold text-text">No project drawing renders available yet</p>
          <p class="mt-1 text-sm text-muted">
            Generate or open a floor plan in the Design Studio to export architectural SVG, DXF and
            PDF sheets.
          </p>
          <a bmButton size="sm" class="mt-4" [routerLink]="['/app/projects', id(), 'generation']">
            Open AI Layouts →
          </a>
        </section>
      } @else {
        @if (activeAsset(); as item) {
          <div class="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(18rem,1fr)]">
            <figure class="relative overflow-hidden rounded-xl border border-border/80 bg-surface">
              <img
                [src]="item.imageUrl"
                [alt]="item.title"
                width="1200"
                height="720"
                class="h-72 w-full sm:h-96"
                [class.object-cover]="item.illustrative"
                [class.object-contain]="!item.illustrative"
              />
              <span
                class="absolute top-3 left-3 rounded-pill border border-border bg-bg-deep/85 px-3 py-1 text-[0.7rem] font-semibold text-accent backdrop-blur"
              >
                {{ item.badge }}
              </span>
              <figcaption
                class="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 bg-bg-deep/90 px-4 py-3"
              >
                <div class="min-w-0">
                  <p class="truncate text-sm font-semibold text-text">{{ item.title }}</p>
                  <p class="mt-0.5 text-xs text-muted">{{ item.caption }}</p>
                </div>
                <div class="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    class="flex size-8 items-center justify-center rounded-pill border border-border bg-surface text-text hover:border-accent"
                    aria-label="Previous image"
                    (click)="step(-1)"
                  >
                    <bm-icon name="arrow-left" [size]="14" />
                  </button>
                  <span class="text-xs font-medium text-muted tabular-nums">
                    {{ activeIndex() + 1 }} / {{ filteredAssets().length }}
                  </span>
                  <button
                    type="button"
                    class="flex size-8 items-center justify-center rounded-pill border border-border bg-surface text-text hover:border-accent"
                    aria-label="Next image"
                    (click)="step(1)"
                  >
                    <bm-icon name="arrow-right" [size]="14" />
                  </button>
                </div>
              </figcaption>
            </figure>

            <div class="grid grid-cols-2 content-start gap-3">
              @for (asset of filteredAssets(); track asset.id; let i = $index) {
                <button
                  type="button"
                  class="group overflow-hidden rounded-xl border text-left transition"
                  [class.border-accent]="i === activeIndex()"
                  [class.border-border]="i !== activeIndex()"
                  (click)="activeIndex.set(i)"
                >
                  <img
                    [src]="asset.imageUrl"
                    [alt]="asset.title"
                    width="400"
                    height="260"
                    class="h-28 w-full transition group-hover:scale-105"
                    [class.object-cover]="asset.illustrative"
                    [class.object-contain]="!asset.illustrative"
                  />
                  <div class="bg-surface px-2.5 py-2">
                    <p class="truncate text-xs font-medium text-text">{{ asset.title }}</p>
                  </div>
                </button>
              }
            </div>
          </div>
        }

        <div
          class="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-surface px-4 py-3"
        >
          <p class="text-xs text-muted">
            Project: <strong class="text-text">{{ project()?.name ?? '—' }}</strong>
            @if (land(); as l) {
              · {{ l.areaM2 | measure }} m² plot
            }
            · {{ reports().length }} server report(s)
          </p>
          <div class="flex flex-wrap items-center gap-2">
            <a
              bmButton
              variant="secondary"
              size="sm"
              [routerLink]="['/app/projects', id(), 'reports']"
            >
              <bm-icon name="file-text" [size]="15" />View Reports &amp; Drawings
            </a>
          </div>
        </div>
      }
    }
  `,
})
export class ProjectGalleryPage {
  readonly id = input.required<string>();
  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly v3 = inject(V3Api);
  private drawingLoad = 0;
  protected readonly drawings = signal<readonly GalleryAsset[]>([]);
  protected readonly drawingMessage = signal('');

  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly project = signal<ProjectSummary | null>(null);
  protected readonly land = signal<LandGeometry | null>(null);
  protected readonly reports = signal<readonly ProjectReport[]>([]);
  protected readonly selectedCategory = signal<GalleryAsset['category'] | 'All'>('All');
  protected readonly activeIndex = signal(0);

  protected readonly assets = computed<readonly GalleryAsset[]>(() => [
    ...this.drawings(),
    ...REFERENCE_ASSETS,
  ]);
  protected readonly categories = computed(() => [
    {
      key: 'Drawings' as const,
      label: 'Project Drawings',
      count: this.assets().filter((a) => a.category === 'Drawings').length,
    },
    { key: 'All' as const, label: 'All', count: this.assets().length },
    {
      key: 'Reference' as const,
      label: 'Illustrative References',
      count: this.assets().filter((a) => a.category === 'Reference').length,
    },
  ]);
  protected readonly filteredAssets = computed(() => {
    const cat = this.selectedCategory();
    return cat === 'All' ? this.assets() : this.assets().filter((a) => a.category === cat);
  });
  protected readonly activeAsset = computed(
    () => this.filteredAssets()[this.activeIndex()] ?? this.filteredAssets()[0] ?? null,
  );

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.drawingLoad++;
      this.releaseDrawings();
    });
    effect(() => {
      this.id();
      untracked(() => this.load());
    });
  }

  protected selectCategory(cat: GalleryAsset['category'] | 'All'): void {
    this.selectedCategory.set(cat);
    this.activeIndex.set(0);
  }

  protected step(delta: number): void {
    const len = this.filteredAssets().length;
    if (!len) return;
    this.activeIndex.set((this.activeIndex() + delta + len) % len);
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    const projectId = this.id();
    forkJoin({
      project: this.api.getProject(projectId),
      land: this.api.getLand(projectId).pipe(catchError(() => of(null))),
      reports: this.api.listReports(projectId).pipe(catchError(() => of([] as ProjectReport[]))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          if (this.id() !== projectId) return;
          this.project.set(res.project);
          this.land.set(res.land);
          this.reports.set(res.reports);
          this.loading.set(false);
          void this.loadDrawings(projectId);
        },
        error: (err: AppError) => {
          this.error.set(err);
          this.loading.set(false);
        },
      });
  }

  private releaseDrawings(): void {
    for (const asset of this.drawings()) URL.revokeObjectURL(asset.imageUrl);
    this.drawings.set([]);
  }

  private async loadDrawings(projectId: string): Promise<void> {
    const request = ++this.drawingLoad;
    this.releaseDrawings();
    this.drawingMessage.set('');
    const query = this.route.snapshot.queryParamMap;
    const planId = query.get('plan');
    const jobId = query.get('job');
    const revisionNumber = Number(query.get('revision'));
    const explicit = query.has('plan') || query.has('job') || query.has('revision');
    this.drawingMessage.set('Loading revision drawings…');
    const pending: GalleryAsset[] = [];
    try {
      if (
        explicit &&
        (!planId || !jobId || !Number.isSafeInteger(revisionNumber) || revisionNumber < 1)
      ) {
        throw new Error('Incomplete drawing link.');
      }
      const job = jobId
        ? await firstValueFrom(this.v3.job(jobId))
        : (await firstValueFrom(this.v3.drawingPackages(projectId)))[0];
      if (request !== this.drawingLoad || projectId !== this.id()) return;
      if (!job) {
        this.drawingMessage.set('');
        return;
      }
      if (
        job.projectId !== projectId ||
        !job.planId ||
        (explicit && (job.planId !== planId || job.revision !== revisionNumber))
      ) {
        throw new Error('Drawing package does not belong to this project and plan.');
      }
      for (const file of await revisionSheets(this.v3, projectId, job)) {
        if (request !== this.drawingLoad || projectId !== this.id()) return;
        const preview = await sanitizedDrawing(this.v3, file);
        if (!preview || request !== this.drawingLoad || projectId !== this.id()) continue;
        pending.push({
          id: file.id,
          title: preview.title,
          category: 'Drawings',
          imageUrl: URL.createObjectURL(preview.blob),
          badge: `Revision ${job.revision}`,
          caption:
            file.drawingsVersion === 'demo'
              ? 'Demo drawing for layout testing.'
              : 'Server-generated preliminary drawing.',
          illustrative: false,
        });
      }
      if (request !== this.drawingLoad || projectId !== this.id()) return;
      this.drawings.set(pending.splice(0));
      if (this.drawings().length) {
        this.selectCategory('Drawings');
        this.activeIndex.set(primarySheetIndex(this.drawings().map((d) => d.title)));
      }
      this.drawingMessage.set(
        this.drawings().length ? '' : 'No previewable SVG sheets were returned.',
      );
    } catch {
      if (request === this.drawingLoad && projectId === this.id()) {
        this.drawingMessage.set('Could not load this drawing package for the selected revision.');
      }
    } finally {
      for (const item of pending) URL.revokeObjectURL(item.imageUrl);
    }
  }
}
