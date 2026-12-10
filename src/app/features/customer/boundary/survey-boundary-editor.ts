import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Observable, forkJoin, of, tap } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import {
  CustomerApi,
  LandGeometry,
  LandLocationInput,
  LandReplaceExtras,
  SurveyExtraction,
} from '../customer-api';
import { type ConfirmedArea, confirmedArea, surveyFacts } from '../survey/survey-facts';
import { carryOver, userSelectedLocation } from '../land/land-location';
import { ProjectPinDrafts } from '../land/project-pin-drafts';
import {
  BoundaryHistory,
  METRES_PER_UNIT,
  calibrate,
  estimateScale,
  estimatedReference,
  isEstimatedReference,
  compareAreas,
  isSignificantAreaDifference,
  insertOnNearestSegment,
  metricSummary,
  snapToCandidates,
  toMetricExterior,
  exteriorSideOf,
  landNorthBearing,
  validateDraftPolygon,
  type DocPoint,
  type LengthUnit,
} from './boundary-geometry';
import {
  type NorthStatus,
  type BoundaryDraft,
  type DimensionAction,
  type FrontageKind,
  addPoint,
  emptyDraft,
  insertPoint,
  movePoint,
  parseDraft,
  referencesOf,
  removePoint,
  serializeDraft,
  setClosed,
  sideCount,
} from './boundary-draft';
import { suggestionsFrom } from './boundary-suggestions';
import {
  FIT_VIEW,
  type PageView,
  clampZoom,
  viewBoxOf,
  viewTransform,
  zoomToPoints,
} from './boundary-view';

/** The collapsible advanced sections of the properties panel. */
export type SectionKey = 'details' | 'scale' | 'dimensions' | 'frontage' | 'north';

/** Something the customer must act on, always shown in the default view. */
export interface Attention {
  readonly id: string;
  readonly level: 'error' | 'warning';
  readonly text: string;
  /** The advanced section that resolves it, or the drawing itself. */
  readonly target: SectionKey | 'canvas';
}

/** A stated-scale area this far from the reported area means the scale on the page cannot be trusted as is. */
const SCALE_DISCREPANCY_PERCENT = 5;

/** A draft the customer has put nothing into. */
const isUntouched = (d: BoundaryDraft): boolean =>
  d.points.length === 0 &&
  d.references.length === 0 &&
  d.dimensions.length === 0 &&
  d.frontage.length === 0 &&
  d.note.trim() === '' &&
  d.north.status === 'UNKNOWN';

export type EditorTool = 'select' | 'draw' | 'insert' | 'calibrate' | 'pan';
const SQFT_TO_M2 = 0.09290304;
const SNAP_PX = 10;
const CLOSE_PX = 14;
export const UNIT_CHOICES: readonly LengthUnit[] = ['m', 'ft', 'cm'];
export const FRONTAGE_CHOICES: readonly { kind: FrontageKind; label: string }[] = [
  { kind: 'UNKNOWN', label: 'Not stated' },
  { kind: 'MAIN_ROAD', label: 'Main road' },
  { kind: 'ACCESS_LANE', label: 'Access lane' },
  { kind: 'OTHER_ROAD', label: 'Another road' },
];

/**
 * Draws the customer's boundary on their own survey page. Everything stored is in document (page) space; metres appear
 * only after the customer calibrated the page against distances they confirmed. Nothing is saved as land until the
 * customer reviews the boundary and the server has validated its geometry.
 */
@Component({
  selector: 'bm-survey-boundary-editor',
  imports: [FormsModule, RouterLink, Button, ErrorState, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './survey-boundary-editor.html',
  styleUrls: ['./survey-boundary-editor.css', './survey-boundary-editor-more.css'],
})
export class SurveyBoundaryEditor {
  readonly id = input.required<string>();
  readonly surveyId = input.required<string>();
  private readonly api = inject(CustomerApi);
  private readonly pinDrafts = inject(ProjectPinDrafts);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly svg = viewChild<ElementRef<SVGSVGElement>>('plan');
  private readonly pageGroup = viewChild<ElementRef<SVGGElement>>('pageGroup');
  private readonly frame = viewChild<ElementRef<HTMLElement>>('frame');

  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly extraction = signal<SurveyExtraction | null>(null);
  protected readonly imageUrl = signal<string | null>(null);
  protected readonly imageFailed = signal(false);
  protected readonly pageSize = signal<{ width: number; height: number }>({
    width: 595,
    height: 842,
  });
  protected readonly reportedM2 = signal<number | null>(null);
  private readonly reportedArea = signal<ConfirmedArea | null>(null);
  /** An area the survey reports that the customer has not confirmed yet (m² or ft²). Never used as a measurement. */
  protected readonly unconfirmedArea = signal<string | null>(null);
  /** The same unconfirmed area in m², used only to show a discrepancy, never as a measurement. */
  protected readonly unconfirmedM2 = signal<number | null>(null);
  private readonly injector = inject(Injector);
  /** Advanced sections the customer (or a Resolve action) has opened. All are collapsed by default. */
  protected readonly openSections = signal<ReadonlySet<SectionKey>>(new Set());
  /** True while the corners are the detected outline, unedited and unconfirmed. */
  protected readonly previewedOutline = signal(false);
  protected readonly existingLand = signal<LandGeometry | null>(null);

  // The work in progress.
  protected readonly draft = signal<BoundaryDraft>(emptyDraft(1));
  private history = new BoundaryHistory<BoundaryDraft>(emptyDraft(1));
  protected readonly canUndo = signal(false);
  protected readonly canRedo = signal(false);
  protected readonly tool = signal<EditorTool>('draw');
  protected readonly selected = signal<number | null>(null);
  protected readonly view = signal<PageView>(FIT_VIEW);
  protected readonly showOverlay = signal(true);
  protected readonly snapOn = signal(true);
  protected readonly fullscreen = signal(false);
  protected readonly pending = signal<DocPoint[]>([]);
  protected readonly pickDistance = signal<number | null>(null);
  protected readonly pickUnit = signal<LengthUnit | ''>('');
  protected readonly cursor = signal<DocPoint | null>(null);
  protected readonly unitChoices = UNIT_CHOICES;
  protected readonly frontageChoices = FRONTAGE_CHOICES;

  // Persistence.
  protected readonly draftVersion = signal(0);
  protected readonly dirty = signal(false);
  protected readonly saving = signal(false);
  protected readonly notice = signal<string | null>(null);
  protected readonly problem = signal<string | null>(null);
  protected readonly staleDraft = signal(false);

  // Review.
  protected readonly reviewing = signal(false);
  protected readonly confirmed = signal(false);
  protected readonly replaceAcknowledged = signal(false);
  protected readonly submitting = signal(false);

  private dragging: { index: number; moved: boolean } | null = null;
  private panning: { x: number; y: number } | null = null;

  protected readonly page = computed(() => this.draft().page);
  protected readonly pageCount = computed(
    () => this.extraction()?.extraction?.evidence.pages?.length ?? 1,
  );
  protected readonly transform = computed(() =>
    viewTransform(this.view(), this.pageSize().width, this.pageSize().height),
  );
  protected readonly viewBox = computed(() =>
    viewBoxOf(this.pageSize().width, this.pageSize().height, this.view().turns),
  );
  protected readonly points = computed(() => this.draft().points);
  protected readonly polyline = computed(() =>
    this.points()
      .map((p) => `${p.x},${p.y}`)
      .join(' '),
  );
  protected readonly sides = computed(() => {
    const d = this.draft();
    const n = d.points.length;
    return Array.from({ length: sideCount(d) }, (_, i) => i).map((i) => {
      const a = d.points[i] as DocPoint;
      const b = d.points[(i + 1) % n] as DocPoint;
      return { index: i, a, b, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
    });
  });
  protected readonly suggestions = computed(() => {
    const e = this.extraction()?.extraction?.evidence;
    const size = this.pageSize();
    return suggestionsFrom(e?.drawing ?? null, size.width, size.height);
  });
  protected readonly candidates = computed(() => {
    const e = this.extraction()?.extraction?.evidence;
    return (e?.drawing?.dimensions ?? []).flatMap((d, index) =>
      typeof d.value === 'number'
        ? [{ index, value: d.value, text: d.original_text ?? String(d.value), status: d.status }]
        : [],
    );
  });
  protected readonly northSymbol = computed(
    () => this.extraction()?.extraction?.evidence.drawing?.north ?? null,
  );
  protected readonly statedScale = computed(
    () => this.extraction()?.extraction?.evidence.drawing?.scale.stated ?? null,
  );

  protected readonly issues = computed(() => {
    const d = this.draft();
    return validateDraftPolygon(d.points, d.closed);
  });
  protected readonly references = computed(() => referencesOf(this.draft()));
  protected readonly calibration = computed(() => calibrate(this.references()));
  /** A suggested scale from the stated ratio, the confirmed reported area and the traced shape. Never applied by itself. */
  protected readonly scaleSuggestion = computed(() => {
    const d = this.draft();
    if (!d.closed || this.issues().length > 0) return null;
    return estimateScale({
      points: d.points,
      reportedAreaM2: this.reportedM2(),
      statedScale: this.statedScale(),
    });
  });
  /** How far the estimated area is from the reported one, in percent, with its sign. */
  protected percentFrom(estimatedM2: number, reportedM2: number): string {
    const percent = ((estimatedM2 - reportedM2) / reportedM2) * 100;
    return `${percent > 0.005 ? '+' : ''}${Math.abs(percent) < 0.005 ? '0.00' : percent.toFixed(2)}`;
  }
  protected readonly suggestionAnnotations = computed(
    () => this.scaleSuggestion()?.annotationNotes(this.candidates().map((c) => c.value)) ?? [],
  );
  /** True while the only scale in use is the estimate. */
  protected readonly scaleIsEstimated = computed(() => this.calibration().status === 'ESTIMATED');
  protected readonly estimateAcknowledged = signal(false);
  /** The estimated scale was fitted to the reported area, so the two areas agree by construction and prove nothing. */
  protected readonly scaleFittedToArea = computed(
    () => this.scaleIsEstimated() && this.scaleSuggestion()?.method === 'AREA',
  );
  protected readonly isEstimatedRef = isEstimatedReference;
  protected sideList = (sides: readonly number[]): string => sides.map((i) => i + 1).join(' and ');
  protected readonly manualReferenceCount = computed(
    () => this.draft().references.filter((r) => !isEstimatedReference(r)).length,
  );
  /** Metric corners exist only for a closed, valid polygon on a page with one justified scale. */
  protected readonly exterior = computed(() => {
    const d = this.draft();
    const scale = this.calibration().metresPerUnit;
    if (!d.closed || scale === null || this.issues().length > 0) return null;
    return toMetricExterior(d.points, scale);
  });
  protected readonly summary = computed(() => {
    const ext = this.exterior();
    return ext ? metricSummary(ext) : null;
  });
  protected readonly comparison = computed(() =>
    compareAreas(this.reportedM2(), this.summary()?.areaM2 ?? null),
  );
  protected readonly areaDiffers = computed(() => isSignificantAreaDifference(this.comparison()));
  protected readonly areaDifferenceReviewed = signal(false);
  protected readonly roadSide = computed(() => {
    const d = this.draft();
    return d.frontage.find(
      (f) => f.kind === 'MAIN_ROAD' || f.kind === 'ACCESS_LANE' || f.kind === 'OTHER_ROAD',
    );
  });
  protected readonly readyToReview = computed(
    () => this.draft().closed && this.issues().length === 0 && this.exterior() !== null,
  );
  protected readonly blockers = computed(() => {
    const list: string[] = [];
    const d = this.draft();
    if (d.points.length < 3) list.push('Place at least three corners on the survey.');
    else if (!d.closed) list.push('Close the boundary to continue.');
    for (const i of this.issues()) list.push(i.message);
    const c = this.calibration();
    if (c.status === 'NONE')
      list.push(
        this.scaleSuggestion()
          ? 'Set the scale: use the suggested scale, or confirm one real distance and its unit.'
          : 'Set the scale: confirm one real distance and its unit.',
      );
    if (c.status === 'INCONSISTENT')
      list.push('The distances you confirmed disagree. Check them before continuing.');
    return list;
  });

  /**
   * The printed scale gives a very different area from the one the survey reports. Both numbers are shown and neither is
   * adopted: the customer is asked to confirm a real distance instead.
   */
  protected readonly scaleDiscrepancy = computed(() => {
    const st = this.scaleSuggestion()?.statedScale;
    const confirmed = this.reportedM2();
    const reported = confirmed ?? this.unconfirmedM2();
    if (!st || reported === null || !(reported > 0)) return null;
    const percent = (Math.abs(st.areaM2 - reported) / reported) * 100;
    return percent > SCALE_DISCREPANCY_PERCENT
      ? {
          ratio: st.ratio,
          statedAreaM2: st.areaM2,
          reportedM2: reported,
          percent,
          confirmed: confirmed !== null,
        }
      : null;
  });

  /** Everything the customer must act on or know before continuing. Never hidden in a collapsed section. */
  protected readonly attention = computed<readonly Attention[]>(() => {
    const list: Attention[] = [];
    const d = this.draft();
    const ready = d.closed && this.issues().length === 0;
    if (d.points.length < 3)
      list.push({
        id: 'corners',
        level: 'error',
        text: 'Place at least three corners on the survey to outline your land.',
        target: 'canvas',
      });
    else if (!d.closed)
      list.push({
        id: 'open',
        level: 'error',
        text: 'Close the boundary to continue.',
        target: 'canvas',
      });
    this.issues().forEach((i, n) =>
      list.push({ id: `geometry-${n}`, level: 'error', text: i.message, target: 'canvas' }),
    );
    const status = this.calibration().status;
    if (ready && status === 'NONE')
      list.push({
        id: 'scale-none',
        level: 'error',
        text: 'The scale is not set, so lengths and area in metres are unavailable. Confirm one real distance and its unit, or use the suggested scale.',
        target: 'scale',
      });
    if (status === 'INCONSISTENT')
      list.push({
        id: 'scale-inconsistent',
        level: 'error',
        text: 'The distances you confirmed disagree with each other. Check them before continuing.',
        target: 'scale',
      });
    const gap = this.scaleDiscrepancy();
    if (ready && gap && (status === 'NONE' || status === 'ESTIMATED'))
      list.push({
        id: 'scale-discrepancy',
        level: 'warning',
        text: `The scale printed on the survey (1:${gap.ratio}) gives about ${gap.statedAreaM2.toFixed(2)} m², but the survey reports ${gap.reportedM2.toFixed(2)} m²${gap.confirmed ? '' : ' (not yet confirmed)'}. They are ${gap.percent.toFixed(0)}% apart, so the printed scale is not relied on. Confirm a real distance instead.`,
        target: 'scale',
      });
    if (status === 'ESTIMATED')
      list.push({
        id: 'scale-estimated',
        level: 'warning',
        text: 'The scale is an estimate, not a verified measurement. You will be asked to acknowledge this at review.',
        target: 'scale',
      });
    if (this.areaDiffers() && !this.scaleFittedToArea())
      list.push({
        id: 'area-differs',
        level: 'warning',
        text: 'The area calculated from your boundary differs from the reported area by more than 5%. Check the corners and the scale.',
        target: 'scale',
      });
    return list;
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected isOpen(key: SectionKey): boolean {
    return this.openSections().has(key);
  }

  protected onSectionToggle(key: SectionKey, open: boolean): void {
    if (open === this.isOpen(key)) return;
    this.openSections.update((s) => {
      const next = new Set(s);
      if (open) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  /** Opens and focuses the advanced section that fixes an issue, or puts the customer back on the drawing. */
  protected resolve(target: SectionKey | 'canvas'): void {
    if (target === 'canvas') {
      if (!this.draft().closed && this.draft().points.length < 3) this.tool.set('draw');
      this.svg()?.nativeElement.focus();
      return;
    }
    this.openSections.update((s) => new Set(s).add(target));
    afterNextRender(
      () => {
        const summary = this.host.nativeElement.querySelector<HTMLElement>(
          `#adv-${target} > summary`,
        );
        summary?.focus();
        summary?.scrollIntoView?.({ block: 'nearest' });
      },
      { injector: this.injector },
    );
  }

  constructor() {
    effect(() => {
      this.id();
      this.surveyId();
      untracked(() => this.load());
    });
    const onFullscreen = () =>
      this.fullscreen.set(document.fullscreenElement === this.frame()?.nativeElement);
    document.addEventListener('fullscreenchange', onFullscreen);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener('fullscreenchange', onFullscreen);
      const url = this.imageUrl();
      if (url) URL.revokeObjectURL(url);
    });
  }

  // --------------------------------------------------------------------------------------------- loading

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    const projectId = this.id();
    const surveyId = this.surveyId();
    this.api
      .getSurveyExtraction(projectId, surveyId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.extraction.set(result);
          const current = result.extraction;
          if (!current) {
            this.loading.set(false);
            return;
          }
          const first = current.evidence.pages?.[0];
          if (first) this.pageSize.set({ width: first.width, height: first.height });
          forkJoin({
            reviews: this.api
              .listSurveyFieldReviews(projectId, surveyId)
              .pipe(catchError(() => of(null))),
            stored: this.api
              .getSurveyBoundaryDraft(projectId, surveyId)
              .pipe(catchError(() => of(null))),
            land: this.api.getLand(projectId).pipe(catchError(() => of(null))),
          })
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(({ reviews, stored, land }) => {
              const latest =
                [...(reviews?.reviews ?? [])].sort((a, b) => b.version - a.version)[0] ?? null;
              const review = latest && latest.extractionId === current.extractionId ? latest : null;
              const facts = current.evidence.fields
                ? surveyFacts(current.evidence.fields, current.evidence.not_detected ?? [], review)
                : [];
              const area = confirmedArea(facts);
              const pending = facts.find(
                (f) =>
                  (f.key === 'area_m2' || f.key === 'area_ft2') &&
                  !f.confirmed &&
                  (f.number ?? 0) > 0,
              );
              this.unconfirmedArea.set(
                pending && !area
                  ? `${pending.number} ${pending.key === 'area_m2' ? 'm²' : 'ft²'}`
                  : null,
              );
              this.unconfirmedM2.set(
                pending && !area
                  ? (pending.number ?? 0) * (pending.key === 'area_m2' ? 1 : SQFT_TO_M2)
                  : null,
              );
              this.reportedArea.set(area);
              this.reportedM2.set(
                area
                  ? area.unit === 'M2'
                    ? area.originalValue
                    : area.originalValue * SQFT_TO_M2
                  : null,
              );
              this.existingLand.set(land);
              this.draftVersion.set(stored?.version ?? 0);
              const saved = stored?.draft;
              if (saved) {
                if (saved.extractionId !== current.extractionId) this.staleDraft.set(true);
                else {
                  const parsed = parseDraft(saved.content);
                  if (!parsed) {
                    this.problem.set('The saved draft could not be read, so it was not loaded.');
                  } else if (isUntouched(parsed)) {
                    // A saved draft with no corners and no decisions holds none of the customer's work, so it must
                    // not hide a detected outline. Any corner, scale, dimension, road or note keeps the draft as saved.
                    this.reset(parsed, false);
                    this.previewDetectedOutline();
                  } else {
                    this.reset(parsed, false);
                  }
                }
              } else {
                this.previewDetectedOutline();
              }
              this.loadImage(projectId, surveyId);
              this.loading.set(false);
              this.zoomToBoundary();
            });
        },
        error: (error: AppError) => {
          this.error.set(error);
          this.loading.set(false);
        },
      });
  }

  private loadImage(projectId: string, surveyId: string): void {
    this.api
      .getSurveyPageImage(projectId, surveyId, this.draft().page)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => this.setImage(blob),
        error: () =>
          this.api
            .getSurveyFile(projectId, surveyId)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
              next: (blob) =>
                blob.type.startsWith('image/') ? this.setImage(blob) : this.imageFailed.set(true),
              error: () => this.imageFailed.set(true),
            }),
      });
  }

  private setImage(blob: Blob): void {
    const previous = this.imageUrl();
    if (previous) URL.revokeObjectURL(previous);
    const url = URL.createObjectURL(blob);
    this.imageFailed.set(false);
    this.imageUrl.set(url);
    const hasPageSize = !!this.extraction()?.extraction?.evidence.pages?.length;
    if (!hasPageSize) {
      const probe = new Image();
      probe.onload = () => {
        if (probe.naturalWidth > 0)
          this.pageSize.set({ width: probe.naturalWidth, height: probe.naturalHeight });
      };
      probe.src = url;
    }
  }

  // --------------------------------------------------------------------------------------------- history

  private reset(next: BoundaryDraft, dirty: boolean): void {
    this.history = new BoundaryHistory<BoundaryDraft>(next);
    this.apply(next, dirty, false);
  }

  private apply(next: BoundaryDraft, dirty = true, record = true): void {
    if (record) {
      this.history.push(next);
      this.previewedOutline.set(false);
    }
    this.draft.set(next);
    this.canUndo.set(this.history.canUndo);
    this.canRedo.set(this.history.canRedo);
    if (dirty) {
      this.dirty.set(true);
      this.confirmed.set(false);
      this.notice.set(null);
    }
  }

  protected toggleClosed(): void {
    this.apply(setClosed(this.draft(), !this.draft().closed));
  }

  protected undo(): void {
    this.apply(this.history.undo(), true, false);
    this.selected.set(null);
  }
  protected redo(): void {
    this.apply(this.history.redo(), true, false);
    this.selected.set(null);
  }
  protected clearAll(): void {
    this.apply(emptyDraft(this.draft().page));
    this.selected.set(null);
    this.pending.set([]);
  }

  // --------------------------------------------------------------------------------------------- pointer

  protected toDoc(event: { clientX: number; clientY: number }): DocPoint | null {
    const g = this.pageGroup()?.nativeElement;
    const svg = this.svg()?.nativeElement;
    const matrix = g?.getScreenCTM();
    if (!g || !svg || !matrix) return null;
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return { x: p.x, y: p.y };
  }

  /** One screen pixel in document units, for snap and close radii that must stay constant on screen. */
  private pxToDoc(px: number): number {
    const m = this.pageGroup()?.nativeElement.getScreenCTM();
    const scale = m ? Math.hypot(m.a, m.b) : 1;
    return px / (scale || 1);
  }

  protected onCanvasDown(event: PointerEvent): void {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const p = this.toDoc(event);
    if (!p) return;
    const tool = this.tool();
    if (tool === 'pan') {
      this.panning = { x: event.clientX, y: event.clientY };
      (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
      return;
    }
    if (tool === 'draw') this.placeCorner(p);
    else if (tool === 'insert') this.insertCorner(p);
    else if (tool === 'calibrate') this.pickCalibrationPoint(p);
    else this.selected.set(null);
  }

  protected onCanvasMove(event: PointerEvent): void {
    if (this.panning) {
      const scale = this.svg()?.nativeElement.getScreenCTM()?.a ?? 1;
      const dx = (event.clientX - this.panning.x) / (scale || 1);
      const dy = (event.clientY - this.panning.y) / (scale || 1);
      this.panning = { x: event.clientX, y: event.clientY };
      this.view.update((v) => ({ ...v, tx: v.tx + dx, ty: v.ty + dy }));
      return;
    }
    const p = this.toDoc(event);
    if (!p) return;
    this.cursor.set(p);
    // A release that was never delivered (pointer left the window) must not leave a corner stuck to the pointer.
    if (this.dragging && event.buttons === 0) {
      const done = this.dragging;
      this.dragging = null;
      if (done.moved) this.apply(this.draft());
      return;
    }
    if (this.dragging) {
      const snapped = this.snap(p, this.dragging.index);
      this.dragging.moved = true;
      // Live preview without growing the history; the move is recorded on release.
      this.draft.update((d) => movePoint(d, this.dragging!.index, snapped));
    }
  }

  protected onCanvasUp(event: PointerEvent): void {
    if (this.panning) {
      this.panning = null;
      (event.currentTarget as Element).releasePointerCapture?.(event.pointerId);
    }
    if (this.dragging) {
      const done = this.dragging;
      this.dragging = null;
      if (done.moved) this.apply(this.draft());
    }
  }

  protected onCornerDown(event: PointerEvent, index: number): void {
    event.stopPropagation();
    this.selected.set(index);
    // A corner is a valid place to measure from or to: picking a scale point must not be swallowed by it.
    if (this.tool() === 'calibrate') {
      const corner = this.draft().points[index];
      if (corner) this.pending.set([...this.pending(), { x: corner.x, y: corner.y }].slice(-2));
      return;
    }
    if (this.tool() === 'insert' || this.tool() === 'pan') return;
    if (this.tool() === 'select' || this.tool() === 'draw') {
      if (
        this.tool() === 'draw' &&
        index === 0 &&
        !this.draft().closed &&
        this.draft().points.length >= 3
      ) {
        this.apply(setClosed(this.draft(), true));
        this.tool.set('select');
        return;
      }
      this.dragging = { index, moved: false };
      (event.target as Element).setPointerCapture?.(event.pointerId);
    }
  }

  protected onCornerKey(event: KeyboardEvent, index: number): void {
    const step = event.shiftKey ? 10 : 1;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = delta[event.key];
    if (move) {
      event.preventDefault();
      const p = this.draft().points[index];
      if (p) this.apply(movePoint(this.draft(), index, { x: p.x + move[0], y: p.y + move[1] }));
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      this.removeCorner(index);
    }
  }

  protected removeCorner(index: number): void {
    this.apply(removePoint(this.draft(), index));
    this.selected.set(null);
  }

  private snap(p: DocPoint, ignoring: number | null): DocPoint {
    if (!this.snapOn()) return p;
    const own = this.draft().points.filter((_, i) => i !== ignoring);
    const radius = this.pxToDoc(SNAP_PX);
    return snapToCandidates(p, [...this.suggestions().snapTargets, ...own], radius).point;
  }

  private placeCorner(raw: DocPoint): void {
    const d = this.draft();
    if (d.closed) return;
    const first = d.points[0];
    if (
      first &&
      d.points.length >= 3 &&
      Math.hypot(first.x - raw.x, first.y - raw.y) <= this.pxToDoc(CLOSE_PX)
    ) {
      this.apply(setClosed(d, true));
      this.tool.set('select');
      return;
    }
    const snapped = this.snap(raw, null);
    const detected = this.suggestions().snapTargets.some(
      (t) => t.x === snapped.x && t.y === snapped.y,
    );
    this.apply(addPoint(d, snapped, detected ? 'DETECTED' : 'CUSTOMER'));
    this.selected.set(d.points.length);
  }

  private insertCorner(p: DocPoint): void {
    const d = this.draft();
    const hit = insertOnNearestSegment(d.points, p, d.closed, this.pxToDoc(18));
    if (!hit) return;
    const at = hit.points[hit.index] as DocPoint;
    this.apply(insertPoint(d, hit.index, at));
    this.selected.set(hit.index);
  }

  private pickCalibrationPoint(p: DocPoint): void {
    const snapped = this.snap(p, null);
    const next = [...this.pending(), snapped].slice(-2);
    this.pending.set(next);
  }

  // --------------------------------------------------------------------------------------------- view

  protected zoomBy(factor: number): void {
    this.view.update((v) => ({ ...v, zoom: clampZoom(v.zoom * factor) }));
  }
  protected fitPage(): void {
    this.view.update((v) => ({ ...FIT_VIEW, turns: v.turns }));
  }
  protected zoomToBoundary(): void {
    const size = this.pageSize();
    const next = zoomToPoints(this.draft().points, size.width, size.height, this.view().turns);
    if (next) this.view.set(next);
  }
  protected rotate(): void {
    this.view.update((v) => ({ ...v, turns: (v.turns + 1) % 4, tx: 0, ty: 0 }));
  }
  protected onWheel(event: WheelEvent): void {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    this.zoomBy(event.deltaY < 0 ? 1.15 : 1 / 1.15);
  }
  protected toggleFullscreen(): void {
    const element = this.frame()?.nativeElement;
    if (!element) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void element.requestFullscreen?.().catch(() => undefined);
  }

  protected goToPage(page: number): void {
    const target = Math.min(Math.max(1, page), this.pageCount());
    if (target === this.draft().page) return;
    if (
      this.draft().points.length > 0 &&
      !confirm('Your boundary belongs to this page. Move to another page and start a new one?')
    )
      return;
    this.reset(emptyDraft(target), true);
    this.loadImage(this.id(), this.surveyId());
    const size = this.extraction()?.extraction?.evidence.pages?.find(
      (p) => p.page_number === target,
    );
    if (size) this.pageSize.set({ width: size.width, height: size.height });
    this.fitPage();
  }

  // --------------------------------------------------------------------------------------------- decisions

  /**
   * Opens the editor with the closed outline the analysis already found, so the customer reviews and corrects it instead
   * of retracing it. It is only a preview: nothing is confirmed, no scale is set from it and no draft is saved until the
   * customer edits it. Only a closed outline on the first page (the page size the editor starts with) is used.
   */
  private previewDetectedOutline(): void {
    const drawing = this.extraction()?.extraction?.evidence.drawing;
    if (!drawing || (drawing.page_number ?? 1) !== 1) return;
    const outline = this.suggestions().outline;
    if (!outline) return;
    let next = emptyDraft(1);
    for (const p of outline) next = addPoint(next, p, 'DETECTED');
    this.reset(setClosed(next, true), false);
    this.previewedOutline.set(true);
  }

  protected useDetectedOutline(): void {
    const outline = this.suggestions().outline;
    if (outline) this.useShape(outline);
  }

  protected shapePoints(points: readonly DocPoint[]): string {
    return points.map((p) => `${p.x},${p.y}`).join(' ');
  }

  /** Starts the customer's own boundary from a shape they chose; nothing is confirmed by choosing it. */
  protected useShape(outline: readonly DocPoint[]): void {
    this.previewedOutline.set(false);
    const d = emptyDraft(this.draft().page);
    let next = d;
    for (const p of outline) next = addPoint(next, p, 'DETECTED');
    this.apply(setClosed(next, true));
    this.tool.set('select');
    this.zoomToBoundary();
  }

  protected addReference(): void {
    const [a, b] = this.pending();
    const distance = this.pickDistance();
    const unit = this.pickUnit();
    if (!a || !b || !distance || !(distance > 0) || unit === '') return;
    const id = `pick-${this.draft().references.length + 1}-${Math.round(a.x)}-${Math.round(b.y)}`;
    this.apply({
      ...this.draft(),
      references: [...this.draft().references, { id, a, b, distance, unit }],
    });
    this.pending.set([]);
    this.pickDistance.set(null);
    this.pickUnit.set('');
    this.tool.set('select');
  }
  /** Adds the suggested scale to the draft as an estimate. Distances the customer confirms later take over from it. */
  protected useSuggestedScale(): void {
    const e = this.scaleSuggestion();
    if (!e) return;
    const kept = this.draft().references.filter((r) => !isEstimatedReference(r));
    this.apply({
      ...this.draft(),
      references: [...kept, estimatedReference(this.draft().points, e)],
    });
    this.estimateAcknowledged.set(false);
  }
  protected removeEstimatedScale(): void {
    this.apply({
      ...this.draft(),
      references: this.draft().references.filter((r) => !isEstimatedReference(r)),
    });
  }
  protected removeReference(id: string): void {
    this.apply({ ...this.draft(), references: this.draft().references.filter((r) => r.id !== id) });
  }

  protected decisionOf(index: number) {
    return this.draft().dimensions.find((m) => m.index === index) ?? null;
  }
  protected decide(
    index: number,
    patch: Partial<{
      action: DimensionAction;
      value: number | null;
      unit: LengthUnit | null;
      segment: number | null;
    }>,
    candidateValue: number,
  ): void {
    const d = this.draft();
    const current = this.decisionOf(index) ?? {
      index,
      action: 'CONFIRM' as DimensionAction,
      value: candidateValue,
      unit: null,
      segment: null,
    };
    const next = { ...current, ...patch };
    this.apply({ ...d, dimensions: [...d.dimensions.filter((m) => m.index !== index), next] });
  }

  protected setFrontage(segment: number, kind: FrontageKind): void {
    const d = this.draft();
    const rest = d.frontage.filter((f) => f.segment !== segment);
    this.apply({ ...d, frontage: kind === 'UNKNOWN' ? rest : [...rest, { segment, kind }] });
  }
  protected frontageOf(segment: number): FrontageKind {
    return this.draft().frontage.find((f) => f.segment === segment)?.kind ?? 'UNKNOWN';
  }

  protected setNorth(status: NorthStatus, angle: number | null): void {
    this.apply({
      ...this.draft(),
      north: { status, pageAngleDeg: status === 'UNKNOWN' ? null : angle },
    });
  }
  /** The labelled arrow the reader found, offered for the customer to confirm; never applied by itself. */
  protected readonly arrowAngle = computed(() => {
    const n = this.northSymbol();
    return n?.status === 'CANDIDATE' && n.angle_deg !== null && n.angle_deg !== undefined
      ? n.angle_deg
      : null;
  });

  /** Best effort, like the road side: the land page shows what was saved and can correct it. */
  private carryNorth(projectId: string, landRevisionId: string): Observable<unknown> {
    const north = this.draft().north;
    if (north.status === 'UNKNOWN' || north.pageAngleDeg === null) return of(null);
    return this.api
      .setLandOrientation(
        projectId,
        landRevisionId,
        landNorthBearing(this.draft().points, north.pageAngleDeg),
        north.status === 'FROM_SYMBOL' ? 'SURVEY_ARROW' : 'CUSTOMER_DECLARED',
      )
      .pipe(catchError(() => of(null)));
  }
  protected northAngle(): number | null {
    return this.draft().north.pageAngleDeg;
  }

  protected sideLabel(index: number): string {
    const n = this.draft().points.length;
    return `Side ${index + 1} (corner ${index + 1} to ${((index + 1) % n) + 1})`;
  }

  // --------------------------------------------------------------------------------------------- save, review, submit

  protected saveDraft(): void {
    if (this.saving()) return;
    const current = this.extraction()?.extraction;
    if (!current) return;
    this.saving.set(true);
    this.problem.set(null);
    this.api
      .saveSurveyBoundaryDraft(this.id(), this.surveyId(), {
        extractionId: current.extractionId,
        expectedVersion: this.draftVersion(),
        draft: serializeDraft(this.draft()),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (view) => {
          this.draftVersion.set(view.version);
          this.dirty.set(false);
          this.staleDraft.set(false);
          this.saving.set(false);
          this.notice.set('Draft saved. You can leave and come back to continue.');
        },
        error: (error: AppError) => {
          this.saving.set(false);
          this.problem.set(error.message);
        },
      });
  }

  protected discardDraft(): void {
    if (
      !confirm(
        'Discard your saved boundary draft? Your uploaded survey and confirmed land are not affected.',
      )
    )
      return;
    const finish = () => {
      this.reset(emptyDraft(this.draft().page), false);
      this.dirty.set(false);
      this.notice.set('Draft discarded.');
    };
    if (this.draftVersion() === 0) return finish();
    this.api
      .discardSurveyBoundaryDraft(this.id(), this.surveyId(), this.draftVersion())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (view) => {
          this.draftVersion.set(view.version);
          finish();
        },
        error: (error: AppError) => this.problem.set(error.message),
      });
  }

  protected openReview(): void {
    if (!this.readyToReview()) return;
    this.reviewing.set(true);
    this.confirmed.set(false);
    this.replaceAcknowledged.set(false);
    this.estimateAcknowledged.set(false);
    // The review sits below the drawing, so bring it into view and move focus to it; otherwise the click seems to do nothing.
    afterNextRender(
      () => {
        const panel = this.host.nativeElement.querySelector<HTMLElement>('#boundary-review');
        panel?.focus({ preventScroll: true });
        panel?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
      },
      { injector: this.injector },
    );
  }

  /** What still stops "Use this boundary and continue", in plain words, so a disabled button is never unexplained. */
  protected readonly reviewHints = computed<readonly string[]>(() => {
    const list: string[] = [];
    if (this.areaDiffers() && !this.areaDifferenceReviewed())
      list.push(
        'Tick that you have reviewed the difference between the reported and calculated area.',
      );
    if (this.scaleIsEstimated() && !this.estimateAcknowledged())
      list.push('Tick that you understand the scale and side lengths are estimated.');
    if (this.replacesConfirmed() && !this.replaceAcknowledged())
      list.push('Tick that you understand this adds a new boundary revision.');
    if (!this.confirmed())
      list.push('Tick that you have checked this boundary against your survey.');
    return list;
  });

  protected closeReview(): void {
    this.reviewing.set(false);
  }

  protected readonly replacesConfirmed = computed(() => !!this.existingLand());

  /** The customer's confirmed boundary becomes a new land revision through the same validated route as every other source. */
  protected submit(): void {
    const exterior = this.exterior();
    const current = this.extraction()?.extraction;
    if (!exterior || !current || this.submitting() || !this.confirmed()) return;
    if (this.replacesConfirmed() && !this.replaceAcknowledged()) return;
    if (this.areaDiffers() && !this.areaDifferenceReviewed()) return;
    if (this.scaleIsEstimated() && !this.estimateAcknowledged()) return;
    this.submitting.set(true);
    this.problem.set(null);
    const projectId = this.id();
    this.api
      .validateLand(projectId, exterior)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (verdict) => {
          if (!verdict.valid) {
            this.submitting.set(false);
            this.problem.set(
              `The boundary was not accepted (${verdict.code}). Adjust the corners and try again.`,
            );
            return;
          }
          const land = this.existingLand();
          // A first boundary has no land to inherit the customer's pin from; read the pin they
          // saved on the project (or are still holding) so confirming the boundary keeps it.
          const withPin = (location: LandLocationInput | undefined) =>
            this.saveBoundary(projectId, exterior, land, location);
          if (land) return withPin(undefined);
          const held = this.pinDrafts.get(projectId);
          if (held) return withPin(userSelectedLocation(held.localityName, held.point));
          if (typeof this.api.getProjectLocation !== 'function') return withPin(undefined);
          this.api
            .getProjectLocation(projectId)
            .pipe(
              catchError(() => of({ pin: null })),
              takeUntilDestroyed(this.destroyRef),
            )
            .subscribe(({ pin }) =>
              withPin(
                pin
                  ? userSelectedLocation(pin.localityName, {
                      lat: pin.latitude,
                      lng: pin.longitude,
                    })
                  : undefined,
              ),
            );
        },
        error: (error: AppError) => {
          this.submitting.set(false);
          this.problem.set(error.message);
        },
      });
  }

  /** Best effort: only a side whose corners match an edge exactly is marked; anything else stays for the customer. */
  private carryRoadFrontage(
    projectId: string,
    landRevisionId: string,
    exterior: ReturnType<typeof toMetricExterior>,
  ): Observable<unknown> {
    const road = this.roadSide();
    const side = road ? exteriorSideOf(this.draft().points, road.segment) : -1;
    const a = exterior[side];
    const b = a ? exterior[(side + 1) % exterior.length] : undefined;
    if (!a || !b) return of(null);
    const near = (p: readonly number[], q: { x: number; y: number }) =>
      Math.hypot((p[0] ?? NaN) - q.x, (p[1] ?? NaN) - q.y) < 1e-3;
    return this.api.getLandEdges(projectId).pipe(
      switchMap((edges) => {
        const edge = edges.find(
          (e) => (near(e.start, a) && near(e.end, b)) || (near(e.start, b) && near(e.end, a)),
        );
        return edge
          ? this.api.setLandEdgeRole(
              projectId,
              edge.edgeId,
              landRevisionId,
              'ROAD_FRONTAGE',
              'Marked by you as the road side on your survey.',
            )
          : of(null);
      }),
      catchError(() => of(null)),
    );
  }

  /** How the saved boundary's scale was established: confirmed distances, or the estimate that was acknowledged. */
  private measurementBasis(): string | null {
    if (this.scaleIsEstimated())
      return this.scaleSuggestion()?.method === 'STATED_SCALE'
        ? 'ESTIMATED_FROM_STATED_SCALE'
        : 'ESTIMATED_FROM_REPORTED_AREA';
    return this.manualReferenceCount() > 0 ? 'VERIFIED_DISTANCES' : null;
  }

  private saveBoundary(
    projectId: string,
    exterior: ReturnType<typeof toMetricExterior>,
    land: LandGeometry | null,
    location: LandLocationInput | undefined,
  ): void {
    const area = this.reportedArea();
    const extras: LandReplaceExtras = {
      ...(land ? carryOver(land) : {}),
      ...(location ? { location } : {}),
      measurementBasis: this.measurementBasis(),
      surveyId: this.surveyId(),
      ...(area
        ? {
            reportedArea: {
              originalValue: area.originalValue,
              unit: area.unit,
              sourceFileId: this.surveyId(),
              sourcePageNumber: area.page,
              sourceReferenceText: area.text?.slice(0, 500) ?? null,
              reviewStatus: 'ManuallyReviewed',
            },
          }
        : {}),
    };
    this.keepTracedCorners(projectId)
      .pipe(
        switchMap(() =>
          this.api.replaceLand(projectId, exterior, land?.landRevisionId ?? null, extras),
        ),
        // The side the customer marked as the road is carried onto the land, so it is not asked for again.
        switchMap((saved) =>
          this.carryRoadFrontage(projectId, saved.landRevisionId, exterior).pipe(map(() => saved)),
        ),
        switchMap((saved) =>
          this.carryNorth(projectId, saved.landRevisionId).pipe(map(() => saved)),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.submitting.set(false);
          this.dirty.set(false);
          void this.router.navigate(['/app/projects', projectId, 'land'], {
            queryParams: { from: 'boundary' },
          });
        },
        error: (error: AppError) => {
          this.submitting.set(false);
          this.problem.set(error.message);
        },
      });
  }

  /**
   * The land holds metres only. The traced corners on the page are what tie the plan's lettering to each side, so they
   * are saved with the survey before the land is made from them. A failed save costs the suggestions, never the land.
   */
  private keepTracedCorners(projectId: string): Observable<unknown> {
    const current = this.extraction()?.extraction;
    if (!current) return of(null);
    return this.api
      .saveSurveyBoundaryDraft(projectId, this.surveyId(), {
        extractionId: current.extractionId,
        expectedVersion: this.draftVersion(),
        draft: serializeDraft(this.draft()),
      })
      .pipe(
        tap((view) => this.draftVersion.set(view.version)),
        catchError(() => of(null)),
      );
  }

  protected metres(value: number): string {
    return `${value.toFixed(2)} m`;
  }
  protected readonly unitFactor = METRES_PER_UNIT;
}
