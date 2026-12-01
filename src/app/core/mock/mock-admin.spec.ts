import { HttpClient, HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TEST_ENV, runtimeConfigStub } from '../../../testing/core-test-providers';
import { AppError } from '../api/app-error';
import { IS_API_REQUEST } from '../api/http-context';
import { AuthTokenStore } from '../auth/auth-token.store';
import { BUILD_ENV } from '../config/build-env.token';
import { RuntimeConfigService } from '../config/runtime-config.service';
import { buildApiInterceptors } from '../http';
import { resetMockState } from './mock-backend';
import { DEMO_PASSWORD } from './mock-auth';

interface Page {
  items: Record<string, unknown>[];
  total: number;
}

/** The demo admin API must follow the contract rules the real pages rely on. */
describe('mock admin API (demo data)', () => {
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
  const fail = (p: Promise<unknown>) => p.catch((e: unknown) => e as AppError) as Promise<AppError>;
  const login = async (email: string, password = DEMO_PASSWORD) => {
    const r = (await call('POST', 'api/v1/auth/login', { email, password })) as {
      accessToken: string;
    };
    TestBed.inject(AuthTokenStore).set(r.accessToken, null);
  };

  it('answers 403 PERMISSION_DENIED to customers and staff, and 401 to nobody', async () => {
    await login('customer@demo.test');
    const customer = await fail(call('GET', 'api/v1/admin/dashboard'));
    expect(customer.kind).toBe('forbidden');
    expect(customer.code).toBe('PERMISSION_DENIED');
    await login('staff@demo.test');
    expect((await fail(call('GET', 'api/v1/admin/accounts'))).code).toBe('PERMISSION_DENIED');
    TestBed.inject(AuthTokenStore).clear();
    expect((await fail(call('GET', 'api/v1/admin/accounts'))).kind).toBe('unauthorized');
  });

  it('pages, searches and filters the account list for an admin', async () => {
    await login('admin@demo.test');
    const all = (await call('GET', 'api/v1/admin/accounts?pageSize=2&page=1')) as Page;
    expect(all.items).toHaveLength(2);
    expect(all.total).toBeGreaterThanOrEqual(5);
    const customers = (await call('GET', 'api/v1/admin/customers')) as Page;
    expect(customers.items.every((a) => (a['roles'] as string[]).length === 0)).toBe(true);
    const found = (await call('GET', 'api/v1/admin/accounts?search=staff-temp')) as Page;
    expect(found.items.map((a) => a['email'])).toEqual(['staff-temp@demo.test']);
  });

  it('suspends an account, ends its sessions and blocks its sign-in until activated', async () => {
    await login('customer@demo.test');
    const customerToken = TestBed.inject(AuthTokenStore).accessToken()!;
    await login('admin@demo.test');
    const list = (await call('GET', 'api/v1/admin/accounts?search=customer@')) as Page;
    const id = list.items[0]!['userId'] as string;
    const empty = await fail(call('POST', `api/v1/admin/accounts/${id}/suspend`, { reason: '' }));
    expect(empty.kind).toBe('validation');
    await call('POST', `api/v1/admin/accounts/${id}/suspend`, { reason: 'Reported for abuse' });
    TestBed.inject(AuthTokenStore).set(customerToken, null);
    expect((await fail(call('GET', 'api/v1/users/me/access'))).kind).toBe('unauthorized');
    expect((await fail(login('customer@demo.test'))).code).toBe('ACCOUNT_SUSPENDED');
    await login('admin@demo.test');
    await call('POST', `api/v1/admin/accounts/${id}/activate`, { reason: 'Resolved' });
    await login('customer@demo.test');
  });

  it('cannot suspend yourself', async () => {
    await login('admin@demo.test');
    const me = (await call('GET', 'api/v1/admin/accounts?search=admin@')) as Page;
    const id = me.items[0]!['userId'];
    const e = await fail(
      call('POST', `api/v1/admin/accounts/${id}/suspend`, { reason: 'Because' }),
    );
    expect(e.kind).toBe('conflict');
  });

  it('creates staff, edits modules with version checking, and issues a temporary password', async () => {
    await login('admin@demo.test');
    const created = (await call('POST', 'api/v1/admin/staff', {
      email: 'New.Person@demo.test',
      fullName: 'New Person',
      modules: ['REPORTS'],
    })) as { userId: string; invitationSent: boolean };
    expect(created.invitationSent).toBe(true);
    const dup = await fail(
      call('POST', 'api/v1/admin/staff', { email: 'new.person@demo.test', modules: [] }),
    );
    expect(dup.kind).toBe('conflict');
    const bad = await fail(call('POST', 'api/v1/admin/staff', { email: 'bad', modules: [] }));
    expect(bad.kind).toBe('validation');

    const row = ((await call('GET', 'api/v1/admin/staff')) as Page).items.find(
      (s) => s['userId'] === created.userId,
    )!;
    expect(row['scopeVersion']).toBe(1);
    const stale = await fail(
      call('PUT', `api/v1/admin/staff/${created.userId}/modules`, {
        modules: ['SURVEYS'],
        expectedScopeVersion: 99,
      }),
    );
    expect(stale.kind).toBe('conflict');
    const updated = (await call('PUT', `api/v1/admin/staff/${created.userId}/modules`, {
      modules: ['SURVEYS'],
      expectedScopeVersion: 1,
    })) as { modules: string[]; scopeVersion: number };
    expect(updated).toMatchObject({ modules: ['SURVEYS'], scopeVersion: 2 });

    const temp = (await call(
      'POST',
      `api/v1/admin/staff/${created.userId}/temporary-password`,
      {},
    )) as { temporaryPassword: string; mustChangePassword: boolean };
    expect(temp.mustChangePassword).toBe(true);
    await login('new.person@demo.test', temp.temporaryPassword);
    const access = (await call('GET', 'api/v1/users/me/access')) as {
      mustChangePassword: boolean;
    };
    expect(access.mustChangePassword).toBe(true);
  });

  it('only knows the real monitoring kinds', async () => {
    await login('admin@demo.test');
    expect(((await call('GET', 'api/v1/admin/monitoring/generation-jobs')) as Page).total).toBe(1);
    expect((await fail(call('GET', 'api/v1/admin/monitoring/land'))).kind).toBe('not-found');
  });
});
