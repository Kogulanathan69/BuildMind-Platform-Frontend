import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { TEST_API_BASE, provideCoreHttpTesting } from '../../../testing/core-test-providers';
import { AppError } from '../../core/api/app-error';
import { listContracts } from '../../core/api/contract-status';
import { AdminApi } from './admin-api';
import { ADMIN_CONTRACTS, REGULATION_CONTRACTS, RULE_V3_CONTRACTS } from './admin.contracts';

const U = '00000000-0000-4000-8000-000000000009';
const account = {
  userId: U,
  email: 'a@x.invalid',
  fullName: null,
  isActive: true,
  createdAtUtc: '2026-11-01T00:00:00Z',
  roles: [],
  projectCount: 1,
};
const staff = {
  userId: U,
  email: 's@x.invalid',
  fullName: 'S',
  isActive: true,
  modules: ['PROJECTS'],
  scopeVersion: 3,
  createdAtUtc: '2026-11-01T00:00:00Z',
};

describe('AdminApi', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [...provideCoreHttpTesting()] }));
  const api = () => TestBed.inject(AdminApi);
  const http = () => TestBed.inject(HttpTestingController);
  const url = (p: string) => `${TEST_API_BASE}/api/v1/admin/${p}`;

  it('declares every admin operation as VERIFIED with develop evidence', () => {
    const declared = listContracts().filter(
      (c) => c.id.startsWith('admin.') && !c.id.startsWith('admin.v3.'),
    );
    expect(declared.length).toBe(
      Object.keys(ADMIN_CONTRACTS).length + Object.keys(REGULATION_CONTRACTS).length,
    );
    for (const c of declared) {
      expect(c.status).toBe('VERIFIED');
      expect(c.evidence).toContain('develop');
    }
  });

  it('verifies the V3 rule-version operations against the live backend', () => {
    const v3 = listContracts().filter((c) => c.id.startsWith('admin.v3.'));
    expect(v3.length).toBe(Object.keys(RULE_V3_CONTRACTS).length);
    for (const c of v3) {
      expect(c.status).toBe('VERIFIED');
      expect(c.method).toBeTruthy();
      expect(c.path).toContain('/api/v1/admin/v3/rules');
      expect(c.evidence).toContain('bm-v3-int');
    }
  });

  it('lists accounts with only the filters that were set', async () => {
    const done = firstValueFrom(
      api().accounts({ page: 2, pageSize: 25, search: 'ann', status: '', sort: '-email' }),
    );
    const req = http().expectOne((r) => r.url === url('accounts'));
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('search')).toBe('ann');
    expect(req.request.params.get('sort')).toBe('-email');
    expect(req.request.params.has('status')).toBe(false);
    req.flush({ items: [account], page: 2, pageSize: 25, total: 26 });
    expect((await done).total).toBe(26);
  });

  it('uses the customers endpoint for the customers list', async () => {
    const done = firstValueFrom(api().accounts({ page: 1 }, true));
    http()
      .expectOne((r) => r.url === url('customers'))
      .flush({ items: [], page: 1, pageSize: 25, total: 0 });
    expect((await done).items).toEqual([]);
  });

  it('sends the reason when suspending and activating', async () => {
    const a = firstValueFrom(api().setAccountActive(U, false, 'Abuse reported'));
    const suspend = http().expectOne(url(`accounts/${U}/suspend`));
    expect(suspend.request.method).toBe('POST');
    expect(suspend.request.body).toEqual({ reason: 'Abuse reported' });
    suspend.flush({ ...account, isActive: false });
    expect((await a).isActive).toBe(false);

    const b = firstValueFrom(api().setAccountActive(U, true, 'Resolved'));
    http()
      .expectOne(url(`accounts/${U}/activate`))
      .flush(account);
    await b;
  });

  it('grants and revokes a role', async () => {
    const done = firstValueFrom(api().setRole(U, 'ARCHITECT', true));
    const req = http().expectOne(url(`accounts/${U}/roles`));
    expect(req.request.body).toEqual({ role: 'ARCHITECT', granted: true });
    req.flush({ role: 'ARCHITECT', granted: true, changed: true });
    expect((await done).changed).toBe(true);
  });

  it('creates staff with an email invitation, never a password', async () => {
    const done = firstValueFrom(
      api().createStaff({ email: 'new@x.invalid', modules: ['PROJECTS', 'SURVEYS'] }),
    );
    const req = http().expectOne(url('staff'));
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ email: 'new@x.invalid', modules: ['PROJECTS', 'SURVEYS'] });
    expect(JSON.stringify(req.request.body)).not.toMatch(/password/i);
    req.flush(
      { userId: U, invitationSent: true, invitationExpiresAtUtc: null },
      { status: 201, statusText: 'Created' },
    );
    expect((await done).invitationSent).toBe(true);
  });

  it('sends expectedScopeVersion when changing staff modules and surfaces a 409', async () => {
    const done = firstValueFrom(api().setStaffModules(U, ['REPORTS'], 3)).catch(
      (e: unknown) => e as AppError,
    );
    const req = http().expectOne(url(`staff/${U}/modules`));
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ modules: ['REPORTS'], expectedScopeVersion: 3 });
    req.flush({ status: 409, code: 'CONFLICT' }, { status: 409, statusText: 'Conflict' });
    const error = (await done) as AppError;
    expect(error.kind).toBe('conflict');
    expect(error.code).toBe('CONFLICT');
  });

  it('reads the temporary password and the staff list', async () => {
    const list = firstValueFrom(api().staff({ page: 1, pageSize: 25 }));
    http()
      .expectOne((r) => r.url === url('staff'))
      .flush({ items: [staff], page: 1, pageSize: 25, total: 1 });
    expect((await list).items[0]?.scopeVersion).toBe(3);

    const pwd = firstValueFrom(api().issueTemporaryPassword(U));
    http()
      .expectOne(url(`staff/${U}/temporary-password`))
      .flush({ userId: U, temporaryPassword: 'Temp-1', mustChangePassword: true });
    expect((await pwd).temporaryPassword).toBe('Temp-1');
  });

  it('maps PERMISSION_DENIED to a forbidden error and rejects a malformed body', async () => {
    const denied = firstValueFrom(api().dashboard()).catch((e: unknown) => e as AppError);
    http()
      .expectOne(url('dashboard'))
      .flush({ status: 403, code: 'PERMISSION_DENIED' }, { status: 403, statusText: 'Forbidden' });
    const e1 = (await denied) as AppError;
    expect(e1.kind).toBe('forbidden');
    expect(e1.code).toBe('PERMISSION_DENIED');

    const bad = firstValueFrom(api().modules()).catch((e: unknown) => e as AppError);
    http().expectOne(url('modules')).flush({ roles: 'ADMIN' });
    expect(((await bad) as AppError).kind).toBe('contract');
  });
});
