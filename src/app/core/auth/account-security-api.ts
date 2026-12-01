import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import * as z from 'zod/mini';
import { ApiClient } from '../api/api-client';
import { AUTH_CONTRACTS } from './auth.contracts';
import { AuthTokenStore } from './auth-token.store';
import { SessionStore } from './session.store';

export interface ChangePasswordInput {
  readonly currentPassword: string;
  readonly newPassword: string;
  readonly confirmPassword: string;
}

/** The signed-in user's own account security. */
@Injectable({ providedIn: 'root' })
export class AccountSecurityApi {
  private readonly api = inject(ApiClient);
  private readonly tokens = inject(AuthTokenStore);
  private readonly session = inject(SessionStore);

  /**
   * `POST /api/v1/users/me/password` answers 204 and revokes every session of the user, so the
   * local session is cleared on success and the caller sends the user to sign in again.
   */
  changePassword(input: ChangePasswordInput): Observable<void> {
    return this.api
      .post('api/v1/users/me/password', input, z.null(), {
        contractId: AUTH_CONTRACTS.changePassword.id,
        suppressSessionExpiry: true,
      })
      .pipe(
        map(() => {
          this.tokens.clear();
          this.session.clear();
        }),
      );
  }
}
