import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import { AppError } from '../../../core/api/app-error';
import { PlanFloor } from '../../../shared/plan/plan-geometry';
import { Button } from '../../../shared/ui/button/button';
import { Icon } from '../../../shared/ui/icon/icon';
import { PlanCanvas } from '../plans/plan-canvas';
import { V3Alternative, V3Api, V3Comparison } from '../plans/v3/v3-api';

interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * Adapts a V3 engine floor (`geometryV3.floors[n]`) into a `PlanFloor` for `<bm-plan-canvas>`
 * so generated alternative cards render real exterior/interior walls, doors, windows, furniture
 * symbols, dimensions and room labels — never bare polygons or decorative approximations.
 */
export function v3FloorToPlanFloor(raw: Record<string, unknown> | undefined): PlanFloor | null {
  if (!raw) return null;
  const rawWalls = (raw['walls'] as Record<string, unknown>[] | undefined) ?? [];
  const rawSpaces = (raw['spaces'] as Record<string, unknown>[] | undefined) ?? [];
  if (rawWalls.length === 0 || rawSpaces.length === 0) return null;
  const walls = rawWalls
    .filter((w) => w['start'] && w['end'])
    .map((w) => ({
      id: String(w['id'] ?? ''),
      start: w['start'] as Point,
      end: w['end'] as Point,
      thickness: Number(w['thicknessM'] ?? w['thickness'] ?? 0.2),
    }));
  const rooms = rawSpaces
    .filter((s) => Array.isArray(s['polygon']) && (s['polygon'] as Point[]).length >= 3)
    .map((s) => ({
      id: String(s['id'] ?? ''),
      name: String(s['name'] ?? ''),
      type: String(s['type'] ?? 'room').toLowerCase(),
      polygon: s['polygon'] as Point[],
      wallIds: ((s['wallIds'] as string[] | undefined) ?? []).map(String),
    }));
  if (walls.length === 0 || rooms.length === 0) return null;
  const rawOpenings = (raw['openings'] as Record<string, unknown>[] | undefined) ?? [];
  const openings = rawOpenings
    .filter((o) => o['wallId'])
    .map((o) => ({
      id: String(o['id'] ?? ''),
      wallId: String(o['wallId'] ?? ''),
      type: String(o['kind'] ?? o['type'] ?? 'door').toLowerCase(),
      offset: Number(o['offsetM'] ?? o['offset'] ?? 0),
      width: Number(o['widthM'] ?? o['width'] ?? 0.9),
    }));
  return {
    id: String(raw['id'] ?? `v3-floor-${raw['level'] ?? 0}`),
    level: Number(raw['level'] ?? 0),
    rooms,
    walls,
    openings,
  };
}

interface Preview {
  readonly viewBox: string;
  readonly spaces: readonly { points: string; room: boolean }[];
}

/**
 * V3 architectural alternatives of one generation job (WP07): what the engine actually produced, side by side.
 *
 * Every figure comes from the backend summary of that alternative's own geometry. Architectural quality is a design
 * score and is shown in its own column, never as compliance: regulation evidence is reported separately, per
 * alternative, and an alternative whose rules were not evaluated says so. When fewer alternatives were feasible,
 * fewer are shown — none is invented to fill the row.
 */
@Component({
  selector: 'bm-v3-alternatives',
  imports: [Button, Icon, PlanCanvas],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './v3-alternatives.html',
  styleUrl: './v3-alternatives.css',
})
export class V3Alternatives {
  readonly projectId = input.required<string>();
  readonly jobId = input.required<string>();
  readonly selecting = input<string | null>(null);
  /** The run no longer matches the planning inputs: layouts stay visible but cannot be opened. */
  readonly outdated = input(false);
  readonly choose = output<V3Alternative>();

  private readonly api = inject(V3Api);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly alternatives = signal<readonly V3Alternative[]>([]);
  protected readonly comparison = signal<V3Comparison | null>(null);
  readonly comparing = model(false);
  protected readonly loading = signal(true);
  protected readonly failure = signal<string | null>(null);
  protected readonly level = signal<Readonly<Record<string, number>>>({});
  protected readonly sizeFilter = signal<'all' | 'compact' | 'balanced' | 'spacious'>('all');
  protected readonly previewing = signal<V3Alternative | null>(null);

  /** Data-derived ranking: highest qualityScore when 2+ alternatives exist (never hardcoded). */
  protected readonly recommendedId = computed<string | null>(() => {
    const list = this.alternatives();
    if (list.length < 2) return null;
    const best = list.reduce((a, b) => (b.qualityScore > a.qualityScore ? b : a));
    return best.qualityScore > 0 ? best.alternativeId : null;
  });

  /** Data-derived area tier classification when 3+ distinct alternatives are present. */
  protected readonly tierOf = computed<ReadonlyMap<string, 'compact' | 'balanced' | 'spacious'>>(
    () => {
      const list = [...this.alternatives()].sort((a, b) => a.grossFloorAreaM2 - b.grossFloorAreaM2);
      const map = new Map<string, 'compact' | 'balanced' | 'spacious'>();
      if (list.length >= 3) {
        map.set(list[0]!.alternativeId, 'compact');
        map.set(list[list.length - 1]!.alternativeId, 'spacious');
        for (let i = 1; i < list.length - 1; i++) map.set(list[i]!.alternativeId, 'balanced');
      }
      return map;
    },
  );

  protected readonly filteredAlternatives = computed(() => {
    const f = this.sizeFilter();
    const list = this.alternatives();
    if (f === 'all' || list.length < 3) return list;
    const tiers = this.tierOf();
    return list.filter((a) => tiers.get(a.alternativeId) === f);
  });

  protected readonly alternativesById = computed(
    () =>
      new Map(this.alternatives().map((alternative) => [alternative.alternativeId, alternative])),
  );

  protected readonly anyEvaluated = computed(() =>
    this.alternatives().some((a) => a.evidenceStatus !== 'NOT_EVALUATED'),
  );

  constructor() {
    // Required inputs are only readable once bound, so the load is an effect, re-running for another job.
    effect(() => {
      this.projectId();
      this.jobId();
      untracked(() => this.load());
    });
  }

  private load(): void {
    this.comparing.set(false);
    this.loading.set(true);
    this.failure.set(null);
    forkJoin({
      alternatives: this.api.alternatives(this.projectId(), this.jobId()),
      comparison: this.api.comparison(this.projectId(), this.jobId()),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.alternatives.set(value.alternatives);
          this.comparison.set(value.comparison);
          this.loading.set(false);
        },
        error: (error: AppError) => {
          this.failure.set(
            error.kind === 'not-found'
              ? 'This generation produced no V3 alternatives.'
              : error.message,
          );
          this.loading.set(false);
        },
      });
  }

  protected shownLevel(alt: V3Alternative): number {
    return this.level()[alt.alternativeId] ?? 0;
  }

  protected showLevel(alt: V3Alternative, level: number): void {
    this.level.update((m) => ({ ...m, [alt.alternativeId]: level }));
  }

  protected layoutName(alt: V3Alternative): string {
    const words = alt.strategy.replaceAll('-', ' ');
    return `${words.charAt(0).toUpperCase()}${words.slice(1)} layout`;
  }

  protected levelName(level: number): string {
    return level === 0 ? 'Ground floor' : level === 1 ? 'First floor' : `Floor ${level + 1}`;
  }

  protected levels(alt: V3Alternative): readonly number[] {
    return this.floors(alt).map((_, index) => index);
  }

  protected cadFloor(alt: V3Alternative): PlanFloor | null {
    return v3FloorToPlanFloor(this.floors(alt)[this.shownLevel(alt)]);
  }

  /** A small true-shape preview of one floor, drawn from the alternative's own geometry. */
  protected preview(alt: V3Alternative): Preview | null {
    const floor = this.floors(alt)[this.shownLevel(alt)];
    const spaces = (floor?.['spaces'] as Record<string, unknown>[] | undefined) ?? [];
    const polygons = spaces
      .map((s) => ({
        points: (s['polygon'] as Point[] | undefined) ?? [],
        room: s['category'] === 'ROOM',
      }))
      .filter((s) => s.points.length > 2);
    if (!polygons.length) return null;
    const all = polygons.flatMap((p) => p.points);
    const xs = all.map((p) => p.x);
    const ys = all.map((p) => p.y);
    const minX = Math.min(...xs) - 0.5;
    const minY = Math.min(...ys) - 0.5;
    return {
      viewBox: `${minX} ${minY} ${Math.max(...xs) - minX + 0.5} ${Math.max(...ys) - minY + 0.5}`,
      spaces: polygons.map((p) => ({
        points: p.points.map((q) => `${q.x},${q.y}`).join(' '),
        room: p.room,
      })),
    };
  }

  protected cell(row: V3Comparison['rows'][number], id: string): number | null {
    return row.cells.find((c) => c.alternativeId === id)?.value ?? null;
  }

  /** Marks the best value in a row so a reader can scan it; it is a figure, not a recommendation. */
  protected isBest(row: V3Comparison['rows'][number], id: string): boolean {
    const values = row.cells.map((c) => c.value);
    if (new Set(values).size < 2) return false;
    const best = row.higherIsBetter ? Math.max(...values) : Math.min(...values);
    return this.cell(row, id) === best;
  }

  protected statusText(alt: V3Alternative): string {
    return alt.requirementsStatus === 'MET'
      ? 'All requested rooms placed'
      : alt.requirementsStatus === 'NOT_MET'
        ? 'Some requirements unmet'
        : 'Requirements not evaluated';
  }

  private floors(alt: V3Alternative): Record<string, unknown>[] {
    const detail = alt.detail as Record<string, unknown> | undefined;
    const geometry = detail?.['geometryV3'] as Record<string, unknown> | undefined;
    return (geometry?.['floors'] as Record<string, unknown>[] | undefined) ?? [];
  }
}
