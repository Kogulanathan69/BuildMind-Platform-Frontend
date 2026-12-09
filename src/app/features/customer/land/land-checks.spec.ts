import { describe, expect, it } from 'vitest';
import { toMetricExterior } from '../boundary/boundary-geometry';
import { extraFrontageNote, isSavedAtAnAngle } from './land-checks';

describe('Land checks before layouts', () => {
  it('speaks up only when more than one side is road frontage', () => {
    const roles = (...r: string[]) => r.map((role) => ({ role }));
    expect(extraFrontageNote(roles('ROAD_FRONTAGE', 'SIDE', 'REAR', 'SIDE'))).toBeNull();
    expect(
      extraFrontageNote(roles('ROAD_FRONTAGE', 'ROAD_FRONTAGE', 'ROAD_FRONTAGE', 'SIDE')),
    ).toContain('3 sides');
  });

  it('flags land saved at an angle, not land with a side on an axis', () => {
    const tilted = [
      { x: 15.7, y: 0 },
      { x: 21.9, y: 13.2 },
      { x: 5.4, y: 19.9 },
      { x: 0, y: 6.6 },
    ];
    expect(isSavedAtAnAngle(tilted)).toBe(true);
    expect(isSavedAtAnAngle(toMetricExterior(tilted, 1))).toBe(false);
    expect(isSavedAtAnAngle([])).toBe(false);
  });
});
