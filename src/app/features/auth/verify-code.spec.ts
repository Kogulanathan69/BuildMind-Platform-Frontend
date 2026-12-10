import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../core/api/app-error';
import { EmailOtpApi, isWellFormedCode } from './email-otp-api';
import { VerifyCode } from './verify-code';

const bad = () =>
  new AppError({
    kind: 'validation',
    message: 'Verification could not be completed.',
    status: 400,
  });

describe('VerifyCode', () => {
  let fixture: ComponentFixture<VerifyCode>;
  let api: { send: ReturnType<typeof vi.fn>; verify: ReturnType<typeof vi.fn> };

  async function render(over: Partial<typeof api> = {}) {
    vi.useFakeTimers();
    api = {
      send: vi.fn(() =>
        of({
          challengeId: 'c1',
          message: 'If an eligible account exists, a verification code will be sent.',
        }),
      ),
      verify: vi.fn(() => of(true)),
      ...over,
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [VerifyCode],
      providers: [provideRouter([]), { provide: EmailOtpApi, useValue: api }],
    });
    fixture = TestBed.createComponent(VerifyCode);
    await settle();
  }
  afterEach(() => vi.useRealTimers());
  async function settle() {
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();
  }
  const root = () => fixture.nativeElement as HTMLElement;
  const text = () => root().textContent?.replace(/\s+/g, ' ') ?? '';
  const button = (label: RegExp) =>
    [...root().querySelectorAll('button, a')].find((b) => label.test(b.textContent ?? '')) as
      HTMLElement | undefined;
  async function fill(selector: string, value: string) {
    const input = root().querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  }
  async function sendCode() {
    await fill('input[type="email"]', ' person@example.test ');
    await fill('bm-password-input input', 'a-long-enough-password');
    button(/Send code/)!.click();
    await settle();
  }

  it('asks for the account email and password, then sends the code', async () => {
    await render();
    expect(text()).toContain('Verify your email');
    await sendCode();
    expect(api.send).toHaveBeenCalledWith('person@example.test', 'a-long-enough-password', false);
    expect(text()).toContain('If an eligible account exists, we have sent a 6-digit code');
    expect(text()).toContain('expires after 5 minutes');
  });

  it('never says whether an account exists', async () => {
    await render();
    await sendCode();
    expect(text()).not.toMatch(/no account|not found|does not exist|already verified/i);
  });

  it('will not send without a valid email and a password', async () => {
    await render();
    button(/Send code/)!.click();
    await settle();
    expect(api.send).not.toHaveBeenCalled();
  });

  it('accepts only six digits', async () => {
    await render();
    await sendCode();
    for (const value of ['12345', '12345a', '1234567', '']) {
      await fill('input[formcontrolname="code"]', value);
      button(/Verify email/)!.click();
      await settle();
    }
    expect(api.verify).not.toHaveBeenCalled();
  });

  it('verifies with the challenge, the email, the password and the code, then offers sign-in', async () => {
    await render();
    await sendCode();
    await fill('input[formcontrolname="code"]', '123456');
    button(/Verify email/)!.click();
    await settle();
    expect(api.verify).toHaveBeenCalledWith(
      'person@example.test',
      'a-long-enough-password',
      'c1',
      '123456',
    );
    expect(text()).toContain('Email verified');
    expect(root().querySelector('a[href="/auth/sign-in"]')).toBeTruthy();
    expect(root().querySelector('form')).toBeNull();
  });

  it('answers every wrong code the same way and says how long and how often a code works', async () => {
    await render({ verify: vi.fn(() => throwError(bad)) });
    await sendCode();
    await fill('input[formcontrolname="code"]', '000000');
    button(/Verify email/)!.click();
    await settle();
    expect(text()).toContain('That code did not work');
    expect(text()).toContain('allows 5 tries');
    expect(text()).toContain('expires after 5 minutes');
    expect(text()).not.toContain('Verification could not be completed.');
    expect(root().querySelector('form')).not.toBeNull();
  });

  it('shows a different failure (such as too many requests) with its own message', async () => {
    await render({
      verify: vi.fn(() =>
        throwError(() => new AppError({ kind: 'rate-limited', message: 'Slow down', status: 429 })),
      ),
    });
    await sendCode();
    await fill('input[formcontrolname="code"]', '000000');
    button(/Verify email/)!.click();
    await settle();
    expect(text()).toContain('Too many attempts');
    expect(text()).not.toContain('That code did not work');
  });

  it('holds "send a new code" for 60 seconds, then allows it and starts a new challenge', async () => {
    await render();
    await sendCode();
    expect(text()).toContain('ask for a new code in 60 seconds');
    expect(button(/Send a new code/)).toBeUndefined();
    await vi.advanceTimersByTimeAsync(30_000);
    await settle();
    expect(text()).toContain('in 30 seconds');
    await vi.advanceTimersByTimeAsync(30_000);
    await settle();
    button(/Send a new code/)!.click();
    await settle();
    expect(api.send).toHaveBeenLastCalledWith(
      'person@example.test',
      'a-long-enough-password',
      true,
    );
    expect(text()).toContain('in 60 seconds');
  });

  it('a send failure keeps the person on the first step with a plain message', async () => {
    await render({
      send: vi.fn(() =>
        throwError(() => new AppError({ kind: 'rate-limited', message: 'Too fast', status: 429 })),
      ),
    });
    await sendCode();
    expect(text()).toContain('Too many attempts');
    expect(root().querySelector('input[formcontrolname="code"]')).toBeNull();
  });

  it('is not a second sign-in page: it only links back to sign in', async () => {
    await render();
    expect(text()).not.toMatch(/welcome back|admin|staff|architect/i);
    expect(root().querySelectorAll('a[href="/auth/sign-in"]')).toHaveLength(1);
  });
});

describe('isWellFormedCode', () => {
  it('is exactly six digits', () => {
    expect(isWellFormedCode('123456')).toBe(true);
    expect(isWellFormedCode('000000')).toBe(true);
    for (const v of ['12345', '1234567', '12345a', ' 12345', '٣٣٣٣٣٣', ''])
      expect(isWellFormedCode(v)).toBe(false);
  });
});
