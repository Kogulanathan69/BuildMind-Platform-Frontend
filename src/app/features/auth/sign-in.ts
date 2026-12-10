import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, map, switchMap, throwError } from 'rxjs';
import { AccessService, resolveLandingUrl } from '../../core/auth/access.service';
import { AUTH_API } from '../../core/auth/auth-api';
import { AuthTokenStore } from '../../core/auth/auth-token.store';
import { safeReturnUrl } from '../../core/auth/return-url';
import { SessionStore } from '../../core/auth/session.store';
import { SessionHint } from '../../core/auth/session-hint';
import { applyServerErrors } from '../../shared/forms/form-errors';
import { createSubmitState } from '../../shared/forms/submit-state';
import { Button } from '../../shared/ui/button/button';
import { FormAlert } from '../../shared/ui/form-alert/form-alert';
import { FormField } from '../../shared/ui/form-field/form-field';
import { BmInput } from '../../shared/ui/form-field/input.directive';
import { PasswordInput } from '../../shared/ui/password-input/password-input';
import { authAlert } from './auth-messages';
import { Icon } from '../../shared/ui/icon/icon';

/**
 * C02 — Sign in. Owner: F — Foundation. The one sign-in page for every account type: there are
 * no admin, staff or architect variants. After sign-in the landing page comes from
 * `GET /users/me/access` (never from the token or the login response).
 */

@Component({
  selector: 'bm-sign-in',
  imports: [
    Icon,
    ReactiveFormsModule,
    RouterLink,
    Button,
    FormAlert,
    FormField,
    BmInput,
    PasswordInput,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sign-in.html',
  styleUrl: './sign-in.css',
})
export class SignIn {
  private readonly api = inject(AUTH_API);
  private readonly session = inject(SessionStore);
  private readonly tokens = inject(AuthTokenStore);
  private readonly hint = inject(SessionHint);
  private readonly access = inject(AccessService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly route = inject(ActivatedRoute);

  /** A safe return URL, or '' when there is none (the user then lands on their own area). */
  private readonly returnUrl = toSignal(
    this.route.queryParamMap.pipe(map((q) => safeReturnUrl(q.get('returnUrl'), ''))),
    { initialValue: '' },
  );
  protected readonly passwordChanged = toSignal(
    this.route.queryParamMap.pipe(map((q) => q.get('changed') === '1')),
    { initialValue: false },
  );

  protected readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });
  protected readonly submit$ = createSubmitState();
  protected readonly alert = computed(() => {
    const e = this.submit$.error();
    return e ? authAlert(e, 'sign-in') : null;
  });

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.submit$.run(
      () =>
        this.api.signIn(this.form.getRawValue()).pipe(
          switchMap((user) => {
            this.session.set(user);
            return this.access.load().pipe(
              // Without the access profile the landing area is unknown: end the session cleanly.
              catchError((e: unknown) => {
                this.tokens.clear();
                this.session.clear();
                this.hint.forget();
                return throwError(() => e);
              }),
            );
          }),
        ),
      (profile) => void this.router.navigateByUrl(resolveLandingUrl(profile, this.returnUrl())),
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
