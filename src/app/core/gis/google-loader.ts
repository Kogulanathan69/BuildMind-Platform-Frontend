import { InjectionToken, signal } from '@angular/core';

/** The part of the Google Maps JavaScript API that BuildMind uses. */
export interface GoogleMapsSdk {
  importLibrary(name: 'maps' | 'marker' | 'places'): Promise<unknown>;
}

export type GoogleMapsLoader = (key: string) => Promise<GoogleMapsSdk>;

const SCRIPT_URL = 'https://maps.googleapis.com/maps/api/js';
const CALLBACK = '__bmGoogleMapsReady';
const LOAD_TIMEOUT_MS = 15_000;
const LOAD_FAILED = 'Google Maps could not be loaded.';

/** Set when Google refuses the browser key: wrong restrictions, API not enabled or billing off. */
export const googleAuthFailed = signal(false);

let loading: Promise<GoogleMapsSdk> | null = null;
/** The script request itself. It is never added twice: a second copy makes Google fail with "Loader.provide not called by module 'map'". */
let ready: Promise<GoogleMapsSdk> | null = null;

/** Only for tests: forget the script that was requested. */
export function resetGoogleLoader(): void {
  loading = null;
  ready = null;
  googleAuthFailed.set(false);
}

/**
 * Adds Google's script once, the first time a map or a search needs it. No library is fetched until it
 * is imported. Errors never carry the script address, because the address contains the key. A slow load
 * reports a failure to the caller but keeps the single script request, so a retry waits for the same
 * script instead of adding a second copy.
 */
export function loadGoogleMaps(key: string, doc: Document): Promise<GoogleMapsSdk> {
  if (loading) return loading;
  const win = doc.defaultView as unknown as Record<string, unknown>;
  const existing = (win['google'] as { maps?: GoogleMapsSdk } | undefined)?.maps;
  if (existing && !ready) ready = Promise.resolve(existing);
  if (!ready) {
    ready = new Promise<GoogleMapsSdk>((resolve, reject) => {
      const script = doc.createElement('script');
      win['gm_authFailure'] = () => googleAuthFailed.set(true);
      win[CALLBACK] = () => {
        const sdk = (win['google'] as { maps?: GoogleMapsSdk } | undefined)?.maps;
        if (sdk) resolve(sdk);
        else reject(new Error(LOAD_FAILED));
      };
      const params = new URLSearchParams({
        key,
        v: 'weekly',
        loading: 'async',
        language: 'en',
        region: 'LK',
        callback: CALLBACK,
      });
      script.src = `${SCRIPT_URL}?${params}`;
      script.async = true;
      script.setAttribute('data-bm-google', '');
      script.onerror = () => {
        script.remove();
        ready = null;
        reject(new Error(LOAD_FAILED));
      };
      doc.head.appendChild(script);
    });
  }
  const request = ready;
  loading = new Promise<GoogleMapsSdk>((resolve, reject) => {
    const timer = setTimeout(() => {
      loading = null; // the script stays; the next attempt waits for it
      reject(new Error(LOAD_FAILED));
    }, LOAD_TIMEOUT_MS);
    request.then(
      (sdk) => {
        clearTimeout(timer);
        resolve(sdk);
      },
      (e: unknown) => {
        clearTimeout(timer);
        loading = null;
        reject(e);
      },
    );
  });
  return loading;
}

/** Seam for tests: nothing in a test or a demo build reaches Google. */
export const GOOGLE_MAPS_LOADER = new InjectionToken<GoogleMapsLoader>('GOOGLE_MAPS_LOADER', {
  providedIn: 'root',
  factory: () => (key) => loadGoogleMaps(key, document),
});
