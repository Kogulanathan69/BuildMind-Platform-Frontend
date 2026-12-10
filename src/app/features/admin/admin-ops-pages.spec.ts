import { Dialog } from '@angular/cdk/dialog';
import { Provider, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { ToastService } from '../../core/feedback/toast.service';
import { ConfirmService } from '../../shared/ui/dialog/confirm.service';
import { AdminApi } from './admin-api';
import { adminTask, policy, proposal, staff, taskDetail } from './admin-test-data';
import { AdminPoliciesPage } from './policies-page';
import { AdminProposalsPage } from './proposals-page';
import { AdminTaskDetailPage } from './task-detail-page';
import { AdminTasksPage } from './tasks-page';

type FakeApi = { [K in keyof AdminApi]: ReturnType<typeof vi.fn> };
const page = <T>(items: T[]) => ({ items, page: 1, pageSize: 25, total: items.length });
const appError = (kind: AppError['kind'], code?: string, status?: number) =>
  new AppError({ kind, message: 'Server said no.', status, code });

function fakeApi(over: Partial<FakeApi> = {}): FakeApi {
  return {
    proposals: vi.fn(() => of(page([proposal()]))),
    reviewProposal: vi.fn(() => of(proposal({ status: 'APPLIED' }))),
    tasks: vi.fn(() => of(page([adminTask()]))),
    createTask: vi.fn(() => of(adminTask({ title: 'New task' }))),
    task: vi.fn(() => of(taskDetail())),
    moveTask: vi.fn(() => of(adminTask({ status: 'IN_PROGRESS' }))),
    staff: vi.fn(() => of(page([staff({ modules: ['PROJECTS', 'REPORTS'] })]))),
    monitor: vi.fn(() => of(page([]))),
    policies: vi.fn(() => of([policy()])),
    setPolicy: vi.fn(() => of(policy())),
    ...over,
  } as FakeApi;
}

const confirmFake = (yes = true, reason: string | null = 'A clear reason') => ({
  confirm: vi.fn(() => Promise.resolve(yes)),
  confirmWithReason: vi.fn(() => Promise.resolve(yes ? reason : null)),
});
const dialogFake = (result: unknown) => ({ open: vi.fn(() => ({ closed: of(result) })) });

async function mount<T>(
  cmp: Type<T>,
  api: FakeApi,
  options: { inputs?: Record<string, unknown>; providers?: Provider[] } = {},
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AdminApi, useValue: api },
      { provide: ConfirmService, useValue: confirmFake() },
      { provide: Dialog, useValue: dialogFake(undefined) },
      ...(options.providers ?? []),
    ],
  });
  const f = TestBed.createComponent(cmp);
  for (const [k, v] of Object.entries(options.inputs ?? {})) f.componentRef.setInput(k, v);
  f.detectChanges();
  await f.whenStable();
  const el = f.nativeElement as HTMLElement;
  const settle = async () => {
    f.detectChanges();
    await f.whenStable();
  };
  const click = async (label: string | RegExp) => {
    const b = [...el.querySelectorAll('button')].find((x) =>
      typeof label === 'string' ? x.textContent?.trim() === label : label.test(x.textContent ?? ''),
    );
    if (!b) throw new Error(`No button "${label}"`);
    b.click();
    await settle();
    await Promise.resolve();
    await settle();
  };
  return { f, el, settle, click };
}

describe('Admin proposals', () => {
  const review = (api: FakeApi, result: unknown) =>
    mount(AdminProposalsPage, api, {
      providers: [{ provide: Dialog, useValue: dialogFake(result) }],
    });

  it('lists pending proposals by default with the proposal target', async () => {
    const api = fakeApi();
    const { el } = await mount(AdminProposalsPage, api);
    expect(api.proposals).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'PENDING', page: 1 }),
    );
    expect(el.textContent).toContain('support.contact');
    expect(el.textContent).toContain('PENDING');
  });

  it('approves with the row version the admin saw, then reloads', async () => {
    const api = fakeApi();
    const { click } = await review(api, { approve: true, note: 'Checked.' });
    await click(/Review/);
    expect(api.reviewProposal).toHaveBeenCalledWith(proposal().proposalId, true, 5, 'Checked.');
    expect(api.proposals).toHaveBeenCalledTimes(2);
    expect(TestBed.inject(ToastService).toasts().at(-1)?.title).toContain('approved');
  });

  it('rejects without a note', async () => {
    const api = fakeApi();
    const { click } = await review(api, { approve: false });
    await click(/Review/);
    expect(api.reviewProposal).toHaveBeenCalledWith(proposal().proposalId, false, 5, undefined);
  });

  it('does nothing when the review dialog is cancelled', async () => {
    const api = fakeApi();
    const { click } = await review(api, undefined);
    await click(/Review/);
    expect(api.reviewProposal).not.toHaveBeenCalled();
  });

  it('explains STALE_PROPOSAL: nothing was applied, and refreshes the list', async () => {
    const api = fakeApi({
      reviewProposal: vi.fn(() => throwError(() => appError('conflict', 'STALE_PROPOSAL', 409))),
    });
    const { el, click } = await review(api, { approve: true });
    await click(/Review/);
    expect(el.textContent).toContain('The live record changed');
    expect(el.textContent).toContain('nothing was applied');
    expect(api.reviewProposal).toHaveBeenCalledTimes(1);
    expect(api.proposals).toHaveBeenCalledTimes(2);
  });

  it('says it changed and offers Reload for STALE_PROPOSAL_VERSION, never retrying', async () => {
    const api = fakeApi({
      reviewProposal: vi.fn(() =>
        throwError(() => appError('conflict', 'STALE_PROPOSAL_VERSION', 409)),
      ),
    });
    const { el, click } = await review(api, { approve: true });
    await click(/Review/);
    expect(el.textContent).toContain('This changed since you opened it');
    await click('Reload');
    expect(api.reviewProposal).toHaveBeenCalledTimes(1);
    expect(api.proposals).toHaveBeenCalledTimes(2);
  });

  it('shows the not-pending and own-proposal errors in plain language', async () => {
    const notPending = await review(
      fakeApi({
        reviewProposal: vi.fn(() =>
          throwError(() => appError('conflict', 'PROPOSAL_NOT_PENDING', 409)),
        ),
      }),
      { approve: true },
    );
    await notPending.click(/Review/);
    expect(notPending.el.textContent).toContain('Already reviewed');
    TestBed.resetTestingModule();
    const own = await review(
      fakeApi({
        reviewProposal: vi.fn(() =>
          throwError(() => appError('forbidden', 'CANNOT_REVIEW_OWN_PROPOSAL', 403)),
        ),
      }),
      { approve: true },
    );
    await own.click(/Review/);
    expect(own.el.textContent).toContain('cannot review a proposal that you submitted');
  });

  it('filters by status and shows empty and error states', async () => {
    const api = fakeApi();
    const { el, f, settle } = await mount(AdminProposalsPage, api);
    const select = el.querySelector<HTMLSelectElement>('#proposal-status')!;
    select.value = 'STALE';
    select.dispatchEvent(new Event('change'));
    f.detectChanges();
    await settle();
    expect(api.proposals).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'STALE', page: 1 }),
    );
    TestBed.resetTestingModule();
    const empty = await mount(
      AdminProposalsPage,
      fakeApi({ proposals: vi.fn(() => of(page([]))) }),
    );
    expect(empty.el.textContent).toContain('No proposals');
    TestBed.resetTestingModule();
    const failing = await mount(
      AdminProposalsPage,
      fakeApi({
        proposals: vi.fn(() => throwError(() => appError('forbidden', 'PERMISSION_DENIED', 403))),
      }),
    );
    expect(failing.el.querySelector('bm-error-state')).not.toBeNull();
  });
});

describe('Admin tasks', () => {
  const select = async (
    el: HTMLElement,
    settle: () => Promise<void>,
    selector: string,
    value: string,
  ) => {
    const s = el.querySelector<HTMLSelectElement>(selector)!;
    s.value = value;
    s.dispatchEvent(new Event('change'));
    await settle();
  };
  const text = async (
    el: HTMLElement,
    settle: () => Promise<void>,
    selector: string,
    value: string,
  ) => {
    const i = el.querySelector<HTMLInputElement>(selector)!;
    i.value = value;
    i.dispatchEvent(new Event('input'));
    await settle();
  };

  it('lists tasks with the assignee name and calls the tasks endpoint', async () => {
    const api = fakeApi();
    const { el } = await mount(AdminTasksPage, api);
    expect(api.tasks).toHaveBeenCalledWith(expect.objectContaining({ page: 1, pageSize: 25 }));
    expect(el.textContent).toContain('Review survey batch');
    expect(el.textContent).toContain('Sam Staff');
  });

  it('validates the form before creating a task', async () => {
    const api = fakeApi();
    const { el, settle } = await mount(AdminTasksPage, api);
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(api.createTask).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Assignee is required.');
    expect(el.textContent).toContain('Title is required.');
  });

  it('offers only the assignee modules, then creates the task', async () => {
    const api = fakeApi();
    const { el, settle } = await mount(AdminTasksPage, api);
    await select(el, settle, 'select[formcontrolname=assigneeId]', staff().userId);
    const modules = [...el.querySelectorAll('select[formcontrolname=module] option')].map((o) =>
      o.textContent?.trim(),
    );
    expect(modules).toEqual(['Choose a module', 'PROJECTS', 'REPORTS']);
    await select(el, settle, 'select[formcontrolname=module]', 'REPORTS');
    await text(el, settle, 'input[formcontrolname=title]', '  Check reports  ');
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(api.createTask).toHaveBeenCalledWith({
      assigneeId: staff().userId,
      module: 'REPORTS',
      title: 'Check reports',
    });
    expect(el.textContent).toContain('Task "New task" created.');
    expect(api.tasks).toHaveBeenCalledTimes(2);
  });

  it('rejects a project id that is not a UUID', async () => {
    const api = fakeApi();
    const { el, settle } = await mount(AdminTasksPage, api);
    await select(el, settle, 'select[formcontrolname=assigneeId]', staff().userId);
    await select(el, settle, 'select[formcontrolname=module]', 'PROJECTS');
    await text(el, settle, 'input[formcontrolname=title]', 'T');
    await text(el, settle, 'input[formcontrolname=projectId]', 'not-a-uuid');
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(api.createTask).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Project id is not in the expected format.');
  });

  it('shows the backend reason when the assignee cannot view the module', async () => {
    const api = fakeApi({
      createTask: vi.fn(() =>
        throwError(() => appError('validation', 'ASSIGNEE_NOT_IN_MODULE', 422)),
      ),
    });
    const { el, settle } = await mount(AdminTasksPage, api);
    await select(el, settle, 'select[formcontrolname=assigneeId]', staff().userId);
    await select(el, settle, 'select[formcontrolname=module]', 'PROJECTS');
    await text(el, settle, 'input[formcontrolname=title]', 'T');
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(el.textContent).toContain('Assignee cannot take this task');
  });

  it('filters by status and shows empty and error states', async () => {
    const api = fakeApi();
    const { el, f, settle } = await mount(AdminTasksPage, api);
    await select(el, settle, '#task-status', 'ESCALATED');
    f.detectChanges();
    expect(api.tasks).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'ESCALATED' }));
    TestBed.resetTestingModule();
    const empty = await mount(AdminTasksPage, fakeApi({ tasks: vi.fn(() => of(page([]))) }));
    expect(empty.el.textContent).toContain('No tasks');
    TestBed.resetTestingModule();
    const failing = await mount(
      AdminTasksPage,
      fakeApi({ tasks: vi.fn(() => throwError(() => appError('server', undefined, 500))) }),
    );
    expect(failing.el.querySelector('bm-error-state')).not.toBeNull();
  });
});

describe('Admin task detail', () => {
  const open = (api: FakeApi, confirm = confirmFake()) =>
    mount(AdminTaskDetailPage, api, {
      inputs: { taskId: adminTask().taskId },
      providers: [{ provide: ConfirmService, useValue: confirm }],
    });
  const buttons = (el: HTMLElement) =>
    [...el.querySelectorAll('button')].map((b) => b.textContent?.trim());

  it('shows the task, its notes and the allowed moves, including cancel', async () => {
    const { el } = await open(fakeApi());
    expect(el.textContent).toContain('Review survey batch');
    expect(el.textContent).toContain('Started the review.');
    expect(buttons(el)).toEqual([
      'Move to in progress',
      'Move to escalated',
      'Move to done',
      'Cancel task',
    ]);
  });

  it('offers no moves for a finished task', async () => {
    const { el } = await open(fakeApi({ task: vi.fn(() => of(taskDetail({ status: 'DONE' }))) }));
    expect(buttons(el)).toEqual([]);
    expect(el.textContent).toContain('cannot change');
  });

  it('moves to in progress with the version the admin saw', async () => {
    const api = fakeApi();
    const { click } = await open(api);
    await click('Move to in progress');
    expect(api.moveTask).toHaveBeenCalledWith(adminTask().taskId, 'IN_PROGRESS', 7, undefined);
    expect(api.task).toHaveBeenCalledTimes(2);
  });

  it('requires a reason to escalate and sends it as the note', async () => {
    const api = fakeApi();
    const confirm = confirmFake(true, 'Survey is unreadable');
    const { click } = await open(api, confirm);
    await click('Move to escalated');
    expect(confirm.confirmWithReason).toHaveBeenCalled();
    expect(api.moveTask).toHaveBeenCalledWith(
      adminTask().taskId,
      'ESCALATED',
      7,
      'Survey is unreadable',
    );
  });

  it('cancels only after a confirmed reason, and does nothing if declined', async () => {
    const api = fakeApi();
    const confirm = confirmFake(true, 'Duplicate of another task');
    const { click } = await open(api, confirm);
    await click('Cancel task');
    expect(confirm.confirmWithReason).toHaveBeenCalledWith(
      expect.objectContaining({ tone: 'danger' }),
    );
    expect(api.moveTask).toHaveBeenCalledWith(
      adminTask().taskId,
      'CANCELLED',
      7,
      'Duplicate of another task',
    );
    TestBed.resetTestingModule();
    const declinedApi = fakeApi();
    const declined = await open(declinedApi, confirmFake(false));
    await declined.click('Cancel task');
    expect(declinedApi.moveTask).not.toHaveBeenCalled();
  });

  it('on a stale version says it changed, offers Reload, and never retries', async () => {
    const api = fakeApi({
      moveTask: vi.fn(() => throwError(() => appError('conflict', 'STALE_TASK_VERSION', 409))),
    });
    const { el, click } = await open(api);
    await click('Move to in progress');
    expect(el.textContent).toContain('This changed since you opened it');
    expect(api.moveTask).toHaveBeenCalledTimes(1);
    await click('Reload');
    expect(api.task).toHaveBeenCalledTimes(2);
  });

  it('explains a transition the server refuses', async () => {
    const api = fakeApi({
      moveTask: vi.fn(() =>
        throwError(() => appError('conflict', 'TASK_TRANSITION_NOT_ALLOWED', 409)),
      ),
    });
    const { el, click } = await open(api);
    await click('Move to done');
    expect(el.textContent).toContain('That status change is not allowed');
  });

  it('shows not-found as an error state', async () => {
    const { el } = await open(
      fakeApi({ task: vi.fn(() => throwError(() => appError('not-found', 'NOT_FOUND', 404))) }),
    );
    expect(el.querySelector('bm-error-state')).not.toBeNull();
  });
});

describe('Admin policies', () => {
  const open = (api: FakeApi, dialogResult: unknown = undefined) =>
    mount(AdminPoliciesPage, api, {
      providers: [{ provide: Dialog, useValue: dialogFake(dialogResult) }],
    });

  it('lists policies with version and pretty-printed JSON', async () => {
    const { el } = await open(fakeApi());
    expect(el.textContent).toContain('support.contact');
    expect(el.textContent).toContain('Version 3');
    expect(el.querySelector('pre')?.textContent).toContain('"email": "support@example.invalid"');
  });

  it('creates a policy without an expected version', async () => {
    const api = fakeApi();
    const { click } = await open(api, { key: 'ui.banner', value: { on: true } });
    await click('Add a policy');
    expect(api.setPolicy).toHaveBeenCalledWith('ui.banner', { on: true }, undefined);
  });

  it('edits a policy with the version the admin saw', async () => {
    const api = fakeApi();
    const { click } = await open(api, {
      key: 'support.contact',
      value: { email: 'x@example.invalid' },
      expectedVersion: 3,
    });
    await click(/Edit/);
    expect(api.setPolicy).toHaveBeenCalledWith(
      'support.contact',
      { email: 'x@example.invalid' },
      3,
    );
    expect(api.policies).toHaveBeenCalledTimes(2);
  });

  it('on a stale policy version says it changed and offers Reload', async () => {
    const api = fakeApi({
      setPolicy: vi.fn(() => throwError(() => appError('conflict', 'STALE_POLICY_VERSION', 409))),
    });
    const { el, click } = await open(api, { key: 'support.contact', value: 1, expectedVersion: 3 });
    await click(/Edit/);
    expect(el.textContent).toContain('This changed since you opened it');
    await click('Reload');
    expect(api.setPolicy).toHaveBeenCalledTimes(1);
    expect(api.policies).toHaveBeenCalledTimes(2);
  });

  it('shows the server wording for an invalid key', async () => {
    const api = fakeApi({
      setPolicy: vi.fn(() => throwError(() => appError('validation', 'POLICY_KEY_INVALID', 422))),
    });
    const { el, click } = await open(api, { key: 'x', value: 1 });
    await click('Add a policy');
    expect(el.textContent).toContain('Invalid policy key');
  });

  it('does nothing when the dialog is dismissed, and handles loading, empty and error', async () => {
    const api = fakeApi();
    const dismissed = await open(api, undefined);
    await dismissed.click('Add a policy');
    expect(api.setPolicy).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const pending = new Subject<never>();
    const loading = await open(fakeApi({ policies: vi.fn(() => pending) }));
    expect(loading.el.querySelector('bm-skeleton')).not.toBeNull();
    TestBed.resetTestingModule();
    const empty = await open(fakeApi({ policies: vi.fn(() => of([])) }));
    expect(empty.el.textContent).toContain('No policies yet');
    TestBed.resetTestingModule();
    const failing = await open(
      fakeApi({
        policies: vi.fn(() => throwError(() => appError('forbidden', 'PERMISSION_DENIED', 403))),
      }),
    );
    expect(failing.el.querySelector('bm-error-state')).not.toBeNull();
  });
});
