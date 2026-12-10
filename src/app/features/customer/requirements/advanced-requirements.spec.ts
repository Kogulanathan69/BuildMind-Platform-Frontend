import { DEFAULT_FORM, toRequirementsV3 } from './advanced-requirements';

describe('advanced requirements', () => {
  it('builds a slot-independent bm-requirements/3.0 document', () => {
    const doc = toRequirementsV3(
      {
        ...DEFAULT_FORM,
        style: 'COURTYARD',
        stylePriority: 'MANDATORY',
        ensuiteBedrooms: 2,
        targetBuildingAreaM2: 160,
        minDoorWidthM: 0.9,
        parkingSpaces: 1,
      },
      1,
    );
    expect(doc).toMatchObject({
      schemaVersion: 'bm-requirements/3.0',
      storeys: 1,
      style: 'COURTYARD',
      stylePriority: 'MANDATORY',
      ensuiteBedrooms: 2,
      targetBuildingAreaM2: 160,
      parkingSpaces: 1,
      accessibility: { minDoorWidthM: 0.9 },
    });
    expect(JSON.stringify(doc)).not.toContain('slotId');
  });

  it('omits unset optional values and clamps the en-suite count', () => {
    const doc = toRequirementsV3({ ...DEFAULT_FORM, ensuiteBedrooms: 99 }, 2);
    expect(doc['targetBuildingAreaM2']).toBeUndefined();
    expect(doc['parkingSpaces']).toBeUndefined();
    expect(doc['ensuiteBedrooms']).toBe(10);
    expect((doc['accessibility'] as Record<string, unknown>)['minDoorWidthM']).toBeUndefined();
  });
});
