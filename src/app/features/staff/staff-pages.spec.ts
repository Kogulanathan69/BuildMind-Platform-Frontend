import { Dialog } from '@angular/cdk/dialog';
import { Provider, Type, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { AccessService } from '../../core/auth/access.service';
import { ToastService } from '../../core/feedback/toast.service';
import { ConfirmService } from '../../shared/ui/dialog/confirm.service';
import { adminTask, policy, proposal, ruleCandidate, taskDetail } from '../admin/admin-test-data';
import { StaffApi } from './staff-api';
import { StaffDashboardPage } from './staff-dashboard-page';
import { StaffProposalsPage } from './staff-proposals-page';
import {
  StaffCandidatesPage,
  StaffConstraintsPage,
  StaffMonitoringPage,
  StaffPoliciesPage,
} from './staff-reference-pages';
import { StaffTaskDetailPage } from './staff-task-detail-page';
import { StaffTasksPage } from './staff-tasks-page';

type FakeApi = { [K in keyof StaffApi]: ReturnType<typeof vi.fn> };
const page = <T>(items: T[]) => ({ items, page: 1, pageSize: 25, total: items.length });
const appError = (kind: AppError['kind'], code?: string, status?: number) =>
  new AppError({ kind, message: 'Server said no.', status, code });

const project = {
  projectId: '20000000-0000-4000-8000-000000000001',
  name: 'Demo residence',
  status: 'LAND_SURVEYED',
  createdAtUtc: '2026-11-10T09:00:00Z',
  surveys: [{}],
  hasLand: true,
  hasRequirements: false,
  planCount: 2,
  reportCount: 1,
};

function fakeApi(over: Partial<FakeApi> = {}): FakeApi {
  return {
    dashboard: vi.fn(() =>
      of({
        modules: ['PROJECTS', 'SYSTEM_POLICIES'],
        tasks: { open: 2, inProgress: 1, escalated: 0 },
        pendingProposals: 3,
      }),
    ),
    tasks: vi.fn(() => of(page([adminTask()]))),
    task: vi.fn(() => of(taskDetail({ projectId: project.projectId }))),
    moveTask: vi.fn(() => of(adminTask({ status: 'IN_PROGRESS' }))),
    addNote: vi.fn(() => of(taskDetail().notes[0]!)),
    reviewProject: vi.fn(() => of(project)),
    proposals: vi.fn(() => of(page([proposal()]))),
    submitProposal: vi.fn(() => of(proposal())),
    withdrawProposal: vi.fn(() => of(proposal({ status: 'WITHDRAWN' }))),
    monitor: vi.fn(() =>
      of(
        page([
          {
            id: 'm1',
            projectId: 'p1',
            status: 'SUCCEEDED',
            detail: null,
            atUtc: '2026-11-25T08:00:00Z',
          },
        ]),
      ),
    ),
    policies: vi.fn(() => of([policy()])),
    constraintSets: vi.fn(() =>
      of([
        {
          id: 'c1',
          constraintKey: 'demo.setbacks',
          jurisdiction: 'DEMO-MC',
          ruleSetVersion: 'demo-1',
          status: 'ACTIVE',
          provenance: 'SYNTHETIC_DEMO',
          version: 2,
          approvedBy: 'a',
          approvedAtUtc: '2026-11-20T09:00:00Z',
          updatedAtUtc: '2026-11-20T09:00:00Z',
          document: { frontSetbackM: 3 },
        },
      ]),
    ),
    ruleCandidates: vi.fn(() => of([ruleCandidate()])),
    ...over,
  } as FakeApi;
}

const confirmFake = (yes = true, reason: string | null = 'A clear reason') => ({
  confirm: vi.fn(() => Promise.resolve(yes)),
  confirmWithReason: vi.fn(() => Promise.resolve(yes ? reason : null)),
});
const dialogFake = (result: unknown) => ({ open: vi.fn(() => ({ closed: of(result) })) });
const accessFake = (modules: string[] = ['PROJECTS', 'SYSTEM_POLICIES']) => ({
  modules: signal(modules).asReadonly(),
});

async function mount<T>(
  cmp: Type<T>,
  options: {
    api?: FakeApi;
    inputs?: Record<string, unknown>;
    dialog?: ReturnType<typeof dialogFake>;
    confirm?: ReturnType<typeof confirmFake>;
    modules?: string[];
    providers?: Provider[];
  } = {},
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      { provide: StaffApi, useValue: options.api ?? fakeApi() },
      { provide: ConfirmService, useValue: options.confirm ?? confirmFake() },
      { provide: Dialog, useValue: options.dialog ?? dialogFake(undefined) },
      { provide: AccessService, useValue: accessFake(options.modules) },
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
      typeof label === 'string'
        ? x.textContent?.trim() === label
        : label.test(x.textContent?.trim() ?? ''),
    );
    if (!b)
      throw new Error(
        `No button "${label}". Buttons: ${[...el.querySelectorAll('button')].map((x) => x.textContent?.trim()).join(' | ')}`,
      );
    b.click();
    await settle();
    await Promise.resolve();
    await settle();
  };
  const buttons = () => [...el.querySelectorAll('button')].map((b) => b.textContent?.trim());
  return { f, el, settle, click, buttons };
}

describe('Staff dashboard', () => {
  it('shows the task counts, pending proposals and the modules', async () => {
    const { el } = await mount(StaffDashboardPage);
    expect(el.textContent).toContain('Open tasks');
    expect(el.textContent).toContain('Pending proposals');
    expect(el.textContent).toContain('SYSTEM_POLICIES');
    expect(el.textContent).toContain('proposal that an admin approves');
  });

  it('says so when no module is assigned, and shows the error state for a 403', async () => {
    const none = await mount(StaffDashboardPage, {
      api: fakeApi({
        dashboard: vi.fn(() =>
          of({ modules: [], tasks: { open: 0, inProgress: 0, escalated: 0 }, pendingProposals: 0 }),
        ),
      }),
    });
    expect(none.el.textContent).toContain('No modules are assigned to you yet');
    TestBed.resetTestingModule();
    const denied = await mount(StaffDashboardPage, {
      api: fakeApi({
        dashboard: vi.fn(() => throwError(() => appError('forbidden', 'PERMISSION_DENIED', 403))),
      }),
    });
    expect(denied.el.querySelector('bm-error-state')).not.toBeNull();
  });
});

describe('Staff tasks', () => {
  it('lists only what the API returns and filters by status', async () => {
    const api = fakeApi();
    const { el, f, settle } = await mount(StaffTasksPage, { api });
    expect(api.tasks).toHaveBeenCalledWith(expect.objectContaining({ page: 1, pageSize: 25 }));
    expect(el.textContent).toContain('Review survey batch');
    const select = el.querySelector<HTMLSelectElement>('#staff-task-status')!;
    select.value = 'ESCALATED';
    select.dispatchEvent(new Event('change'));
    f.detectChanges();
    await settle();
    expect(api.tasks).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'ESCALATED' }));
  });

  it('shows empty and error states', async () => {
    const empty = await mount(StaffTasksPage, {
      api: fakeApi({ tasks: vi.fn(() => of(page([]))) }),
    });
    expect(empty.el.textContent).toContain('No tasks');
    TestBed.resetTestingModule();
    const failing = await mount(StaffTasksPage, {
      api: fakeApi({ tasks: vi.fn(() => throwError(() => appError('server', undefined, 500))) }),
    });
    expect(failing.el.querySelector('bm-error-state')).not.toBeNull();
  });
});

describe('Staff task detail', () => {
  const open = (api = fakeApi(), confirm = confirmFake()) =>
    mount(StaffTaskDetailPage, { api, confirm, inputs: { taskId: adminTask().taskId } });

  it('never offers cancel to staff, only the other allowed moves', async () => {
    const { buttons } = await open();
    expect(buttons()).toContain('Move to in progress');
    expect(buttons()).toContain('Move to escalated');
    expect(buttons()).toContain('Move to done');
    expect(buttons().some((b) => /cancel/i.test(b ?? ''))).toBe(false);
  });

  it('moves a task with the version staff saw, and requires a reason to escalate', async () => {
    const api = fakeApi();
    const first = await open(api);
    await first.click('Move to in progress');
    expect(api.moveTask).toHaveBeenCalledWith(adminTask().taskId, 'IN_PROGRESS', 7, undefined);
    TestBed.resetTestingModule();
    const confirm = confirmFake(true, 'Scale bar is unreadable');
    const second = await open(api, confirm);
    await second.click('Move to escalated');
    expect(confirm.confirmWithReason).toHaveBeenCalled();
    expect(api.moveTask).toHaveBeenLastCalledWith(
      adminTask().taskId,
      'ESCALATED',
      7,
      'Scale bar is unreadable',
    );
  });

  it('does nothing when the confirmation is declined', async () => {
    const api = fakeApi();
    const { click } = await open(api, confirmFake(false));
    await click('Move to done');
    expect(api.moveTask).not.toHaveBeenCalled();
  });

  it('on a stale version says it changed, offers Reload, and does not retry', async () => {
    const api = fakeApi({
      moveTask: vi.fn(() => throwError(() => appError('conflict', 'STALE_TASK_VERSION', 409))),
    });
    const { el, click } = await open(api);
    await click('Move to in progress');
    expect(el.textContent).toContain('This changed since you opened it');
    await click('Reload');
    expect(api.moveTask).toHaveBeenCalledTimes(1);
    expect(api.task).toHaveBeenCalledTimes(2);
  });

  it('adds a note after validating it, then reloads the task', async () => {
    const api = fakeApi();
    const { el, settle } = await open(api);
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(api.addNote).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Add a note is required.');
    const note = el.querySelector<HTMLTextAreaElement>('textarea')!;
    note.value = '  Checked the scale bar.  ';
    note.dispatchEvent(new Event('input'));
    await settle();
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(api.addNote).toHaveBeenCalledWith(adminTask().taskId, 'Checked the scale bar.');
    expect(api.task).toHaveBeenCalledTimes(2);
    expect(TestBed.inject(ToastService).toasts().at(-1)?.title).toBe('Note added');
  });

  it('shows the project review only for an active task with a project, and needs a purpose', async () => {
    const api = fakeApi();
    const { el, settle } = await open(api);
    expect(el.textContent).toContain('Project review');
    const forms = el.querySelectorAll<HTMLFormElement>('form');
    forms[1]!.dispatchEvent(new Event('submit'));
    await settle();
    expect(api.reviewProject).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Purpose is required.');
    const purpose = el.querySelector<HTMLInputElement>('input[formcontrolname=purpose]')!;
    purpose.value = 'Check the survey before the call';
    purpose.dispatchEvent(new Event('input'));
    await settle();
    forms[1]!.dispatchEvent(new Event('submit'));
    await settle();
    expect(api.reviewProject).toHaveBeenCalledWith(
      adminTask().taskId,
      'Check the survey before the call',
    );
    expect(el.textContent).toContain('Demo residence');
    expect(el.textContent).toContain('Not provided');
    TestBed.resetTestingModule();
    const noProject = await open(
      fakeApi({ task: vi.fn(() => of(taskDetail({ projectId: null }))) }),
    );
    expect(noProject.el.textContent).not.toContain('Project review');
    TestBed.resetTestingModule();
    const finished = await open(
      fakeApi({
        task: vi.fn(() => of(taskDetail({ projectId: project.projectId, status: 'DONE' }))),
      }),
    );
    expect(finished.el.textContent).not.toContain('Project review');
    expect(finished.el.textContent).toContain('cannot change');
  });

  it('shows the server wording when a review is refused, and not-found as an error state', async () => {
    const refused = fakeApi({
      reviewProject: vi.fn(() => throwError(() => appError('forbidden', 'TASK_NOT_ACTIVE', 403))),
    });
    const { el, settle } = await open(refused);
    const purpose = el.querySelector<HTMLInputElement>('input[formcontrolname=purpose]')!;
    purpose.value = 'Because';
    purpose.dispatchEvent(new Event('input'));
    await settle();
    el.querySelectorAll<HTMLFormElement>('form')[1]!.dispatchEvent(new Event('submit'));
    await settle();
    expect(el.textContent).toContain('The task is finished');
    TestBed.resetTestingModule();
    const missing = await open(
      fakeApi({ task: vi.fn(() => throwError(() => appError('not-found', 'NOT_FOUND', 404))) }),
    );
    expect(missing.el.querySelector('bm-error-state')).not.toBeNull();
  });
});

describe('Staff proposals', () => {
  const input = {
    module: 'SYSTEM_POLICIES',
    targetType: 'SYSTEM_POLICY',
    targetKey: 'support.contact',
    changeType: 'UPDATE',
    baseVersion: 3,
    payload: { email: 'x@example.invalid' },
  };

  it('explains that nothing changes until an admin approves, and lists the proposals', async () => {
    const { el } = await mount(StaffProposalsPage);
    expect(el.textContent).toContain('Nothing changes until an admin approves it');
    expect(el.textContent).toContain('support.contact');
  });

  it('submits through the dialog and says it was submitted for admin approval, never saved', async () => {
    const api = fakeApi();
    const dialog = dialogFake(input);
    const { el, click } = await mount(StaffProposalsPage, { api, dialog });
    await click('New proposal');
    expect(dialog.open).toHaveBeenCalled();
    const call = dialog.open.mock.calls[0] as unknown as [unknown, { data: { modules: string[] } }];
    expect(call[1].data.modules).toEqual(['PROJECTS', 'SYSTEM_POLICIES']);
    expect(api.submitProposal).toHaveBeenCalledWith(input);
    expect(el.textContent).toContain('Proposal submitted for admin approval');
    expect(el.textContent?.toLowerCase()).not.toContain('saved');
    expect(TestBed.inject(ToastService).toasts().at(-1)?.title).toBe(
      'Proposal submitted for admin approval',
    );
    expect(api.proposals).toHaveBeenCalledTimes(2);
  });

  it('does nothing when the dialog is dismissed, and explains a refused proposal', async () => {
    const api = fakeApi();
    const dismissed = await mount(StaffProposalsPage, { api });
    await dismissed.click('New proposal');
    expect(api.submitProposal).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const refusing = fakeApi({
      submitProposal: vi.fn(() =>
        throwError(() => appError('validation', 'BASE_VERSION_REQUIRED', 422)),
      ),
    });
    const { el, click } = await mount(StaffProposalsPage, {
      api: refusing,
      dialog: dialogFake(input),
    });
    await click('New proposal');
    expect(el.textContent).toContain('The version is required');
    expect(el.textContent).not.toContain('Proposal submitted for admin approval');
  });

  it('withdraws a pending proposal with its row version after confirming', async () => {
    const api = fakeApi();
    const confirm = confirmFake();
    const { click } = await mount(StaffProposalsPage, { api, confirm });
    await click('Withdraw');
    expect(confirm.confirm).toHaveBeenCalledWith(expect.objectContaining({ tone: 'danger' }));
    expect(api.withdrawProposal).toHaveBeenCalledWith(proposal().proposalId, 5);
    expect(TestBed.inject(ToastService).toasts().at(-1)?.title).toBe('Proposal withdrawn');
  });

  it('offers Withdraw only for pending proposals, and does nothing when declined', async () => {
    const applied = await mount(StaffProposalsPage, {
      api: fakeApi({ proposals: vi.fn(() => of(page([proposal({ status: 'APPLIED' })]))) }),
    });
    expect(applied.buttons().some((b) => b === 'Withdraw')).toBe(false);
    TestBed.resetTestingModule();
    const api = fakeApi();
    const declined = await mount(StaffProposalsPage, { api, confirm: confirmFake(false) });
    await declined.click('Withdraw');
    expect(api.withdrawProposal).not.toHaveBeenCalled();
  });

  it('on a stale proposal version says it changed and offers Reload', async () => {
    const api = fakeApi({
      withdrawProposal: vi.fn(() =>
        throwError(() => appError('conflict', 'STALE_PROPOSAL_VERSION', 409)),
      ),
    });
    const { el, click } = await mount(StaffProposalsPage, { api });
    await click('Withdraw');
    expect(el.textContent).toContain('This changed since you opened it');
    await click('Reload');
    expect(api.proposals).toHaveBeenCalledTimes(2);
  });

  it('filters by status and shows empty and error states', async () => {
    const api = fakeApi();
    const { el, f, settle } = await mount(StaffProposalsPage, { api });
    const select = el.querySelector<HTMLSelectElement>('#staff-proposal-status')!;
    select.value = 'REJECTED';
    select.dispatchEvent(new Event('change'));
    f.detectChanges();
    await settle();
    expect(api.proposals).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'REJECTED' }));
    TestBed.resetTestingModule();
    const empty = await mount(StaffProposalsPage, {
      api: fakeApi({ proposals: vi.fn(() => of(page([]))) }),
    });
    expect(empty.el.textContent).toContain('No proposals');
    TestBed.resetTestingModule();
    const failing = await mount(StaffProposalsPage, {
      api: fakeApi({
        proposals: vi.fn(() => throwError(() => appError('forbidden', 'PERMISSION_DENIED', 403))),
      }),
    });
    expect(failing.el.querySelector('bm-error-state')).not.toBeNull();
  });
});

describe('Staff module pages are read-only', () => {
  it('monitoring lists metadata and offers no write action', async () => {
    const api = fakeApi();
    const { el, buttons } = await mount(StaffMonitoringPage, {
      api,
      inputs: { kind: 'generation-jobs' },
    });
    expect(api.monitor).toHaveBeenCalledWith('generation-jobs', { page: 1, pageSize: 50 });
    expect(el.querySelector('h1')?.textContent).toContain('Generation jobs');
    expect(el.textContent).toContain('SUCCEEDED');
    expect(buttons()).toEqual([]);
  });

  it('policies are shown, and the only action is to propose a change', async () => {
    const { el, buttons } = await mount(StaffPoliciesPage);
    expect(el.textContent).toContain('support.contact');
    expect(el.textContent).toContain('propose it and an admin approves it');
    expect(buttons()).toEqual(['Propose a new policy', 'Propose a change']);
  });

  it('proposing a policy change pre-fills the version the staff member saw, and says it awaits approval', async () => {
    const api = fakeApi();
    const dialog = dialogFake({
      module: 'SYSTEM_POLICIES',
      targetType: 'SYSTEM_POLICY',
      targetKey: 'support.contact',
      changeType: 'UPDATE',
      baseVersion: 3,
      payload: { email: 'y@example.invalid' },
    });
    const { el, click } = await mount(StaffPoliciesPage, { api, dialog });
    await click('Propose a change');
    const data = (
      dialog.open.mock.calls[0] as unknown as [
        unknown,
        { data: { prefill: Record<string, unknown> } },
      ]
    )[1].data;
    expect(data.prefill).toMatchObject({
      targetType: 'SYSTEM_POLICY',
      changeType: 'UPDATE',
      targetKey: 'support.contact',
      baseVersion: 3,
    });
    expect(api.submitProposal).toHaveBeenCalled();
    expect(el.textContent).toContain('Proposal submitted for admin approval');
  });

  it('constraints and candidates are read-only and carry the synthetic-data banner', async () => {
    const constraints = await mount(StaffConstraintsPage);
    expect(constraints.el.textContent).toContain('demo.setbacks');
    expect(constraints.el.textContent).toContain(
      'Unreviewed drafts only: nothing here is an approved regulation',
    );
    expect(constraints.buttons()).toEqual([]);
    TestBed.resetTestingModule();
    const candidates = await mount(StaffCandidatesPage);
    expect(candidates.el.textContent).toContain('The front setback shall be not less than 3.0 m.');
    expect(candidates.el.textContent).toContain('page 4');
    expect(candidates.el.textContent).toContain(
      'Unreviewed drafts only: nothing here is an approved regulation',
    );
    expect(candidates.buttons()).toEqual([]);
  });

  it('show empty and error states', async () => {
    const empty = await mount(StaffPoliciesPage, {
      api: fakeApi({ policies: vi.fn(() => of([])) }),
    });
    expect(empty.el.textContent).toContain('No policies yet');
    TestBed.resetTestingModule();
    const failing = await mount(StaffConstraintsPage, {
      api: fakeApi({
        constraintSets: vi.fn(() =>
          throwError(() => appError('forbidden', 'PERMISSION_DENIED', 403)),
        ),
      }),
    });
    expect(failing.el.querySelector('bm-error-state')).not.toBeNull();
  });
});
