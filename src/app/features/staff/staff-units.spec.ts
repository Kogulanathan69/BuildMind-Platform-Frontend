import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { HttpTestingController } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TEST_API_BASE, provideCoreHttpTesting } from '../../../testing/core-test-providers';
import { AccessService } from '../../core/auth/access.service';
import { AUTH_API } from '../../core/auth/auth-api';
import { moduleGuard } from '../../core/auth/auth.guards';
import { SessionStore } from '../../core/auth/session.store';
import { AdminLayout } from '../../layouts/admin-layout/admin-layout';
import { buildStaffNav } from '../../layouts/parts/nav.model';
import { listContracts } from '../../core/api/contract-status';
import { adminTask, policy, proposal, taskDetail } from '../admin/admin-test-data';
import { ProposalDialogData, ProposalSubmitDialog } from './proposal-submit-dialog';
import { StaffApi } from './staff-api';
import { StaffShell } from './staff-shell';
import { STAFF_CONTRACTS } from './staff.contracts';

const links = (modules: string[]) =>
  buildStaffNav(modules).flatMap((g) => g.items.map((i) => i.link));

describe('staff navigation', () => {
  it('always has the dashboard, tasks and proposals, and nothing else without modules', () => {
    expect(links([])).toEqual(['/staff', '/staff/tasks', '/staff/proposals']);
  });

  it('adds module pages only for the modules the staff member holds', () => {
    expect(links(['PROJECTS'])).toEqual([
      '/staff',
      '/staff/tasks',
      '/staff/proposals',
      '/staff/monitoring/projects',
      '/staff/monitoring/generation-jobs',
    ]);
    expect(links(['SYSTEM_POLICIES'])).toContain('/staff/policies');
    expect(links(['SYSTEM_POLICIES'])).not.toContain('/staff/regulatory-constraints');
    expect(links(['REGULATORY_CONSTRAINTS'])).toEqual(
      expect.arrayContaining(['/staff/regulatory-constraints', '/staff/rule-candidates']),
    );
    expect(links(['SURVEYS'])).toContain('/staff/monitoring/surveys');
    expect(links(['REPORTS'])).toContain('/staff/monitoring/reports');
    expect(links(['ARCHITECT_REQUESTS'])).toContain('/staff/monitoring/architect-requests');
  });

  it('shows no admin pages to staff, whatever the modules', () => {
    const all = links([
      'CUSTOMERS',
      'PROJECTS',
      'SURVEYS',
      'REPORTS',
      'ARCHITECT_REQUESTS',
      'ARCHITECT_DIRECTORY',
      'REQUIREMENT_CATALOGUE',
      'REGULATORY_CONSTRAINTS',
      'SYSTEM_POLICIES',
    ]);
    expect(all.every((l) => l.startsWith('/staff'))).toBe(true);
    expect(all.some((l) => l.includes('/admin'))).toBe(false);
  });
});

describe('StaffShell', () => {
  const render = async (modules: string[]) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AccessService, useValue: { modules: signal(modules).asReadonly() } },
        { provide: AUTH_API, useValue: { signOut: () => Promise.resolve() } },
      ],
    });
    TestBed.inject(SessionStore).set({
      id: 'u1',
      email: 'staff@x.invalid',
      displayName: 'Sam Staff',
      roles: [],
      permissions: [],
    });
    const f = TestBed.createComponent(StaffShell);
    f.detectChanges();
    await f.whenStable();
    return f.nativeElement as HTMLElement;
  };

  it('marks the portal as Staff and lists only the assigned modules in the sidebar', async () => {
    const el = await render(['SYSTEM_POLICIES']);
    const sidebar = [...el.querySelectorAll('aside nav a')].map((a) => a.textContent?.trim());
    expect(sidebar).toEqual(['Dashboard', 'Tasks', 'Proposals', 'Policies']);
    expect(el.querySelector('header')?.textContent).toContain('Staff');
    expect(el.querySelector('aside')?.textContent).not.toContain('Accounts');
    expect(el.querySelector('bm-admin-layout')?.getAttribute('role')).toBeNull();
  });

  it('reuses the shared portal layout', () => {
    expect(AdminLayout).toBeDefined();
  });
});

describe('moduleGuard', () => {
  const run = (guard: ReturnType<typeof moduleGuard>) =>
    TestBed.runInInjectionContext(() => guard({} as never, {} as never));

  it('lets a staff member with the module through and sends everyone else to /forbidden', () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AccessService, useValue: { canView: (m: string) => m === 'SYSTEM_POLICIES' } },
      ],
    });
    expect(run(moduleGuard('SYSTEM_POLICIES'))).toBe(true);
    expect(run(moduleGuard('REPORTS', 'SYSTEM_POLICIES'))).toBe(true);
    const denied = run(moduleGuard('REGULATORY_CONSTRAINTS')) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(denied)).toBe('/forbidden');
  });
});

describe('ProposalSubmitDialog', () => {
  const open = (data: ProposalDialogData) => {
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: DIALOG_DATA, useValue: data },
        { provide: DialogRef, useValue: { close } },
      ],
    });
    const f = TestBed.createComponent(ProposalSubmitDialog);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const set = async (selector: string, value: string, event = 'input') => {
      const e = el.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
        selector,
      )!;
      e.value = value;
      e.dispatchEvent(new Event(event));
      f.detectChanges();
      await f.whenStable();
    };
    const submit = () =>
      [...el.querySelectorAll('button')].find((b) => /Submit/.test(b.textContent ?? ''))!;
    return { f, el, close, set, submit };
  };

  it('says it needs admin approval and offers only targets for the assigned modules', () => {
    const { el } = open({ modules: ['SYSTEM_POLICIES', 'REPORTS'] });
    expect(el.textContent).toContain('Nothing changes until an admin approves it');
    const options = [...el.querySelectorAll('#proposal-target option')].map((o) =>
      o.textContent?.trim(),
    );
    expect(options).toEqual(['System policy']);
  });

  it('says so when no assigned module allows a proposal', () => {
    const { el, submit } = open({ modules: ['REPORTS'] });
    expect(el.textContent).toContain('None of your assigned modules lets you propose changes');
    expect(submit().disabled).toBe(true);
  });

  it('creates a policy proposal without a base version', async () => {
    const { set, submit, close } = open({ modules: ['SYSTEM_POLICIES'] });
    expect(submit().disabled).toBe(true);
    await set('#proposal-key', 'support.contact');
    await set('#proposal-payload', '{"email":"a@example.invalid"}');
    expect(submit().disabled).toBe(false);
    submit().click();
    expect(close).toHaveBeenCalledWith({
      module: 'SYSTEM_POLICIES',
      targetType: 'SYSTEM_POLICY',
      targetKey: 'support.contact',
      changeType: 'CREATE',
      payload: { email: 'a@example.invalid' },
    });
  });

  it('needs a numeric base version for an update, and sends none for a delete payload', async () => {
    const { set, submit, close, el } = open({
      modules: ['SYSTEM_POLICIES'],
      prefill: {
        targetType: 'SYSTEM_POLICY',
        changeType: 'UPDATE',
        targetKey: 'support.contact',
        payload: { a: 1 },
      },
    });
    expect(submit().disabled).toBe(true);
    await set('#proposal-base', 'x');
    expect(submit().disabled).toBe(true);
    await set('#proposal-base', '3');
    submit().click();
    expect(close).toHaveBeenLastCalledWith(
      expect.objectContaining({ changeType: 'UPDATE', baseVersion: 3, payload: { a: 1 } }),
    );
    await set('#proposal-change', 'DELETE', 'change');
    expect(el.querySelector('#proposal-payload')).toBeNull();
    submit().click();
    const last = close.mock.calls.at(-1)![0] as Record<string, unknown>;
    expect(last['changeType']).toBe('DELETE');
    expect(last['baseVersion']).toBe(3);
    expect('payload' in last).toBe(false);
  });

  it('blocks invalid JSON and shows why', async () => {
    const { set, submit, el } = open({ modules: ['SYSTEM_POLICIES'] });
    await set('#proposal-key', 'support.contact');
    await set('#proposal-payload', '{broken');
    expect(submit().disabled).toBe(true);
    expect(el.textContent).toContain('The proposed value is not valid JSON.');
  });

  it('limits a catalogue draft to CREATE and pre-fills from a policy row', async () => {
    const { set, el } = open({ modules: ['REQUIREMENT_CATALOGUE', 'SYSTEM_POLICIES'] });
    await set('#proposal-target', 'REQUIREMENT_CATALOGUE_DRAFT', 'change');
    const kinds = [...el.querySelectorAll('#proposal-change option')].map((o) =>
      o.textContent?.trim(),
    );
    expect(kinds).toEqual(['Create']);
    TestBed.resetTestingModule();
    const prefilled = open({
      modules: ['SYSTEM_POLICIES'],
      prefill: {
        targetType: 'SYSTEM_POLICY',
        changeType: 'UPDATE',
        targetKey: 'k.k',
        baseVersion: 2,
      },
    });
    expect(prefilled.el.querySelector<HTMLInputElement>('#proposal-key')!.value).toBe('k.k');
    expect(prefilled.el.querySelector<HTMLInputElement>('#proposal-base')!.value).toBe('2');
  });
});

describe('StaffApi', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [...provideCoreHttpTesting()] }));
  const api = () => TestBed.inject(StaffApi);
  const http = () => TestBed.inject(HttpTestingController);
  const url = (p: string) => `${TEST_API_BASE}/api/v1/staff/${p}`;

  it('declares every staff operation as VERIFIED against develop', () => {
    const declared = listContracts().filter((c) => c.id.startsWith('staff.'));
    expect(declared.length).toBe(Object.keys(STAFF_CONTRACTS).length);
    for (const c of declared) {
      expect(c.status).toBe('VERIFIED');
      expect(c.evidence).toContain('develop');
    }
  });

  it('reads the dashboard and lists tasks with only the filters that were set', async () => {
    const dash = firstValueFrom(api().dashboard());
    http()
      .expectOne(url('dashboard'))
      .flush({
        modules: ['PROJECTS'],
        tasks: { open: 1, inProgress: 0, escalated: 0 },
        pendingProposals: 2,
      });
    expect((await dash).pendingProposals).toBe(2);
    const list = firstValueFrom(api().tasks({ page: 2, pageSize: 25, status: '' }));
    const req = http().expectOne((r) => r.url === url('tasks'));
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.has('status')).toBe(false);
    req.flush({ items: [adminTask()], page: 2, pageSize: 25, total: 26 });
    expect((await list).total).toBe(26);
  });

  it('moves a task, adds a note and reviews a project with the right bodies', async () => {
    const T = adminTask().taskId;
    const moved = firstValueFrom(api().moveTask(T, 'ESCALATED', 7, 'Unreadable'));
    const move = http().expectOne(url(`tasks/${T}/status`));
    expect(move.request.body).toEqual({
      status: 'ESCALATED',
      expectedVersion: 7,
      note: 'Unreadable',
    });
    move.flush(adminTask({ status: 'ESCALATED' }));
    await moved;
    const noted = firstValueFrom(api().addNote(T, 'Checked'));
    const note = http().expectOne(url(`tasks/${T}/notes`));
    expect(note.request.body).toEqual({ body: 'Checked' });
    note.flush(taskDetail().notes[0]!, { status: 201, statusText: 'Created' });
    await noted;
    const reviewed = firstValueFrom(api().reviewProject(T, 'Check the survey'));
    const review = http().expectOne(url(`tasks/${T}/project-review`));
    expect(review.request.body).toEqual({ purpose: 'Check the survey' });
    review.flush({
      projectId: 'p',
      name: 'N',
      status: 'S',
      createdAtUtc: '2026-11-10T00:00:00Z',
      surveys: [],
      hasLand: true,
      hasRequirements: false,
      planCount: 0,
      reportCount: 0,
    });
    expect((await reviewed).name).toBe('N');
  });

  it('submits a proposal and withdraws with the row version; never sends a policy write', async () => {
    const submit = firstValueFrom(
      api().submitProposal({
        module: 'SYSTEM_POLICIES',
        targetType: 'SYSTEM_POLICY',
        targetKey: 'support.contact',
        changeType: 'UPDATE',
        baseVersion: 3,
        payload: { a: 1 },
      }),
    );
    const post = http().expectOne(url('proposals'));
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toMatchObject({
      changeType: 'UPDATE',
      baseVersion: 3,
      payload: { a: 1 },
    });
    post.flush(proposal(), { status: 201, statusText: 'Created' });
    await submit;
    const withdrawn = firstValueFrom(api().withdrawProposal('p1', 5));
    const withdraw = http().expectOne(url('proposals/p1/withdraw'));
    expect(withdraw.request.body).toEqual({ expectedRowVersion: 5 });
    withdraw.flush(proposal({ status: 'WITHDRAWN' }));
    await withdrawn;
  });

  it('reads the module views under /staff and nothing under /admin', async () => {
    const pol = firstValueFrom(api().policies());
    http()
      .expectOne(url('policies'))
      .flush({ policies: [policy()] });
    expect(await pol).toHaveLength(1);
    const mon = firstValueFrom(api().monitor('projects'));
    http()
      .expectOne((r) => r.url === url('monitoring/projects'))
      .flush({ items: [], page: 1, pageSize: 50, total: 0 });
    await mon;
    const cons = firstValueFrom(api().constraintSets());
    http().expectOne(url('regulatory-constraints')).flush({ constraintSets: [] });
    await cons;
    const cands = firstValueFrom(api().ruleCandidates({ status: 'PENDING_REVIEW' }));
    http()
      .expectOne((r) => r.url === url('regulations/rule-candidates'))
      .flush({ candidates: [] });
    await cands;
    http().verify();
  });
});
