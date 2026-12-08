import { Injectable, Injector, inject } from '@angular/core';
import { Observable, catchError, map, of, switchMap, tap, throwError } from 'rxjs';
import * as z from 'zod/mini';
import { ApiClient } from '../api/api-client';
import { AppError } from '../api/app-error';
import { AuthApi, RegisterInput, ResetPasswordInput, SessionUser, SignInInput } from './auth-api';
import { AUTH_CONTRACTS } from './auth.contracts';
import { AuthRefreshService } from './auth-refresh.service';
import { AuthTokenStore } from './auth-token.store';
import { SessionHint } from './session-hint';
import { SessionStore } from './session.store';
import { RuntimeConfigService } from '../config/runtime-config.service';

const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  isActive: z.boolean(),
  createdAtUtc: z.string(),
});

const loginSchema = z.object({
  accessToken: z.string(),
  expiresAtUtc: z.string(),
  refreshToken: z.optional(z.string()),
  refreshTokenExpiresAtUtc: z.optional(z.string()),
  tokenType: z.string(),
  user: userSchema,
});

const profileSchema = z.object({
  id: z.string(),
  email: z.string(),
  fullName: z.nullable(z.unknown()),
  phoneNumber: z.nullable(z.unknown()),
  isActive: z.boolean(),
  createdAtUtc: z.string(),
});

const registrationSchema = userSchema;
const forgotSchema = z.object({ message: z.string() });
const emptySchema = z.null();

@Injectable({ providedIn: 'root' })
export class LiveAuthApi implements AuthApi {
  private readonly api = inject(ApiClient);
  private readonly tokens = inject(AuthTokenStore);
  private readonly session = inject(SessionStore);
  private readonly hint = inject(SessionHint);
  private readonly refresher = inject(AuthRefreshService);
  private readonly injector = inject(Injector);

  signIn(input: SignInInput): Observable<SessionUser> {
    return this.api
      .post(
        'api/v1/auth/login',
        { email: input.email.trim(), password: input.password },
        loginSchema,
        { contractId: AUTH_CONTRACTS.signIn.id, suppressSessionExpiry: true },
      )
      .pipe(
        tap((response) => {
          this.tokens.set(response.accessToken, response.refreshToken ?? null);
          // Only a server that issued a refresh session leaves something to restore.
          if (response.refreshToken || response.refreshTokenExpiresAtUtc) this.hint.remember();
          else this.hint.forget();
        }),
        switchMap((response) =>
          this.loadProfile().pipe(
            catchError(() => of(this.toSessionUser(response.user.id, response.user.email, null))),
          ),
        ),
      );
  }

  register(input: RegisterInput): Observable<void> {
    return this.api
      .post(
        'api/v1/auth/register',
        { email: input.email.trim(), password: input.password },
        registrationSchema,
        { contractId: AUTH_CONTRACTS.register.id, suppressSessionExpiry: true },
      )
      .pipe(map(() => undefined));
  }

  verifyEmail(): Observable<void> {
    return this.unavailableVerification();
  }

  resendVerification(): Observable<void> {
    return this.unavailableVerification();
  }

  forgotPassword(email: string): Observable<void> {
    return this.api
      .post('api/v1/auth/forgot-password', { email: email.trim() }, forgotSchema, {
        contractId: AUTH_CONTRACTS.forgotPassword.id,
        suppressSessionExpiry: true,
      })
      .pipe(map(() => undefined));
  }

  resetPassword(input: ResetPasswordInput): Observable<void> {
    return this.api
      .post(
        'api/v1/auth/reset-password',
        {
          email: input.email.trim(),
          token: input.token,
          newPassword: input.password,
          confirmPassword: input.password,
        },
        emptySchema,
        { contractId: AUTH_CONTRACTS.resetPassword.id, suppressSessionExpiry: true },
      )
      .pipe(map(() => undefined));
  }

  signOut(): Observable<void> {
    if (!this.tokens.refreshToken() && !this.hint.present()) {
      this.clearSession();
      return of(undefined);
    }
    // Forget first: even if the server cannot be reached, this browser must not restore the session.
    this.hint.forget();
    const logout = () =>
      this.api.post(
        'api/v1/auth/logout',
        { refreshToken: this.tokens.refreshToken() ?? '' },
        emptySchema,
        { contractId: AUTH_CONTRACTS.signOut.id, suppressSessionExpiry: true },
      );
    return logout().pipe(
      // An expired access token must not leave the server session alive: renew once, then revoke.
      catchError((error: unknown) => {
        if (!(error instanceof AppError) || error.status !== 401) return throwError(() => error);
        this.hint.remember();
        const base = this.injector
          .get(RuntimeConfigService)
          .config()
          .api.mainBaseUrl.replace(/\/+$/, '');
        return this.refresher.renew(`${base}/api/v1/auth/refresh`).pipe(
          switchMap(() => {
            this.hint.forget();
            return logout();
          }),
        );
      }),
      map(() => undefined),
      tap({ finalize: () => this.clearSession() }),
    );
  }

  /** The signed-in user after a session restore; the refresh response is enough if the profile is not. */
  profileOf(user: { readonly id: string; readonly email: string }): Observable<SessionUser> {
    return this.loadProfile().pipe(
      catchError(() => of(this.toSessionUser(user.id, user.email, null))),
    );
  }

  currentUser(): Observable<SessionUser | null> {
    if (!this.tokens.accessToken()) return of(null);
    return this.loadProfile().pipe(
      catchError(() => {
        this.clearSession();
        return of(null);
      }),
    );
  }

  private loadProfile(): Observable<SessionUser> {
    return this.api
      .get('api/v1/users/me', profileSchema, { contractId: AUTH_CONTRACTS.currentUser.id })
      .pipe(
        map((profile) =>
          this.toSessionUser(
            profile.id,
            profile.email,
            typeof profile.fullName === 'string' ? profile.fullName : null,
          ),
        ),
      );
  }

  private toSessionUser(id: string, email: string, fullName: string | null): SessionUser {
    return {
      id,
      email,
      displayName: fullName?.trim() || email,
      roles: [],
      permissions: [],
    };
  }

  private unavailableVerification(): Observable<never> {
    return throwError(
      () =>
        new AppError({
          kind: 'config',
          message:
            'Email verification is available after sign-in, but this link flow is not supported by the current server contract.',
          detail: 'The verified backend requires an authenticated code-based verification request.',
        }),
    );
  }

  private clearSession(): void {
    this.tokens.clear();
    this.session.clear();
    this.hint.forget();
  }
}
