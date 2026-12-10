import { DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Button } from '../button/button';
import { DialogShell } from './dialog-shell';

export type SessionExpiredChoice = 'sign-in' | 'dismiss';

/**
 * Shown when the backend reports the session has ended (401). The sign-in route and
 * return-to-page handling are wired in Phase 01 step 7.
 */
@Component({
  selector: 'bm-session-expired-dialog',
  imports: [DialogShell, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './session-expired-dialog.html',
  styleUrl: './session-expired-dialog.css',
})
export class SessionExpiredDialog {
  protected readonly ref = inject<DialogRef<SessionExpiredChoice>>(DialogRef);
}
