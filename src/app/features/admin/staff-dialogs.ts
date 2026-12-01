import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Button } from '../../shared/ui/button/button';
import { DialogShell } from '../../shared/ui/dialog/dialog-shell';

export interface StaffModulesDialogData {
  readonly email: string;
  readonly allModules: readonly string[];
  readonly selected: readonly string[];
}

/** Choose which modules a staff member may view. Resolves to the chosen modules or undefined. */
@Component({
  selector: 'bm-staff-modules-dialog',
  imports: [DialogShell, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './staff-dialogs.staff-modules-dialog.html',
  styleUrl: './staff-dialogs.staff-modules-dialog.css',
})
export class StaffModulesDialog {
  protected readonly data = inject<StaffModulesDialogData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<readonly string[]>>(DialogRef);
  protected readonly chosen = signal<readonly string[]>([...this.data.selected]);

  protected toggle(module: string): void {
    this.chosen.update((list) =>
      list.includes(module) ? list.filter((m) => m !== module) : [...list, module],
    );
  }
}

export interface TemporaryPasswordDialogData {
  readonly email: string;
  readonly temporaryPassword: string;
}

/**
 * Shows a temporary password exactly once. It lives only in this dialog's data: it is never
 * stored, logged or written to the URL, and closing the dialog discards it.
 */
@Component({
  selector: 'bm-temporary-password-dialog',
  imports: [DialogShell, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './staff-dialogs.temporary-password-dialog.html',
  styleUrl: './staff-dialogs.temporary-password-dialog.css',
})
export class TemporaryPasswordDialog {
  protected readonly data = inject<TemporaryPasswordDialogData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<void>>(DialogRef);
  protected readonly copyMessage = signal('');

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.data.temporaryPassword);
      this.copyMessage.set('Copied to the clipboard.');
    } catch {
      this.copyMessage.set('Could not copy. Select the password and copy it manually.');
    }
  }
}
