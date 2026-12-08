import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { RuntimeConfigService } from '../config/runtime-config.service';
import { AuthRefreshService, isSessionRejected } from './auth-refresh.service';
import { LiveAuthApi } from './live-auth-api';
import { SessionHint } from './session-hint';
import { SessionStore } from './session.store';

const RESTORE_TIMEOUT_MS = 10_000;

/**
 * Brings back a signed-in session after a reload. Runs during application start, before the first
 * navigation, so route guards decide with the restored session.
 */
@Injectable({ providedIn: 'root' })
export class SessionRestore {
  private readonly config = inject(RuntimeConfigService);
  private readonly hint = inject(SessionHint);
  private readonly refresher = inject(AuthRefreshService);
  private readonly auth = inject(LiveAuthApi);
  private readonly session = inject(SessionStore);

  /** True when the session was restored. Never throws. */
  async restore(): Promise<boolean> {
    const base = this.config.config().api.mainBaseUrl.replace(/\/+$/, '');
    if (!this.hint.present() || !base) return false;
    try {
      const renewed = await firstValueFrom(
        this.refresher.renew(`${base}/api/v1/auth/refresh`).pipe(timeout(RESTORE_TIMEOUT_MS)),
      );
      this.session.set(await firstValueFrom(this.auth.profileOf(renewed.user)));
      return true;
    } catch (error) {
      // Rejected: signed out for good. Unreachable: keep the hint so a later reload can restore.
      if (isSessionRejected(error)) this.refresher.clear();
      return false;
    }
  }
}
