import { GenerationJob, GenerationJobSummary, LayoutCandidate } from '../customer-api';

/** The generated layout the Manual Plan Editor starts from: the engine's best saved alternative. */
export interface GeneratedSeed {
  readonly job: GenerationJob;
  readonly candidate: LayoutCandidate;
}

/**
 * The newest generation run made from the current land and requirements revisions (a stale run is never used),
 * so the editor opens on the architectural layout the engine produced rather than a layout invented in the browser.
 */
export function newestCurrentRun(
  jobs: readonly GenerationJobSummary[],
  landRevisionId: string,
  requirementsRevisionId: string,
): GenerationJobSummary | null {
  return (
    jobs.find(
      (j) =>
        j.landRevisionId === landRevisionId &&
        j.requirementsRevisionId === requirementsRevisionId &&
        (j.outcome ?? '').toLowerCase() === 'success',
    ) ?? null
  );
}

/** The recommended alternative (best rank) that has no blocking validation issue; null when there is none. */
export function generatedSeed(job: GenerationJob): GeneratedSeed | null {
  const usable = job.candidates
    .filter((c) => c.validation.geometryValid && !c.validation.hasBlockingIssues)
    .sort((a, b) => a.rank - b.rank || a.ordinal - b.ordinal);
  const candidate = usable[0];
  return candidate ? { job, candidate } : null;
}

export interface PlanRoomRow {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  readonly widthM: number;
  readonly depthM: number;
  readonly areaM2: number;
}

/** Name, size and area of every room on one floor, from its polygon (the floor is not redrawn or changed). */
export function planRoomRows(
  rooms: readonly {
    readonly id: string;
    readonly name: string;
    readonly type: string;
    readonly polygon: readonly { readonly x: number; readonly y: number }[];
  }[],
): PlanRoomRow[] {
  return rooms.map((room) => {
    const xs = room.polygon.map((p) => p.x);
    const ys = room.polygon.map((p) => p.y);
    let twice = 0;
    for (let i = 0; i < room.polygon.length; i++) {
      const a = room.polygon[i]!;
      const b = room.polygon[(i + 1) % room.polygon.length]!;
      twice += a.x * b.y - b.x * a.y;
    }
    const round = (n: number) => Math.round(n * 100) / 100;
    return {
      id: room.id,
      name: room.name,
      type: room.type,
      widthM: round(Math.max(...xs) - Math.min(...xs)),
      depthM: round(Math.max(...ys) - Math.min(...ys)),
      areaM2: round(Math.abs(twice) / 2),
    };
  });
}
