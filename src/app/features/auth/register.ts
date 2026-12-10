import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AUTH_API } from '../../core/auth/auth-api';
import { applyServerErrors } from '../../shared/forms/form-errors';
import { createSubmitState } from '../../shared/forms/submit-state';
import { fieldsMatch, passwordPolicy } from '../../shared/forms/validators';
import { Button } from '../../shared/ui/button/button';
import { FieldError } from '../../shared/ui/form-field/field-error';
import { FormAlert } from '../../shared/ui/form-alert/form-alert';
import { FormField } from '../../shared/ui/form-field/form-field';
import { BmInput } from '../../shared/ui/form-field/input.directive';
import { PasswordInput } from '../../shared/ui/password-input/password-input';
import { authAlert } from './auth-messages';
import { PendingVerification } from './pending-verification';
import { Icon } from '../../shared/ui/icon/icon';

/**
 * C03 — Customer registration. Owner: F. Only customers can self-register; admin, staff and
 * architect accounts follow backend-defined onboarding. Collects only what planning needs.
 *
 * Once the account exists the person continues straight to `/auth/verify-code`, which sends the
 * first email code. The credentials travel to that page in memory only (see PendingVerification).
 */

@Component({
  selector: 'bm-register',
  imports: [
    Icon,
    ReactiveFormsModule,
    RouterLink,
    Button,
    FieldError,
    FormAlert,
    FormField,
    BmInput,
    PasswordInput,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './register.html',
  styleUrl: './register.css',
})
export class Register {
  private readonly api = inject(AUTH_API);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly router = inject(Router);
  private readonly pending = inject(PendingVerification);
  /** Set once the account exists, so a repeated submit cannot register (or navigate) twice. */
  private registered = false;

  protected readonly form = this.fb.group(
    {
      email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
      password: ['', [Validators.required, passwordPolicy()]],
      confirm: ['', [Validators.required]],
      acceptedTerms: [false, [Validators.requiredTrue]],
    },
    { validators: [fieldsMatch('password', 'confirm')] },
  );
  protected readonly submit$ = createSubmitState();
  protected readonly alert = computed(() => {
    const e = this.submit$.error();
    return e ? authAlert(e, 'register') : null;
  });

  protected submit(): void {
    if (this.registered) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    const email = v.email.trim();
    this.submit$.run(
      () =>
        this.api.register({
          fullName: '',
          email,
          phone: null,
          password: v.password,
          acceptedTerms: v.acceptedTerms,
        }),
      () => {
        this.registered = true;
        // The route carries only the email (history state, so a reload can prefill it); the
        // password stays in memory and is handed over once.
        this.pending.set({ email, password: v.password });
        void this.router.navigate(['/auth/verify-code'], { state: { email } });
      },
    );
  }

  constructor() {
    // Server field errors (when the contract is live) are shown on the matching inputs.
    effect(() => {
      const e = this.submit$.error();
      if (e) applyServerErrors(this.form, e);
    });
  }
}
