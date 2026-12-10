import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../core/api/app-error';
import { AUTH_API } from '../../core/auth/auth-api';
import { EmailOtpApi } from './email-otp-api';
import { PendingVerification } from './pending-verification';
import { Register } from './register';
import { VerifyCode } from './verify-code';

const PASSWORD = 'valid-pass-123';
const EMAIL = 'new@example.test';

interface OtpDouble {
  send: ReturnType<typeof vi.fn>;
  verify: ReturnType<typeof vi.fn>;
}

function setup(over: Partial<OtpDouble> = {}, register = vi.fn(() => of(undefined))) {
  const otp: OtpDouble = {
    send: vi.fn(() => of({ challengeId: 'c1', message: 'generic' })),
    verify: vi.fn(() => of(true)),
    ...over,
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AUTH_API, useValue: { register } },
      { provide: EmailOtpApi, useValue: otp },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  return { otp, register, navigate, pending: TestBed.inject(PendingVerification) };
}

async function settle(fixture: ComponentFixture<unknown>) {
  fixture.detectChanges();
  await Promise.resolve();
  await Promise.resolve();
  fixture.detectChanges();
}
const text = (f: ComponentFixture<unknown>) =>
  ((f.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');
const find = (f: ComponentFixture<unknown>, label: RegExp) =>
  [...(f.nativeElement as HTMLElement).querySelectorAll('button, a')].find((b) =>
    label.test(b.textContent ?? ''),
  ) as HTMLElement | undefined;

async function submitRegistration(fixture: ComponentFixture<Register>) {
  fixture.detectChanges();
  fixture.componentInstance['form'].setValue({
    email: EMAIL,
    password: PASSWORD,
    confirm: PASSWORD,
    acceptedTerms: true,
  });
  (fixture.nativeElement as HTMLElement).querySelector('form')!.dispatchEvent(new Event('submit'));
  await settle(fixture);
}

describe('Registration hands over to the verification page', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('goes to /auth/verify-code after the account is created, without sending the code itself', async () => {
    const { otp, navigate, register } = setup();
    const fixture = TestBed.createComponent(Register);
    await submitRegistration(fixture);

    expect(register).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/auth/verify-code'], { state: { email: EMAIL } });
    expect(otp.send).not.toHaveBeenCalled();
  });

  it('keeps the credentials in memory only: one use, never in storage or the route', async () => {
    const { navigate, pending } = setup();
    const fixture = TestBed.createComponent(Register);
    await submitRegistration(fixture);

    expect(JSON.stringify(navigate.mock.calls)).not.toContain(PASSWORD);
    expect(JSON.stringify({ ...localStorage })).not.toContain(PASSWORD);
    expect(JSON.stringify({ ...sessionStorage })).not.toContain(PASSWORD);
    expect(pending.take()).toEqual({ email: EMAIL, password: PASSWORD });
    expect(pending.take()).toBeNull();
  });

  it('does not navigate or hand over anything when registration is refused', async () => {
    const refused = vi.fn(() =>
      throwError(() => new AppError({ kind: 'validation', message: 'x', status: 400 })),
    );
    const { navigate, pending } = setup({}, refused);
    const fixture = TestBed.createComponent(Register);
    await submitRegistration(fixture);

    expect(navigate).not.toHaveBeenCalled();
    expect(pending.take()).toBeNull();
    expect(text(fixture)).toContain('We could not create the account');
  });

  it('ignores a second submit once the account was created', async () => {
    const { register, navigate } = setup();
    const fixture = TestBed.createComponent(Register);
    await submitRegistration(fixture);
    (fixture.nativeElement as HTMLElement)
      .querySelector('form')
      ?.dispatchEvent(new Event('submit'));
    await settle(fixture);

    expect(register).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});

describe('Verify-code page after registration', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('sends the first code automatically from the handed-over credentials and asks for no password', async () => {
    const { otp, pending } = setup();
    pending.set({ email: EMAIL, password: PASSWORD });
    const fixture = TestBed.createComponent(VerifyCode);
    await settle(fixture);

    expect(otp.send).toHaveBeenCalledTimes(1);
    expect(otp.send).toHaveBeenCalledWith(EMAIL, PASSWORD, false);
    expect(text(fixture)).toContain('we have sent a 6-digit code');
    expect(text(fixture)).toContain('Your account was created');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('input[type="password"]'),
    ).toBeNull();
    expect(pending.take()).toBeNull();
  });

  it('shows the normal credentials form when opened directly', async () => {
    const { otp } = setup();
    const fixture = TestBed.createComponent(VerifyCode);
    await settle(fixture);

    expect(otp.send).not.toHaveBeenCalled();
    expect(find(fixture, /Send code/)).toBeTruthy();
  });

  it('verifies the code and offers sign-in', async () => {
    const { otp, pending } = setup();
    pending.set({ email: EMAIL, password: PASSWORD });
    const fixture = TestBed.createComponent(VerifyCode);
    await settle(fixture);
    const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      'input[formcontrolname="code"]',
    )!;
    input.value = '123456';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(fixture);
    find(fixture, /Verify email/)!.click();
    await settle(fixture);

    expect(otp.verify).toHaveBeenCalledWith(EMAIL, PASSWORD, 'c1', '123456');
    expect(text(fixture)).toContain('Email verified');
    expect(find(fixture, /Go to sign in/)).toBeTruthy();
  });

  it('keeps the person on the page when delivery fails, and lets them request a code after the cooldown', async () => {
    const send = vi
      .fn()
      .mockReturnValueOnce(
        throwError(() => new AppError({ kind: 'server', message: 'down', status: 500 })),
      )
      .mockReturnValue(of({ challengeId: 'c2', message: 'generic' }));
    const { otp, pending } = setup({ send });
    pending.set({ email: EMAIL, password: PASSWORD });
    const fixture = TestBed.createComponent(VerifyCode);
    await settle(fixture);
    expect(text(fixture)).toContain('Verify your email');
    expect(find(fixture, /Send a code/)).toBeTruthy();
    find(fixture, /Send a code/)!.click();
    await settle(fixture);

    expect(otp.send).toHaveBeenLastCalledWith(EMAIL, PASSWORD, true);
    expect(text(fixture)).toContain('we have sent a 6-digit code');
  });

  it('shows one plain message for a wrong code', async () => {
    const verify = vi.fn(() =>
      throwError(() => new AppError({ kind: 'validation', message: 'x', status: 400 })),
    );
    const { pending } = setup({ verify });
    pending.set({ email: EMAIL, password: PASSWORD });
    const fixture = TestBed.createComponent(VerifyCode);
    await settle(fixture);
    const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      'input[formcontrolname="code"]',
    )!;
    input.value = '000000';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(fixture);
    find(fixture, /Verify email/)!.click();
    await settle(fixture);

    expect(text(fixture)).toContain('That code did not work');
  });
});
