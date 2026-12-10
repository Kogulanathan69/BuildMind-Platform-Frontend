import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { TEST_API_BASE, provideCoreHttpTesting } from '../../../testing/core-test-providers';
import { AppError } from '../../core/api/app-error';
import { AdminApi } from './admin-api';
import { failureView } from './admin-failure';
import { policy, proposal, adminTask, taskDetail } from './admin-test-data';
import { POLICY_KEY } from './policy-dialog';
import { prettyJson } from './proposal-review-dialog';
import { nextStatuses, taskLabel } from './task-status';

const err = (kind: AppError['kind'], code?: string) =>
  new AppError({ kind, message: 'Server said no.', code });

describe('task status moves', () => {
  it('follows the backend transition table', () => {
    expect(nextStatuses('OPEN')).toEqual(['IN_PROGRESS', 'ESCALATED', 'DONE', 'CANCELLED']);
    expect(nextStatuses('IN_PROGRESS')).toEqual(['ESCALATED', 'DONE', 'CANCELLED']);
    expect(nextStatuses('ESCALATED')).toEqual(['IN_PROGRESS', 'DONE', 'CANCELLED']);
    expect(nextStatuses('DONE')).toEqual([]);
    expect(nextStatuses('CANCELLED')).toEqual([]);
    expect(nextStatuses('UNKNOWN')).toEqual([]);
    expect(taskLabel('IN_PROGRESS')).toBe('In progress');
  });
});

describe('failureView', () => {
  it.each([
    ['STALE_PROPOSAL_VERSION', true],
    ['STALE_TASK_VERSION', true],
    ['STALE_POLICY_VERSION', true],
    ['STALE_PROPOSAL', true],
    ['PROPOSAL_NOT_PENDING', true],
    ['TASK_TRANSITION_NOT_ALLOWED', true],
    ['CANNOT_REVIEW_OWN_PROPOSAL', false],
    ['ESCALATION_REASON_REQUIRED', false],
    ['POLICY_KEY_INVALID', false],
  ])('%s is reloadable: %s', (code, reloadable) => {
    expect(failureView(err('conflict', code), 'Fallback').reloadable).toBe(reloadable);
  });

  it('treats an unknown conflict as stale and an unknown error as the fallback', () => {
    expect(failureView(err('conflict'), 'Fallback')).toMatchObject({
      heading: 'This changed since you opened it',
      reloadable: true,
    });
    expect(failureView(err('server'), 'Fallback')).toEqual({
      heading: 'Fallback',
      message: 'Server said no.',
      reloadable: false,
    });
  });
});

describe('policy key and JSON helpers', () => {
  it.each(['abc', 'support.contact', 'a_b-c.1', '9lives'])('accepts the key %s', (k) =>
    expect(POLICY_KEY.test(k)).toBe(true),
  );
  it.each(['ab', 'Support', '-abc', 'has space', 'a'.repeat(65), ''])('rejects the key "%s"', (k) =>
    expect(POLICY_KEY.test(k)).toBe(false),
  );
  it('pretty-prints valid JSON and keeps invalid text as it is', () => {
    expect(prettyJson('{"a":1}')).toBe('{\n  "a": 1\n}');
    expect(prettyJson('not json')).toBe('not json');
  });
});

describe('AdminApi operations (slice 4a)', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [...provideCoreHttpTesting()] }));
  const api = () => TestBed.inject(AdminApi);
  const http = () => TestBed.inject(HttpTestingController);
  const url = (p: string) => `${TEST_API_BASE}/api/v1/admin/${p}`;
  const P = proposal().proposalId;
  const T = adminTask().taskId;

  it('lists proposals by status', async () => {
    const done = firstValueFrom(api().proposals({ page: 1, pageSize: 25, status: 'PENDING' }));
    const req = http().expectOne((r) => r.url === url('proposals'));
    expect(req.request.params.get('status')).toBe('PENDING');
    req.flush({ items: [proposal()], page: 1, pageSize: 25, total: 1 });
    expect((await done).items[0]?.rowVersion).toBe(5);
  });

  it('approves and rejects with expectedRowVersion and an optional note', async () => {
    const a = firstValueFrom(api().reviewProposal(P, true, 5, 'Fine'));
    const approve = http().expectOne(url(`proposals/${P}/approve`));
    expect(approve.request.body).toEqual({ expectedRowVersion: 5, note: 'Fine' });
    approve.flush(proposal({ status: 'APPLIED' }));
    await a;
    const r = firstValueFrom(api().reviewProposal(P, false, 5));
    const reject = http().expectOne(url(`proposals/${P}/reject`));
    expect(reject.request.body).toEqual({ expectedRowVersion: 5 });
    reject.flush(proposal({ status: 'REJECTED' }));
    await r;
  });

  it('keeps STALE_PROPOSAL as a conflict with its code', async () => {
    const done = firstValueFrom(api().reviewProposal(P, true, 5)).catch(
      (e: unknown) => e as AppError,
    );
    http()
      .expectOne(url(`proposals/${P}/approve`))
      .flush({ status: 409, code: 'STALE_PROPOSAL' }, { status: 409, statusText: 'Conflict' });
    const e = (await done) as AppError;
    expect(e.kind).toBe('conflict');
    expect(e.code).toBe('STALE_PROPOSAL');
  });

  it('creates a task, reads its detail and moves it with expectedVersion', async () => {
    const created = firstValueFrom(
      api().createTask({ assigneeId: 'a', title: 'T', module: 'PROJECTS' }),
    );
    const create = http().expectOne(url('tasks'));
    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual({ assigneeId: 'a', title: 'T', module: 'PROJECTS' });
    create.flush(adminTask(), { status: 201, statusText: 'Created' });
    await created;

    const detail = firstValueFrom(api().task(T));
    http()
      .expectOne(url(`tasks/${T}`))
      .flush(taskDetail());
    expect((await detail).notes).toHaveLength(1);

    const moved = firstValueFrom(api().moveTask(T, 'CANCELLED', 7, 'Duplicate'));
    const move = http().expectOne(url(`tasks/${T}/status`));
    expect(move.request.body).toEqual({
      status: 'CANCELLED',
      expectedVersion: 7,
      note: 'Duplicate',
    });
    move.flush(adminTask({ status: 'CANCELLED' }));
    await moved;
  });

  it('unwraps the policy list and sends expectedVersion only when editing', async () => {
    const list = firstValueFrom(api().policies());
    http()
      .expectOne(url('policies'))
      .flush({ policies: [policy()] });
    expect((await list)[0]?.key).toBe('support.contact');

    const edit = firstValueFrom(api().setPolicy('support.contact', { a: 1 }, 3));
    const put = http().expectOne(url('policies/support.contact'));
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ value: { a: 1 }, expectedVersion: 3 });
    put.flush(policy());
    await edit;

    const create = firstValueFrom(api().setPolicy('new.policy', 'x'));
    const post = http().expectOne(url('policies/new.policy'));
    expect(post.request.body).toEqual({ value: 'x' });
    post.flush(policy({ key: 'new.policy', version: 1 }));
    await create;
  });
});
