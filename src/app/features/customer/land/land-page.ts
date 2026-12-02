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
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { RuntimeConfigService } from '../../../core/config/runtime-config.service';
import { Icon } from '../../../shared/ui/icon/icon';
import {
  CustomerApi,
  LandEdge,
  LandGeometry,
  LandReplaceExtras,
  LandTransformPreview,
  locationInputOf,
} from '../customer-api';
import { LngLat, carryOver, userSelectedLocation } from './land-location';
import { LandLocationSection, StagedLocation } from './land-location-section';
import { LandMap } from './land-map';

/** The three land tasks, in order. */
export type LandTask = 'locate' | 'boundary' | 'review';
/** Ways to give BuildMind the boundary. */
export type BoundaryMethod = 'survey' | 'dimensions' | 'map' | 'advanced';

/** Shoelace area of a ring in square metres (for display of server-projected corners only). */
export function ringArea(points: readonly { x: number; y: number }[]): number {
  let sum = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length]!;
    sum += p.x * q.y - q.x * p.y;
  });
  return Math.abs(sum) / 2;
}

/** Perimeter of a ring in metres. */
export function ringPerimeter(points: readonly { x: number; y: number }[]): number {
  return points.reduce((total, p, i) => {
    const q = points[(i + 1) % points.length]!;
    return total + Math.hypot(q.x - p.x, q.y - p.y);
  }, 0);
}

/** A width × length rectangle in the local metric frame, corners anticlockwise from the origin. */
export function rectangle(width: number, length: number): { x: number; y: number }[] {
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: length },
    { x: 0, y: length },
  ];
}

@Component({
  selector: 'bm-land-page',
  imports: [
    NgTemplateOutlet,
    FormsModule,
    RouterLink,
    Button,
    Icon,
    FormAlert,
    ErrorState,
    Skeleton,
    LandLocationSection,
    LandMap,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './land-page.html',
  styleUrl: './land-page.css',
})
export class LandPage {
  readonly id = input.required<string>();
  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly config = inject(RuntimeConfigService);
  protected readonly land = signal<LandGeometry | null>(null);
  protected readonly task = signal<LandTask>('locate');
  protected readonly method = signal<BoundaryMethod | null>(null);
  /** Pin confirmed before any boundary exists; saved with the first boundary. */
  protected readonly staged = signal<StagedLocation | null>(null);
  /** LAND_CONFIRMED from the lifecycle, or a confirm done on this page. */
  protected readonly confirmed = signal(false);
  protected readonly rectWidth = signal('');
  protected readonly rectLength = signal('');
  protected readonly drawPoints = signal<readonly LngLat[]>([]);
  protected readonly drawPreview = signal<LandTransformPreview | null>(null);
  protected readonly previewing = signal(false);
  protected readonly drawError = signal<string | null>(null);
  protected readonly mapToken = computed(() => {
    const map = this.config.config().map;
    return map.provider === 'mapbox' && map.publicToken.length > 0 ? map.publicToken : null;
  });
  /** Where the drawing map opens: the customer's pin, if any. */
  protected readonly drawCentre = computed<LngLat | null>(() => {
    const loc = this.land()?.location;
    if (loc && typeof loc.latitude === 'number' && typeof loc.longitude === 'number')
      return { lat: loc.latitude, lng: loc.longitude };
    return this.staged()?.point ?? null;
  });
  protected readonly hasLocation = computed(() => !!this.land()?.location || !!this.staged());
  protected readonly tasks = computed(() => {
    const land = this.land();
    return [
      { key: 'locate' as const, label: 'Locate your property', done: this.hasLocation() },
      { key: 'boundary' as const, label: 'Define the boundary', done: !!land },
      { key: 'review' as const, label: 'Review and confirm', done: this.confirmed() },
    ];
  });
  protected readonly rectValid = computed(() => {
    const w = Number(this.rectWidth()),
      l = Number(this.rectLength());
    return (
      this.rectWidth() !== '' &&
      this.rectLength() !== '' &&
      w > 0 &&
      l > 0 &&
      w <= 10000 &&
      l <= 10000
    );
  });
  protected readonly perimeter = computed(() => {
    const edges = this.edges();
    if (edges.length) return edges.reduce((t, e) => t + e.lengthM, 0);
    const land = this.land();
    return land ? ringPerimeter(land.exterior) : 0;
  });
  /** The saved boundary for display: Y up (SVG is Y down), sizes scaled to the plot. */
  protected readonly reviewDrawing = computed(() => {
    const pts = this.land()?.exterior ?? [];
    if (pts.length < 3) return null;
    const xs = pts.map((p) => p.x),
      ys = pts.map((p) => p.y);
    const minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minY = Math.min(...ys),
      maxY = Math.max(...ys);
    const size = Math.max(maxX - minX, maxY - minY, 1);
    const unit = size / 60;
    const pad = size * 0.15;
    return {
      viewBox: `${minX - pad} ${-maxY - pad} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`,
      points: pts.map((p) => `${p.x},${-p.y}`).join(' '),
      corners: pts.map((p) => ({ x: p.x, y: -p.y })),
      unit,
      axis: { x: minX - pad * 0.7, y: -minY + pad * 0.7 },
    };
  });
  protected readonly draftPolygon = computed(() => {
    const pts = this.draftCoordinates().filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    if (pts.length < 3) return null;
    const xs = pts.map((p) => p.x),
      ys = pts.map((p) => p.y);
    const minX = Math.min(...xs),
      minY = Math.min(...ys);
    const w = Math.max(Math.max(...xs) - minX, 1),
      h = Math.max(Math.max(...ys) - minY, 1);
    const pad = Math.max(w, h) * 0.12;
    return {
      viewBox: `${minX - pad} ${-(minY + h) - pad} ${w + 2 * pad} ${h + 2 * pad}`,
      points: pts.map((p) => `${p.x},${-p.y}`).join(' '),
      corners: pts.map((p) => ({ x: p.x, y: -p.y })),
      stroke: Math.max(w, h) / 150,
    };
  });
  protected readonly edges = signal<readonly LandEdge[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly missing = signal(false);
  protected readonly editing = signal(false);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);
  protected readonly draftPoints = signal<{ x: string; y: string }[]>([]);
  protected readonly draftCoordinates = computed(() =>
    this.draftPoints().map((point) => ({ x: Number(point.x), y: Number(point.y) })),
  );
  protected readonly draftValid = computed(() => {
    const points = this.draftPoints();
    if (
      points.length < 3 ||
      points.some(
        (p) =>
          p.x.trim() === '' ||
          p.y.trim() === '' ||
          !Number.isFinite(Number(p.x)) ||
          !Number.isFinite(Number(p.y)),
      )
    )
      return false;
    return new Set(points.map((p) => `${Number(p.x)},${Number(p.y)}`)).size >= 3;
  });
  protected readonly zoom = signal(100);
  protected readonly selectedPoint = signal<number | null>(null);
  protected readonly validating = signal(false);
  protected readonly confirming = signal(false);
  protected readonly valid = signal(false);
  protected readonly validationMessage = signal<string | null>(null);
  protected readonly confirmError = signal<string | null>(null);
  protected readonly selectedPointValue = computed(() => {
    const index = this.selectedPoint();
    if (index === null) return null;
    const point = this.land()?.exterior[index];
    return point ? { ...point, index } : null;
  });
  protected readonly selectedPointLabel = computed(() => {
    const point = this.selectedPointValue();
    return point ? `Selected point P${point.index + 1}` : '';
  });
  protected readonly selectedPointCoordinates = computed(() => {
    const point = this.selectedPointValue();
    return point ? `X ${point.x}, Y ${point.y}` : '';
  });
  constructor() {
    // Load again when the route switches to another project on the same page.
    effect(() => {
      this.id();
      untracked(() => {
        // Nothing chosen for one project carries over to another.
        this.staged.set(null);
        this.method.set(null);
        this.drawPoints.set([]);
        this.drawPreview.set(null);
        this.confirmed.set(false);
        this.load();
      });
    });
  }
  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.missing.set(false);
    this.api
      .getLand(this.id())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (land) => {
          if (!land) {
            this.missing.set(true);
            this.land.set(null);
            this.loading.set(false);
            this.task.set(this.staged() ? 'boundary' : 'locate');
            return;
          }
          this.land.set(land);
          this.loading.set(false);
          this.task.set('review');
          this.loadConfirmation();
          this.api
            .getLandEdges(this.id())
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({ next: (edges) => this.edges.set(edges) });
        },
        error: (error: AppError) => {
          if (error.kind === 'not-found') {
            this.missing.set(true);
            this.task.set('locate');
          } else this.error.set(error);
          this.loading.set(false);
        },
      });
  }

  private loadConfirmation(): void {
    if (typeof this.api.getProjectLifecycle !== 'function') return;
    this.api
      .getProjectLifecycle(this.id())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (l) =>
          this.confirmed.set(l.milestones.some((m) => m.code === 'LAND_CONFIRMED' && m.satisfied)),
        error: () => this.confirmed.set(false),
      });
  }

  /** What a boundary save carries: the survey link, reported area and the customer's pin. */
  private saveExtras(): LandReplaceExtras {
    const land = this.land();
    const staged = this.staged();
    const location = land
      ? locationInputOf(land)
      : staged
        ? userSelectedLocation(staged.localityName, staged.point)
        : undefined;
    return { ...(land ? carryOver(land) : {}), ...(location ? { location } : {}) };
  }

  protected area(preview: LandTransformPreview): string {
    return ringArea(preview.localExterior).toFixed(1);
  }

  protected stageLocation(location: StagedLocation): void {
    this.staged.set(location);
    this.task.set('boundary');
  }

  protected chooseMethod(method: BoundaryMethod): void {
    this.method.set(method);
    this.valid.set(false);
    this.validationMessage.set(null);
    this.saveError.set(null);
    if (method === 'advanced') this.startBoundary();
    if (method === 'dimensions') this.applyRectangle();
  }

  protected setRect(axis: 'w' | 'l', value: unknown): void {
    (axis === 'w' ? this.rectWidth : this.rectLength).set(
      value === null || value === undefined ? '' : String(value),
    );
    this.applyRectangle();
  }

  private applyRectangle(): void {
    this.valid.set(false);
    this.validationMessage.set(null);
    const pts = this.rectValid()
      ? rectangle(Number(this.rectWidth()), Number(this.rectLength()))
      : rectangle(0, 0);
    this.draftPoints.set(pts.map((p) => ({ x: String(p.x), y: String(p.y) })));
  }

  protected addDrawPoint(point: LngLat): void {
    this.drawPoints.update((pts) => [...pts, point]);
    this.drawPreview.set(null);
    this.drawError.set(null);
  }

  protected undoDrawPoint(): void {
    this.drawPoints.update((pts) => pts.slice(0, -1));
    this.drawPreview.set(null);
  }

  protected clearDraw(): void {
    this.drawPoints.set([]);
    this.drawPreview.set(null);
    this.drawError.set(null);
  }

  protected previewDraw(): void {
    if (this.drawPoints().length < 3) return;
    this.previewing.set(true);
    this.drawError.set(null);
    this.api
      .previewLandTransform(this.id(), this.drawPoints())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (preview) => {
          this.drawPreview.set(preview);
          this.previewing.set(false);
        },
        error: (e: AppError) => {
          this.drawError.set(e.code ? `${e.message} (${e.code})` : e.message);
          this.previewing.set(false);
        },
      });
  }

  protected saveDraw(): void {
    if (!this.drawPreview()) return;
    this.saving.set(true);
    this.drawError.set(null);
    this.api
      .replaceLandFromMap(
        this.id(),
        this.drawPoints(),
        this.land()?.landRevisionId ?? null,
        this.saveExtras(),
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => this.boundarySaved(value),
        error: (e: AppError) => {
          this.drawError.set(e.message);
          this.saving.set(false);
        },
      });
  }

  private boundarySaved(value: LandGeometry): void {
    this.land.set(value);
    this.missing.set(false);
    this.editing.set(false);
    this.saving.set(false);
    this.valid.set(false);
    this.validationMessage.set(null);
    this.confirmed.set(false);
    this.staged.set(null);
    this.drawPoints.set([]);
    this.drawPreview.set(null);
    this.task.set('review');
    this.loadEdges();
  }
  protected zoomIn(): void {
    this.zoom.update((v) => Math.min(200, v + 25));
  }
  protected zoomOut(): void {
    this.zoom.update((v) => Math.max(50, v - 25));
  }
  protected startBoundary(): void {
    const points = this.land()?.exterior ?? [];
    const first = points[0];
    const last = points.at(-1);
    const open =
      points.length > 1 && first && last && first.x === last.x && first.y === last.y
        ? points.slice(0, -1)
        : points;
    this.draftPoints.set(
      open.length >= 3
        ? open.map((p) => ({ x: String(p.x), y: String(p.y) }))
        : [
            { x: '', y: '' },
            { x: '', y: '' },
            { x: '', y: '' },
            { x: '', y: '' },
          ],
    );
    this.valid.set(false);
    this.validationMessage.set(null);
    this.saveError.set(null);
    this.editing.set(true);
  }
  protected cancelBoundary(): void {
    this.editing.set(false);
    this.validationMessage.set(null);
    this.saveError.set(null);
  }
  protected addDraftPoint(): void {
    this.draftPoints.update((points) => [...points, { x: '', y: '' }]);
    this.valid.set(false);
  }
  protected removeDraftPoint(index: number): void {
    this.draftPoints.update((points) => points.filter((_, i) => i !== index));
    this.valid.set(false);
  }
  protected setDraftPoint(index: number, axis: 'x' | 'y', value: unknown): void {
    this.draftPoints.update((points) =>
      points.map((point, i) => (i === index ? { ...point, [axis]: String(value ?? '') } : point)),
    );
    this.valid.set(false);
  }
  protected validateDraft(): void {
    if (!this.draftValid()) return;
    this.validating.set(true);
    this.api
      .validateLand(this.id(), this.draftCoordinates())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.valid.set(result.valid);
          this.validationMessage.set(
            result.valid
              ? `Boundary valid · ${result.areaM2} m² · ${result.edgeCount} edges`
              : `Boundary invalid: ${result.code}`,
          );
          this.validating.set(false);
        },
        error: (e: AppError) => {
          this.validationMessage.set(e.message);
          this.validating.set(false);
        },
      });
  }
  protected saveDraft(): void {
    if (!this.draftValid() || !this.valid()) return;
    this.saving.set(true);
    this.saveError.set(null);
    this.api
      .replaceLand(
        this.id(),
        this.draftCoordinates(),
        this.land()?.landRevisionId ?? null,
        this.saveExtras(),
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => this.boundarySaved(value),
        error: (e: AppError) => {
          this.saveError.set(e.message);
          this.saving.set(false);
        },
      });
  }
  protected validate(land: LandGeometry): void {
    this.validating.set(true);
    this.api
      .validateLand(this.id(), land.exterior)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.valid.set(result.valid);
          this.validationMessage.set(
            result.valid
              ? `Boundary valid · ${result.areaM2 ?? land.areaM2} m² · ${result.edgeCount ?? land.edgeCount} edges`
              : `Boundary invalid: ${result.code}`,
          );
          this.validating.set(false);
        },
        error: (e: AppError) => {
          this.validationMessage.set(e.message);
          this.validating.set(false);
        },
      });
  }
  protected confirm(land: LandGeometry): void {
    if (!this.valid()) return;
    this.confirming.set(true);
    this.confirmError.set(null);
    this.api
      .confirmLand(this.id(), land)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.land.set(value);
          this.confirming.set(false);
          this.confirmed.set(true);
          this.loadEdges();
        },
        error: (e: AppError) => {
          this.confirmError.set(e.message);
          this.confirming.set(false);
        },
      });
  }
  /** A saved location is a new land revision: show it and ask for validation and confirmation again. */
  protected locationSaved(value: LandGeometry): void {
    this.land.set(value);
    this.confirmed.set(false);
    this.valid.set(false);
    this.validationMessage.set(null);
    this.loadEdges();
  }
  private loadEdges(): void {
    this.api
      .getLandEdges(this.id())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (edges) => this.edges.set(edges) });
  }
}
