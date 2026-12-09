import { PlanFloor } from './plan-geometry';

/**
 * Saved plans are in the confirmed land's coordinates; a building on rotated land stands at an angle
 * there. Drawings and editing views work square to the building, in the same frame the planner uses
 * (python `app/geometry/planning_frame.py`): turned about the origin by the plan's own wall angle.
 */
interface Point {
  readonly x: number;
  readonly y: number;
}

/** Direction modulo a quarter turn, in [-45, 45); 0 when effectively square. */
function normalise(degrees: number): number {
  const value = Math.round((((((degrees + 45) % 90) + 90) % 90) - 45) * 1000) / 1000;
  return Math.abs(value) < 0.01 ? 0 : value;
}

/** The direction most of the wall length shares. */
export function planAngle(floors: readonly PlanFloor[]): number {
  const groups = new Map<number, { total: number; longest: number; angle: number }>();
  for (const floor of floors)
    for (const { start, end } of floor.walls) {
      const length = Math.hypot(end.x - start.x, end.y - start.y);
      const angle = normalise((Math.atan2(end.y - start.y, end.x - start.x) * 180) / Math.PI);
      const key = Math.round(angle * 10);
      const group = groups.get(key) ?? { total: 0, longest: 0, angle };
      group.total += length;
      if (length > group.longest) Object.assign(group, { longest: length, angle });
      groups.set(key, group);
    }
  let best = { total: 0, angle: 0 };
  for (const group of groups.values()) if (group.total > best.total) best = group;
  return best.angle;
}

export function levelPoints<T extends Point>(points: readonly T[], angle: number): T[] {
  const a = (-angle * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const round = (v: number) => Math.round(v * 1e4) / 1e4 + 0;
  return points.map((p) => ({ ...p, x: round(p.x * c - p.y * s), y: round(p.x * s + p.y * c) }));
}

/** The floor square to its walls; openings are offsets along walls and need no change. */
export function levelFloor<T extends PlanFloor | null | undefined>(floor: T): T {
  if (!floor) return floor;
  const angle = planAngle([floor]);
  if (!angle) return floor;
  const one = (p: Point) => levelPoints([p], angle)[0]!;
  return {
    ...floor,
    rooms: floor.rooms.map((r) => ({ ...r, polygon: levelPoints(r.polygon, angle) })),
    walls: floor.walls.map((w) => ({ ...w, start: one(w.start), end: one(w.end) })),
  };
}

export const levelFloors = (floors: readonly PlanFloor[]): PlanFloor[] => floors.map(levelFloor);
