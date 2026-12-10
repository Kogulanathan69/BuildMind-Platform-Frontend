import { gateEdgeIdsOf } from './gate-sides';
import { LandNorth } from './land-north';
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
import { Router, RouterLink } from '@angular/router';
import { EnvelopeViewer } from '../envelope/envelope-viewer';
import { EnvelopeView, V3Api } from '../plans/v3/v3-api';
import { catchError, concatMap, forkJoin, from, last, of, tap, toArray } from 'rxjs';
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
  LandEdgeRole,
  LandGeometry,
  DrawingFeature,
  LandReplaceExtras,
  LandTransformPreview,
  SurveySummary,
  locationInputOf,
} from '../customer-api';
import { StudioHeroHeader } from '../studio/studio-hero-header';

/** Supported customer boundary edge role options (matching backend EdgeRole enum). */
export const LAND_EDGE_ROLES: readonly { value: LandEdgeRole; label: string; short: string }[] = [
  { value: 'UNASSIGNED', label: 'Unassigned', short: 'Unassigned' },
  { value: 'ROAD_FRONTAGE', label: 'Road frontage (Front)', short: 'Front (Road)' },
  { value: 'SIDE', label: 'Side boundary', short: 'Side' },
  { value: 'REAR', label: 'Rear boundary', short: 'Rear' },
];

/** Converts a grid bearing in degrees (0° = North, 90° = East) to a readable compass orientation. */
export function edgeDirection(bearingDeg: number): string {
  const norm = ((bearingDeg % 360) + 360) % 360;
  const dirs = [
    'North',
    'North-East',
    'East',
    'South-East',
    'South',
    'South-West',
    'West',
    'North-West',
  ];
  return dirs[Math.round(norm / 45) % 8]!;
}

/** Signed shoelace area (> 0 for CCW polygon in X-right, Y-up local metric coordinates). */
export function signedRingArea(points: readonly { x: number; y: number }[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    const q = points[(i + 1) % points.length]!;
    sum += p.x * q.y - q.x * p.y;
  }
  return sum / 2;
}

/**
 * Outward-facing side of the land represented by an edge (distinguished from travel bearing).
 * For a CCW rectangle (0,0)->(30,0)->(30,20)->(0,20), Edge 1 faces South ("South side"),
 * Edge 2 faces East ("East side"), Edge 3 faces North ("North side"), Edge 4 faces West ("West side").
 */
export function edgeSideOfPlot(
  edge: Pick<LandEdge, 'start' | 'end' | 'gridBearingDeg'>,
  exterior: readonly { x: number; y: number }[],
): string {
  const dx = (edge.end[0] ?? 0) - (edge.start[0] ?? 0);
  const dy = (edge.end[1] ?? 0) - (edge.start[1] ?? 0);
  if (Math.hypot(dx, dy) < 1e-6) return `${edgeDirection(edge.gridBearingDeg)} side`;
  const ccw = signedRingArea(exterior) >= 0;
  const nx = ccw ? dy : -dy;
  const ny = ccw ? -dx : dx;
  const deg = ((Math.atan2(nx, ny) * 180) / Math.PI + 360) % 360;
  return `${edgeDirection(deg)} side`;
}

/** Stable rounded geometry correspondence key for matching edges across immutable land revisions. */
export function edgeGeometryKey(edge: Pick<LandEdge, 'start' | 'end'>): string {
  const r = (n: number) => Math.round(n * 100) / 100;
  return `${r(edge.start[0] ?? 0)},${r(edge.start[1] ?? 0)}->${r(edge.end[0] ?? 0)},${r(edge.end[1] ?? 0)}`;
}

/** Human-readable label for a backend boundary edge role. */
export function edgeRoleLabel(role: string): string {
  return LAND_EDGE_ROLES.find((r) => r.value === role)?.label ?? role;
}
import { LngLat, carryOver, userSelectedLocation } from './land-location';
import { EdgeThumbnail, sideContext, thumbnailShape } from './edge-thumbnail';
import { parseDraft } from '../boundary/boundary-draft';
import { suggestionsFrom } from '../boundary/boundary-suggestions';
import { extraFrontageNote, isSavedAtAnAngle } from './land-checks';
import {
  EdgeEvidence,
  EvidenceResult,
  RolePlan,
  RoleSuggestion,
  planRoles,
  FeatureKind,
  FEATURE_LABEL,
  FieldLike,
  PagePoint,
  SideFeature,
  sideEvidence,
} from './boundary-evidence';
import { LandLocationSection, StagedLocation } from './land-location-section';
import { LandMap } from './land-map';
import { ProjectPinDrafts } from './project-pin-drafts';
import { surveyChoices } from './survey-source';
import {
  ConfirmedArea,
  SurveyFact,
  SurveyState,
  confirmedArea,
  surveyFacts,
  surveyState,
} from '../survey/survey-facts';

/** What the reviewed survey offers the land step. The survey's own location is never applied to the pin. */
export interface SurveyPrefill {
  readonly surveyId: string;
  readonly state: SurveyState;
  readonly facts: readonly SurveyFact[];
  readonly area: ConfirmedArea | null;
}

const PREFILL_KEYS = [
  'lot_number',
  'survey_plan_number',
  'survey_date',
  'area_m2',
  'area_ft2',
  'area_perches',
  'area_lachchams',
  'area_kulies',
  'assessment_number',
  'street',
  'village',
  'district',
];

/** An area for reading: at most two decimals, so floating-point noise from a calculation never reaches the screen. */
export const formatArea = (value: number | null | undefined): string =>
  typeof value === 'number' && Number.isFinite(value)
    ? String(Math.round(value * 100) / 100)
    : String(value);

export const areaUnitLabel = (unit: string): string =>
  unit.toUpperCase() === 'M2' ? 'm²' : unit.toUpperCase() === 'FT2' ? 'ft²' : unit;

/** The three land tasks, in order. */
export type LandTask = 'locate' | 'boundary' | 'review';
/** Ways to give BuildMind the boundary. */
export type BoundaryMethod = 'boundary' | 'survey' | 'dimensions' | 'map' | 'advanced';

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
    LandNorth,
    NgTemplateOutlet,
    EdgeThumbnail,
    FormsModule,
    RouterLink,
    Button,
    Icon,
    FormAlert,
    ErrorState,
    Skeleton,
    LandLocationSection,
    LandMap,
    StudioHeroHeader,
    EnvelopeViewer,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './land-page.html',
  styleUrl: './land-page.css',
})
export class LandPage {
  readonly id = input.required<string>();
  /** The survey the customer came from (`?survey=`), whose reviewed values prefill this step. */
  readonly survey = input<string | undefined>();
  /** A place the survey's address suggested (`?suggestLat=&suggestLng=&suggestName=`). Only moves the pin; the customer confirms it. */
  readonly suggestLat = input<string | undefined>();
  readonly suggestLng = input<string | undefined>();
  readonly suggestName = input<string | undefined>();
  protected readonly suggestion = computed(() => {
    const lat = Number(this.suggestLat());
    const lng = Number(this.suggestLng());
    return this.suggestLat() && this.suggestLng() && Number.isFinite(lat) && Number.isFinite(lng)
      ? { point: { lat, lng }, localityName: (this.suggestName() ?? '').slice(0, 200) }
      : null;
  });
  private readonly drafts = inject(ProjectPinDrafts);
  private readonly v3 = inject(V3Api);
  /** Land feasibility: the buildable envelope the server derives from the confirmed land, or why it cannot yet. */
  protected readonly envelope = signal<EnvelopeView | null>(null);
  protected readonly envelopeMessage = signal<string | null>(null);
  private envelopeFor: string | null = null;
  protected readonly areaUnitLabel = areaUnitLabel;
  protected readonly formatArea = formatArea;
  protected readonly pinNotice = signal<string | null>(null);
  private pinVersion = 0;
  protected readonly prefill = signal<SurveyPrefill | null>(null);
  protected readonly prefillError = signal<string | null>(null);
  protected readonly attachSurvey = signal(true);
  protected readonly prefillRows = computed(() => {
    const facts = this.prefill()?.facts ?? [];
    return PREFILL_KEYS.flatMap((key) => facts.filter((f) => f.key === key && !f.rejected));
  });
  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly config = inject(RuntimeConfigService);
  protected readonly land = signal<LandGeometry | null>(null);
  protected readonly task = signal<LandTask>('locate');
  protected readonly method = signal<BoundaryMethod | null>(null);
  /** Every survey of the project, for the "Create boundary from survey" option. */
  protected readonly surveyList = signal<readonly SurveySummary[]>([]);
  protected readonly resumable = signal<ReadonlySet<string>>(new Set());
  protected readonly choices = computed(() =>
    surveyChoices(this.surveyList(), this.land()?.surveyId ?? null),
  );
  /** Pin confirmed before any boundary exists; stored with the project and again with the first boundary. */
  protected readonly staged = signal<StagedLocation | null>(null);
  protected readonly currentPin = computed(() => this.staged());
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
  /** Google's terms do not allow boundaries to be traced from its maps. */
  protected readonly googleMode = computed(() => this.config.config().map.provider === 'google');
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
  /**
   * What the survey plan shows beside each side. Read only when the land came from a survey with confirmed corners; the
   * land is never changed by it. Nothing is applied to an edge until the customer confirms it.
   */
  private readonly planEvidence = signal<{
    readonly surveyId: string;
    readonly fields: readonly FieldLike[];
    /** The reader's boundary features; undefined for a reading made before they were read. */
    readonly features: readonly DrawingFeature[] | undefined;
    readonly corners: readonly PagePoint[];
    readonly page: number;
    readonly pageSize: { readonly width: number; readonly height: number };
    readonly marks: readonly {
      segment: number;
      kind: 'MAIN_ROAD' | 'ACCESS_LANE' | 'OTHER_ROAD' | 'UNKNOWN';
    }[];
  } | null>(null);
  protected readonly evidence = computed<EvidenceResult | null>(() => {
    const src = this.planEvidence();
    const edges = this.edges();
    if (!src || edges.length < 3) return null;
    const result = sideEvidence({ edges, ...src });
    return result.matched ? result : null;
  });
  /** The survey page, for showing where on the plan a suggestion came from. */
  protected readonly planPageUrl = signal<string | null>(null);
  protected readonly planPage = computed(() => this.planEvidence()?.pageSize ?? null);
  /** Suggested roles from the plan. Only for land tied to a survey; manual land keeps the manual choice. */
  protected readonly rolePlan = computed<RolePlan | null>(() => {
    const evidence = this.evidence();
    return evidence ? planRoles(this.edges(), evidence) : null;
  });
  protected suggestionFor(edge: LandEdge): RoleSuggestion | null {
    if (edge.role && edge.role !== 'UNASSIGNED') return null;
    return this.rolePlan()?.suggestions.get(edge.edgeId) ?? null;
  }
  /** Every side has a role or a suggestion, and one of them faces the road. */
  protected readonly allRolesSuggested = computed(() => {
    const plan = this.rolePlan();
    if (!plan) return false;
    const roles = this.edges().map((e) =>
      e.role && e.role !== 'UNASSIGNED' ? e.role : plan.suggestions.get(e.edgeId)?.role,
    );
    return roles.every(Boolean) && roles.includes('ROAD_FRONTAGE');
  });
  protected readonly pendingSuggestions = computed(
    () => this.edges().filter((e) => this.suggestionFor(e)).length,
  );
  protected readonly confirmingAll = signal(false);
  protected readonly noAccessRead = computed(() => {
    const evidence = this.evidence();
    return (
      !!evidence &&
      ![...evidence.byEdge.values()].some((e) =>
        e.features.some((f) => f.kind === 'ROAD' || f.kind === 'LANE' || f.kind === 'PATH'),
      )
    );
  });
  protected sideName(edgeId: string): string {
    return `Side ${this.edges().findIndex((e) => e.edgeId === edgeId) + 1}`;
  }
  protected chooseFrontage(edgeId: string): void {
    const edge = this.edges().find((e) => e.edgeId === edgeId);
    if (edge) this.setEdgeRole(edge, 'ROAD_FRONTAGE');
  }
  /** One explicit action: save the suggested roles, confirm the land and move on to the requirements. */
  protected confirmAll(land: LandGeometry): void {
    if (!this.allRolesSuggested() || this.confirmingAll() || this.confirming()) return;
    const pending = this.edges().flatMap((edge) => {
      const suggestion = this.suggestionFor(edge);
      return suggestion ? [{ edge, role: suggestion.role }] : [];
    });
    const onward = () => void this.router.navigate(['/app/projects', this.id(), 'requirements']);
    this.confirmingAll.set(true);
    this.edgeError.set(null);
    this.confirmError.set(null);
    from(pending)
      .pipe(
        concatMap((p) =>
          this.api.setLandEdgeRole(this.id(), p.edge.edgeId, land.landRevisionId, p.role),
        ),
        tap((edges) => this.edges.set(edges)),
        toArray(),
        concatMap(() =>
          this.confirmed() ? of(null) : this.api.validateLand(this.id(), land.exterior),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (result) => {
          this.confirmingAll.set(false);
          if (!result) {
            onward();
          } else if (result.valid) {
            this.valid.set(true);
            this.confirm(land, onward);
          } else {
            this.valid.set(false);
            this.validationMessage.set(`Boundary invalid: ${result.code}`);
          }
        },
        error: (e: AppError) => {
          this.confirmingAll.set(false);
          this.edgeError.set(e.message);
          this.loadEdges();
        },
      });
  }
  protected evidenceFor(edge: LandEdge): EdgeEvidence | null {
    return this.evidence()?.byEdge.get(edge.edgeId) ?? null;
  }
  /** The features of one side grouped by kind, so four wall marks read as one wall with a count. */
  protected groupedFeatures(edge: LandEdge): {
    kind: FeatureKind;
    source: SideFeature['source'];
    first: SideFeature;
    items: SideFeature[];
  }[] {
    const groups: {
      kind: FeatureKind;
      source: SideFeature['source'];
      first: SideFeature;
      items: SideFeature[];
    }[] = [];
    for (const f of this.evidenceFor(edge)?.features ?? []) {
      const g = groups.find((x) => x.kind === f.kind && x.source === f.source);
      if (g) g.items.push(f);
      else groups.push({ kind: f.kind, source: f.source, first: f, items: [f] });
    }
    return groups;
  }
  protected featureName(f: SideFeature): string {
    return FEATURE_LABEL[f.kind];
  }
  /** A road frontage the customer chose on a side where the plan writes a road, lane or path. */
  protected suggestionConfirmed(edge: LandEdge): boolean {
    return (
      edge.role === 'ROAD_FRONTAGE' &&
      !!this.evidenceFor(edge)?.features.some(
        (f) => f.kind === 'ROAD' || f.kind === 'LANE' || f.kind === 'PATH',
      )
    );
  }
  protected confirmSuggestion(edge: LandEdge): void {
    const suggestion = this.suggestionFor(edge);
    if (suggestion) this.setEdgeRole(edge, suggestion.role);
  }
  protected changeSuggestion(edge: LandEdge, index: number): void {
    this.selectedEdgeId.set(edge.edgeId);
    setTimeout(() => document.getElementById('edge-role-' + index)?.focus?.());
  }
  /** The part of the survey page around a label, as an SVG viewBox, with room to see what is next to it. */
  protected cropBox(f: SideFeature): string | null {
    const r = f.regionPt;
    const page = this.planPage();
    if (!r || !page) return null;
    const cx = (r[0] + r[2]) / 2;
    const cy = (r[1] + r[3]) / 2;
    const w = 150;
    const h = 90;
    const x = Math.min(Math.max(0, cx - w / 2), Math.max(0, page.width - w));
    const y = Math.min(Math.max(0, cy - h / 2), Math.max(0, page.height - h));
    return `${x} ${y} ${w} ${h}`;
  }
  /** True when the plan was read for boundary features; false for a reading made before they existed. */
  protected readonly evidenceHasFeatures = computed(
    () => this.planEvidence()?.features !== undefined,
  );
  /** The survey page where the customer can have the same uploaded plan read again, without uploading it twice. */
  protected readonly surveyPageLink = computed(() => {
    const surveyId = this.land()?.surveyId;
    return surveyId ? ['/app/projects', this.id(), 'survey', surveyId] : null;
  });
  protected unplacedLabel(u: { kind: FeatureKind; text: string }): string {
    return `${FEATURE_LABEL[u.kind]} “${u.text}”`;
  }
  /**
   * The corners come from the survey the land was made from. The features come from the newest finished reading of the
   * same uploaded file (a re-read makes a new survey row; the original, its history and the land are never changed).
   */
  private loadPlanEvidence(projectId: string, surveyId: string | null): void {
    if (!surveyId) {
      this.planEvidence.set(null);
      return;
    }
    if (this.planEvidence()?.surveyId === surveyId) return;
    if (
      typeof this.api.getSurveyExtraction !== 'function' ||
      typeof this.api.getSurveyBoundaryDraft !== 'function'
    )
      return;
    const list = this.surveyList();
    const hash = list.find((s) => s.surveyId === surveyId)?.sha256Hash;
    const sameFile = hash
      ? list
          .filter(
            (s) =>
              s.sha256Hash === hash &&
              (s.status ?? '').toLowerCase() === 'completed' &&
              !!s.surveyId,
          )
          .sort((m, n) => (n.uploadedAtUtc ?? '').localeCompare(m.uploadedAtUtc ?? ''))
          .map((s) => s.surveyId as string)
      : [];
    const readIds = [...new Set([...sameFile.slice(0, 4), surveyId])];
    forkJoin({
      draft: this.api.getSurveyBoundaryDraft(projectId, surveyId),
      readings: forkJoin(
        readIds.map((id) =>
          this.api.getSurveyExtraction(projectId, id).pipe(catchError(() => of(null))),
        ),
      ),
    })
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((got) => {
        if (this.id() !== projectId || this.land()?.surveyId !== surveyId) return;
        const evidences = (got?.readings ?? []).map((r) => r?.extraction?.evidence ?? null);
        const own = evidences[readIds.indexOf(surveyId)] ?? null;
        // The newest reading that has boundary features wins; otherwise the land's own survey is read as before.
        const newest = evidences.find((e) => e?.drawing?.features !== undefined) ?? null;
        const evidence = newest ?? own;
        const draft = got?.draft.draft ? parseDraft(got.draft.draft.content) : null;
        // Land confirmed before the traced corners were saved with it still has the outline the reader detected. Either
        // way the shape has to match the saved sides before anything is attached to one (matchEdgesToSides).
        const traced = draft?.closed && draft.points.length >= 3 ? draft : null;
        const page = traced?.page ?? 1;
        const pageInfo = evidence?.pages?.find((p) => p.page_number === page);
        const drawing = (own?.drawing?.outline ? own : evidence)?.drawing;
        const corners = !pageInfo
          ? null
          : (traced?.points ??
            ((drawing?.page_number ?? 1) === 1
              ? suggestionsFrom(drawing ?? null, pageInfo.width, pageInfo.height).outline
              : null));
        if (!evidence || !pageInfo || !corners) {
          this.planEvidence.set(null);
          return;
        }
        const readFrom = newest ? readIds[evidences.indexOf(newest)] : surveyId;
        this.planEvidence.set({
          surveyId,
          fields: evidence.fields ?? [],
          features: evidence.drawing?.features,
          corners: corners.map((p) => ({ x: p.x, y: p.y })),
          page,
          pageSize: { width: pageInfo.width, height: pageInfo.height },
          marks: (traced?.frontage ?? []).map((m) => ({ segment: m.segment, kind: m.kind })),
        });
        if (typeof this.api.getSurveyPageImage !== 'function' || !readFrom) return;
        this.api
          .getSurveyPageImage(projectId, readFrom, page)
          .pipe(
            catchError(() => of(null)),
            takeUntilDestroyed(this.destroyRef),
          )
          .subscribe((blob) => {
            if (blob && this.planEvidence()?.surveyId === surveyId)
              this.planPageUrl.set(URL.createObjectURL(blob));
          });
      });
  }
  protected readonly edgeRoles = LAND_EDGE_ROLES;
  protected readonly edgeDirection = edgeDirection;
  protected readonly edgeRoleLabel = edgeRoleLabel;
  /**
   * Compass wording ("North side") is shown only when the land carries a confirmed orientation. The land contract has no
   * such field today (the local frame's X/Y axes are a drawing convention, not a surveyed north), so sides are named by
   * number and no direction is implied.
   */
  protected readonly orientationConfirmed = computed(() => false);
  protected readonly edgeSide = (edge: LandEdge) =>
    edgeSideOfPlot(edge, this.land()?.exterior ?? []);
  protected readonly selectedEdgeId = signal<string | null>(null);
  protected readonly savingEdgeId = signal<string | null>(null);
  protected readonly savingAllEdges = signal(false);
  protected readonly edgeSavedNotice = signal<string | null>(null);
  protected readonly edgeError = signal<string | null>(null);
  protected readonly unresolvedEdgeCount = computed(
    () => this.edges().filter((e) => !e.role || e.role === 'UNASSIGNED').length,
  );
  protected readonly hasRoadFrontage = computed(() =>
    this.edges().some((e) => e.role === 'ROAD_FRONTAGE'),
  );
  protected readonly frontageNote = computed(() => extraFrontageNote(this.edges()));
  protected readonly savedAtAnAngle = computed(() => isSavedAtAnAngle(this.land()?.exterior ?? []));
  protected readonly edgeRolesReady = computed(
    () => this.edges().length > 0 && this.unresolvedEdgeCount() === 0 && this.hasRoadFrontage(),
  );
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
    // Room for the survey symbols (road, lane, neighbour) drawn outside the sides that have them.
    const pad = size * (this.canvasSymbols().length ? 0.6 : 0.22);
    const ccw = signedRingArea(pts) >= 0;
    const edgeSegments = this.edges().map((e, index) => {
      const x1 = e.start[0] ?? 0;
      const y1 = -(e.start[1] ?? 0);
      const x2 = e.end[0] ?? 0;
      const y2 = -(e.end[1] ?? 0);
      const dx = (e.end[0] ?? 0) - (e.start[0] ?? 0);
      const dy = (e.end[1] ?? 0) - (e.start[1] ?? 0);
      const len = Math.max(Math.hypot(dx, dy), 1e-6);
      // Outward unit normal in SVG coordinates (where svgY = -worldY).
      const outX = (ccw ? dy : -dy) / len;
      const outY = -(ccw ? -dx : dx) / len;
      const roadOffset = unit * 4.2;
      return {
        edgeId: e.edgeId,
        index,
        label: `E${index + 1}`,
        x1,
        y1,
        x2,
        y2,
        midX: (x1 + x2) / 2,
        midY: (y1 + y2) / 2,
        roadX1: x1 + outX * roadOffset,
        roadY1: y1 + outY * roadOffset,
        roadX2: x2 + outX * roadOffset,
        roadY2: y2 + outY * roadOffset,
        roadLabelX: (x1 + x2) / 2 + outX * (roadOffset + unit * 2.2),
        roadLabelY: (y1 + y2) / 2 + outY * (roadOffset + unit * 2.2),
        lengthM: e.lengthM,
        role: e.role,
      };
    });
    // Deduplicate closing vertex when the backend returns a closed ring (e.g. P5 === P1).
    const uniquePts =
      pts.length > 3 &&
      Math.hypot(pts[pts.length - 1]!.x - pts[0]!.x, pts[pts.length - 1]!.y - pts[0]!.y) < 1e-6
        ? pts.slice(0, -1)
        : pts;
    return {
      viewBox: `${minX - pad} ${-maxY - pad} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`,
      points: uniquePts.map((p) => `${p.x},${-p.y}`).join(' '),
      corners: uniquePts.map((p) => ({ x: p.x, y: -p.y })),
      edgeSegments,
      unit,
      axis: { x: minX - pad * 0.72, y: -minY + pad * 0.72 },
    };
  });
  /**
   * What the survey plan shows beside each side, drawn on the main canvas. Placement follows the evidence only as far as it
   * goes: the side it was matched to, and for a gate how far along that side. Distances away from the land are schematic.
   */
  protected readonly canvasSymbols = computed(() => {
    const ev = this.evidence();
    const edges = this.edges();
    if (!ev) return [];
    const shape = thumbnailShape(edges, 0.12);
    if (!shape) return [];
    const centre = (points: string) => {
      const p = points.split(' ').map((q) => q.split(',').map(Number));
      return {
        x: p.reduce((a, q) => a + (q[0] ?? 0), 0) / p.length,
        y: p.reduce((a, q) => a + (q[1] ?? 0), 0) / p.length,
      };
    };
    return edges.flatMap((e) => {
      const features = ev.byEdge.get(e.edgeId)?.features ?? [];
      if (!features.length) return [];
      const c = sideContext(shape, e.edgeId, features, true);
      if (!c) return [];
      const tags: { text: string; x: number; y: number }[] = [];
      if (c.strip) tags.push({ text: FEATURE_LABEL[c.strip.kind], ...centre(c.strip.points) });
      if (c.reservation) tags.push({ text: 'Reservation', ...centre(c.reservation) });
      if (c.neighbour) tags.push({ text: 'Neighbour', ...centre(c.neighbour) });
      for (const g of c.gates) tags.push({ text: 'Gate', x: g.arrow[2], y: g.arrow[3] });
      return [{ edgeId: e.edgeId, c, tags }];
    });
  });
  /** Counts for the Land Intelligence card. Everything comes from this project's own land and survey reading. */
  protected readonly landStats = computed(() => {
    const edges = this.edges();
    const ev = this.evidence();
    const count = (kind: FeatureKind) => {
      let n = 0;
      ev?.byEdge.forEach((e) => {
        n += e.features.filter((f) => f.kind === kind).length;
      });
      return n;
    };
    const stats: { key: string; label: string; value: string }[] = [
      { key: 'sides', label: 'Sides', value: String(edges.length) },
      {
        key: 'roles',
        label: 'Roles',
        value: `${edges.filter((e) => e.role && e.role !== 'UNASSIGNED').length}/${edges.length}`,
      },
    ];
    if (ev) {
      const more: [string, string, FeatureKind][] = [
        ['roads', 'Roads', 'ROAD'],
        ['lanes', 'Lanes', 'LANE'],
        ['paths', 'Paths', 'PATH'],
        ['gates', 'Gates', 'GATE'],
        ['walls', 'Walls', 'WALL'],
        ['neighbours', 'Neighbours', 'NEIGHBOUR'],
      ];
      for (const [key, label, kind] of more) {
        const n = count(kind);
        if (n > 0) stats.push({ key, label, value: String(n) });
      }
    }
    return stats;
  });
  /** The kinds drawn on the canvas, for its key. */
  protected readonly canvasKey = computed(() => {
    const kinds = new Set(
      this.canvasSymbols().flatMap((s) => [
        ...(s.c.strip ? [s.c.strip.kind] : []),
        ...(s.c.reservation ? ['RESERVATION'] : []),
        ...(s.c.wall ? ['WALL'] : []),
        ...(s.c.fence ? ['FENCE'] : []),
        ...(s.c.streetLine ? ['STREET_LINE'] : []),
        ...(s.c.neighbour ? ['NEIGHBOUR'] : []),
        ...(s.c.gates.length ? ['GATE'] : []),
        ...(s.c.undefinedMark ? ['UNKNOWN'] : []),
      ]),
    );
    return [...kinds] as FeatureKind[];
  });
  protected keyName(kind: FeatureKind): string {
    return kind === 'WALL'
      ? 'Wall'
      : kind === 'NEIGHBOUR'
        ? 'Neighbour'
        : kind === 'UNKNOWN'
          ? 'Undefined mark'
          : FEATURE_LABEL[kind];
  }
  /** One or two words for a side's summary line. */
  protected shortName(kind: FeatureKind): string {
    return this.keyName(kind);
  }
  /** The short warning that stays visible beside a feature; the full wording is under "View survey evidence". */
  protected featureWarning(g: {
    kind: FeatureKind;
    source: SideFeature['source'];
    first: SideFeature;
  }): string[] {
    if (g.source !== 'DETECTED') return [];
    const out: string[] = [];
    if (g.first.confidence === 'LOW')
      out.push('Low confidence: please check it against your plan.');
    if (g.kind === 'GATE') out.push('A gate is an entrance, not a boundary role.');
    if (g.kind === 'NEIGHBOUR') out.push('A name on the plan, not verified ownership.');
    if (['ROAD', 'LANE', 'PATH', 'RESERVATION'].includes(g.kind))
      out.push('This does not show legal access.');
    return out;
  }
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
  /** Reads (never computes) the envelope once the land and its edge roles are confirmed. */
  private loadEnvelope(projectId: string): void {
    this.envelopeMessage.set(null);
    this.v3
      .envelope(projectId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (view) => this.envelope.set(view),
        error: (error: AppError) => {
          this.envelope.set(null);
          this.envelopeMessage.set(
            error.code === 'PROJECT_CONTEXT_NOT_READY' || error.kind === 'not-found'
              ? 'The buildable area could not be worked out for this land yet. Check that every edge has a role, then try again. Setbacks are not claimed as legally verified unless the evidence status says so.'
              : error.message,
          );
        },
      });
  }

  private gatesSentFor: string | null = null;

  constructor() {
    effect(() => {
      const id = this.id();
      const surveyId = this.land()?.surveyId ?? null;
      untracked(() => this.loadPlanEvidence(id, surveyId));
    });
    this.destroyRef.onDestroy(() => {
      const url = this.planPageUrl();
      if (url) URL.revokeObjectURL(url);
    });
    // Choosing an edge on the canvas highlights its role card; keep that card in view.
    effect(() => {
      const edgeId = this.selectedEdgeId();
      if (!edgeId) return;
      setTimeout(() =>
        document
          .getElementById('edge-card-' + edgeId)
          ?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }),
      );
    });
    effect(() => {
      // While confirming, the new revision has no roles yet: wait until they are carried over.
      const ready = this.confirmed() && this.edgeRolesReady() && !this.confirming();
      const id = this.id();
      // Re-read when the confirmed revision or its edges change: confirming writes a new revision and its roles are
      // carried over a moment later, so the first read can be too early.
      const key = `${id}|${this.land()?.landRevisionId}|${this.edges()
        .map((e) => e.edgeId + e.role)
        .join(',')}`;
      untracked(() => {
        if (!ready) {
          this.envelope.set(null);
          this.envelopeFor = null;
        } else if (this.envelopeFor !== key) {
          this.envelopeFor = key;
          this.loadEnvelope(id);
        }
      });
    });
    // Tell the planner which sides the survey shows a gate on (evidence only), once per land revision and set of sides.
    effect(() => {
      const evidence = this.evidence();
      const revision = this.land()?.landRevisionId;
      const id = this.id();
      if (!evidence || !revision || !this.confirmed()) return;
      const gates = gateEdgeIdsOf(this.edges(), evidence.byEdge);
      const key = `${id}|${revision}|${gates.join(',')}`;
      untracked(() => {
        if (this.gatesSentFor === key || typeof this.api.setLandGates !== 'function') return;
        this.gatesSentFor = key;
        this.api
          .setLandGates(id, revision, gates)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({ error: () => (this.gatesSentFor = null) });
      });
    });
    // Load again when the route switches to another project on the same page.
    effect(() => {
      const id = this.id();
      untracked(() => {
        // Nothing chosen for one project carries over to another.
        this.staged.set(this.drafts.get(id));
        this.pinVersion = 0;
        this.pinNotice.set(null);
        this.method.set(null);
        this.drawPoints.set([]);
        this.drawPreview.set(null);
        this.confirmed.set(false);
        this.load();
        this.loadSurveyChoices(id);
      });
    });
    effect(() => {
      const id = this.id();
      const survey = this.survey();
      untracked(() => this.loadPrefill(id, survey));
    });
  }
  private loadSurveyChoices(id: string): void {
    this.surveyList.set([]);
    this.resumable.set(new Set());
    if (typeof this.api.listSurveys !== 'function') return;
    this.api
      .listSurveys(id)
      .pipe(
        catchError(() => of([] as readonly SurveySummary[])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((items) => {
        if (this.id() !== id) return;
        this.surveyList.set(items);
        if (typeof this.api.getSurveyBoundaryDraft !== 'function') return;
        for (const choice of surveyChoices(items, null).surveys.slice(0, 5)) {
          this.api
            .getSurveyBoundaryDraft(id, choice.surveyId)
            .pipe(
              catchError(() => of(null)),
              takeUntilDestroyed(this.destroyRef),
            )
            .subscribe((view) => {
              if (this.id() !== id || !view?.draft) return;
              this.resumable.update((set) => new Set([...set, choice.surveyId]));
            });
        }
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
            this.land.set(null);
            this.loadSavedPin();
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
          if (error.kind === 'not-found') this.loadSavedPin();
          else {
            this.error.set(error);
            this.loading.set(false);
          }
        },
      });
  }

  /** A project without a boundary may still have the customer's saved pin. */
  private loadSavedPin(): void {
    const id = this.id();
    const show = () => {
      this.missing.set(true);
      this.loading.set(false);
      this.task.set(this.staged() ? 'boundary' : 'locate');
    };
    if (typeof this.api.getProjectLocation !== 'function') return show();
    this.api
      .getProjectLocation(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ pin }) => {
          if (this.id() !== id) return;
          if (pin) {
            this.pinVersion = pin.version;
            // A newer pin the server has not stored yet wins over the stored one.
            if (!this.drafts.get(id))
              this.staged.set({
                localityName: pin.localityName,
                point: { lat: pin.latitude, lng: pin.longitude },
              });
          }
          show();
        },
        error: () => {
          if (this.id() === id) show();
        },
      });
  }

  private loadPrefill(id: string, surveyId: string | undefined): void {
    this.prefill.set(null);
    this.prefillError.set(null);
    this.attachSurvey.set(true);
    if (!surveyId) return;
    forkJoin({
      survey: this.api.getSurveyExtraction(id, surveyId),
      history: this.api
        .listSurveyFieldReviews(id, surveyId)
        .pipe(catchError(() => of({ reviews: [] }))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ survey, history }) => {
          if (this.id() !== id || this.survey() !== surveyId) return;
          const extraction = survey.extraction;
          const latest =
            [...history.reviews]
              .sort((a, b) => b.version - a.version)
              .find((r) => r.extractionId === extraction?.extractionId) ?? null;
          const facts = surveyFacts(
            extraction?.evidence.fields ?? [],
            extraction?.evidence.not_detected ?? [],
            latest,
          );
          this.prefill.set({
            surveyId,
            state: surveyState(
              survey.processingStatus,
              extraction
                ? { outcome: extraction.outcome, coverage: extraction.evidence.coverage }
                : null,
              !!latest?.fields.some((f) => f.action !== 'REJECT'),
            ),
            facts,
            area: confirmedArea(facts),
          });
        },
        error: (e: AppError) => this.prefillError.set(e.message),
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
    return {
      ...(land ? carryOver(land) : {}),
      ...this.surveyExtras(),
      ...(location ? { location } : {}),
    };
  }

  /** The survey link, and its reported area only when the customer has confirmed it. */
  private surveyExtras(): LandReplaceExtras {
    const prefill = this.prefill();
    if (!prefill || !this.attachSurvey()) return {};
    const area = prefill.area;
    return {
      surveyId: prefill.surveyId,
      ...(area
        ? {
            reportedArea: {
              originalValue: area.originalValue,
              unit: area.unit,
              sourceFileId: prefill.surveyId,
              sourcePageNumber: area.page,
              sourceReferenceText: area.text?.slice(0, 500) ?? null,
              reviewStatus: 'ManuallyReviewed',
            },
          }
        : {}),
    };
  }

  protected area(preview: LandTransformPreview): string {
    return ringArea(preview.localExterior).toFixed(1);
  }

  protected stageLocation(location: StagedLocation): void {
    const id = this.id();
    this.staged.set(location);
    this.drafts.keep(id, location);
    this.task.set('boundary');
    this.pinNotice.set(null);
    if (typeof this.api.saveProjectLocation !== 'function') return;
    this.api
      .saveProjectLocation(id, {
        expectedVersion: this.pinVersion,
        latitude: location.point.lat,
        longitude: location.point.lng,
        localityName: location.localityName,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ pin }) => {
          if (this.id() !== id) return;
          this.pinVersion = pin?.version ?? this.pinVersion;
          this.drafts.forget(id);
          this.pinNotice.set('Location saved to your project. It stays even without a boundary.');
        },
        error: (e: AppError) => {
          if (this.id() !== id) return;
          this.pinNotice.set(
            e.kind === 'conflict'
              ? 'The saved location changed elsewhere. Reload the page, then place the pin again.'
              : 'Your location is kept for this visit only. It is saved with your boundary.',
          );
        },
      });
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
    // New corners: what the plan shows beside each side is matched again.
    this.planEvidence.set(null);
    this.land.set(value);
    this.missing.set(false);
    this.editing.set(false);
    this.saving.set(false);
    this.valid.set(false);
    this.validationMessage.set(null);
    this.confirmed.set(false);
    this.staged.set(null);
    this.drafts.forget(this.id());
    this.pinNotice.set(null);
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
              ? `Boundary valid · ${formatArea(result.areaM2)} m² · ${result.edgeCount} edges`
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
              ? `Boundary valid · ${formatArea(result.areaM2 ?? land.areaM2)} m² · ${result.edgeCount ?? land.edgeCount} edges`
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
  protected confirm(land: LandGeometry, done?: () => void): void {
    if (!this.valid()) return;
    this.confirming.set(true);
    this.confirmError.set(null);
    // Preserve any roles the customer explicitly chose before confirming by geometry correspondence
    // (fallback to index only when coordinates were reprojected), never inventing roles.
    const priorByGeom = new Map<string, LandEdgeRole>();
    const priorByIndex = this.edges().map((e) => e.role as LandEdgeRole);
    for (const e of this.edges()) {
      if (e.role && e.role !== 'UNASSIGNED') {
        priorByGeom.set(edgeGeometryKey(e), e.role as LandEdgeRole);
      }
    }
    const hadAssignedRoles = priorByGeom.size > 0;
    this.api
      .confirmLand(this.id(), land)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.land.set(value);
          this.confirmed.set(true);
          if (!hadAssignedRoles) {
            this.confirming.set(false);
            this.loadEdges();
            done?.();
            return;
          }
          this.api
            .getLandEdges(this.id())
            .pipe(
              concatMap((newEdges) => {
                const updates = newEdges
                  .map((edge, idx) => ({
                    edge,
                    role: priorByGeom.get(edgeGeometryKey(edge)) ?? priorByIndex[idx],
                  }))
                  .filter(
                    (u): u is { edge: LandEdge; role: LandEdgeRole } =>
                      !!u.role && u.role !== 'UNASSIGNED' && u.edge.role !== u.role,
                  );
                if (!updates.length) return of(newEdges);
                return from(updates).pipe(
                  concatMap((u) =>
                    this.api.setLandEdgeRole(
                      this.id(),
                      u.edge.edgeId,
                      value.landRevisionId,
                      u.role,
                    ),
                  ),
                  last(),
                );
              }),
              takeUntilDestroyed(this.destroyRef),
            )
            .subscribe({
              next: (finalEdges) => {
                this.edges.set(finalEdges);
                this.edgeSavedNotice.set(
                  `Boundary configuration confirmed and saved on revision ${value.revisionNumber}.`,
                );
                this.confirming.set(false);
                done?.();
              },
              error: (e: AppError) => {
                this.edgeError.set(e.message);
                this.confirming.set(false);
                this.loadEdges();
              },
            });
        },
        error: (e: AppError) => {
          this.confirmError.set(e.message);
          this.confirming.set(false);
        },
      });
  }
  protected setEdgeRole(edge: LandEdge, role: LandEdgeRole): void {
    const land = this.land();
    if (!land || edge.role === role) return;
    this.savingEdgeId.set(edge.edgeId);
    this.edgeError.set(null);
    this.edgeSavedNotice.set(null);
    this.selectedEdgeId.set(edge.edgeId);
    this.api
      .setLandEdgeRole(this.id(), edge.edgeId, land.landRevisionId, role)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updatedEdges) => {
          this.edges.set(updatedEdges);
          this.savingEdgeId.set(null);
          this.edgeSavedNotice.set(`Saved on revision ${land.revisionNumber}.`);
        },
        error: (e: AppError) => {
          this.edgeError.set(e.message);
          this.savingEdgeId.set(null);
        },
      });
  }
  /** Explicit Save Boundary Configuration action: verifies persistence of all current edge roles. */
  protected saveBoundaryConfiguration(): void {
    const land = this.land();
    const current = this.edges();
    if (!land || !current.length || this.savingAllEdges()) return;
    this.savingAllEdges.set(true);
    this.edgeError.set(null);
    this.edgeSavedNotice.set(null);
    const assigned = current.filter((e) => e.role && e.role !== 'UNASSIGNED');
    if (!assigned.length) {
      this.savingAllEdges.set(false);
      this.edgeError.set('Assign a Road frontage and Side/Rear role to each boundary edge first.');
      return;
    }
    from(assigned)
      .pipe(
        concatMap((e) =>
          this.api.setLandEdgeRole(
            this.id(),
            e.edgeId,
            land.landRevisionId,
            e.role as LandEdgeRole,
          ),
        ),
        last(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (updatedEdges) => {
          this.edges.set(updatedEdges);
          this.savingAllEdges.set(false);
          this.edgeSavedNotice.set(
            `Boundary configuration verified and saved on revision ${land.revisionNumber}.`,
          );
        },
        error: (e: AppError) => {
          this.edgeError.set(e.message);
          this.savingAllEdges.set(false);
        },
      });
  }
  protected edgeStroke(role: string, selected: boolean): string {
    if (selected) return 'var(--color-focus)';
    if (role === 'ROAD_FRONTAGE') return 'var(--color-accent)';
    if (role === 'SIDE' || role === 'REAR') return 'var(--color-success)';
    return 'var(--color-warning)';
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
