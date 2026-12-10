import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Button } from '../../shared/ui/button/button';
import { FormAlert } from '../../shared/ui/form-alert/form-alert';
import { FormField } from '../../shared/ui/form-field/form-field';
import { BmInput } from '../../shared/ui/form-field/input.directive';
import { PasswordInput } from '../../shared/ui/password-input/password-input';
import { EmailCodeStep } from './email-code-step';
import { OTP_LENGTH } from './email-otp-api';
import { PendingVerification } from './pending-verification';
import { Icon } from '../../shared/ui/icon/icon';

type Step = 'credentials' | 'code' | 'done';

/**
 * Verify an email address with a six-digit code. Registration continues here automatically: the
 * email and password just used are handed over in memory (once), so the first code is sent without
 * asking again. Opened directly (or after a reload) it is the normal "I did not finish" page and asks
 * for the account's email and password, because the server requires both for this anonymous call.
 * This is not a second sign-in page: it only proves the address.
 */

@Component({
  selector: 'bm-verify-code',
  imports: [
    Icon,
    ReactiveFormsModule,
    RouterLink,
    Button,
    FormAlert,
    FormField,
    BmInput,
    PasswordInput,
    EmailCodeStep,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './verify-code.html',
  styleUrl: './verify-code.css',
})
export class VerifyCode {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly pending = inject(PendingVerification);
  private readonly router = inject(Router);
  protected readonly length = OTP_LENGTH;
  protected readonly step = signal<Step>('credentials');
  /** True when the person has just created their account and arrived here from registration. */
  protected readonly fromRegistration = signal(false);
  protected readonly credentials = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  constructor() {
    const handedOver = this.pending.take();
    if (handedOver) {
      this.credentials.setValue({ email: handedOver.email, password: handedOver.password });
      this.fromRegistration.set(true);
      this.step.set('code');
      return;
    }
    // After a reload the password is gone, but the email travels in the history entry.
    const state: unknown = this.router.currentNavigation()?.extras.state ?? history.state;
    const email = (state as { email?: unknown } | null)?.email;
    if (typeof email === 'string') this.credentials.controls.email.setValue(email);
  }

  protected start(): void {
    this.credentials.markAllAsTouched();
    if (this.credentials.invalid) return;
    this.step.set('code');
  }
}
