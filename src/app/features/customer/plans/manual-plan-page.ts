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
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, of, switchMap, throwError } from 'rxjs';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { Icon } from '../../../shared/ui/icon/icon';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { PlanFloor, clean } from '../../../shared/plan/plan-geometry';
import { CustomerApi, LandGeometry, RequirementsSnapshot } from '../customer-api';
import {
  GeneratedSeed,
  PlanRoomRow,
  generatedSeed,
  newestCurrentRun,
  planRoomRows,
} from './manual-plan-seed';
import {
  DEFAULT_WALL_THICKNESS_M,
  ManualRoom2D,
  buildManual2DGeometry,
  draftsFromRequirements,
  manual2DProblems,
  packRoomsIntoLand,
} from './manual-plan';
import { ManualPlanFailure, manualPlanFailure } from './manual-plan-messages';
import { StudioHeroHeader } from '../studio/studio-hero-header';
import { PlanCanvas, PlanSelection } from './plan-canvas';
import { PlanIntent } from './plan-intents';

/**
 * Interactive 2D Manual Design Studio (`/app/projects/:id/manual-plan`).
 * Places rooms in a 2D architectural layout inside the actual land boundary with grid snapping,
 * pointer drag-and-drop, resize, 90° rotation, zoom, undo/redo, and live overlap/containment checks.
 * Once validated and saved via `POST /projects/{id}/plans/manual`, opens directly in the full V3
 * Plan Editor for walls, doors, windows, furniture, revisions, and PDF/DXF/SVG exports.
 */
@Component({
  selector: 'bm-manual-plan-page',
  imports: [
    MeasurePipe,
    FormsModule,
    RouterLink,
    Button,
    FormAlert,
    Icon,
    ErrorState,
    Skeleton,
    StudioHeroHeader,
    PlanCanvas,
  ],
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
  protected readonly rooms = signal<readonly ManualRoom2D[]>([]);
  protected readonly selectedKey = signal<string | null>(null);
  protected readonly thickness = signal(DEFAULT_WALL_THICKNESS_M);
  protected readonly snapStep = signal<number>(0.25);
  protected readonly showGrid = signal(true);
  protected readonly showLabels = signal(true);
  protected readonly showBoundary = signal(true);
  protected readonly inspectorTab = signal<'properties' | 'layers'>('properties');
  protected readonly zoom = signal(100);
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly saving = signal(false);
  protected readonly failure = signal<ManualPlanFailure | null>(null);

  /**
   * The layout the architectural engine generated for the current land and requirements. When there is one the
   * editor opens on it (every floor, walls, doors, windows, circulation) instead of a grid of boxes made here.
   */
  protected readonly seed = signal<GeneratedSeed | null>(null);
  /** The customer chose the simple room grid instead of the generated layout. */
  protected readonly useGrid = signal(false);
  protected readonly seedLevel = signal(0);
  protected readonly seeded = computed(() => !!this.seed() && !this.useGrid());
  protected readonly seedFloors = computed(() => this.seed()?.candidate.geometry.floors ?? []);
  protected readonly seedFloor = computed<PlanFloor | undefined>(() => {
    const floors = this.seedFloors();
    return floors.find((f) => f.level === this.seedLevel()) ?? floors[0];
  });
  protected readonly seedRows = computed<PlanRoomRow[]>(() =>
    planRoomRows(this.seedFloor()?.rooms ?? []),
  );
  protected readonly seedGross = computed(() => this.seed()?.candidate.metrics.floorAreaM2 ?? 0);
  protected levelName(level: number): string {
    return level === 0 ? 'Ground floor' : level === 1 ? 'First floor' : `Floor ${level + 1}`;
  }

  private readonly undoStack = signal<(readonly ManualRoom2D[])[]>([]);
  private readonly redoStack = signal<(readonly ManualRoom2D[])[]>([]);
  private dragState: {
    key: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    svg: SVGSVGElement;
  } | null = null;

  protected readonly canUndo = computed(() => this.undoStack().length > 0);
  protected readonly canRedo = computed(() => this.redoStack().length > 0);
  protected readonly selectedRoom = computed(
    () => this.rooms().find((r) => r.key === this.selectedKey()) ?? this.rooms()[0] ?? null,
  );
  protected readonly totalFloorArea = computed(() =>
    clean(this.rooms().reduce((sum, r) => sum + r.width * r.depth, 0)),
  );
  protected readonly validation = computed(() =>
    manual2DProblems(this.rooms(), this.land()?.exterior ?? [], this.thickness()),
  );
  protected readonly problems = computed(() => this.validation().messages);
  protected readonly invalidKeys = computed(() => this.validation().invalidKeys);
  protected readonly canvasSelection = computed<PlanSelection | null>(() => {
    const key = this.selectedRoom()?.key;
    return key ? { kind: 'room', id: key } : null;
  });

  /**
   * Authoritative 0.1-draft PlanFloor fed directly into `<bm-plan-canvas>` so the manual design
   * studio renders real architectural walls, furniture symbols, dimension strings, scale bar, and
   * collision-aware room labels (never decorative/fake openings).
   */
  protected readonly draftFloor = computed<PlanFloor | undefined>(() => {
    if (this.seeded()) return this.seedFloor();
    const land = this.land();
    const reqs = this.requirements();
    const list = this.rooms();
    if (!land || !reqs || list.length === 0) return undefined;
    let seq = 0;
    const geom = buildManual2DGeometry(
      {
        projectId: this.id(),
        landRevisionId: land.landRevisionId,
        requirementsRevisionId: reqs.revisionId,
        coordinateSystem: {
          type: land.coordinateSystem.type,
          unit: land.coordinateSystem.unit,
          origin: land.coordinateSystem.origin ?? { x: 0, y: 0 },
          xDirection: land.coordinateSystem.xDirection,
          yDirection: land.coordinateSystem.yDirection,
        },
        rooms: list,
        wallThickness: this.thickness(),
      },
      () => `draft-${++seq}`,
    );
    const floor = geom.floors[0];
    if (!floor) return undefined;
    return {
      ...floor,
      rooms: floor.rooms.map((r, i) => ({ ...r, id: list[i]?.key ?? r.id })),
    };
  });

  protected onCanvasSelect(sel: PlanSelection | null): void {
    if (sel?.kind === 'room') this.selectedKey.set(sel.id);
  }

  protected onCanvasIntent(intent: PlanIntent): void {
    if (intent.type === 'moveRoom') {
      const target = this.rooms().find((r) => r.key === intent.roomId);
      if (!target) return;
      this.pushHistory();
      this.rooms.update((list) =>
        list.map((r) =>
          r.key === intent.roomId
            ? { ...r, x: this.snap(r.x + intent.deltaX), y: this.snap(r.y + intent.deltaY) }
            : r,
        ),
      );
    } else if (intent.type === 'resizeRoom') {
      const target = this.rooms().find((r) => r.key === intent.roomId);
      if (!target) return;
      const ax = intent.anchorX ?? target.x;
      const ay = intent.anchorY ?? target.y;
      const x0 = ax + (target.x - ax) * intent.scaleX;
      const x1 = ax + (target.x + target.width - ax) * intent.scaleX;
      const y0 = ay + (target.y - ay) * intent.scaleY;
      const y1 = ay + (target.y + target.depth - ay) * intent.scaleY;
      const x = this.snap(Math.min(x0, x1));
      const y = this.snap(Math.min(y0, y1));
      const width = Math.max(0.5, this.snap(Math.abs(x1 - x0)));
      const depth = Math.max(0.5, this.snap(Math.abs(y1 - y0)));
      this.pushHistory();
      this.rooms.update((list) =>
        list.map((r) => (r.key === intent.roomId ? { ...r, x, y, width, depth } : r)),
      );
    }
  }

  protected readonly canvas = computed(() => {
    const pts = this.land()?.exterior ?? [];
    if (pts.length < 3) return null;
    const xs = pts.map((p) => p.x),
      ys = pts.map((p) => p.y);
    const minX = Math.min(...xs),
      maxX = Math.max(...xs);
    const minY = Math.min(...ys),
      maxY = Math.max(...ys);
    const w = Math.max(maxX - minX, 1);
    const h = Math.max(maxY - minY, 1);
    const pad = Math.max(w, h) * 0.1;
    const vx = minX - pad;
    const vy = -maxY - pad;
    const vw = w + 2 * pad;
    const vh = h + 2 * pad;
    const gridX: number[] = [];
    for (let x = Math.floor(minX); x <= Math.ceil(maxX); x++) gridX.push(x);
    const gridY: number[] = [];
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) gridY.push(y);
    return {
      viewBox: `${vx} ${vy} ${vw} ${vh}`,
      vw,
      vh,
      minX,
      maxX,
      minY,
      maxY,
      landPoints: pts.map((p) => `${p.x},${-p.y}`).join(' '),
      unit: Math.max(w, h) / 60,
      gridX,
      gridY,
    };
  });

  private readonly geometry = computed(() => {
    const land = this.land();
    const requirements = this.requirements();
    if (!land || !requirements || this.problems().length) return null;
    return buildManual2DGeometry({
      projectId: this.id(),
      landRevisionId: land.landRevisionId,
      requirementsRevisionId: requirements.revisionId,
      coordinateSystem: land.coordinateSystem,
      rooms: this.rooms(),
      wallThickness: this.thickness(),
    });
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
          const drafts = draftsFromRequirements(requirements?.groundFloorRooms ?? []);
          const packed = land ? packRoomsIntoLand(drafts, land.exterior) : [];
          this.rooms.set(packed);
          this.selectedKey.set(packed[0]?.key ?? null);
          this.undoStack.set([]);
          this.redoStack.set([]);
          this.seed.set(null);
          this.useGrid.set(false);
          this.seedLevel.set(0);
          this.loading.set(false);
          this.loadGeneratedLayout(land, requirements);
        },
        error: (error: AppError) => {
          this.error.set(error);
          this.loading.set(false);
        },
      });
  }

  /** Finds the engine's saved layout for the current land and requirements, if the project has generated one. */
  private loadGeneratedLayout(
    land: LandGeometry | null,
    requirements: RequirementsSnapshot | null,
  ): void {
    if (!land || !requirements || typeof this.api.listGenerationJobs !== 'function') return;
    const id = this.id();
    this.api
      .listGenerationJobs(id)
      .pipe(
        catchError(() => of([])),
        switchMap((jobs) => {
          const run = newestCurrentRun(jobs, land.landRevisionId, requirements.revisionId);
          return run ? this.api.getGeneration(id, run.jobId) : of(null);
        }),
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((job) => {
        if (!job || this.id() !== id) return;
        this.seed.set(generatedSeed(job));
      });
  }

  /** Opens the generated layout itself in the full editor: nothing is redrawn, so walls and openings are kept. */
  protected openGenerated(): void {
    const seed = this.seed();
    if (!seed || this.saving()) return;
    this.saving.set(true);
    this.failure.set(null);
    this.api
      .selectLayout(this.id(), seed.job.jobId, seed.candidate.candidateId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (plan) =>
          void this.router.navigate(['/app/projects', this.id(), 'plans', plan.planId]),
        error: (error: AppError) => {
          // Already opened before: its saved plan (with any edits since) is the one to continue in.
          if (error.code === 'PLAN_ALREADY_SAVED') {
            void this.router.navigate([
              '/app/projects',
              this.id(),
              'plans',
              seed.candidate.geometry.planId,
            ]);
            return;
          }
          this.failure.set(manualPlanFailure(error));
          this.saving.set(false);
        },
      });
  }

  private pushHistory(): void {
    this.undoStack.update((s) => [...s.slice(-29), this.rooms()]);
    this.redoStack.set([]);
  }

  protected undo(): void {
    const stack = this.undoStack();
    if (!stack.length) return;
    const prev = stack[stack.length - 1]!;
    this.redoStack.update((r) => [...r, this.rooms()]);
    this.undoStack.set(stack.slice(0, -1));
    this.rooms.set(prev);
  }

  protected redo(): void {
    const stack = this.redoStack();
    if (!stack.length) return;
    const next = stack[stack.length - 1]!;
    this.undoStack.update((u) => [...u, this.rooms()]);
    this.redoStack.set(stack.slice(0, -1));
    this.rooms.set(next);
  }

  protected autoArrange(): void {
    const land = this.land();
    const reqs = this.requirements();
    if (!land || !reqs) return;
    this.pushHistory();
    const drafts = draftsFromRequirements(reqs.groundFloorRooms);
    const packed = packRoomsIntoLand(drafts, land.exterior);
    this.rooms.set(packed);
    this.selectedKey.set(packed[0]?.key ?? null);
  }

  protected snap(val: number): number {
    const step = this.snapStep();
    return step > 0 ? clean(Math.round(val / step) * step) : clean(val);
  }

  protected updateSelected(
    patch: Partial<Pick<ManualRoom2D, 'x' | 'y' | 'width' | 'depth'>>,
  ): void {
    const target = this.selectedRoom();
    if (!target) return;
    this.pushHistory();
    this.rooms.update((list) =>
      list.map((r) =>
        r.key === target.key
          ? {
              ...r,
              x: patch.x !== undefined ? clean(Number(patch.x)) : r.x,
              y: patch.y !== undefined ? clean(Number(patch.y)) : r.y,
              width: patch.width !== undefined ? clean(Number(patch.width)) : r.width,
              depth: patch.depth !== undefined ? clean(Number(patch.depth)) : r.depth,
            }
          : r,
      ),
    );
  }

  protected rotateSelected(): void {
    const r = this.selectedRoom();
    if (!r) return;
    this.updateSelected({ width: r.depth, depth: r.width });
  }

  protected startDrag(event: PointerEvent, room: ManualRoom2D): void {
    event.preventDefault();
    this.selectedKey.set(room.key);
    const el = event.currentTarget as SVGGElement | null;
    const svg = el?.ownerSVGElement;
    if (!svg) return;
    this.pushHistory();
    this.dragState = {
      key: room.key,
      startClientX: event.clientX,
      startClientY: event.clientY,
      origX: room.x,
      origY: room.y,
      svg,
    };
    svg.setPointerCapture?.(event.pointerId);
  }

  protected onPointerMove(event: PointerEvent): void {
    const drag = this.dragState;
    const c = this.canvas();
    if (!drag || !c) return;
    const rect = drag.svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dxWorld = ((event.clientX - drag.startClientX) / rect.width) * c.vw;
    const dyWorld = -(((event.clientY - drag.startClientY) / rect.height) * c.vh);
    const nx = this.snap(drag.origX + dxWorld);
    const ny = this.snap(drag.origY + dyWorld);
    this.rooms.update((list) => list.map((r) => (r.key === drag.key ? { ...r, x: nx, y: ny } : r)));
  }

  protected endDrag(): void {
    this.dragState = null;
  }

  protected zoomIn(): void {
    this.zoom.update((v) => Math.min(200, v + 25));
  }

  protected zoomOut(): void {
    this.zoom.update((v) => Math.max(75, v - 25));
  }

  protected resetZoom(): void {
    this.zoom.set(100);
  }

  protected setRoomWidth(index: number, value: number | null): void {
    const newW = clean(Number(value));
    const current = this.rooms();
    const target = current[index];
    if (!target) return;
    this.pushHistory();
    const delta = clean(newW - target.width);
    const oldRight = clean(target.x + target.width);
    this.rooms.set(
      current.map((r, i) => {
        if (i === index) return { ...r, width: newW };
        if (Math.abs(r.y - target.y) < 0.05 && r.x >= oldRight - 0.05) {
          return { ...r, x: clean(r.x + delta) };
        }
        return r;
      }),
    );
  }

  protected roomPoints(room: ManualRoom2D): string {
    const x1 = room.x;
    const x2 = clean(room.x + room.width);
    const y1 = -room.y;
    const y2 = -clean(room.y + room.depth);
    return `${x1},${y1} ${x2},${y1} ${x2},${y2} ${x1},${y2}`;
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
