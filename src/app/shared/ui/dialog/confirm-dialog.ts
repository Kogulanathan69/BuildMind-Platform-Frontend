import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Button } from '../button/button';
import { DialogShell } from './dialog-shell';

export interface ConfirmOptions {
  readonly title: string;
  readonly message: string;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  /** 'danger' styles the confirm button red, uses role=alertdialog and focuses Cancel first. */
  readonly tone?: 'default' | 'danger';
  /** Audited actions (e.g. admin suspend): require a written reason before confirming. */
  readonly reason?: { readonly label: string; readonly minLength?: number };
  readonly titleId: string;
}

export type ConfirmResult = { confirmed: false } | { confirmed: true; reason?: string };

@Component({
  selector: 'bm-confirm-dialog',
  imports: [DialogShell, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './confirm-dialog.html',
  styleUrl: './confirm-dialog.css',
})
export class ConfirmDialog {
  protected readonly data = inject<ConfirmOptions>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<ConfirmResult>>(DialogRef);
  protected readonly reason = signal('');
  protected readonly minLength = computed(() => this.data.reason?.minLength ?? 10);
  protected readonly canConfirm = computed(
    () => !this.data.reason || this.reason().trim().length >= this.minLength(),
  );

  protected close(confirmed: boolean): void {
    if (!confirmed) return this.ref.close({ confirmed: false });
    if (!this.canConfirm()) return;
    this.ref.close(
      this.data.reason ? { confirmed: true, reason: this.reason().trim() } : { confirmed: true },
    );
  }
}
