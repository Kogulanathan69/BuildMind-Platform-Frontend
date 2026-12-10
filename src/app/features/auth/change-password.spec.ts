import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { AccountSecurityApi } from '../../core/auth/account-security-api';
import { AppError } from '../../core/api/app-error';
import { ChangePassword } from './change-password';

const OLD = 'Temporary-Pass-12345';
const NEW = 'BrandNewPass-1';

async function render(api: Partial<AccountSecurityApi>) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: ChangePassword }]),
      { provide: AccountSecurityApi, useValue: api },
    ],
  });
  const router = TestBed.inject(Router);
  await router.navigateByUrl('/auth/change-password');
  const f = TestBed.createComponent(ChangePassword);
  await f.whenStable();
  const el = f.nativeElement as HTMLElement;
  const fill = async (current: string, next: string, confirm: string) => {
    const inputs = el.querySelectorAll<HTMLInputElement>('bm-password-input input');
    [current, next, confirm].forEach((v, i) => {
      inputs[i]!.value = v;
      inputs[i]!.dispatchEvent(new Event('input'));
    });
    await f.whenStable();
  };
  const submit = async () => {
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await f.whenStable();
  };
  return { f, el, router, fill, submit };
}

describe('Change password', () => {
  it('validates required fields, the 8 to 15 character policy and the match before calling the API', async () => {
    const api = { changePassword: vi.fn(() => of(undefined)) };
    const { el, fill, submit } = await render(api);
    await submit();
    expect(api.changePassword).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Current password is required.');
    await fill(OLD, 'short', 'short');
    await submit();
    expect(api.changePassword).not.toHaveBeenCalled();
    await fill(OLD, NEW, NEW + 'x');
    await submit();
    expect(api.changePassword).not.toHaveBeenCalled();
    expect(el.textContent).toContain('The passwords do not match.');
  });

  it('sends the three fields, then goes to sign-in with a changed notice', async () => {
    const api = { changePassword: vi.fn(() => of(undefined)) };
    const { router, fill, submit } = await render(api);
    const nav = vi.spyOn(router, 'navigate');
    await fill(OLD, NEW, NEW);
    await submit();
    expect(api.changePassword).toHaveBeenCalledWith({
      currentPassword: OLD,
      newPassword: NEW,
      confirmPassword: NEW,
    });
    expect(nav).toHaveBeenCalledWith(['/auth/sign-in'], { queryParams: { changed: '1' } });
  });

  it('maps 422 CURRENT_PASSWORD_INCORRECT to the current password field and keeps the form', async () => {
    const api = {
      changePassword: vi.fn(() =>
        throwError(
          () =>
            new AppError({
              kind: 'validation',
              message: 'x',
              status: 422,
              code: 'CURRENT_PASSWORD_INCORRECT',
            }),
        ),
      ),
    };
    const { el, router, fill, submit } = await render(api);
    const nav = vi.spyOn(router, 'navigate');
    await fill(OLD, NEW, NEW);
    await submit();
    expect(nav).not.toHaveBeenCalled();
    expect(el.textContent).toContain('The current password is incorrect.');
    expect(el.querySelector('[role="alert"]')?.textContent ?? '').not.toContain(
      'Something went wrong',
    );
    expect(el.querySelectorAll<HTMLInputElement>('bm-password-input input')[1]!.value).toBe(NEW);
  });

  it('shows a server alert for other failures and blocks double submission', async () => {
    const pending = new Subject<void>();
    const api = { changePassword: vi.fn(() => pending) };
    const { el, f, fill, submit } = await render(api);
    await fill(OLD, NEW, NEW);
    await submit();
    await submit();
    expect(api.changePassword).toHaveBeenCalledTimes(1);
    pending.error(new AppError({ kind: 'server', message: 'The server had a problem.' }));
    await f.whenStable();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('The server had a problem.');
  });
});
