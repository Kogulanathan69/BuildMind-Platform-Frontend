import { Observable, concat, defer, last, of } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import {
  CustomerApi,
  LandEdge,
  LandGeometry,
  LandLocationInput,
  LandReplaceExtras,
} from '../customer-api';

/**
 * Saving a location writes a new land revision with the same shape. The road, side and rear roles the customer already
 * gave are put back on the matching edges (same corners), so they are not asked for again. An edge that does not match
 * exactly is left unassigned.
 */
export function reapplyEdgeRoles(
  api: Pick<CustomerApi, 'getLandEdges' | 'setLandEdgeRole'>,
  projectId: string,
  before: readonly LandEdge[],
  landRevisionId: string,
): Observable<unknown> {
  const given = before.filter((e) => e.role !== 'UNASSIGNED');
  if (!given.length) return of(null);
  const near = (p: readonly number[], q: readonly number[]) =>
    Math.hypot((p[0] ?? NaN) - (q[0] ?? NaN), (p[1] ?? NaN) - (q[1] ?? NaN)) < 1e-3;
  return api.getLandEdges(projectId).pipe(
    switchMap((after) => {
      const calls = given.flatMap((old) => {
        const edge = after.find((e) => near(e.start, old.start) && near(e.end, old.end));
        return edge
          ? [
              defer(() =>
                api.setLandEdgeRole(projectId, edge.edgeId, landRevisionId, old.role as never),
              ),
            ]
          : [];
      });
      return calls.length ? concat(...calls).pipe(last()) : of(null);
    }),
    catchError(() => of(null)),
  );
}

/** A point the customer placed. Longitude first, like GeoJSON and Mapbox. */
export interface LngLat {
  readonly lng: number;
  readonly lat: number;
}

/** Rough Sri Lanka box. Used only for a soft warning, never to block a save. */
export const SRI_LANKA_BOUNDS = { minLat: 5.7, maxLat: 10.1, minLng: 79.4, maxLng: 82.1 } as const;

/** Default map centre when nothing is known yet (Colombo). */
export const DEFAULT_CENTRE: LngLat = { lng: 79.8612, lat: 6.9271 };

export const LOCALITY_MAX = 200;

/** Six decimals is about 0.1 m: enough for a pin, and what the page shows. */
export const roundCoordinate = (value: number): number => Math.round(value * 1e6) / 1e6;

export function isInSriLanka(point: LngLat): boolean {
  const b = SRI_LANKA_BOUNDS;
  return (
    point.lat >= b.minLat && point.lat <= b.maxLat && point.lng >= b.minLng && point.lng <= b.maxLng
  );
}

/** The same rules as develop `LandLocation.Create`, so the client never sends a value the server rejects. */
export function locationProblems(localityName: string, point: LngLat | null): string[] {
  const problems: string[] = [];
  const name = localityName.trim();
  if (name.length === 0) problems.push('Enter the village, town or area name.');
  if (name.length > LOCALITY_MAX)
    problems.push(`The area name can be at most ${LOCALITY_MAX} characters.`);
  if (!point) problems.push('Place the pin on your land first.');
  else {
    if (!Number.isFinite(point.lat) || point.lat < -90 || point.lat > 90)
      problems.push('Latitude must be between -90 and 90.');
    if (!Number.isFinite(point.lng) || point.lng < -180 || point.lng > 180)
      problems.push('Longitude must be between -180 and 180.');
  }
  return problems;
}

/**
 * The location the customer confirmed. Always `UserSelected` and never marked verified: a search result
 * only moves the map, and the backend refuses `GeocodingProvider` as a source.
 */
export function userSelectedLocation(localityName: string, point: LngLat): LandLocationInput {
  return {
    localityName: localityName.trim(),
    latitude: roundCoordinate(point.lat),
    longitude: roundCoordinate(point.lng),
    source: 'UserSelected',
  };
}

/**
 * A land replace writes a new revision. Carry the survey link and the reported area over unchanged, so
 * saving a location never drops evidence the customer already gave.
 */
export function carryOver(land: LandGeometry): LandReplaceExtras {
  const reported = land.reportedArea;
  return {
    surveyId: land.surveyId ?? null,
    ...(reported
      ? {
          reportedArea: {
            originalValue: reported.originalValue,
            unit: reported.unit,
            sourceFileId: reported.sourceFileId,
            sourcePageNumber: reported.sourcePageNumber ?? null,
            sourceReferenceText: reported.sourceReferenceText ?? null,
            reviewStatus: reported.reviewStatus,
          },
        }
      : {}),
  };
}

/** The saved pin, if the current revision has one. */
export function savedPoint(land: LandGeometry): LngLat | null {
  const loc = land.location;
  return loc && typeof loc.latitude === 'number' && typeof loc.longitude === 'number'
    ? { lat: loc.latitude, lng: loc.longitude }
    : null;
}

/** Plain wording for the land location codes on develop (`PlanningServices.ValidateLocation`). */
export function locationErrorMessage(code: string | undefined, fallback: string): string {
  switch (code) {
    case 'LAND_LOCATION_INVALID':
      return 'The location could not be saved. Check the area name and the pin, then try again.';
    case 'LAND_LOCATION_SOURCE_FORBIDDEN':
    case 'LAND_LOCATION_VERIFICATION_FORBIDDEN':
      return 'Only a location you placed yourself can be saved. It is never marked as verified.';
    case 'SURVEY_NOT_FOUND':
    case 'REPORTED_AREA_SURVEY_NOT_FOUND':
      return 'The survey linked to this land could not be found. Open the survey page, then try again.';
    default:
      return fallback;
  }
}
