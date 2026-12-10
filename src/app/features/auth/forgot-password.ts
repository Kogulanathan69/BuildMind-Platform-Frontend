import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AUTH_API } from '../../core/auth/auth-api';
import { createSubmitState } from '../../shared/forms/submit-state';
import { Button } from '../../shared/ui/button/button';
import { FormAlert } from '../../shared/ui/form-alert/form-alert';
import { FormField } from '../../shared/ui/form-field/form-field';
import { BmInput } from '../../shared/ui/form-field/input.directive';
import { authAlert } from './auth-messages';
import { Icon } from '../../shared/ui/icon/icon';

/**
 * C04 — Forgot password. The confirmation is deliberately neutral: it never reveals whether an
 * account exists for the email (prevents account enumeration).
 */

@Component({
  selector: 'bm-forgot-password',
  imports: [Icon, ReactiveFormsModule, RouterLink, Button, FormAlert, FormField, BmInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './forgot-password.html',
  styleUrl: './forgot-password.css',
})
export class ForgotPassword {
  private readonly api = inject(AUTH_API);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
  });
  protected readonly submit$ = createSubmitState();
  protected readonly sent = signal(false);
  protected readonly alert = computed(() => {
    const e = this.submit$.error();
    return e ? authAlert(e, 'forgot') : null;
  });

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.submit$.run(
      () => this.api.forgotPassword(this.form.controls.email.value.trim()),
      () => this.sent.set(true),
    );
  }
}
