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
import { ArtifactJob, ArtifactKind } from '../plans/v3/v3-api';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { plansDxf } from '../../../shared/plan/drawing-export';
import {
  Parcel,
  parcelOf,
  planSheetsPdf,
  siteDxfOf,
  savedDrawingSheets,
  savedPlanOf,
  sheetFileName,
} from '../plans/saved-drawings';
import { PlanFloor } from '../../../shared/plan/plan-geometry';
import { Building3d } from '../plans/building-3d';
import { downloadFile } from '../plans/plan-exports';
import {
  CustomerApi,
  LandGeometry,
  ProjectPlan,
  ProjectReport,
  ProjectSummary,
} from '../customer-api';
import { StudioHeroHeader } from '../studio/studio-hero-header';
import { V3Api } from '../plans/v3/v3-api';
import { revisionSheets, sanitizedDrawing } from '../plans/v3/drawing-preview';
import { primarySheetIndex } from '../plans/v3/svg-sheet';

export { savedDrawingSheets };

interface GalleryAsset {
  readonly id: string;
  readonly title: string;
  readonly category: 'Drawings' | 'Reference';
  readonly imageUrl: string;
  readonly badge: string;
  readonly caption: string;
  readonly illustrative: boolean;
  /** Storeys the illustration shows; null when it is storey-neutral (e.g. an interior mood). */
  readonly storeys?: number | null;
  /** Server artifacts that can be downloaded for this sheet's package (project drawings only). */
  readonly fileName?: string;
}

/** A reference is shown only when it matches the customer's real number of floors (or shows no exterior storeys). */
export function referencesFor(
  floorCount: number | null,
  all: readonly GalleryAsset[],
): readonly GalleryAsset[] {
  if (floorCount === null) return [];
  return all.filter(
    (a) => a.storeys === null || a.storeys === undefined || a.storeys === floorCount,
  );
}

const REFERENCE_ASSETS: readonly GalleryAsset[] = [
  {
    id: 'ref-exterior',
    title: 'Tropical Modern Exterior (Reference)',
    category: 'Reference',
    imageUrl: 'assets/cinematic/residence-exterior-desktop.png',
    badge: 'Illustrative · two-storey',
    caption:
      'Illustrative two-storey design direction — not generated from your specific floor plan.',
    illustrative: true,
    storeys: 2,
  },
  {
    id: 'ref-approach',
    title: 'Architectural Approach (Reference)',
    category: 'Reference',
    imageUrl: 'assets/cinematic/residence-approach.png',
    badge: 'Illustrative · two-storey',
    caption: 'Illustrative two-storey lighting and material mood study.',
    illustrative: true,
    storeys: 2,
  },
  {
    id: 'ref-interior',
    title: 'Living & Courtyard Flow (Reference)',
    category: 'Reference',
    imageUrl: 'assets/cinematic/residence-interior-reveal.png',
    badge: 'Illustrative · interior',
    caption: 'Illustrative interior daylight study. It shows no building storeys.',
    illustrative: true,
    storeys: null,
  },
];

import {
  OutdatedNotice,
  PlanCurrency,
  currentPlanRefusal,
  planCurrency,
} from '../plans/plan-currency';

@Component({
  selector: 'bm-project-gallery-page',
  imports: [
    OutdatedNotice,
    Building3d,
    MeasurePipe,
    RouterLink,
    Button,
    Icon,
    Skeleton,
    ErrorState,
    StudioHeroHeader,
  ],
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
      @if (outdated() && currency(); as state) {
        <bm-outdated-notice class="mt-4 block" [currency]="state" (recheck)="checkCurrency()" />
      }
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

      <div
        class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border/80 bg-surface px-4 py-2.5 text-xs"
        data-testid="gallery-revision"
      >
        @if (planInfo(); as p) {
          <span class="text-muted"
            >Current saved plan:
            <strong class="text-text"
              >revision {{ p.revision }} · {{ p.floors }}
              {{ p.floors === 1 ? 'storey' : 'storeys' }}</strong
            ></span
          >
        } @else {
          <span class="text-muted"
            >No saved plan yet, so no floor-matched references are shown.</span
          >
        }
        <span
          class="rounded-pill border px-2.5 py-0.5 font-semibold"
          [class.border-accent]="drawingStatus() === 'ready'"
          [class.text-accent]="drawingStatus() === 'ready'"
          [class.border-warning]="drawingStatus() === 'outdated' || drawingStatus() === 'failed'"
          [class.text-warning]="drawingStatus() === 'outdated' || drawingStatus() === 'failed'"
          data-testid="gallery-drawing-status"
        >
          @switch (drawingStatus()) {
            @case ('ready') {
              Drawings ready · revision {{ local() ? planInfo()?.revision : job()?.revision }}
            }
            @case ('outdated') {
              Drawings outdated · built from revision {{ job()?.revision }}
            }
            @case ('generating') {
              Generating drawings…
            }
            @case ('failed') {
              Drawing generation failed
            }
            @default {
              Drawings not generated
            }
          }
        </span>
        @if (
          planInfo() &&
          !outdated() &&
          drawingStatus() !== 'ready' &&
          drawingStatus() !== 'generating'
        ) {
          <button
            bmButton
            size="sm"
            type="button"
            data-testid="gallery-generate"
            (click)="generate()"
          >
            {{
              drawingStatus() === 'none' ? 'Generate drawings' : 'Regenerate for current revision'
            }}
          </button>
        }
        @if (local() && !outdated()) {
          <button
            type="button"
            class="rounded-pill border border-border px-2.5 py-0.5 text-text hover:border-accent"
            (click)="downloadPdf()"
          >
            Download PDF drawing set
          </button>
          <button
            type="button"
            class="rounded-pill border border-border px-2.5 py-0.5 text-text hover:border-accent"
            (click)="downloadDxf()"
          >
            Download DXF
          </button>
          @if (activeAsset(); as item) {
            @if (item.fileName) {
              <a
                class="rounded-pill border border-border px-2.5 py-0.5 text-text hover:border-accent"
                [href]="safe(item.imageUrl)"
                [download]="item.fileName"
              >
                Download this sheet (SVG)
              </a>
            }
          }
        }
        @for (k of kinds; track k.kind) {
          @if (hasKind(k.kind) && !outdated()) {
            <button
              type="button"
              class="rounded-pill border border-border px-2.5 py-0.5 text-text hover:border-accent"
              (click)="download(k.kind)"
            >
              Download {{ k.label }}
            </button>
          }
        }
      </div>

      @if (floors().length) {
        <details
          class="mt-3 rounded-xl border border-border/80 bg-surface px-4 py-2.5"
          data-testid="gallery-3d"
        >
          <summary class="cursor-pointer text-sm font-semibold text-text">
            Interactive 3D concept of the saved plan
          </summary>
          <bm-building-3d class="mt-3 block" [floors]="floors()" />
        </details>
      }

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
              <div
                class="overflow-auto"
                [class.fixed]="full()"
                [class.inset-x-0]="full()"
                [class.bottom-0]="full()"
                [class.top-18]="full()"
                [class.z-50]="full()"
                [class.bg-bg-deep]="full()"
              >
                <img
                  [src]="item.imageUrl"
                  [alt]="item.title"
                  width="1200"
                  height="720"
                  class="w-full origin-top-left"
                  [class.h-72]="!full()"
                  [class.sm:h-96]="!full()"
                  [class.h-full]="full()"
                  [class.object-cover]="item.illustrative"
                  [class.object-contain]="!item.illustrative"
                  [style.transform]="'scale(' + zoom() + ')'"
                  [style.margin-bottom]="zoom() > 1 ? (zoom() - 1) * 100 + '%' : null"
                />
                @if (full()) {
                  <button
                    type="button"
                    class="fixed top-20 right-3 rounded-pill border border-border bg-surface px-3 py-1 text-xs text-text"
                    (click)="full.set(false)"
                  >
                    Close
                  </button>
                }
              </div>
              <div class="absolute top-3 right-3 flex gap-1.5">
                <button
                  type="button"
                  class="size-8 rounded-pill border border-border bg-bg-deep/85 text-text"
                  aria-label="Zoom in"
                  (click)="zoomBy(1.25)"
                >
                  +
                </button>
                <button
                  type="button"
                  class="size-8 rounded-pill border border-border bg-bg-deep/85 text-text"
                  aria-label="Zoom out"
                  (click)="zoomBy(0.8)"
                >
                  −
                </button>
                <button
                  type="button"
                  class="rounded-pill border border-border bg-bg-deep/85 px-3 text-xs text-text"
                  (click)="full.set(true)"
                >
                  Fullscreen
                </button>
              </div>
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
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly kinds: readonly { kind: ArtifactKind; label: string }[] = [
    { kind: 'SVG', label: 'SVG' },
    { kind: 'PDF_A3', label: 'PDF A3' },
    { kind: 'PDF_A1', label: 'PDF A1' },
    { kind: 'DXF', label: 'DXF' },
  ];
  protected readonly drawings = signal<readonly GalleryAsset[]>([]);
  protected readonly drawingMessage = signal('');
  /** The customer's current saved plan: its floor count and revision decide which references and drawings apply. */
  protected readonly currency = signal<PlanCurrency | null>(null);
  protected readonly outdated = computed(() => this.currency()?.current === false);
  protected readonly planInfo = signal<{
    planId: string;
    revision: number;
    floors: number;
  } | null>(null);
  protected readonly job = signal<ArtifactJob | null>(null);
  /** True when the sheets shown were drawn here from the saved revision (no server package for it). */
  protected readonly local = signal(false);
  protected readonly floors = signal<readonly PlanFloor[]>([]);
  protected readonly generating = signal(false);
  private savedPlan: ProjectPlan | null = null;
  private parcel: Parcel | null = null;
  protected readonly zoom = signal(1);
  protected readonly full = signal(false);
  protected readonly drawingsOutdated = computed(() => {
    const plan = this.planInfo();
    const job = this.job();
    return !!plan && !!job && job.revision < plan.revision;
  });
  protected readonly drawingStatus = computed<
    'none' | 'generating' | 'ready' | 'outdated' | 'failed'
  >(() => {
    if (this.generating()) return 'generating';
    if (this.local()) return 'ready';
    const job = this.job();
    if (!job) return 'none';
    if (['QUEUED', 'RUNNING', 'RETRY_WAIT'].includes(job.state)) return 'generating';
    if (job.state !== 'SUCCEEDED') return 'failed';
    return this.drawingsOutdated() ? 'outdated' : 'ready';
  });

  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly project = signal<ProjectSummary | null>(null);
  protected readonly land = signal<LandGeometry | null>(null);
  protected readonly reports = signal<readonly ProjectReport[]>([]);
  protected readonly selectedCategory = signal<GalleryAsset['category'] | 'All'>('All');
  protected readonly activeIndex = signal(0);

  protected readonly references = computed(() =>
    referencesFor(this.planInfo()?.floors ?? null, REFERENCE_ASSETS),
  );
  protected readonly assets = computed<readonly GalleryAsset[]>(() => [
    ...this.drawings(),
    ...this.references(),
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
    this.zoom.set(1);
  }

  protected zoomBy(factor: number): void {
    this.zoom.set(Math.min(5, Math.max(1, +(this.zoom() * factor).toFixed(2))));
  }

  protected async download(kind: ArtifactKind): Promise<void> {
    const file = this.job()?.artifacts.find((a) => a.kind === kind);
    if (!file) return;
    try {
      const blob = await firstValueFrom(this.v3.download(file.id));
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      this.drawingMessage.set('That file could not be downloaded. Please try again.');
    }
  }

  /** Our own blob URL of a sheet we drew, for the download link. */
  protected safe(url: string): SafeUrl {
    return this.sanitizer.bypassSecurityTrustUrl(url);
  }

  protected hasKind(kind: ArtifactKind): boolean {
    return !!this.job()?.artifacts.some((a) => a.kind === kind);
  }

  /** Builds a drawing package for the current saved revision (server-side; never reuses an older revision). */
  protected async generate(): Promise<void> {
    const plan = this.planInfo();
    if (!plan || this.generating()) return;
    this.generating.set(true);
    this.drawingMessage.set('Generating drawings for revision ' + plan.revision + '…');
    try {
      const key = `gallery-rev${plan.revision}-${crypto.randomUUID().slice(0, 8)}`;
      let job = await firstValueFrom(
        this.v3.createArtifacts(
          this.id(),
          plan.planId,
          plan.revision,
          ['SVG', 'PDF_A3', 'DXF'],
          key,
        ),
      );
      for (let i = 0; i < 60 && ['QUEUED', 'RUNNING', 'RETRY_WAIT'].includes(job.state); i++) {
        this.job.set(job);
        await new Promise((r) => setTimeout(r, 2000));
        job = await firstValueFrom(this.v3.job(job.id));
      }
      this.job.set(job);
      if (job.state !== 'SUCCEEDED') {
        this.drawingMessage.set(
          `Drawing generation did not finish (${job.failureCode ?? job.state}). Nothing older is shown as current.`,
        );
        return;
      }
      await this.loadDrawings(this.id(), job);
    } catch {
      this.drawingMessage.set('Drawings could not be generated. Please try again.');
    } finally {
      this.generating.set(false);
    }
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
          void this.loadPlan(projectId).then(() => this.loadDrawings(projectId));
        },
        error: (err: AppError) => {
          this.error.set(err);
          this.loading.set(false);
        },
      });
  }

  /** The saved plan whose floors and revision this gallery describes. */
  private async loadPlan(projectId: string): Promise<void> {
    this.planInfo.set(null);
    this.currency.set(null);
    this.floors.set([]);
    this.savedPlan = null;
    this.parcel = null;
    try {
      const wanted = this.route.snapshot.queryParamMap.get('plan');
      const plan = await savedPlanOf(this.api, projectId, wanted);
      if (!plan || this.id() !== projectId) return;
      const parcel = await parcelOf(this.api, plan, this.v3);
      if (this.id() !== projectId) return;
      this.savedPlan = plan;
      this.parcel = parcel;
      this.floors.set(plan.geometry.floors);
      this.planInfo.set({
        planId: plan.planId,
        revision: plan.versionNumber,
        floors: plan.geometry.floors.length,
      });
      this.checkCurrency();
    } catch {
      // Without a readable plan no reference is shown as matching: the gallery says so honestly.
    }
  }

  private showSaved(revision: number): void {
    this.job.set(null);
    this.local.set(true);
    this.drawings.set(
      savedDrawingSheets(this.floors(), this.parcel).map((sheet, i) => ({
        id: `saved-${i}`,
        title: sheet.title,
        category: 'Drawings' as const,
        imageUrl: URL.createObjectURL(new Blob([sheet.svg], { type: 'image/svg+xml' })),
        badge: `Revision ${revision}`,
        caption: `Preliminary concept drawn from saved revision ${revision}. Not for construction.`,
        illustrative: false,
        fileName: sheetFileName(revision, sheet.title),
      })),
    );
    this.selectCategory('Drawings');
    this.drawingMessage.set('');
  }

  private async allowedToExport(planId: string): Promise<boolean> {
    const refusal = await currentPlanRefusal(this.api, this.id(), planId);
    if (refusal) this.drawingMessage.set(refusal);
    return !refusal;
  }

  protected checkCurrency(): void {
    const plan = this.planInfo();
    if (!plan) return;
    planCurrency(this.api, this.id(), plan.planId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((answer) => this.currency.set(answer));
  }

  protected async downloadDxf(): Promise<void> {
    const plan = this.planInfo();
    if (plan && (await this.allowedToExport(plan.planId)))
      downloadFile(
        `plan-rev${plan.revision}.dxf`,
        'application/dxf',
        plansDxf(this.floors(), siteDxfOf(this.floors(), this.parcel)),
      );
  }

  protected async downloadPdf(): Promise<void> {
    const plan = this.savedPlan;
    if (!plan || !(await this.allowedToExport(plan.planId))) return;
    const bytes = planSheetsPdf(plan, this.project()?.name ?? 'Project', this.parcel);
    downloadFile(
      `plan-rev${plan.versionNumber}-drawings.pdf`,
      'application/pdf',
      bytes as BlobPart,
    );
  }

  private releaseDrawings(): void {
    for (const asset of this.drawings()) URL.revokeObjectURL(asset.imageUrl);
    this.drawings.set([]);
  }

  private async loadDrawings(projectId: string, given?: ArtifactJob): Promise<void> {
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
      const plan = this.planInfo();
      const job =
        given ??
        (jobId
          ? await firstValueFrom(this.v3.job(jobId))
          : (await firstValueFrom(this.v3.drawingPackages(projectId)))
              .filter((j) => !plan || j.planId === plan.planId)
              .sort((a, b) => b.revision - a.revision)[0]);
      this.job.set(job ?? null);
      this.local.set(false);
      const current = job && job.state === 'SUCCEEDED' && (!plan || job.revision === plan.revision);
      if (!explicit && !current && plan && this.floors().length) {
        this.showSaved(plan.revision);
        return;
      }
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
          badge:
            job.revision < (this.planInfo()?.revision ?? job.revision)
              ? `Outdated · revision ${job.revision}`
              : `Revision ${job.revision}`,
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
