import { levelFloor, levelPoints, planAngle } from '../../../shared/plan/planning-frame';
/**
 * The drawings of a saved plan revision, shared by the Design Studio exports, Reports & Drawings and
 * the Project Gallery so all three show and download the same sheets.
 */
import { catchError, firstValueFrom, of } from 'rxjs';
import {
  elevations,
  projectionSvg,
  roofPlanSvg,
  sections,
} from '../../../shared/plan/building-drawings';
import {
  drawingSheets,
  floorSvg,
  levelName,
  DxfSite,
  SiteElementShape,
  entranceOf,
  sitePlanSvg,
} from '../../../shared/plan/drawing-export';
import { PlanFloor } from '../../../shared/plan/plan-geometry';
import { CustomerApi, LandGeometry, ProjectPlan } from '../customer-api';
import { parseDraft } from '../boundary/boundary-draft';
import { FEATURE_LABEL, sideEvidence } from '../land/boundary-evidence';
import { V3Api } from './v3/v3-api';
import { SheetEdgeRole, edgeRolesForRing } from './export-edge-roles';

export interface Parcel {
  readonly land: readonly { readonly x: number; readonly y: number }[];
  readonly roles: readonly SheetEdgeRole[] | null;
  /** Bearing of north clockwise from the land's +Y; null = not established. */
  readonly northBearingDeg?: number | null;
  readonly edgeNotes?: readonly (readonly string[])[] | null;
  readonly edgeKinds?: readonly (readonly string[])[] | null;
  readonly setbacks?:
    readonly { edgeIndex: number; distanceM: number; synthetic?: boolean }[] | null;
  readonly envelope?: SiteElementShape['polygon'][] | null;
  readonly siteElements?: readonly SiteElementShape[] | null;
}

/** The saved plan the project pages describe: the wanted one, otherwise the first with a saved revision. */
export async function savedPlanOf(
  api: CustomerApi,
  projectId: string,
  wanted?: string | null,
): Promise<ProjectPlan | null> {
  const { plans } = await firstValueFrom(api.listProjectPlans(projectId));
  const newestFirst = plans
    .filter((p) => p.headRevisionId)
    .sort((a, b) => (b.headCreatedAtUtc ?? '').localeCompare(a.headCreatedAtUtc ?? ''));
  const head = newestFirst.find((p) => p.planId === wanted) ?? newestFirst[0];
  return head ? firstValueFrom(api.getPlan(projectId, head.planId)) : null;
}

/** The parcel, only when it is the land revision this plan was generated for. */
export async function parcelOf(
  api: CustomerApi,
  plan: ProjectPlan,
  v3?: V3Api | null,
): Promise<Parcel | null> {
  const land = await firstValueFrom(api.getLand(plan.projectId)).catch(() => null);
  if (!land || land.landRevisionId !== plan.landRevisionId || !land.exterior) return null;
  const edges =
    typeof api.getLandEdges === 'function'
      ? await firstValueFrom(api.getLandEdges(plan.projectId).pipe(catchError(() => of(null))))
      : null;
  const north =
    typeof api.getLandOrientation === 'function'
      ? await firstValueFrom(
          api.getLandOrientation(plan.projectId).pipe(catchError(() => of(null))),
        )
      : null;
  return {
    land: land.exterior,
    roles: edgeRolesForRing(land.exterior, edges),
    northBearingDeg:
      north?.landRevisionId === plan.landRevisionId ? (north.northBearingDeg ?? null) : null,
    ...(await surveyNotes(api, plan.projectId, land, edges ?? [])),
    ...(await envelopeOf(v3, plan)),
    siteElements: await siteElementsOf(v3, plan),
  };
}

/** What the survey (or the customer) says is beside each side, by the same matching the land page uses. */
async function surveyNotes(
  api: CustomerApi,
  projectId: string,
  land: LandGeometry,
  edges: Parameters<typeof edgeRolesForRing>[1] & object,
): Promise<{ edgeNotes: string[][]; edgeKinds: string[][] } | null> {
  const surveyId = land.surveyId;
  const ring = land.exterior;
  if (!surveyId || !ring || !edges.length || typeof api.getSurveyExtraction !== 'function')
    return null;
  try {
    const [draftView, reading] = await Promise.all([
      firstValueFrom(api.getSurveyBoundaryDraft(projectId, surveyId)),
      firstValueFrom(api.getSurveyExtraction(projectId, surveyId)),
    ]);
    const draft = draftView.draft ? parseDraft(draftView.draft.content) : null;
    const evidence = reading.extraction?.evidence;
    const page = draft?.page ?? 1;
    const size = evidence?.pages?.find((p) => p.page_number === page);
    if (!draft?.closed || !evidence || !size) return null;
    const result = sideEvidence({
      edges,
      corners: draft.points,
      page,
      pageSize: size,
      features: evidence.drawing?.features,
      fields: evidence.fields ?? [],
      marks: draft.frontage.map((m) => ({ segment: m.segment, kind: m.kind })),
    });
    if (!result.matched) return null;
    const sides = ring.map((point, i) => {
      const next = ring[(i + 1) % ring.length]!;
      const edge = edges.find(
        (e) =>
          Math.hypot(e.start[0]! - point.x, e.start[1]! - point.y) < 1e-3 &&
          Math.hypot(e.end[0]! - next.x, e.end[1]! - next.y) < 1e-3,
      );
      const features = (edge && result.byEdge.get(edge.edgeId)?.features) || [];
      return {
        notes: [
          ...new Set(
            features.map(
              (f) =>
                `${FEATURE_LABEL[f.kind]} (${f.source === 'CUSTOMER' ? 'you' : 'survey'})` +
                (f.width ? `: ${f.width.text}` : ''),
            ),
          ),
        ].slice(0, 3),
        kinds: [...new Set(features.map((f) => f.kind as string))],
      };
    });
    return { edgeNotes: sides.map((s) => s.notes), edgeKinds: sides.map((s) => s.kinds) };
  } catch {
    return null;
  }
}

async function envelopeOf(v3: V3Api | null | undefined, plan: ProjectPlan) {
  if (!v3) return null;
  const view = await firstValueFrom(v3.envelope(plan.projectId).pipe(catchError(() => of(null))));
  if (view?.landRevisionId !== plan.landRevisionId) return null;
  const layers = view.envelope.layers;
  return {
    envelope: layers.envelope,
    setbacks: layers.setbacks.map((s) => ({
      edgeIndex: s.edgeIndex,
      distanceM: s.distanceM,
      synthetic: s.synthetic === true,
    })),
  };
}

/** Parking and walking path as generated; dropped later if the house has since moved onto or away from them. */
async function siteElementsOf(
  v3: V3Api | null | undefined,
  plan: ProjectPlan,
): Promise<readonly SiteElementShape[] | null> {
  if (!v3) return null;
  try {
    const list = await firstValueFrom(v3.revisions(plan.projectId, plan.planId));
    const latest = Math.max(...list.map((r) => r.revision));
    const revision = await firstValueFrom(v3.revision(plan.projectId, plan.planId, latest));
    const raw = (revision.geometry as { siteElements?: unknown }).siteElements;
    return Array.isArray(raw) ? (raw as SiteElementShape[]) : null;
  } catch {
    return null;
  }
}

/** The elements that still fit this house: none may cover a room, and the path must still reach the door. */
export function fittingElements(
  ground: PlanFloor,
  elements: readonly SiteElementShape[],
): SiteElementShape[] {
  const inside = (p: { x: number; y: number }, ring: readonly { x: number; y: number }[]) =>
    ring.reduce((hit, a, i) => {
      const b = ring[(i + 1) % ring.length]!;
      return a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
        ? !hit
        : hit;
    }, false);
  const door = entranceOf(ground);
  return elements.filter((e) => {
    if (e.polygon.some((p) => ground.rooms.some((r) => inside(p, r.polygon)))) return false;
    if (e.kind !== 'PEDESTRIAN_PATH' || !door) return true;
    return e.polygon.some((p) => Math.hypot(p.x - door.x, p.y - door.y) < 1.2);
  });
}

/** The same site as `siteContextSvg`, for the CAD file. */
export function siteDxfOf(
  floors: readonly PlanFloor[],
  parcel: Parcel | null | undefined,
): DxfSite | null {
  if (!parcel || parcel.land.length < 3 || !floors.length) return null;
  const angle = planAngle(floors);
  const level = <T extends { x: number; y: number }>(points: readonly T[]) =>
    levelPoints(points, angle);
  const ground = [...floors].sort((a, b) => a.level - b.level)[0]!;
  return {
    land: level(parcel.land),
    roles: parcel.roles,
    northBearingDeg:
      parcel.northBearingDeg == null ? null : (parcel.northBearingDeg + angle + 360) % 360,
    setbacks: parcel.setbacks,
    envelope: parcel.envelope?.map((part) => level(part)),
    siteElements: fittingElements(ground, parcel.siteElements ?? []).map((e) => ({
      ...e,
      polygon: level(e.polygon),
    })),
  };
}

/** The site drawing, square to the house: the same sheet in Design Studio, Gallery, Reports and SVG. */
export function siteContextSvg(
  floors: readonly PlanFloor[],
  parcel: Parcel,
  view: 'site' | 'combined' = 'site',
): string {
  const ordered = [...floors].sort((a, b) => a.level - b.level);
  const angle = planAngle(ordered);
  const level = <T extends { x: number; y: number }>(points: readonly T[]) =>
    levelPoints(points, angle);
  const elements = fittingElements(ordered[0]!, parcel.siteElements ?? []);
  return sitePlanSvg(levelFloor(ordered[0]!), level(parcel.land), parcel.roles, {
    northBearingDeg:
      parcel.northBearingDeg == null ? null : (parcel.northBearingDeg + angle + 360) % 360,
    edgeNotes: parcel.edgeNotes,
    edgeKinds: parcel.edgeKinds,
    setbacks: parcel.setbacks,
    view,
    envelope: parcel.envelope?.map((part) => level(part)),
    siteElements: elements.map((e) => ({ ...e, polygon: level(e.polygon) })),
  });
}

export function savedDrawingSheets(
  floors: readonly PlanFloor[],
  parcel?: Parcel | null,
): { title: string; svg: string }[] {
  const ordered = [...floors].sort((a, b) => a.level - b.level);
  return [
    ...ordered.map((floor) => {
      const title = `${levelName(floor.level)} plan`;
      return { title, svg: floorSvg(floor, title) };
    }),
    ...[...elevations(floors), ...sections(floors)].map((p) => ({
      title: p.title,
      svg: projectionSvg(p),
    })),
    { title: 'Roof plan', svg: roofPlanSvg(floors) },
    ...(parcel && parcel.land.length >= 3 && ordered[0]
      ? [{ title: 'Site plan', svg: siteContextSvg(ordered, parcel) }]
      : []),
  ];
}

export const sheetFileName = (revision: number, title: string): string =>
  `rev${revision}-${title.split(' (')[0]!.replace(/[^A-Za-z0-9]+/g, '-')}.svg`;

/** The A3 sheet set of a saved revision, with the site plan when the parcel is known. */
export function planSheetsPdf(
  plan: ProjectPlan,
  projectName: string,
  parcel: Parcel | null,
): Uint8Array {
  return drawingSheets({
    projectName,
    projectRef: `${plan.projectId.slice(0, 8).toUpperCase()} / plan v${plan.versionNumber}`,
    revision: `P${plan.versionNumber}`,
    date: new Date().toISOString().slice(0, 10),
    floors: plan.geometry.floors,
    land: parcel?.land,
    edgeRoles: parcel?.roles ?? null,
    northBearingDeg: parcel?.northBearingDeg ?? null,
    edgeNotes: parcel?.edgeNotes,
    edgeKinds: parcel?.edgeKinds,
    setbacks: parcel?.setbacks,
    envelope: parcel?.envelope,
    siteElements:
      parcel && floorsOfGround(plan)
        ? fittingElements(floorsOfGround(plan)!, parcel.siteElements ?? [])
        : null,
    regulatoryStatus: `NOT ESTABLISHED (evidence status ${plan.validation.regulatoryEvidenceStatus}; no reviewed jurisdiction rules)`,
  });
}

const floorsOfGround = (plan: ProjectPlan): PlanFloor | undefined =>
  [...plan.geometry.floors].sort((a, b) => a.level - b.level)[0];
