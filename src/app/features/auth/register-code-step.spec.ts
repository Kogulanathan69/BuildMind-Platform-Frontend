import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../core/api/app-error';
import { AUTH_API } from '../../core/auth/auth-api';
import { EmailOtpApi } from './email-otp-api';
import { Register } from './register';

const PASSWORD = 'valid-pass-123';

/** Registration continues to a second step: confirm the email with a six-digit code. */
describe('Register step 2: email code', () => {
  let fixture: ComponentFixture<Register>;
  let otp: { send: ReturnType<typeof vi.fn>; verify: ReturnType<typeof vi.fn> };
  let auth: { register: ReturnType<typeof vi.fn> };

  async function register(over: Partial<typeof otp> = {}) {
    vi.useFakeTimers();
    otp = {
      send: vi.fn(() => of({ challengeId: 'c1', message: 'generic' })),
      verify: vi.fn(() => of(true)),
      ...over,
    };
    auth = { register: vi.fn(() => of(undefined)) };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Register],
      providers: [
        provideRouter([]),
        { provide: AUTH_API, useValue: auth },
        { provide: EmailOtpApi, useValue: otp },
      ],
    });
    fixture = TestBed.createComponent(Register);
    fixture.detectChanges();
    fixture.componentInstance['form'].setValue({
      email: 'new@example.test',
      password: PASSWORD,
      confirm: PASSWORD,
      acceptedTerms: true,
    });
    (fixture.nativeElement.querySelector('form') as HTMLFormElement).dispatchEvent(
      new Event('submit'),
    );
    await settle();
  }
  afterEach(() => vi.useRealTimers());
  async function settle() {
    fixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
  }
  const root = () => fixture.nativeElement as HTMLElement;
  const text = () => root().textContent?.replace(/\s+/g, ' ') ?? '';
  const button = (label: RegExp) =>
    [...root().querySelectorAll('button, a')].find((b) => label.test(b.textContent ?? '')) as
      HTMLElement | undefined;
  async function enter(code: string) {
    const input = root().querySelector<HTMLInputElement>('input[formcontrolname="code"]')!;
    input.value = code;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    button(/Verify email/)!.click();
    await settle();
  }

  it('sends the first code as soon as the account is created, using the email and password just entered', async () => {
    await register();
    expect(auth.register).toHaveBeenCalledTimes(1);
    expect(text()).toContain('Account created');
    expect(text()).toContain('Step 2');
    expect(otp.send).toHaveBeenCalledTimes(1);
    expect(otp.send).toHaveBeenCalledWith('new@example.test', PASSWORD, false);
    expect(text()).toContain('we have sent a 6-digit code');
    expect(root().querySelector('input[formcontrolname="code"]')).not.toBeNull();
  });

  it('verifies the code and confirms it', async () => {
    await register();
    await enter('123456');
    expect(otp.verify).toHaveBeenCalledWith('new@example.test', PASSWORD, 'c1', '123456');
    expect(text()).toContain('Email verified');
    expect(root().querySelector('input[formcontrolname="code"]')).toBeNull();
  });

  it('accepts only six digits and shows one plain message for a wrong code', async () => {
    await register({
      verify: vi.fn(() =>
        throwError(() => new AppError({ kind: 'validation', message: 'x', status: 400 })),
      ),
    });
    await enter('12345');
    expect(otp.verify).not.toHaveBeenCalled();
    await enter('000000');
    expect(otp.verify).toHaveBeenCalledTimes(1);
    expect(text()).toContain('That code did not work');
    expect(text()).toContain('allows 5 tries');
  });

  it('offers a new code only after the 60 second cooldown', async () => {
    await register();
    expect(button(/Send a new code/)).toBeUndefined();
    expect(text()).toContain('in 60 seconds');
    await vi.advanceTimersByTimeAsync(60_000);
    await settle();
    button(/Send a new code/)!.click();
    await settle();
    expect(otp.send).toHaveBeenLastCalledWith('new@example.test', PASSWORD, true);
  });

  it('never blocks: sign in stays available, and a send failure is explained without alarm', async () => {
    await register({
      send: vi.fn(() =>
        throwError(() => new AppError({ kind: 'server', message: 'Not available', status: 500 })),
      ),
    });
    expect(button(/^\s*Sign in\s*$/)).toBeTruthy();
    expect(text()).toContain('email verification may not be needed right now');
    expect(text()).toContain('Not available');
    expect(root().querySelector('input[formcontrolname="code"]')).toBeNull();
  });
});
