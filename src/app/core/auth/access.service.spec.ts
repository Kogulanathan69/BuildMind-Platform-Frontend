import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, UrlSegment, UrlTree, provideRouter } from '@angular/router';
import { firstValueFrom, isObservable, Observable } from 'rxjs';
import { TEST_API_BASE, provideCoreHttpTesting } from '../../../testing/core-test-providers';
import { AppError } from '../api/app-error';
import {
  AccessProfile,
  AccessService,
  areaOfUrl,
  homePathFor,
  profileCan,
  resolveLandingUrl,
} from './access.service';
import { roleGuard } from './auth.guards';
import { SessionStore } from './session.store';

const profile = (over: Partial<AccessProfile> = {}): AccessProfile => ({
  userId: 'u1',
  roles: [],
  modules: [],
  mustChangePassword: false,
  homeArea: 'CUSTOMER',
  ...over,
});

const ACCESS_URL = `${TEST_API_BASE}/api/v1/users/me/access`;

describe('access helpers', () => {
  it.each([
    ['/admin/accounts', 'ADMIN'],
    ['/staff/tasks?x=1', 'STAFF'],
    ['/architect', 'ARCHITECT'],
    ['/app/projects/7', 'CUSTOMER'],
    ['/about', null],
    ['/', null],
  ])('areaOfUrl(%s) = %s', (url, area) => expect(areaOfUrl(url)).toBe(area));

  it('maps every home area to its landing path', () => {
    expect(homePathFor('ADMIN')).toBe('/admin');
    expect(homePathFor('STAFF')).toBe('/staff');
    expect(homePathFor('ARCHITECT')).toBe('/architect');
    expect(homePathFor('CUSTOMER')).toBe('/app/dashboard');
  });

  it('profileCan allows customer pages to any user and other areas only by role', () => {
    expect(profileCan(null, 'CUSTOMER')).toBe(false);
    expect(profileCan(profile(), 'CUSTOMER')).toBe(true);
    expect(profileCan(profile(), 'ADMIN')).toBe(false);
    expect(profileCan(profile({ roles: ['ADMIN'], homeArea: 'ADMIN' }), 'ADMIN')).toBe(true);
    expect(profileCan(profile({ roles: ['STAFF'], homeArea: 'STAFF' }), 'ADMIN')).toBe(false);
  });

  describe('resolveLandingUrl', () => {
    it('sends a temporary-password account to change it, whatever the return URL', () => {
      const p = profile({ mustChangePassword: true, roles: ['STAFF'], homeArea: 'STAFF' });
      expect(resolveLandingUrl(p, '/staff/tasks')).toBe('/auth/change-password');
    });

    it('goes to the home area when there is no return URL', () => {
      expect(resolveLandingUrl(profile({ roles: ['ADMIN'], homeArea: 'ADMIN' }), '')).toBe(
        '/admin',
      );
      expect(resolveLandingUrl(profile({ roles: ['STAFF'], homeArea: 'STAFF' }), '')).toBe(
        '/staff',
      );
      expect(resolveLandingUrl(profile({ roles: ['ARCHITECT'], homeArea: 'ARCHITECT' }), '')).toBe(
        '/architect',
      );
      expect(resolveLandingUrl(profile(), '')).toBe('/app/dashboard');
    });

    it('honours a return URL only inside an area the user may use', () => {
      const customer = profile();
      expect(resolveLandingUrl(customer, '/app/projects/7')).toBe('/app/projects/7');
      expect(resolveLandingUrl(customer, '/about')).toBe('/about');
      expect(resolveLandingUrl(customer, '/admin/accounts')).toBe('/app/dashboard');
      const staff = profile({ roles: ['STAFF'], homeArea: 'STAFF' });
      expect(resolveLandingUrl(staff, '/staff/tasks')).toBe('/staff/tasks');
      expect(resolveLandingUrl(staff, '/admin')).toBe('/staff');
    });
  });
});

describe('AccessService', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [...provideCoreHttpTesting()] }));

  const body = {
    userId: 'u1',
    roles: ['STAFF'],
    modules: ['PROJECTS', 'SYSTEM_POLICIES'],
    mustChangePassword: false,
    homeArea: 'STAFF',
  };

  it('loads roles and modules only from /users/me/access and exposes signals', async () => {
    const access = TestBed.inject(AccessService);
    const ctrl = TestBed.inject(HttpTestingController);
    expect(access.profile()).toBeNull();
    const done = firstValueFrom(access.load());
    ctrl.expectOne(ACCESS_URL).flush(body);
    await done;
    expect(access.homeArea()).toBe('STAFF');
    expect(access.roles()).toEqual(['STAFF']);
    expect(access.modules()).toEqual(['PROJECTS', 'SYSTEM_POLICIES']);
    expect(access.canView('PROJECTS')).toBe(true);
    expect(access.canView('CUSTOMERS')).toBe(false);
    expect(access.can('STAFF')).toBe(true);
    expect(access.can('ADMIN')).toBe(false);
    ctrl.verify();
  });

  it('rejects a response that does not match the contract', async () => {
    const access = TestBed.inject(AccessService);
    const ctrl = TestBed.inject(HttpTestingController);
    const done = firstValueFrom(access.load()).catch((e: unknown) => e as AppError);
    ctrl.expectOne(ACCESS_URL).flush({ ...body, homeArea: 'SUPERUSER' });
    expect(((await done) as AppError).kind).toBe('contract');
    expect(access.profile()).toBeNull();
  });

  it('forgets the profile when the session ends', async () => {
    const access = TestBed.inject(AccessService);
    const session = TestBed.inject(SessionStore);
    const ctrl = TestBed.inject(HttpTestingController);
    session.set({ id: 'u1', email: 'a@x.invalid', displayName: 'A', roles: [], permissions: [] });
    const done = firstValueFrom(access.load());
    ctrl.expectOne(ACCESS_URL).flush(body);
    await done;
    TestBed.tick();
    expect(access.profile()).not.toBeNull();
    session.clear();
    TestBed.tick();
    expect(access.profile()).toBeNull();
  });
});

describe('roleGuard', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [provideRouter([]), ...provideCoreHttpTesting()],
    }),
  );

  const run = (area: Parameters<typeof roleGuard>[0]) =>
    TestBed.runInInjectionContext(() =>
      roleGuard(area)(
        {},
        [new UrlSegment('x', {})],
        {} as Parameters<ReturnType<typeof roleGuard>>[2],
      ),
    );
  const resolve = async (result: ReturnType<typeof run>, flush?: () => void) => {
    if (!isObservable(result)) return result;
    const pending = firstValueFrom(result as Observable<boolean | UrlTree>);
    flush?.();
    return pending;
  };
  const url = (r: unknown) => TestBed.inject(Router).serializeUrl(r as UrlTree);
  const flushAccess = (b: object) => () =>
    TestBed.inject(HttpTestingController).expectOne(ACCESS_URL).flush(b);

  it('lets an admin into /admin and a customer is sent to /forbidden', async () => {
    const admin = await resolve(
      run('ADMIN'),
      flushAccess({
        userId: 'a',
        roles: ['ADMIN'],
        modules: [],
        mustChangePassword: false,
        homeArea: 'ADMIN',
      }),
    );
    expect(admin).toBe(true);
    TestBed.inject(AccessService).clear();
    const customer = await resolve(
      run('ADMIN'),
      flushAccess({
        userId: 'c',
        roles: [],
        modules: [],
        mustChangePassword: false,
        homeArea: 'CUSTOMER',
      }),
    );
    expect(url(customer)).toBe('/forbidden');
  });

  it('keeps staff out of /admin and architects out of /staff', async () => {
    const staff = await resolve(
      run('ADMIN'),
      flushAccess({
        userId: 's',
        roles: ['STAFF'],
        modules: ['PROJECTS'],
        mustChangePassword: false,
        homeArea: 'STAFF',
      }),
    );
    expect(url(staff)).toBe('/forbidden');
    // The profile is now known, so no second request is made.
    expect(url(await resolve(run('ARCHITECT')))).toBe('/forbidden');
    expect(await resolve(run('STAFF'))).toBe(true);
  });

  it('sends a temporary-password account to change its password first', async () => {
    const result = await resolve(
      run('STAFF'),
      flushAccess({
        userId: 's',
        roles: ['STAFF'],
        modules: [],
        mustChangePassword: true,
        homeArea: 'STAFF',
      }),
    );
    expect(url(result)).toBe('/auth/change-password');
  });

  it('denies the area when the access profile cannot be loaded', async () => {
    const pending = resolve(run('ADMIN'));
    TestBed.inject(HttpTestingController)
      .expectOne(ACCESS_URL)
      .flush({ status: 500 }, { status: 500, statusText: 'Server Error' });
    expect(url(await pending)).toBe('/forbidden');
  });
});
