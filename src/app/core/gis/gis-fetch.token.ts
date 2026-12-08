import { InjectionToken } from '@angular/core';

/** Seam for tests: the real `fetch`, or a fake. GIS calls never carry the BuildMind session. */
export const GIS_FETCH = new InjectionToken<typeof fetch>('GIS_FETCH', {
  providedIn: 'root',
  factory: () => (input, init) => fetch(input, init),
});
