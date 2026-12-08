import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { IS_API_REQUEST } from '../api/http-context';
import { HttpContext } from '@angular/common/http';
import { BUILD_ENV } from '../config/build-env.token';
import { RuntimeConfigService, alignLoopbackHost } from '../config/runtime-config.service';
import { authRefreshInterceptor } from '../http/auth-refresh.interceptor';
import { authInterceptor } from '../http/auth.interceptor';
import { baseUrlInterceptor } from '../http/base-url.interceptor';
import { authGuard } from './auth.guards';
import { AuthTokenStore } from './auth-token.store';
import { SessionHint } from './session-hint';
import { SessionRestore } from './session-restore.service';
import { SessionStore } from './session.store';

const API = 'http://localhost:5382';
const REFRESH = `${API}/api/v1/auth/refresh`;
const refreshed = {
  accessToken: 'access-2',
  tokenType: 'Bearer',
  expiresAtUtc: '2026-12-08T10:00:00Z',
  refreshTokenExpiresAtUtc: '2026-12-15T10:00:00Z',
  user: { id: 'u1', email: 'a@b.test', isActive: true, createdAtUtc: '2026-01-01T00:00:00Z' },
};

@Component({ template: '' })
class Blank {}

describe('session persistence', () => {
  let http: HttpTestingController;
  const tick = () => new Promise((r) => setTimeout(r, 0));

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(
          withInterceptors([baseUrlInterceptor, authRefreshInterceptor, authInterceptor]),
        ),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'app', canMatch: [authGuard], children: [{ path: '**', component: Blank }] },
          { path: 'auth/sign-in', component: Blank },
        ]),
        { provide: BUILD_ENV, useValue: { runtimeConfigUrl: 'config.json' } },
        {
          provide: RuntimeConfigService,
          useValue: { config: () => ({ api: { mainBaseUrl: API } }) },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const api = () => ({ context: new HttpContext().set(IS_API_REQUEST, true) });

  it('does not contact the server for a visitor who never signed in', async () => {
    expect(await TestBed.inject(SessionRestore).restore()).toBe(false);
  });

  it('restores a signed-in session after a reload using the cookie', async () => {
    TestBed.inject(SessionHint).remember();
    const result = TestBed.inject(SessionRestore).restore();
    await tick();
    const request = http.expectOne(REFRESH);
    expect(request.request.withCredentials).toBe(true);
    expect(request.request.headers.get('X-BuildMind-Session')).toBe('cookie');
    request.flush(refreshed);
    await tick();
    http.expectOne(`${API}/api/v1/users/me`).flush('down', { status: 500, statusText: 'x' });
    expect(await result).toBe(true);
    expect(TestBed.inject(SessionStore).user()?.email).toBe('a@b.test');
    expect(TestBed.inject(AuthTokenStore).accessToken()).toBe('access-2');
    expect(Object.values(localStorage).join()).not.toContain('access-2');
  });

  it('forgets the session when the server rejects it', async () => {
    const hint = TestBed.inject(SessionHint);
    hint.remember();
    const result = TestBed.inject(SessionRestore).restore();
    await tick();
    http.expectOne(REFRESH).flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(await result).toBe(false);
    expect(hint.present()).toBe(false);
    expect(TestBed.inject(SessionStore).isAuthenticated()).toBe(false);
  });

  it('keeps the session for a later reload when the server is only unreachable', async () => {
    const hint = TestBed.inject(SessionHint);
    hint.remember();
    const result = TestBed.inject(SessionRestore).restore();
    await tick();
    http.expectOne(REFRESH).error(new ProgressEvent('error'));
    expect(await result).toBe(false);
    expect(hint.present()).toBe(true);
  });

  it('refreshes once for several requests that expire together, then retries each', async () => {
    TestBed.inject(SessionHint).remember();
    TestBed.inject(AuthTokenStore).set('old', null);
    const client = TestBed.inject(HttpClient);
    const both = Promise.all(
      ['a', 'b'].map((n) => firstValueFrom(client.get(`api/v1/${n}`, api()))),
    );
    for (const n of ['a', 'b'])
      http.expectOne(`${API}/api/v1/${n}`).flush({}, { status: 401, statusText: 'x' });
    await tick();
    http.expectOne(REFRESH).flush(refreshed);
    await tick();
    for (const n of ['a', 'b']) {
      const retry = http.expectOne(`${API}/api/v1/${n}`);
      expect(retry.request.headers.get('Authorization')).toBe('Bearer access-2');
      expect(retry.request.withCredentials).toBe(false);
      retry.flush({ n });
    }
    await both;
  });

  it('does not sign the user out when the refresh cannot reach the server', async () => {
    TestBed.inject(SessionHint).remember();
    TestBed.inject(SessionStore).set({
      id: 'u1',
      email: 'a@b.test',
      displayName: 'a',
      roles: [],
      permissions: [],
    });
    TestBed.inject(AuthTokenStore).set('old', null);
    const call = firstValueFrom(TestBed.inject(HttpClient).get(`api/v1/a`, api())).catch(
      (e: { status: number }) => e.status,
    );
    http.expectOne(`${API}/api/v1/a`).flush({}, { status: 401, statusText: 'x' });
    await tick();
    http.expectOne(REFRESH).error(new ProgressEvent('error'));
    expect(await call).toBe(0);
    expect(TestBed.inject(SessionStore).isAuthenticated()).toBe(true);
  });

  it('sends the session cookie only with sign-in and sign-out', () => {
    const client = TestBed.inject(HttpClient);
    for (const path of ['auth/login', 'auth/logout', 'projects']) {
      client.post(`api/v1/${path}`, {}, api()).subscribe();
      const request = http.expectOne(`${API}/api/v1/${path}`);
      expect(request.request.withCredentials, path).toBe(path !== 'projects');
      request.flush({});
    }
  });

  it('remembers the exact protected URL, with its query and fragment', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/app/projects/p1/plans/x?level=1#rooms');
    const tree = router.parseUrl(router.url);
    expect(tree.queryParams['returnUrl']).toBe('/app/projects/p1/plans/x?level=1#rooms');
  });

  it('calls a local API on the same hostname as the page so the cookie is first-party', () => {
    expect(alignLoopbackHost('http://127.0.0.1:5382', 'localhost')).toBe('http://localhost:5382');
    expect(alignLoopbackHost('http://localhost:5382', '127.0.0.1')).toBe('http://127.0.0.1:5382');
    expect(alignLoopbackHost('https://api.example.com', 'localhost')).toBe(
      'https://api.example.com',
    );
    expect(alignLoopbackHost('http://127.0.0.1:5382', 'app.example.com')).toBe(
      'http://127.0.0.1:5382',
    );
    expect(alignLoopbackHost('', 'localhost')).toBe('');
  });
});
