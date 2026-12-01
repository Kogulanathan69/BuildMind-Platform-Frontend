import { Observable, catchError, forkJoin, map, of } from 'rxjs';
import { CustomerApi, ProjectLifecycle, ProjectSummary } from '../customer-api';
import { JourneyStep, NextAction, journeySteps, recommendedAction } from './journey';

/** A project with its lifecycle-derived journey. `lifecycle` is null when it was not loaded. */
export interface ProjectProgress {
  readonly project: ProjectSummary;
  readonly lifecycle: ProjectLifecycle | null;
  readonly steps: readonly JourneyStep[];
  readonly next: NextAction | null;
}

export function progressOf(
  project: ProjectSummary,
  lifecycle: ProjectLifecycle | null,
): ProjectProgress {
  return {
    project,
    lifecycle,
    steps: journeySteps(lifecycle),
    next: lifecycle ? recommendedAction(lifecycle) : null,
  };
}

/** Most recently changed first. */
export function byRecent(a: ProjectSummary, b: ProjectSummary): number {
  return (b.updatedAtUtc ?? b.createdAtUtc).localeCompare(a.updatedAtUtc ?? a.createdAtUtc);
}

/**
 * Loads the lifecycle of the first `limit` projects (one request each; a failed one just shows no
 * next step). Archived projects are not asked about.
 */
export function loadProgress(
  api: CustomerApi,
  projects: readonly ProjectSummary[],
  limit: number,
): Observable<readonly ProjectProgress[]> {
  if (projects.length === 0) return of([]);
  return forkJoin(
    projects.map((project, i) =>
      i < limit && project.status !== 'Archived'
        ? api.getProjectLifecycle(project.id).pipe(
            map((lifecycle) => progressOf(project, lifecycle)),
            catchError(() => of(progressOf(project, null))),
          )
        : of(progressOf(project, null)),
    ),
  );
}
