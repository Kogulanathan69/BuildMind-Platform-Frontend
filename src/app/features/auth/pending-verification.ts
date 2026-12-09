import { Injectable } from '@angular/core';

export interface PendingCredentials {
  readonly email: string;
  readonly password: string;
}

/**
 * Carries the email and password just used to register from the registration page to the
 * verification page, so the person is not asked to type them again. It is a plain in-memory field:
 * it is never written to storage, the URL, router state or a log, it survives only the in-app
 * navigation, and it is handed over once. A reload therefore falls back to the normal
 * credentials form.
 */
@Injectable({ providedIn: 'root' })
export class PendingVerification {
  private credentials: PendingCredentials | null = null;

  set(credentials: PendingCredentials): void {
    this.credentials = credentials;
  }

  /** Returns the credentials once and forgets them. */
  take(): PendingCredentials | null {
    const credentials = this.credentials;
    this.credentials = null;
    return credentials;
  }
}
