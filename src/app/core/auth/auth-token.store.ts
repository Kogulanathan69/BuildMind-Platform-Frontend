import { Injectable, signal } from '@angular/core';

/**
 * Ephemeral authentication credentials. Tokens deliberately live only in memory and are never
 * written to localStorage/sessionStorage. Against the live API the refresh token is not here at all:
 * it is an HttpOnly cookie, which is how a reload restores the session (see SessionRestore).
 */
@Injectable({ providedIn: 'root' })
export class AuthTokenStore {
  private readonly _accessToken = signal<string | null>(null);
  private readonly _refreshToken = signal<string | null>(null);

  readonly accessToken = this._accessToken.asReadonly();
  readonly refreshToken = this._refreshToken.asReadonly();

  set(accessToken: string, refreshToken: string | null): void {
    this._accessToken.set(accessToken);
    this._refreshToken.set(refreshToken);
  }

  clear(): void {
    this._accessToken.set(null);
    this._refreshToken.set(null);
  }
}
