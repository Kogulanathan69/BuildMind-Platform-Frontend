import { Injectable } from '@angular/core';

const KEY = 'buildmind.session';

/**
 * Remembers only that this browser signed in, so a reload knows to ask the server for a new access
 * token. It holds no credential: the refresh token is an HttpOnly cookie the application cannot read,
 * and the server alone decides whether the session is still valid.
 */
@Injectable({ providedIn: 'root' })
export class SessionHint {
  present(): boolean {
    try {
      return localStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  }

  remember(): void {
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      // Storage blocked: the session still works until the page is reloaded.
    }
  }

  forget(): void {
    try {
      localStorage.removeItem(KEY);
    } catch {
      // Nothing was stored.
    }
  }
}
