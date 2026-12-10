import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AUTH_API } from '../../core/auth/auth-api';
import { createSubmitState } from '../../shared/forms/submit-state';
import { Button } from '../../shared/ui/button/button';
import { FormAlert } from '../../shared/ui/form-alert/form-alert';
import { FormField } from '../../shared/ui/form-field/form-field';
import { BmInput } from '../../shared/ui/form-field/input.directive';
import { Spinner } from '../../shared/ui/spinner/spinner';
import { authAlert, isInvalidTokenError } from './auth-messages';
import { readLinkToken } from './link-token';
import { Icon } from '../../shared/ui/icon/icon';

/** Email verification (C03 follow-up): verifies a link token, or lets the user resend a link. */

@Component({
  selector: 'bm-verify-email',
  imports: [Icon, ReactiveFormsModule, RouterLink, Button, FormAlert, FormField, BmInput, Spinner],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './verify-email.html',
  styleUrl: './verify-email.css',
})
export class VerifyEmail {
  private readonly api = inject(AUTH_API);
  private readonly link = readLinkToken();
  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: [this.link.email ?? '', [Validators.required, Validators.email]],
  });
  protected readonly state = signal<'idle' | 'verifying' | 'verified' | 'invalid' | 'failed'>(
    'idle',
  );
  private readonly verify$ = createSubmitState();
  protected readonly resend$ = createSubmitState();
  protected readonly resent = signal(false);
  protected readonly verifyAlert = computed(() => {
    const e = this.verify$.error();
    return e && !isInvalidTokenError(e) ? authAlert(e, 'verify') : null;
  });
  protected readonly resendAlert = computed(() => {
    const e = this.resend$.error();
    return e ? authAlert(e, 'verify') : null;
  });

  constructor() {
    const token = this.link.token();
    if (!token) return;
    this.state.set('verifying');
    effect(() => {
      const e = this.verify$.error();
      if (e) this.state.set(isInvalidTokenError(e) ? 'invalid' : 'failed');
    });
    this.verify$.run(
      () => this.api.verifyEmail(token),
      () => this.state.set('verified'),
    );
  }

  protected resend(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.resent.set(false);
    this.resend$.run(
      () => this.api.resendVerification(this.form.controls.email.value.trim()),
      () => this.resent.set(true),
    );
  }
}
