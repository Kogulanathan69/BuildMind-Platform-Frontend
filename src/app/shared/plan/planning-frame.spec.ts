import { floorSvg } from './drawing-export';
import { PlanFloor } from './plan-geometry';
import { levelFloor, levelPoints, planAngle } from './planning-frame';
import { samplePlan } from './plan-sample';

const turn = (p: { x: number; y: number }, degrees: number) => {
  const a = (degrees * Math.PI) / 180;
  return {
    x: Math.round((p.x * Math.cos(a) - p.y * Math.sin(a)) * 1e6) / 1e6,
    y: Math.round((p.x * Math.sin(a) + p.y * Math.cos(a)) * 1e6) / 1e6,
  };
};

const turned = (floor: PlanFloor, degrees: number): PlanFloor => ({
  ...floor,
  rooms: floor.rooms.map((r) => ({ ...r, polygon: r.polygon.map((p) => turn(p, degrees)) })),
  walls: floor.walls.map((w) => ({
    ...w,
    start: turn(w.start, degrees),
    end: turn(w.end, degrees),
  })),
});

describe('planning frame', () => {
  const square = samplePlan().geometry.floors[0]!;

  it('leaves a square plan untouched', () => {
    expect(planAngle([square])).toBe(0);
    expect(levelFloor(square)).toBe(square);
  });

  it('shows a rotated plan square-on, with the same coordinates it was designed in', () => {
    const rotated = turned(square, 28);
    expect(planAngle([rotated])).toBeCloseTo(28, 2);
    expect(levelFloor(rotated)).toEqual(square);
  });

  it('turns the parcel by the plan angle so the site plan still lines up', () => {
    expect(levelPoints([turn({ x: 10, y: 0 }, 28)], 28)).toEqual([{ x: 10, y: 0 }]);
  });

  it('draws a rotated plan exactly like the square one', () => {
    expect(floorSvg(turned(square, -17), 'Ground floor')).toBe(floorSvg(square, 'Ground floor'));
  });
});
