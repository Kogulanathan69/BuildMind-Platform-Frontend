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

interface Item extends Record<string, unknown> {
  proposalId: string;
  rowVersion: number;
  taskId: string;
  version: number;
  status: string;
  key: string;
}
interface Page {
  items: Item[];
  total: number;
}

/** The demo operations API must follow the same rules (versions, codes) the real pages rely on. */
describe('mock admin operations (demo data)', () => {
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
  const login = async (email: string) => {
    const r = (await call('POST', 'api/v1/auth/login', { email, password: DEMO_PASSWORD })) as {
      accessToken: string;
    };
    TestBed.inject(AuthTokenStore).set(r.accessToken, null);
  };

  it('denies non-admins, and counts pending proposals and open tasks on the dashboard', async () => {
    await login('staff@demo.test');
    expect((await fail(call('GET', 'api/v1/admin/proposals'))).code).toBe('PERMISSION_DENIED');
    await login('admin@demo.test');
    const dash = (await call('GET', 'api/v1/admin/dashboard')) as {
      pendingProposals: number;
      openTasks: number;
    };
    expect(dash).toMatchObject({ pendingProposals: 2, openTasks: 2 });
  });

  it('approves a proposal, applies it to the policy, and rejects a re-review', async () => {
    await login('admin@demo.test');
    const list = (await call('GET', 'api/v1/admin/proposals?status=PENDING')) as Page;
    const p = list.items.find((i) => i['targetKey'] === 'support.contact')!;
    const wrong = await fail(
      call('POST', `api/v1/admin/proposals/${p.proposalId}/approve`, { expectedRowVersion: 99 }),
    );
    expect(wrong.code).toBe('STALE_PROPOSAL_VERSION');
    await call('POST', `api/v1/admin/proposals/${p.proposalId}/approve`, {
      expectedRowVersion: p.rowVersion,
      note: 'ok',
    });
    const policies = (await call('GET', 'api/v1/admin/policies')) as { policies: Item[] };
    const policy = policies.policies.find((x) => x.key === 'support.contact')!;
    expect(policy['valueJson']).toContain('help@example.invalid');
    const again = await fail(
      call('POST', `api/v1/admin/proposals/${p.proposalId}/reject`, {
        expectedRowVersion: p.rowVersion + 1,
      }),
    );
    expect(again.code).toBe('PROPOSAL_NOT_PENDING');
  });

  it('answers STALE_PROPOSAL when the live record changed, and marks it Stale', async () => {
    await login('admin@demo.test');
    const list = (await call('GET', 'api/v1/admin/proposals?status=PENDING')) as Page;
    const p = list.items.find((i) => i['targetKey'] === 'ui.stale.demo')!;
    const e = await fail(
      call('POST', `api/v1/admin/proposals/${p.proposalId}/approve`, {
        expectedRowVersion: p.rowVersion,
      }),
    );
    expect(e.kind).toBe('conflict');
    expect(e.code).toBe('STALE_PROPOSAL');
    const stale = (await call('GET', 'api/v1/admin/proposals?status=STALE')) as Page;
    expect(stale.items.map((i) => i.proposalId)).toContain(p.proposalId);
  });

  it('creates tasks only for staff who hold the module, and moves them by the transition table', async () => {
    await login('admin@demo.test');
    const staffId = '00000000-0000-4000-8000-000000000003';
    const notInModule = await fail(
      call('POST', 'api/v1/admin/tasks', { assigneeId: staffId, title: 'T', module: 'REPORTS' }),
    );
    expect(notInModule.code).toBe('ASSIGNEE_NOT_IN_MODULE');
    const created = (await call('POST', 'api/v1/admin/tasks', {
      assigneeId: staffId,
      title: 'Check batch',
      module: 'PROJECTS',
    })) as Item;
    expect(created.status).toBe('OPEN');

    const noReason = await fail(
      call('POST', `api/v1/admin/tasks/${created.taskId}/status`, {
        status: 'ESCALATED',
        expectedVersion: created.version,
      }),
    );
    expect(noReason.code).toBe('ESCALATION_REASON_REQUIRED');
    const stale = await fail(
      call('POST', `api/v1/admin/tasks/${created.taskId}/status`, {
        status: 'DONE',
        expectedVersion: 99,
      }),
    );
    expect(stale.code).toBe('STALE_TASK_VERSION');
    const done = (await call('POST', `api/v1/admin/tasks/${created.taskId}/status`, {
      status: 'DONE',
      expectedVersion: created.version,
    })) as Item;
    expect(done).toMatchObject({ status: 'DONE', version: created.version + 1 });
    const reopen = await fail(
      call('POST', `api/v1/admin/tasks/${created.taskId}/status`, {
        status: 'OPEN',
        expectedVersion: done.version,
      }),
    );
    expect(reopen.code).toBe('TASK_TRANSITION_NOT_ALLOWED');
  });

  it('keeps an escalation reason as a task note', async () => {
    await login('admin@demo.test');
    const tasks = (await call('GET', 'api/v1/admin/tasks?status=OPEN')) as Page;
    const t = tasks.items[0]!;
    await call('POST', `api/v1/admin/tasks/${t.taskId}/status`, {
      status: 'ESCALATED',
      expectedVersion: t.version,
      note: 'Survey unreadable',
    });
    const detail = (await call('GET', `api/v1/admin/tasks/${t.taskId}`)) as {
      notes: { body: string }[];
    };
    expect(detail.notes.map((n) => n.body)).toContain('Survey unreadable');
  });

  it('versions policies: create without a version, edit only with the current one', async () => {
    await login('admin@demo.test');
    const bad = await fail(call('PUT', 'api/v1/admin/policies/ab', { value: 1 }));
    expect(bad.code).toBe('POLICY_KEY_INVALID');
    const created = (await call('PUT', 'api/v1/admin/policies/ui.banner', {
      value: { on: true },
    })) as Item;
    expect(created.version).toBe(1);
    const stale = await fail(
      call('PUT', 'api/v1/admin/policies/ui.banner', { value: 2, expectedVersion: 7 }),
    );
    expect(stale.code).toBe('STALE_POLICY_VERSION');
    const missingVersion = await fail(call('PUT', 'api/v1/admin/policies/ui.banner', { value: 2 }));
    expect(missingVersion.code).toBe('STALE_POLICY_VERSION');
    const edited = (await call('PUT', 'api/v1/admin/policies/ui.banner', {
      value: 2,
      expectedVersion: 1,
    })) as Item;
    expect(edited.version).toBe(2);
  });
});
