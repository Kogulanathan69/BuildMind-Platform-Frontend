import { HttpClient, HttpContext } from '@angular/common/http';
import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TEST_API_BASE, provideCoreHttpTesting } from '../../../testing/core-test-providers';
import { AppError } from '../api/app-error';
import { IS_API_REQUEST } from '../api/http-context';

const problem = (code: string, status = 403) => ({ status, code, title: code });

describe('403 PASSWORD_CHANGE_REQUIRED', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', children: [] }]), ...provideCoreHttpTesting()],
    }),
  );

  const call = async (path: string, body: object, status = 403) => {
    const http = TestBed.inject(HttpClient);
    const ctrl = TestBed.inject(HttpTestingController);
    const result = firstValueFrom(
      http.get(path, { context: new HttpContext().set(IS_API_REQUEST, true) }),
    ).catch((e: unknown) => e as AppError);
    ctrl.expectOne(`${TEST_API_BASE}/${path}`).flush(body, { status, statusText: 'x' });
    return (await result) as AppError;
  };

  it('keeps the backend code on the error', async () => {
    const error = await call('api/v1/projects', problem('PASSWORD_CHANGE_REQUIRED'));
    expect(error.kind).toBe('forbidden');
    expect(error.code).toBe('PASSWORD_CHANGE_REQUIRED');
  });

  it('navigates to the change-password page once', async () => {
    const router = TestBed.inject(Router);
    const nav = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await call('api/v1/projects', problem('PASSWORD_CHANGE_REQUIRED'));
    expect(nav).toHaveBeenCalledTimes(1);
    expect(nav).toHaveBeenCalledWith('/auth/change-password');
  });

  it('does not navigate again when the user is already on the change-password page', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/auth/change-password');
    const nav = vi.spyOn(router, 'navigateByUrl');
    await call('api/v1/users/me/access', problem('PASSWORD_CHANGE_REQUIRED'));
    expect(nav).not.toHaveBeenCalled();
  });

  it('does not redirect for an ordinary PERMISSION_DENIED', async () => {
    const router = TestBed.inject(Router);
    const nav = vi.spyOn(router, 'navigateByUrl');
    const error = await call('api/v1/admin/accounts', problem('PERMISSION_DENIED'));
    expect(error.kind).toBe('forbidden');
    expect(error.code).toBe('PERMISSION_DENIED');
    expect(nav).not.toHaveBeenCalled();
  });
});
