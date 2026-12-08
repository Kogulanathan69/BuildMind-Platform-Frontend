import { HttpBackend, HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  Observable,
  defer,
  finalize,
  firstValueFrom,
  from,
  map,
  shareReplay,
  tap,
  throwError,
} from 'rxjs';
import * as z from 'zod/mini';
import { AuthTokenStore } from './auth-token.store';
import { SessionHint } from './session-hint';
import { SessionStore } from './session.store';

const refreshSchema = z.object({
  accessToken: z.string(),
  tokenType: z.string(),
  expiresAtUtc: z.string(),
  refreshToken: z.optional(z.string()),
  refreshTokenExpiresAtUtc: z.optional(z.string()),
  user: z.object({
    id: z.string(),
    email: z.string(),
    isActive: z.boolean(),
    createdAtUtc: z.string(),
  }),
});

export type Renewal = z.infer<typeof refreshSchema>;

/** Asks the API to carry the refresh token in its HttpOnly cookie. */
export const SESSION_HEADERS = { 'X-BuildMind-Session': 'cookie' } as const;

const NO_SESSION = 'No renewable BuildMind session is available.';

/** True only when the server (or this browser) says there is no session; not for network trouble. */
export function isSessionRejected(error: unknown): boolean {
  return error instanceof HttpErrorResponse
    ? [400, 401, 403].includes(error.status)
    : error instanceof Error && error.message === NO_SESSION;
}

/** Coordinates one refresh request for any number of simultaneous 401 responses. */
@Injectable({ providedIn: 'root' })
export class AuthRefreshService {
  private readonly rawHttp = new HttpClient(inject(HttpBackend));
  private readonly tokens = inject(AuthTokenStore);
  private readonly session = inject(SessionStore);
  private readonly hint = inject(SessionHint);
  private inFlight: Observable<Renewal> | null = null;

  refresh(requestUrl: string): Observable<string> {
    const marker = '/api/v1/';
    const markerIndex = requestUrl.indexOf(marker);
    if (markerIndex < 0) return throwError(() => new Error(NO_SESSION));
    return this.renew(`${requestUrl.slice(0, markerIndex)}${marker}auth/refresh`).pipe(
      map((response) => response.accessToken),
    );
  }

  /** Rotates the session at `refreshUrl`. Simultaneous callers share one request. */
  renew(refreshUrl: string): Observable<Renewal> {
    if (this.inFlight) return this.inFlight;
    if (!this.tokens.refreshToken() && !this.hint.present()) {
      return throwError(() => new Error(NO_SESSION));
    }
    this.inFlight = this.oneTabAtATime(this.rotate(refreshUrl)).pipe(
      finalize(() => {
        this.inFlight = null;
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.inFlight;
  }

  clear(): void {
    this.tokens.clear();
    this.session.clear();
    this.hint.forget();
  }

  /**
   * Each refresh token works once, so two tabs must not present the same cookie: the second one waits
   * and then sends the cookie the first one received.
   */
  private oneTabAtATime(rotation: Observable<Renewal>): Observable<Renewal> {
    const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
    if (!locks) return rotation;
    return defer(() =>
      from(locks.request('buildmind-session', () => firstValueFrom(rotation)) as Promise<Renewal>),
    );
  }

  private rotate(refreshUrl: string): Observable<Renewal> {
    return this.rawHttp
      .post<unknown>(
        refreshUrl,
        { refreshToken: this.tokens.refreshToken() ?? '' },
        // keepalive: a reload during the request must not lose the rotated cookie.
        { headers: SESSION_HEADERS, withCredentials: true, keepalive: true },
      )
      .pipe(
        map((value) => {
          const parsed = z.safeParse(refreshSchema, value);
          if (!parsed.success) throw new Error('The refresh response did not match its contract.');
          const current = this.session.user();
          // Another tab signed in as someone else: this tab's session is over.
          if (current && current.id !== parsed.data.user.id) throw new Error(NO_SESSION);
          return parsed.data;
        }),
        tap((response) => this.tokens.set(response.accessToken, response.refreshToken ?? null)),
      );
  }
}
