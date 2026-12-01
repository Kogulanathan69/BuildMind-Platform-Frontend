import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { CustomerApi, LandEdge, LandGeometry } from '../customer-api';
import { LandLocationSection } from './land-location-section';

@Component({
  selector: 'bm-land-page',
  imports: [FormsModule, RouterLink, Button, FormAlert, ErrorState, Skeleton, LandLocationSection],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './land-page.html',
  styleUrl: './land-page.css',
})
export class LandPage {
  readonly id = input.required<string>();
  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly land = signal<LandGeometry | null>(null);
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
  protected readonly bounds = computed(() => {
    const points = this.land()?.exterior ?? [{ x: 0, y: 0 }];
    const xs = points.map((p) => p.x),
      ys = points.map((p) => p.y);
    const minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minY = Math.min(...ys),
      maxY = Math.max(...ys);
    return { minX, minY, width: Math.max(maxX - minX, 10), height: Math.max(maxY - minY, 10) };
  });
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
  protected readonly viewBox = computed(() => {
    const b = this.bounds();
    return `${b.minX - 10} ${b.minY - 10} ${b.width + 20} ${b.height + 20}`;
  });
  protected readonly polygonPoints = computed(() =>
    (this.land()?.exterior ?? []).map((p) => `${p.x},${p.y}`).join(' '),
  );
  constructor() {
    queueMicrotask(() => this.load());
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
            return;
          }
          this.land.set(land);
          this.loading.set(false);
          this.api
            .getLandEdges(this.id())
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({ next: (edges) => this.edges.set(edges) });
        },
        error: (error: AppError) => {
          if (error.kind === 'not-found') this.missing.set(true);
          else this.error.set(error);
          this.loading.set(false);
        },
      });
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
      .replaceLand(this.id(), this.draftCoordinates(), this.land()?.landRevisionId ?? null)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.land.set(value);
          this.missing.set(false);
          this.editing.set(false);
          this.saving.set(false);
          this.valid.set(false);
          this.loadEdges();
        },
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
