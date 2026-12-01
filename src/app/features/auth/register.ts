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
import { EmailCodeStep } from './email-code-step';
import { Icon } from '../../shared/ui/icon/icon';

/**
 * C03 — Customer registration. Owner: F. Only customers can self-register; admin, staff and
 * architect accounts follow backend-defined onboarding. Collects only what planning needs.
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
    EmailCodeStep,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './register.html',
  styleUrl: './register.css',
})
export class Register {
  private readonly api = inject(AUTH_API);
  private readonly fb = inject(FormBuilder).nonNullable;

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
  protected readonly done = signal(false);
  protected readonly emailVerified = signal(false);
  protected readonly alert = computed(() => {
    const e = this.submit$.error();
    return e ? authAlert(e, 'register') : null;
  });

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.submit$.run(
      () =>
        this.api.register({
          fullName: '',
          email: v.email.trim(),
          phone: null,
          password: v.password,
          acceptedTerms: v.acceptedTerms,
        }),
      () => this.done.set(true),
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
