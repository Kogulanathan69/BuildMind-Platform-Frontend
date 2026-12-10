import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subscription, timer } from 'rxjs';
import { createSubmitState } from '../../shared/forms/submit-state';
import { Button } from '../../shared/ui/button/button';
import { FormAlert } from '../../shared/ui/form-alert/form-alert';
import { FormField } from '../../shared/ui/form-field/form-field';
import { BmInput } from '../../shared/ui/form-field/input.directive';
import { authAlert } from './auth-messages';
import {
  EmailOtpApi,
  OTP_EXPIRY_MINUTES,
  OTP_LENGTH,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_SECONDS,
} from './email-otp-api';

/**
 * Sends a six-digit code to an account's email and checks it. Used as step 2 of registration and on
 * the "Verify your email" page. It sends the first code as soon as it appears. Its wording never
 * reveals whether an account exists, and a send failure never blocks the person: the parent keeps its
 * own way forward (sign in, or go back).
 */
@Component({
  selector: 'bm-email-code-step',
  imports: [ReactiveFormsModule, Button, FormAlert, FormField, BmInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './email-code-step.html',
  styleUrl: './email-code-step.css',
})
export class EmailCodeStep {
  readonly email = input.required<string>();
  readonly password = input.required<string>();
  readonly verified = output<void>();

  private readonly api = inject(EmailOtpApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly length = OTP_LENGTH;
  protected readonly expiry = OTP_EXPIRY_MINUTES;
  protected readonly maxAttempts = OTP_MAX_ATTEMPTS;

  protected readonly challengeId = signal('');
  protected readonly cooldown = signal(0);
  private readonly notVerified = signal(false);
  private ticking: Subscription | null = null;

  protected readonly codeForm = this.fb.group({
    code: ['', [Validators.required, Validators.pattern(new RegExp(`^[0-9]{${OTP_LENGTH}}$`))]],
  });
  protected readonly sending = createSubmitState();
  protected readonly verifying = createSubmitState();

  protected readonly sendAlert = computed(() => {
    const e = this.sending.error();
    if (!e) return null;
    if (e.kind === 'not-found') {
      return {
        heading: 'Email verification is optional right now',
        message:
          'This backend does not require a verification code. You can sign in directly below.',
        tone: 'warning' as const,
        reference: e.correlationId,
      };
    }
    return authAlert(e, 'verify');
  });
  /** The server answers every failed attempt the same way: a 400, with nothing about why. */
  protected readonly wrongCode = computed(() => {
    const e = this.verifying.error();
    return this.notVerified() || (!!e && (e.kind === 'validation' || e.status === 400));
  });
  protected readonly verifyAlert = computed(() => {
    const e = this.verifying.error();
    return e && !this.wrongCode() ? authAlert(e, 'verify') : null;
  });

  constructor() {
    queueMicrotask(() => this.send(false));
  }

  protected send(resend: boolean): void {
    this.sending.run(
      () => this.api.send(this.email(), this.password(), resend),
      (reply) => {
        this.challengeId.set(reply.challengeId);
        this.notVerified.set(false);
        this.verifying.reset();
        this.codeForm.reset({ code: '' });
        this.startCooldown();
      },
    );
    // A failed send still starts the cooldown, as the server enforces one either way.
    if (this.sending.pending()) this.startCooldown();
  }

  protected verify(): void {
    this.codeForm.markAllAsTouched();
    if (this.codeForm.invalid) return;
    this.notVerified.set(false);
    this.verifying.run(
      () =>
        this.api.verify(
          this.email(),
          this.password(),
          this.challengeId(),
          this.codeForm.controls.code.value,
        ),
      (ok) => (ok ? this.verified.emit() : this.notVerified.set(true)),
    );
  }

  private startCooldown(): void {
    this.ticking?.unsubscribe();
    this.cooldown.set(OTP_RESEND_COOLDOWN_SECONDS);
    this.ticking = timer(1000, 1000)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        const left = this.cooldown() - 1;
        this.cooldown.set(Math.max(0, left));
        if (left <= 0) this.ticking?.unsubscribe();
      });
  }
}
