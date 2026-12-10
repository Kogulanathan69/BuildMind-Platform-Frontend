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

type Obj = Record<string, unknown>;
interface Page extends Obj {
  items: Obj[];
  total: number;
}

/** The demo staff API must follow the develop rules: own tasks only, modules, writes are proposals. */
describe('mock staff API (demo data)', () => {
  beforeEach(() => localStorage.clear());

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
    ) as Promise<Obj>;
  const fail = (p: Promise<unknown>) => p.catch((e: unknown) => e as AppError) as Promise<AppError>;
  const login = async (email: string, password = DEMO_PASSWORD) => {
    const r = (await call('POST', 'api/v1/auth/login', { email, password })) as {
      accessToken: string;
    };
    TestBed.inject(AuthTokenStore).set(r.accessToken, null);
  };
  const S = 'api/v1/staff/';
  const POLICY_PROPOSAL = {
    module: 'SYSTEM_POLICIES',
    targetType: 'SYSTEM_POLICY',
    targetKey: 'support.contact',
    changeType: 'UPDATE',
    baseVersion: 1,
    payload: { email: 'help@example.invalid' },
  };

  it('denies customers and admins without the STAFF role, and an unauthenticated caller', async () => {
    await login('customer@demo.test');
    expect((await fail(call('GET', S + 'dashboard'))).code).toBe('PERMISSION_DENIED');
    await login('admin@demo.test');
    expect((await fail(call('GET', S + 'tasks'))).code).toBe('PERMISSION_DENIED');
    TestBed.inject(AuthTokenStore).clear();
    expect((await fail(call('GET', S + 'tasks'))).kind).toBe('unauthorized');
  });

  it("reports only the staff member's own tasks and proposals on the dashboard", async () => {
    await login('staff@demo.test');
    const d = (await call('GET', S + 'dashboard')) as Obj;
    expect(d['modules']).toEqual([
      'PROJECTS',
      'REGULATORY_CONSTRAINTS',
      'REQUIREMENT_CATALOGUE',
      'SYSTEM_POLICIES',
    ]);
    expect(d['tasks']).toEqual({ open: 1, inProgress: 1, escalated: 0 });
    expect(d['pendingProposals']).toBe(2);
  });

  it('lets staff move their task but never cancel it, and requires a reason to escalate', async () => {
    await login('staff@demo.test');
    const list = (await call('GET', S + 'tasks?status=OPEN')) as Page;
    const t = list.items[0]!;
    const url = `${S}tasks/${t['taskId']}/status`;
    expect(
      (await fail(call('POST', url, { status: 'CANCELLED', expectedVersion: t['version'] }))).code,
    ).toBe('PERMISSION_DENIED');
    expect(
      (await fail(call('POST', url, { status: 'ESCALATED', expectedVersion: t['version'] }))).code,
    ).toBe('ESCALATION_REASON_REQUIRED');
    expect((await fail(call('POST', url, { status: 'DONE', expectedVersion: 99 }))).code).toBe(
      'STALE_TASK_VERSION',
    );
    const moved = await call('POST', url, {
      status: 'ESCALATED',
      expectedVersion: t['version'],
      note: 'Unreadable scale bar',
    });
    expect(moved['status']).toBe('ESCALATED');
    const detail = (await call('GET', `${S}tasks/${t['taskId']}`)) as { notes: Obj[] };
    expect(detail.notes.map((n) => n['body'])).toContain('Unreadable scale bar');
  });

  it('adds notes, and reviews a project only for an active task that has one', async () => {
    await login('staff@demo.test');
    const all = (await call('GET', S + 'tasks')) as Page;
    const withProject = all.items.find((t) => t['projectId'])!;
    const without = all.items.find((t) => !t['projectId'])!;
    expect(
      (await fail(call('POST', `${S}tasks/${withProject['taskId']}/notes`, { body: ' ' }))).code,
    ).toBe('NOTE_INVALID');
    const note = await call('POST', `${S}tasks/${withProject['taskId']}/notes`, {
      body: 'Looks fine',
    });
    expect(note['kind']).toBe('NOTE');
    expect(
      (
        await fail(
          call('POST', `${S}tasks/${withProject['taskId']}/project-review`, { purpose: '' }),
        )
      ).code,
    ).toBe('PURPOSE_REQUIRED');
    expect(
      (
        await fail(
          call('POST', `${S}tasks/${without['taskId']}/project-review`, { purpose: 'Why' }),
        )
      ).code,
    ).toBe('TASK_HAS_NO_PROJECT');
    const review = await call('POST', `${S}tasks/${withProject['taskId']}/project-review`, {
      purpose: 'Check the survey',
    });
    expect(review['projectId']).toBe(withProject['projectId']);
  });

  it('answers 404 for a task assigned to someone else', async () => {
    await login('staff@demo.test');
    expect((await fail(call('GET', S + 'tasks/40000000-0000-4000-8000-0000000000ff'))).kind).toBe(
      'not-found',
    );
  });

  it('turns every write into a pending proposal that changes nothing until an admin approves it', async () => {
    await login('staff@demo.test');
    const created = await call('POST', S + 'proposals', POLICY_PROPOSAL);
    expect(created).toMatchObject({ status: 'PENDING', changeType: 'UPDATE', baseVersion: 1 });
    const before = (await call('GET', S + 'policies')) as { policies: Obj[] };
    expect(before.policies.find((p) => p['key'] === 'support.contact')!['version']).toBe(1);

    await login('admin@demo.test');
    const approved = await call('POST', `api/v1/admin/proposals/${created['proposalId']}/approve`, {
      expectedRowVersion: 1,
    });
    expect(approved['status']).toBe('APPLIED');
    await login('staff@demo.test');
    const after = (await call('GET', S + 'policies')) as { policies: Obj[] };
    const policy = after.policies.find((p) => p['key'] === 'support.contact')!;
    expect(policy['version']).toBe(2);
    expect(policy['valueJson']).toBe('{"email":"help@example.invalid"}');
  });

  it('marks a proposal Stale when the record changed before approval', async () => {
    await login('staff@demo.test');
    const a = await call('POST', S + 'proposals', POLICY_PROPOSAL);
    const b = await call('POST', S + 'proposals', {
      ...POLICY_PROPOSAL,
      payload: { email: 'other@example.invalid' },
    });
    await login('admin@demo.test');
    await call('POST', `api/v1/admin/proposals/${a['proposalId']}/approve`, {
      expectedRowVersion: 1,
    });
    const stale = await fail(
      call('POST', `api/v1/admin/proposals/${b['proposalId']}/approve`, { expectedRowVersion: 1 }),
    );
    expect(stale.code).toBe('STALE_PROPOSAL');
    await login('staff@demo.test');
    const mine = (await call('GET', S + 'proposals?status=STALE')) as Page;
    expect(mine.items.map((p) => p['proposalId'])).toContain(b['proposalId']);
  });

  it("validates proposals like the backend and limits them to the staff member's modules", async () => {
    await login('staff@demo.test');
    const post = (over: Obj) =>
      fail(call('POST', S + 'proposals', { ...POLICY_PROPOSAL, ...over }));
    expect((await post({ module: 'REPORTS' })).code).toBe('PERMISSION_DENIED');
    expect((await post({ targetType: 'REQUIREMENT_CATALOGUE_DRAFT' })).code).toBe(
      'TARGET_TYPE_UNSUPPORTED',
    );
    expect((await post({ changeType: 'UPSERT' })).code).toBe('CHANGE_TYPE_INVALID');
    expect((await post({ targetKey: ' ' })).code).toBe('TARGET_KEY_INVALID');
    expect((await post({ baseVersion: undefined })).code).toBe('BASE_VERSION_REQUIRED');
    expect((await post({ payload: undefined })).code).toBe('PAYLOAD_INVALID');
    expect((await post({ targetKey: 'No' })).code).toBe('POLICY_KEY_INVALID');
    const del = await call('POST', S + 'proposals', {
      module: 'SYSTEM_POLICIES',
      targetType: 'SYSTEM_POLICY',
      targetKey: 'review.cadence',
      changeType: 'DELETE',
      baseVersion: 3,
    });
    expect(del['payloadJson']).toBe('null');
  });

  it('withdraws only a pending proposal of your own, with the row version', async () => {
    await login('staff@demo.test');
    const created = await call('POST', S + 'proposals', POLICY_PROPOSAL);
    const url = `${S}proposals/${created['proposalId']}/withdraw`;
    expect((await fail(call('POST', url, { expectedRowVersion: 99 }))).code).toBe(
      'STALE_PROPOSAL_VERSION',
    );
    const withdrawn = await call('POST', url, { expectedRowVersion: 1 });
    expect(withdrawn['status']).toBe('WITHDRAWN');
    expect((await fail(call('POST', url, { expectedRowVersion: 2 }))).code).toBe(
      'PROPOSAL_NOT_PENDING',
    );
    expect(
      (
        await fail(
          call('POST', `${S}proposals/30000000-0000-4000-8000-0000000000ff/withdraw`, {
            expectedRowVersion: 1,
          }),
        )
      ).kind,
    ).toBe('not-found');
  });

  it('shows module views only for held modules', async () => {
    await login('staff@demo.test');
    expect(((await call('GET', S + 'monitoring/projects')) as Page).total).toBe(1);
    expect((await fail(call('GET', S + 'monitoring/surveys'))).code).toBe('PERMISSION_DENIED');
    expect((await fail(call('GET', S + 'monitoring/land'))).code).toBe('PERMISSION_DENIED');
    expect(
      ((await call('GET', S + 'regulatory-constraints')) as { constraintSets: Obj[] })
        .constraintSets,
    ).toHaveLength(1);
    expect(
      ((await call('GET', S + 'regulations/rule-candidates')) as { candidates: Obj[] }).candidates
        .length,
    ).toBeGreaterThan(0);
  });

  it('refuses everything while a temporary password is pending', async () => {
    await login('staff-temp@demo.test', 'Temporary-Pass-12345');
    expect((await fail(call('GET', S + 'dashboard'))).code).toBe('PASSWORD_CHANGE_REQUIRED');
  });
});
