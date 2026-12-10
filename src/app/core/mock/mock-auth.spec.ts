import { HttpClient, HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TEST_ENV, runtimeConfigStub } from '../../../testing/core-test-providers';
import { AppError } from '../api/app-error';
import { BUILD_ENV } from '../config/build-env.token';
import { RuntimeConfigService } from '../config/runtime-config.service';
import { buildApiInterceptors } from '../http';
import { IS_API_REQUEST } from '../api/http-context';
import { AccessService } from '../auth/access.service';
import { AuthTokenStore } from '../auth/auth-token.store';
import { resetMockState } from './mock-backend';
import { DEMO_PASSWORD } from './mock-auth';

/** The mock build must behave like the verified contract, so the golden-rule journeys can run on it. */
describe('mock backend (demo data)', () => {
  beforeEach(() => resetMockState());

  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: BUILD_ENV, useValue: { ...TEST_ENV, useMocks: true } },
        { provide: RuntimeConfigService, useValue: runtimeConfigStub() },
        provideHttpClient(withInterceptors(buildApiInterceptors(true))),
      ],
    }),
  );

  const call = (method: string, path: string, body?: object) =>
    firstValueFrom(
      TestBed.inject(HttpClient).request(method, path, {
        body,
        context: new HttpContext().set(IS_API_REQUEST, true),
      }),
    );
  const login = async (email: string, password = DEMO_PASSWORD) => {
    const r = (await call('POST', 'api/v1/auth/login', { email, password })) as {
      accessToken: string;
    };
    TestBed.inject(AuthTokenStore).set(r.accessToken, null);
    return r;
  };
  const error = (p: Promise<unknown>) => p.catch((e: unknown) => e as AppError);

  it('rejects a wrong password with 401', async () => {
    const e = (await error(login('admin@demo.test', 'wrong'))) as AppError;
    expect(e.kind).toBe('unauthorized');
  });

  it.each([
    ['customer@demo.test', 'CUSTOMER', []],
    ['admin@demo.test', 'ADMIN', ['ADMIN']],
    ['staff@demo.test', 'STAFF', ['STAFF']],
    ['architect@demo.test', 'ARCHITECT', ['ARCHITECT']],
  ])('%s lands in %s according to /users/me/access', async (email, area, roles) => {
    await login(email);
    const access = TestBed.inject(AccessService);
    const profile = await firstValueFrom(access.load());
    expect(profile.homeArea).toBe(area);
    expect(profile.roles).toEqual(roles);
    expect(profile.mustChangePassword).toBe(false);
  });

  it('gives staff only their assigned modules and admins all nine', async () => {
    await login('staff@demo.test');
    const staff = await firstValueFrom(TestBed.inject(AccessService).load());
    expect(staff.modules).toEqual([
      'PROJECTS',
      'REGULATORY_CONSTRAINTS',
      'REQUIREMENT_CATALOGUE',
      'SYSTEM_POLICIES',
    ]);
    await login('admin@demo.test');
    const admin = await firstValueFrom(TestBed.inject(AccessService).load());
    expect(admin.modules).toHaveLength(9);
  });

  it('blocks a temporary-password account everywhere except access, password and logout', async () => {
    await login('staff-temp@demo.test', 'Temporary-Pass-12345');
    const profile = await firstValueFrom(TestBed.inject(AccessService).load());
    expect(profile.mustChangePassword).toBe(true);
    const blocked = (await error(call('GET', 'api/v1/users/me/security'))) as AppError;
    expect(blocked.kind).toBe('forbidden');
    expect(blocked.code).toBe('PASSWORD_CHANGE_REQUIRED');
  });

  it('changes the password, ends the sessions and accepts the new password', async () => {
    await login('staff-temp@demo.test', 'Temporary-Pass-12345');
    const wrong = (await error(
      call('POST', 'api/v1/users/me/password', {
        currentPassword: 'nope',
        newPassword: 'BrandNewPass-1',
        confirmPassword: 'BrandNewPass-1',
      }),
    )) as AppError;
    expect(wrong.code).toBe('CURRENT_PASSWORD_INCORRECT');
    await call('POST', 'api/v1/users/me/password', {
      currentPassword: 'Temporary-Pass-12345',
      newPassword: 'BrandNewPass-1',
      confirmPassword: 'BrandNewPass-1',
    });
    const stale = (await error(call('GET', 'api/v1/users/me/access'))) as AppError;
    expect(stale.kind).toBe('unauthorized');
    await login('staff-temp@demo.test', 'BrandNewPass-1');
    const profile = await firstValueFrom(TestBed.inject(AccessService).load());
    expect(profile.mustChangePassword).toBe(false);
  });

  it('answers 404 for anything that is not in the demo data', async () => {
    const e = (await error(call('GET', 'api/v1/does-not-exist'))) as AppError;
    expect(e.kind).toBe('not-found');
  });
});
