import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AccountSecurityApi } from '../../core/auth/account-security-api';
import { applyServerErrors } from '../../shared/forms/form-errors';
import { createSubmitState } from '../../shared/forms/submit-state';
import { fieldsMatch, passwordPolicy } from '../../shared/forms/validators';
import { Button } from '../../shared/ui/button/button';
import { FieldError } from '../../shared/ui/form-field/field-error';
import { FormAlert } from '../../shared/ui/form-alert/form-alert';
import { FormField } from '../../shared/ui/form-field/form-field';
import { PasswordInput } from '../../shared/ui/password-input/password-input';
import { authAlert } from './auth-messages';
import { Icon } from '../../shared/ui/icon/icon';

/**
 * Change password for the signed-in user. Required before anything else while a temporary
 * password is active (`mustChangePassword`). On success the server ends every session, so the
 * user signs in again with the new password.
 */

@Component({
  selector: 'bm-change-password',
  imports: [Icon, ReactiveFormsModule, Button, FieldError, FormAlert, FormField, PasswordInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './change-password.html',
  styleUrl: './change-password.css',
})
export class ChangePassword {
  private readonly api = inject(AccountSecurityApi);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly form = this.fb.group(
    {
      currentPassword: ['', [Validators.required]],
      newPassword: ['', [Validators.required, passwordPolicy()]],
      confirmPassword: ['', [Validators.required]],
    },
    { validators: [fieldsMatch('newPassword', 'confirmPassword')] },
  );
  protected readonly submit$ = createSubmitState();
  protected readonly alert = computed(() => {
    const e = this.submit$.error();
    // A wrong current password is shown on that field, not in the alert.
    return e && e.code !== 'CURRENT_PASSWORD_INCORRECT' ? authAlert(e, 'reset') : null;
  });

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.submit$.run(
      () => this.api.changePassword(this.form.getRawValue()),
      () => void this.router.navigate(['/auth/sign-in'], { queryParams: { changed: '1' } }),
    );
  }

  constructor() {
    effect(() => {
      const e = this.submit$.error();
      if (!e) return;
      if (e.code === 'CURRENT_PASSWORD_INCORRECT') {
        const control = this.form.controls.currentPassword;
        control.setErrors({
          ...(control.errors ?? {}),
          server: ['The current password is incorrect.'],
        });
        control.markAsTouched();
      } else {
        applyServerErrors(this.form, e);
      }
    });
  }
}
