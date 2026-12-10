import { HttpErrorResponse, HttpEvent, HttpRequest, HttpResponse } from '@angular/common/http';
import { Observable, delay, of, throwError } from 'rxjs';

/**
 * In-memory MOCK backend for `npm run start:mock` and the mock build ONLY (demo data, never real).
 * The production build replaces the mock interceptor with a no-op (angular.json fileReplacements),
 * so nothing in this folder is part of the production module graph. Every handler mirrors a verified contract on
 * BuildMind-Platform develop; nothing here is invented beyond demo values.
 */
export interface MockRequest {
  readonly req: HttpRequest<unknown>;
  /** Path after `/api/v1/`, no query string, no leading slash. */
  readonly path: string;
  readonly method: string;
  readonly body: unknown;
  readonly query: URLSearchParams;
  /** Bearer token of the caller, or null. */
  readonly token: string | null;
}

export interface MockReply {
  readonly status: number;
  readonly body?: unknown;
}

export type MockHandler = (request: MockRequest) => MockReply | null;

export const ok = (body: unknown, status = 200): MockReply => ({ status, body });
export const noContent = (): MockReply => ({ status: 204, body: null });
export const problem = (status: number, code: string, title = code): MockReply => ({
  status,
  body: { type: `https://buildmind.invalid/problems/${code}`, title, status, code },
});

const handlers: MockHandler[] = [];

/** Slices register their routes here so the dispatcher stays small. */
export function registerMockHandlers(...more: MockHandler[]): void {
  handlers.push(...more);
}

const resetters: (() => void)[] = [];

/** Each mock module registers how to rebuild its state from its seed. */
export function registerMockReset(reset: () => void): void {
  resetters.push(reset);
}

/**
 * Rebuilds the state of every loaded mock module from its immutable seed. Specs call this in
 * `beforeEach` so no test sees roles, proposals, tasks or sessions that an earlier test changed.
 */
export function resetMockState(): void {
  for (const reset of resetters) reset();
}

/** A real server returns a copy; sharing the stored objects would let screens mutate the demo data. */
const copy = <T>(value: T): T => (value === undefined ? value : structuredClone(value));

/** Demo-only latency so loading states are visible. */
const LATENCY_MS = 120;

export function handleMock(
  req: HttpRequest<unknown>,
  token: string | null,
): Observable<HttpEvent<unknown>> | null {
  const url = new URL(req.urlWithParams, 'http://mock.invalid');
  const marker = '/api/v1/';
  const at = url.pathname.indexOf(marker);
  if (at < 0) return null;
  const request: MockRequest = {
    req,
    path: url.pathname.slice(at + marker.length).replace(/\/+$/, ''),
    method: req.method,
    body: req.body,
    query: url.searchParams,
    token,
  };
  for (const handler of handlers) {
    const reply = handler(request);
    if (!reply) continue;
    if (reply.status >= 400) {
      return throwError(
        () =>
          new HttpErrorResponse({
            status: reply.status,
            statusText: String(reply.status),
            url: req.url,
            error: copy(reply.body),
          }),
      ).pipe(delay(LATENCY_MS));
    }
    return of(
      new HttpResponse({ status: reply.status, body: copy(reply.body) ?? null, url: req.url }),
    ).pipe(delay(LATENCY_MS));
  }
  return throwError(
    () =>
      new HttpErrorResponse({
        status: 404,
        statusText: 'Not Found',
        url: req.url,
        error: { status: 404, code: 'MOCK_NOT_IMPLEMENTED', title: 'Not in the demo data.' },
      }),
  ).pipe(delay(LATENCY_MS));
}
