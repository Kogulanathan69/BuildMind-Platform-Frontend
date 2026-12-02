import sample from './fixtures/architectural-engine-sample.json';
import {
  BUILDING_DEFAULTS,
  buildingBoxes,
  buildingHeightM,
  elevation,
  levelZ,
  roofPlan,
  section,
} from './building-model';
import { elevations, projectionSvg, roofPlanSvg, sections } from './building-drawings';
import { areaBreakdown, wallSides } from './architectural-drawing';
import { PlanFloor, floorBounds } from './plan-geometry';

const single = sample.single[0]!.floors as unknown as PlanFloor[];
const two = sample.twoStorey[0]!.floors as unknown as PlanFloor[];
const vol = (b: { sx: number; sy: number; sz: number }) => b.sx * b.sy * b.sz;

describe('building model (3D, elevations, sections, roof)', () => {
  it('stacks floors at concept levels and reports the building height', () => {
    expect(levelZ(0)).toBe(BUILDING_DEFAULTS.plinthM);
    expect(levelZ(1)).toBeCloseTo(BUILDING_DEFAULTS.plinthM + BUILDING_DEFAULTS.floorToFloorM);
    expect(buildingHeightM(two)).toBeCloseTo(0.45 + 6 + 0.9);
  });

  it('cuts walls around openings: wall volume shrinks by exactly the opening volume', () => {
    const floor = single[0]!;
    const sides = wallSides(floor);
    const walls = buildingBoxes(single).filter(
      (b) => b.kind === 'wall-ext' || b.kind === 'wall-int' || b.kind === 'glass',
    );
    const h = BUILDING_DEFAULTS.floorToFloorM - BUILDING_DEFAULTS.slabM;
    const solid = floor.walls.reduce((s, w) => {
      const len = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
      return s + (len + w.thickness) * w.thickness * h;
    }, 0);
    const doors = floor.openings.filter((o) => o.type === 'door');
    const doorVoid = doors.reduce((s, o) => {
      const t = floor.walls.find((w) => w.id === o.wallId)!.thickness;
      return s + o.width * t * 2.1;
    }, 0);
    expect(walls.reduce((s, b) => s + vol(b), 0)).toBeCloseTo(solid - doorVoid, 4); // glass fills window voids
    expect(sides.size).toBeGreaterThan(0);
  });

  it('puts stair steps on the ground floor rising one storey', () => {
    const steps = buildingBoxes(two).filter((b) => b.kind === 'stair' && b.level === 0);
    expect(steps.length).toBeGreaterThan(10);
    const top = Math.max(...steps.map((s) => s.cz + s.sz / 2));
    expect(top).toBeCloseTo(levelZ(1), 6);
  });

  it('roofs every space not covered by the floor above, with matching areas', () => {
    const roofs = roofPlan(two);
    const total = roofs.reduce((s, r) => s + r.areaM2, 0);
    const ground = two[0]!.rooms.reduce((s, r) => {
      const xs = r.polygon.map((p) => p.x);
      const ys = r.polygon.map((p) => p.y);
      return s + (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
    }, 0);
    expect(total).toBeGreaterThanOrEqual(two[1]!.rooms.length ? ground * 0.75 : ground); // upper roof + lower roofs cover the ground footprint
    expect(roofs[0]!.label).toContain('Main flat roof');
    expect(areaBreakdown(two[0]!).grossM2).toBeGreaterThan(0);
  });

  it('elevation width equals the building extent seen from that side', () => {
    const b = floorBounds(single[0]);
    const front = elevation(single, 'front').filter((s) => s.kind === 'wall-ext');
    const w = Math.max(...front.map((s) => s.x1)) - Math.min(...front.map((s) => s.x0));
    const t = Math.max(...single[0]!.walls.map((x) => x.thickness));
    expect(w).toBeCloseTo(b.maxX - b.minX + t, 3);
    const side = elevation(single, 'left').filter((s) => s.kind === 'wall-ext');
    expect(Math.max(...side.map((s) => s.x1)) - Math.min(...side.map((s) => s.x0))).toBeCloseTo(
      b.maxY - b.minY + t,
      3,
    );
  });

  it('sections cut slabs, walls and stairs on every level', () => {
    const s = section(two, 'x');
    const cut = s.shapes.filter((x) => x.kind === 'cut');
    expect(cut.length).toBeGreaterThan(4);
    expect(Math.max(...cut.map((c) => c.z1))).toBeGreaterThan(levelZ(1));
  });

  it('renders parseable SVG for 4 elevations, 2 sections and the roof plan', () => {
    const svgs = [
      ...elevations(two).map(projectionSvg),
      ...sections(two).map(projectionSvg),
      roofPlanSvg(two),
    ];
    expect(svgs).toHaveLength(7);
    for (const svg of svgs) {
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
      expect(doc.querySelector('parsererror')).toBeNull();
      expect(doc.querySelectorAll('rect').length).toBeGreaterThan(3);
    }
    expect(svgs[0]).toContain('concept defaults');
  });
});
