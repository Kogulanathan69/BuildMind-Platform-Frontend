import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Button } from '../../shared/ui/button/button';
import { FormAlert } from '../../shared/ui/form-alert/form-alert';
import { FormField } from '../../shared/ui/form-field/form-field';
import { BmInput } from '../../shared/ui/form-field/input.directive';
import { PasswordInput } from '../../shared/ui/password-input/password-input';
import { EmailCodeStep } from './email-code-step';
import { OTP_LENGTH } from './email-otp-api';
import { Icon } from '../../shared/ui/icon/icon';

type Step = 'credentials' | 'code' | 'done';

/**
 * Verify an email address with a six-digit code, for someone who did not finish when they registered.
 * This is not a second sign-in page: it only proves the address. It asks for the account password
 * because the server requires it for this anonymous call.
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
  protected readonly length = OTP_LENGTH;
  protected readonly step = signal<Step>('credentials');
  protected readonly credentials = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  protected start(): void {
    this.credentials.markAllAsTouched();
    if (this.credentials.invalid) return;
    this.step.set('code');
  }
}
