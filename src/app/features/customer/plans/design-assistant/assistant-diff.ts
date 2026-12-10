import { areaBreakdown } from '../../../../shared/plan/architectural-drawing';
import { PlanFloor } from '../../../../shared/plan/plan-geometry';

export interface RoomChange {
  readonly id: string;
  readonly name: string;
  readonly beforeWidthM: number;
  readonly beforeDepthM: number;
  readonly afterWidthM: number;
  readonly afterDepthM: number;
  readonly beforeAreaM2: number;
  readonly afterAreaM2: number;
  /** The room the customer asked about, as opposed to a neighbour the planner had to adjust to keep walls shared. */
  readonly requested: boolean;
}

export interface ProposalSummary {
  readonly rooms: readonly RoomChange[];
  readonly grossBeforeM2: number;
  readonly grossAfterM2: number;
}

const TOLERANCE = 0.005;

/**
 * Which rooms really change between the saved floor and the planner's candidate, measured from the two geometries.
 * Nothing here is estimated: neighbours that the planner adjusted to keep shared walls appear too.
 */
export function summariseProposal(
  before: PlanFloor,
  after: PlanFloor,
  requestedRoomId: string | null,
): ProposalSummary {
  const a = areaBreakdown(before);
  const b = areaBreakdown(after);
  const earlier = new Map(a.rooms.map((r) => [r.id, r]));
  const rooms: RoomChange[] = [];
  for (const now of b.rooms) {
    const was = earlier.get(now.id);
    if (!was) continue;
    const moved =
      Math.abs(was.widthM - now.widthM) > TOLERANCE ||
      Math.abs(was.depthM - now.depthM) > TOLERANCE ||
      Math.abs(was.clearAreaM2 - now.clearAreaM2) > TOLERANCE;
    if (!moved) continue;
    rooms.push({
      id: now.id,
      name: now.name,
      beforeWidthM: was.widthM,
      beforeDepthM: was.depthM,
      afterWidthM: now.widthM,
      afterDepthM: now.depthM,
      beforeAreaM2: was.clearAreaM2,
      afterAreaM2: now.clearAreaM2,
      requested: now.id === requestedRoomId,
    });
  }
  rooms.sort((x, y) => Number(y.requested) - Number(x.requested));
  return { rooms, grossBeforeM2: a.grossM2, grossAfterM2: b.grossM2 };
}
