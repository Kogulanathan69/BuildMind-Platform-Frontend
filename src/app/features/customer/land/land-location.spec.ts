import { LandGeometry } from '../customer-api';
import {
  carryOver,
  isInSriLanka,
  locationErrorMessage,
  locationProblems,
  roundCoordinate,
  savedPoint,
  userSelectedLocation,
} from './land-location';

const base = {
  landRevisionId: 'r1',
  projectId: 'p1',
  revisionNumber: 1,
  exterior: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
  ],
  coordinateSystem: {},
  areaM2: 0.5,
  edgeCount: 3,
  surveyId: null,
  createdAtUtc: 'x',
  geometryDigest: 'd',
  provenance: 'DEMO',
} as unknown as LandGeometry;

describe('land location helpers', () => {
  it('mirrors the backend rules for name and coordinates', () => {
    expect(locationProblems('Maharagama', { lat: 6.84, lng: 79.92 })).toEqual([]);
    expect(locationProblems('  ', { lat: 6.84, lng: 79.92 })).toHaveLength(1);
    expect(locationProblems('x'.repeat(201), { lat: 6.84, lng: 79.92 })).toHaveLength(1);
    expect(locationProblems('A', null)).toEqual(['Place the pin on your land first.']);
    expect(locationProblems('A', { lat: 91, lng: 0 })).toHaveLength(1);
    expect(locationProblems('A', { lat: 0, lng: -181 })).toHaveLength(1);
    expect(locationProblems('A', { lat: NaN, lng: 0 })).toHaveLength(1);
  });

  it('always builds a UserSelected location, trimmed and rounded, with no verification fields', () => {
    const loc = userSelectedLocation('  Kandy ', { lat: 7.29063456789, lng: 80.6337123456 });
    expect(loc).toEqual({
      localityName: 'Kandy',
      latitude: 7.290635,
      longitude: 80.633712,
      source: 'UserSelected',
    });
    expect(Object.keys(loc)).not.toContain('verificationStatus');
    expect(roundCoordinate(1.23456789)).toBe(1.234568);
  });

  it('warns only for points outside Sri Lanka', () => {
    expect(isInSriLanka({ lat: 9.66, lng: 80.02 })).toBe(true);
    expect(isInSriLanka({ lat: 13.08, lng: 80.27 })).toBe(false);
  });

  it('carries the survey link and reported area over to the new revision', () => {
    expect(carryOver(base)).toEqual({ surveyId: null });
    const withEvidence = {
      ...base,
      surveyId: 's1',
      reportedArea: {
        originalValue: 10,
        unit: 'Perch',
        areaM2: 252.9,
        sourceFileId: 'f1',
        sourcePageNumber: 2,
        sourceReferenceText: null,
        reviewStatus: 'Reviewed',
      },
    } as LandGeometry;
    expect(carryOver(withEvidence)).toEqual({
      surveyId: 's1',
      reportedArea: {
        originalValue: 10,
        unit: 'Perch',
        sourceFileId: 'f1',
        sourcePageNumber: 2,
        sourceReferenceText: null,
        reviewStatus: 'Reviewed',
      },
    });
  });

  it('reads the saved pin and words the backend codes plainly', () => {
    expect(savedPoint(base)).toBeNull();
    const saved = {
      ...base,
      location: { localityName: 'A', latitude: 7, longitude: 80, source: 'UserSelected' },
    };
    expect(savedPoint(saved as LandGeometry)).toEqual({ lat: 7, lng: 80 });
    expect(locationErrorMessage('LAND_LOCATION_SOURCE_FORBIDDEN', 'f')).toContain(
      'placed yourself',
    );
    expect(locationErrorMessage('OTHER', 'fallback')).toBe('fallback');
  });
});
