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
  sitePlanSvg,
} from '../../../shared/plan/drawing-export';
import { PlanFloor } from '../../../shared/plan/plan-geometry';
import { CustomerApi, ProjectPlan } from '../customer-api';
import { SheetEdgeRole, edgeRolesForRing } from './export-edge-roles';

export interface Parcel {
  readonly land: readonly { readonly x: number; readonly y: number }[];
  readonly roles: readonly SheetEdgeRole[] | null;
}

/** The saved plan the project pages describe: the wanted one, otherwise the first with a saved revision. */
export async function savedPlanOf(
  api: CustomerApi,
  projectId: string,
  wanted?: string | null,
): Promise<ProjectPlan | null> {
  const { plans } = await firstValueFrom(api.listProjectPlans(projectId));
  const head =
    plans.find((p) => p.planId === wanted && p.headRevisionId) ??
    plans.find((p) => p.headRevisionId);
  return head ? firstValueFrom(api.getPlan(projectId, head.planId)) : null;
}

/** The parcel, only when it is the land revision this plan was generated for. */
export async function parcelOf(api: CustomerApi, plan: ProjectPlan): Promise<Parcel | null> {
  const land = await firstValueFrom(api.getLand(plan.projectId)).catch(() => null);
  if (!land || land.landRevisionId !== plan.landRevisionId || !land.exterior) return null;
  const edges =
    typeof api.getLandEdges === 'function'
      ? await firstValueFrom(api.getLandEdges(plan.projectId).pipe(catchError(() => of(null))))
      : null;
  return { land: land.exterior, roles: edgeRolesForRing(land.exterior, edges) };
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
      ? [{ title: 'Site plan', svg: sitePlanSvg(ordered[0], parcel.land, parcel.roles) }]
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
    regulatoryStatus: `NOT ESTABLISHED (evidence status ${plan.validation.regulatoryEvidenceStatus}; no reviewed jurisdiction rules)`,
  });
}
