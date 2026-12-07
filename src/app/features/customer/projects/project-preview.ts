import { Observable, catchError, map, of, switchMap } from 'rxjs';
import { CustomerApi, ProjectPlan } from '../customer-api';
import { ProjectProgress } from '../studio/project-progress';
import { PlotPreview, plotPreview } from './plot-preview';

export interface ProjectCard extends ProjectProgress {
  readonly plan?: ProjectPlan;
  readonly plot?: PlotPreview;
}

/** A project's card preview: its confirmed plan, else its confirmed plot, else nothing. */
export function loadPreview(api: CustomerApi, item: ProjectProgress): Observable<ProjectCard> {
  const projectId = item.project.id;
  const milestones = item.lifecycle?.milestones;
  const plot = () =>
    milestones?.some((m) => m.code === 'LAND_CONFIRMED' && m.satisfied)
      ? api.getLand(projectId).pipe(
          map((land): ProjectCard => ({ ...item, plot: plotPreview(land) })),
          catchError(() => of(item)),
        )
      : of(item);
  if (!milestones?.some((m) => m.code === 'PLAN_CONFIRMED' && m.satisfied)) return plot();

  return api.listProjectPlans(projectId).pipe(
    map(
      ({ plans }) =>
        plans
          .filter((p) => p.confirmation && p.confirmation.confirmedRevisionId === p.headRevisionId)
          .sort((a, b) =>
            b.confirmation!.confirmedAtUtc.localeCompare(a.confirmation!.confirmedAtUtc),
          )[0],
    ),
    switchMap((candidate) => {
      if (!candidate?.confirmation) return plot();
      const confirmation = candidate.confirmation;
      return api
        .getPlan(projectId, candidate.planId)
        .pipe(
          switchMap((plan) =>
            plan.projectId === projectId &&
            plan.planId === candidate.planId &&
            plan.revisionId === confirmation.confirmedRevisionId &&
            plan.geometryHash === confirmation.geometryHash &&
            plan.confirmation?.confirmationId === confirmation.confirmationId &&
            plan.confirmation.confirmedRevisionId === plan.revisionId &&
            plan.confirmation.geometryHash === plan.geometryHash &&
            plan.geometry.floors.length > 0
              ? of({ ...item, plan } satisfies ProjectCard)
              : plot(),
          ),
        );
    }),
    catchError(() => plot()),
  );
}
