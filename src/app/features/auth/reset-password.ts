import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AUTH_API } from '../../core/auth/auth-api';
import { createSubmitState } from '../../shared/forms/submit-state';
import { fieldsMatch, passwordPolicy } from '../../shared/forms/validators';
import { Button } from '../../shared/ui/button/button';
import { FieldError } from '../../shared/ui/form-field/field-error';
import { FormAlert } from '../../shared/ui/form-alert/form-alert';
import { FormField } from '../../shared/ui/form-field/form-field';
import { PasswordInput } from '../../shared/ui/password-input/password-input';
import { authAlert, isInvalidTokenError } from './auth-messages';
import { readLinkToken } from './link-token';
import { Icon } from '../../shared/ui/icon/icon';

/** C05 — Reset password from an emailed link. The token is kept in memory and removed from the URL. */

@Component({
  selector: 'bm-reset-password',
  imports: [
    Icon,
    ReactiveFormsModule,
    RouterLink,
    Button,
    FieldError,
    FormAlert,
    FormField,
    PasswordInput,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reset-password.html',
  styleUrl: './reset-password.css',
})
export class ResetPassword {
  private readonly api = inject(AUTH_API);
  private readonly link = readLinkToken();
  protected readonly token = this.link.token;
  protected readonly linkEmail = this.link.email;
  protected readonly form = inject(FormBuilder).nonNullable.group(
    {
      password: ['', [Validators.required, passwordPolicy()]],
      confirm: ['', [Validators.required]],
    },
    { validators: [fieldsMatch('password', 'confirm')] },
  );
  protected readonly submit$ = createSubmitState();
  protected readonly done = signal(false);
  protected readonly invalid = computed(() => {
    const e = this.submit$.error();
    return !!e && e.kind !== 'config' && isInvalidTokenError(e) && e.kind !== 'validation';
  });
  protected readonly alert = computed(() => {
    const e = this.submit$.error();
    return e && !this.invalid() ? authAlert(e, 'reset') : null;
  });

  protected submit(): void {
    this.form.markAllAsTouched();
    const token = this.token();
    if (this.form.invalid || !token || !this.link.email) return;
    this.submit$.run(
      () =>
        this.api.resetPassword({
          email: this.link.email!,
          token,
          password: this.form.controls.password.value,
        }),
      () => this.done.set(true),
    );
  }
}
