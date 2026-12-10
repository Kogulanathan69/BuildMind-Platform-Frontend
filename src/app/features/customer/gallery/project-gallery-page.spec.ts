import { SAMPLE, samplePlan } from '../../../shared/plan/plan-sample';
import { referencesFor, savedDrawingSheets } from './project-gallery-page';

const asset = (id: string, storeys: number | null) => ({
  id,
  title: id,
  category: 'Reference' as const,
  imageUrl: '',
  badge: '',
  caption: '',
  illustrative: true,
  storeys,
});

describe('referencesFor', () => {
  const all = [asset('two-a', 2), asset('two-b', 2), asset('interior', null), asset('one', 1)];

  it('shows only single-storey or storey-neutral references for a single-storey plan', () => {
    expect(referencesFor(1, all).map((a) => a.id)).toEqual(['interior', 'one']);
  });

  it('shows only two-storey or storey-neutral references for a two-storey plan', () => {
    expect(referencesFor(2, all).map((a) => a.id)).toEqual(['two-a', 'two-b', 'interior']);
  });

  it('shows no matching exterior for a three-storey plan', () => {
    expect(referencesFor(3, all).map((a) => a.id)).toEqual(['interior']);
  });

  it('shows nothing when the floor count is unknown, never an unrelated house', () => {
    expect(referencesFor(null, all)).toEqual([]);
  });
});

describe('savedDrawingSheets', () => {
  it('draws floor plan, four elevations, two sections and the roof from the saved geometry', () => {
    const floors = samplePlan().geometry.floors;
    const titles = savedDrawingSheets(floors).map((s) => s.title);
    expect(titles).toHaveLength(floors.length + 7);
    expect(titles.filter((x) => /elevation/i.test(x))).toHaveLength(4);
    expect(titles.some((x) => x.startsWith('Section A-A'))).toBe(true);
    expect(titles.some((x) => x.startsWith('Section B-B'))).toBe(true);
    expect(titles.at(-1)).toBe('Roof plan');
    expect(SAMPLE.projectId).toBeTruthy();
  });

  it('adds a site plan sheet when the parcel is known, naming the road only when confirmed', () => {
    const floors = samplePlan().geometry.floors;
    const land = [
      { x: -3, y: -3 },
      { x: 20, y: -3 },
      { x: 20, y: 20 },
      { x: -3, y: 20 },
    ];
    const site = savedDrawingSheets(floors, { land, roles: null }).at(-1)!;
    expect(site.title).toBe('Site plan');
    expect(site.svg).toContain('23.00 m');
    expect(site.svg).not.toContain('ROAD');
    const road = savedDrawingSheets(floors, { land, roles: ['FRONT', 'SIDE', 'REAR', 'SIDE'] });
    expect(road.at(-1)!.svg).toContain('ROAD');
    expect(savedDrawingSheets(floors).some((s) => s.title === 'Site plan')).toBe(false);
  });
});
