import { Dialog } from '@angular/cdk/dialog';
import { Provider, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { ToastService } from '../../core/feedback/toast.service';
import { ConfirmService } from '../../shared/ui/dialog/confirm.service';
import { AdminAccountDetailPage } from './account-detail-page';
import { AdminAccountsPage } from './accounts-page';
import { AdminApi } from './admin-api';
import { AdminDashboardPage } from './dashboard-page';
import { AdminStaffPage } from './staff-page';
import { account, dashboard, detail, staff } from './admin-test-data';

type FakeApi = { [K in keyof AdminApi]: ReturnType<typeof vi.fn> };
const page = <T>(items: T[]) => ({ items, page: 1, pageSize: 25, total: items.length });
const appError = (kind: AppError['kind'], code?: string, status?: number) =>
  new AppError({ kind, message: 'Server said no.', status, code });

function fakeApi(over: Partial<FakeApi> = {}): FakeApi {
  return {
    dashboard: vi.fn(() => of(dashboard)),
    systemDependencies: vi.fn(() =>
      of({
        status: 'Healthy',
        totalDurationMs: 1,
        checks: [{ name: 'mysql', status: 'Healthy', description: null, durationMs: 1 }],
      }),
    ),
    modules: vi.fn(() => of({ roles: ['ADMIN'], modules: ['PROJECTS', 'REPORTS', 'SURVEYS'] })),
    accounts: vi.fn(() => of(page([account()]))),
    account: vi.fn(() => of(detail())),
    setAccountActive: vi.fn(() => of(account())),
    plans: vi.fn(() => of([])),
    setRole: vi.fn(() => of({ role: 'ARCHITECT', granted: true, changed: true })),
    resendInvitation: vi.fn(() => of({ invitationSent: true })),
    staff: vi.fn(() => of(page([staff()]))),
    createStaff: vi.fn(() => of({ userId: 'new', invitationSent: true })),
    setStaffModules: vi.fn(() => of(staff())),
    issueTemporaryPassword: vi.fn(() =>
      of({
        userId: staff().userId,
        temporaryPassword: 'Temp-1-demo-only',
        mustChangePassword: true,
      }),
    ),
    tasks: vi.fn(() => of(page([]))),
    audit: vi.fn(() => of(page([]))),
    verifyAudit: vi.fn(() => of({ intact: true, eventsChecked: 0 })),
    monitor: vi.fn(() => of(page([]))),
    ...over,
  } as FakeApi;
}

const confirmFake = (yes = true, reason: string | null = 'A clear reason') => ({
  confirm: vi.fn(() => Promise.resolve(yes)),
  confirmWithReason: vi.fn(() => Promise.resolve(yes ? reason : null)),
});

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
    if (!b)
      throw new Error(
        `No button "${label}". Buttons: ${[...el.querySelectorAll('button')].map((x) => x.textContent?.trim()).join(' | ')}`,
      );
    b.click();
    await settle();
    await Promise.resolve();
    await settle();
  };
  return { f, el, settle, click };
}

describe('Admin dashboard', () => {
  it('shows counts, status breakdowns and the module list', async () => {
    const { el } = await mount(AdminDashboardPage, fakeApi());
    expect(el.textContent).toContain('Customers');
    expect(el.textContent).toContain('Pending proposals');
    expect(el.textContent).toContain('ACCEPTED');
    expect(el.textContent).toContain('Surveys');
    expect(el.textContent).toContain('Service & job activity');
  });

  it('shows a loading state, then an error with a working retry', async () => {
    const pending = new Subject<never>();
    const api = fakeApi({ dashboard: vi.fn(() => pending as Observable<never>) });
    const { f, el, settle } = await mount(AdminDashboardPage, api);
    expect(el.querySelector('bm-skeleton')).not.toBeNull();
    pending.error(appError('server', undefined, 500));
    await settle();
    expect(el.querySelector('bm-error-state')).not.toBeNull();
    api.dashboard.mockReturnValue(of(dashboard));
    f.nativeElement.querySelector('bm-error-state button')?.click();
    await settle();
    expect(el.textContent).toContain('Permitted staff modules');
  });

  it('shows the forbidden error state for a 403', async () => {
    const api = fakeApi({
      dashboard: vi.fn(() => throwError(() => appError('forbidden', 'PERMISSION_DENIED', 403))),
    });
    const { el } = await mount(AdminDashboardPage, api);
    expect(el.querySelector('bm-error-state')).not.toBeNull();
    expect(el.textContent).toContain('Access denied');
  });
});

describe('Admin accounts', () => {
  it('lists accounts and calls the accounts endpoint', async () => {
    const api = fakeApi();
    const { el } = await mount(AdminAccountsPage, api);
    expect(api.accounts).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, pageSize: 25 }),
      false,
    );
    expect(el.textContent).toContain('ann@example.invalid');
    expect(el.querySelector('h1')?.textContent).toContain('Accounts');
  });

  it('uses the customers endpoint and title for the customers list', async () => {
    const api = fakeApi();
    const { el } = await mount(AdminAccountsPage, api, { inputs: { customersOnly: true } });
    expect(api.accounts).toHaveBeenCalledWith(expect.anything(), true);
    expect(el.querySelector('h1')?.textContent).toContain('Customers');
  });

  it('shows an empty state and an error state', async () => {
    const empty = await mount(AdminAccountsPage, fakeApi({ accounts: vi.fn(() => of(page([]))) }));
    expect(empty.el.textContent).toContain('No accounts found');
    TestBed.resetTestingModule();
    const failing = await mount(
      AdminAccountsPage,
      fakeApi({ accounts: vi.fn(() => throwError(() => appError('server', undefined, 500))) }),
    );
    expect(failing.el.querySelector('bm-error-state')).not.toBeNull();
  });

  it('applies the search text and status filter from page 1', async () => {
    const api = fakeApi();
    const { el, f, settle } = await mount(AdminAccountsPage, api);
    const search = el.querySelector<HTMLInputElement>('#account-search')!;
    search.value = ' ann ';
    search.dispatchEvent(new Event('input'));
    await settle();
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(api.accounts).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: 'ann', page: 1 }),
      false,
    );
    const status = el.querySelector<HTMLSelectElement>('#account-status')!;
    status.value = 'SUSPENDED';
    status.dispatchEvent(new Event('change'));
    f.detectChanges();
    await settle();
    expect(api.accounts).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'SUSPENDED' }),
      false,
    );
  });
});

describe('Admin account detail', () => {
  const open = (api: FakeApi, confirm = confirmFake()) =>
    mount(AdminAccountDetailPage, api, {
      inputs: { userId: account().userId },
      providers: [{ provide: ConfirmService, useValue: confirm }],
    });

  it('loads the account and its counts', async () => {
    const api = fakeApi();
    const { el } = await open(api);
    expect(api.account).toHaveBeenCalledWith(account().userId);
    expect(el.textContent).toContain('ann@example.invalid');
    expect(el.textContent).toContain('Suspend account');
  });

  it('suspends with a confirmed reason, then reloads and tells the user', async () => {
    const api = fakeApi();
    const confirm = confirmFake(true, 'Reported for abuse');
    const { click } = await open(api, confirm);
    await click('Suspend account');
    expect(confirm.confirmWithReason).toHaveBeenCalledWith(
      expect.objectContaining({ tone: 'danger' }),
    );
    expect(api.setAccountActive).toHaveBeenCalledWith(
      account().userId,
      false,
      'Reported for abuse',
    );
    expect(api.account).toHaveBeenCalledTimes(2);
    expect(TestBed.inject(ToastService).toasts().at(-1)?.title).toBe('Account suspended');
  });

  it('does nothing when the confirmation is cancelled', async () => {
    const api = fakeApi();
    const { click } = await open(api, confirmFake(false));
    await click('Suspend account');
    expect(api.setAccountActive).not.toHaveBeenCalled();
  });

  it('grants a role only after confirmation', async () => {
    const api = fakeApi();
    const confirm = confirmFake();
    const { click } = await open(api, confirm);
    await click('Grant Architect');
    expect(confirm.confirm).toHaveBeenCalled();
    expect(api.setRole).toHaveBeenCalledWith(account().userId, 'ARCHITECT', true);
  });

  it('on a 409 says it changed and offers Reload, never retrying by itself', async () => {
    const api = fakeApi({
      setAccountActive: vi.fn(() => throwError(() => appError('conflict', 'CONFLICT', 409))),
    });
    const { el, click } = await open(api);
    await click('Suspend account');
    expect(api.setAccountActive).toHaveBeenCalledTimes(1);
    expect(el.textContent).toContain('This changed since you opened it');
    await click('Reload');
    expect(api.account).toHaveBeenCalledTimes(2);
    expect(el.textContent).not.toContain('This changed since you opened it');
  });

  it('shows the server message for other failures (403, 422)', async () => {
    const api = fakeApi({
      setRole: vi.fn(() => throwError(() => appError('forbidden', 'PERMISSION_DENIED', 403))),
    });
    const { el, click } = await open(api);
    await click('Grant Administrator');
    expect(el.textContent).toContain('The change was not saved');
    expect(el.textContent).toContain('Server said no.');
  });

  it('shows not-found as an error state, not a forbidden page', async () => {
    const api = fakeApi({
      account: vi.fn(() => throwError(() => appError('not-found', 'NOT_FOUND', 404))),
    });
    const { el } = await open(api);
    expect(el.querySelector('bm-error-state')).not.toBeNull();
  });
});

describe('Admin staff', () => {
  const dialogFake = (result: unknown) => ({ open: vi.fn(() => ({ closed: of(result) })) });
  const open = (api: FakeApi, dialog = dialogFake(undefined), confirm = confirmFake()) =>
    mount(AdminStaffPage, api, {
      providers: [
        { provide: Dialog, useValue: dialog },
        { provide: ConfirmService, useValue: confirm },
      ],
    });
  const fill = async (
    el: HTMLElement,
    settle: () => Promise<void>,
    email: string,
    fullName = '',
  ) => {
    const inputs = el.querySelectorAll<HTMLInputElement>(
      'form input[type=email], form input[type=text]',
    );
    inputs[0]!.value = email;
    inputs[0]!.dispatchEvent(new Event('input'));
    inputs[1]!.value = fullName;
    inputs[1]!.dispatchEvent(new Event('input'));
    await settle();
  };

  it('lists staff with their modules and offers the module list from /modules', async () => {
    const api = fakeApi();
    const { el } = await open(api);
    expect(el.textContent).toContain('sam@example.invalid');
    expect(el.textContent).toContain('Projects');
    expect(api.modules).toHaveBeenCalled();
    expect(el.querySelectorAll('fieldset input[type=checkbox]')).toHaveLength(3);
  });

  it('validates the email before creating staff', async () => {
    const api = fakeApi();
    const { el, settle } = await open(api);
    await fill(el, settle, 'not-an-email');
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(api.createStaff).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Enter a valid email address');
  });

  it('creates staff with chosen modules and says an invitation was sent, with no password field', async () => {
    const api = fakeApi();
    const { el, settle } = await open(api);
    expect(el.querySelector('input[type=password]')).toBeNull();
    await fill(el, settle, ' new@example.invalid ', 'New Person');
    el.querySelectorAll<HTMLInputElement>('fieldset input[type=checkbox]')[1]!.click();
    await settle();
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(api.createStaff).toHaveBeenCalledWith({
      email: 'new@example.invalid',
      fullName: 'New Person',
      modules: ['REPORTS'],
    });
    expect(el.textContent).toContain('Invitation sent');
    expect(el.textContent).toContain('An invitation was emailed to new@example.invalid');
  });

  it('shows the server error when creation fails (409 duplicate)', async () => {
    const api = fakeApi({
      createStaff: vi.fn(() =>
        throwError(() => appError('conflict', 'EMAIL_ALREADY_REGISTERED', 409)),
      ),
    });
    const { el, settle } = await open(api);
    await fill(el, settle, 'dup@example.invalid');
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(el.textContent).toContain('Staff member not created');
  });

  it('changes modules with the row scope version and refreshes the list', async () => {
    const api = fakeApi();
    const { click } = await open(api, dialogFake(['REPORTS']));
    await click('Modules');
    expect(api.setStaffModules).toHaveBeenCalledWith(
      staff().userId,
      ['REPORTS'],
      staff().scopeVersion,
    );
    expect(api.staff).toHaveBeenCalledTimes(2);
  });

  it('does not save modules when the dialog is dismissed', async () => {
    const api = fakeApi();
    const { click } = await open(api, dialogFake(undefined));
    await click('Modules');
    expect(api.setStaffModules).not.toHaveBeenCalled();
  });

  it('on a stale scope version (409) says it changed, offers Reload, and does not retry', async () => {
    const api = fakeApi({
      setStaffModules: vi.fn(() =>
        throwError(() => appError('conflict', 'SCOPE_VERSION_CONFLICT', 409)),
      ),
    });
    const { el, click } = await open(api, dialogFake(['REPORTS']));
    await click('Modules');
    expect(api.setStaffModules).toHaveBeenCalledTimes(1);
    expect(el.textContent).toContain('This changed since you opened it');
    await click('Reload');
    expect(api.staff).toHaveBeenCalledTimes(2);
  });

  it('resends an invitation after confirmation', async () => {
    const api = fakeApi();
    const confirm = confirmFake();
    const { click } = await open(api, dialogFake(undefined), confirm);
    await click('Resend invitation');
    expect(confirm.confirm).toHaveBeenCalled();
    expect(api.resendInvitation).toHaveBeenCalledWith(staff().userId);
  });

  it('shows the temporary password once, in a dialog, and keeps it nowhere else', async () => {
    const api = fakeApi();
    const dialog = dialogFake(undefined);
    const { el, click } = await open(api, dialog);
    await click('Temporary password');
    expect(api.issueTemporaryPassword).toHaveBeenCalledWith(staff().userId);
    const call = (
      dialog.open.mock.calls as unknown as [unknown, { data: { temporaryPassword: string } }][]
    ).at(-1)!;
    expect(call[1].data.temporaryPassword).toBe('Temp-1-demo-only');
    expect(el.textContent).not.toContain('Temp-1-demo-only');
    expect(
      TestBed.inject(ToastService)
        .toasts()
        .map((t) => t.message ?? '')
        .join(' '),
    ).not.toContain('Temp-1');
  });

  it('does not issue a temporary password when the confirmation is declined', async () => {
    const api = fakeApi();
    const { click } = await open(api, dialogFake(undefined), confirmFake(false));
    await click('Temporary password');
    expect(api.issueTemporaryPassword).not.toHaveBeenCalled();
  });

  it('shows empty and error states for the list', async () => {
    const empty = await open(fakeApi({ staff: vi.fn(() => of(page([]))) }));
    expect(empty.el.textContent).toContain('No staff yet');
    TestBed.resetTestingModule();
    const failing = await open(
      fakeApi({
        staff: vi.fn(() => throwError(() => appError('forbidden', 'PERMISSION_DENIED', 403))),
      }),
    );
    expect(failing.el.querySelector('bm-error-state')).not.toBeNull();
  });
});
