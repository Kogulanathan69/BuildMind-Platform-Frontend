import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Button } from '../../shared/ui/button/button';
import { DialogShell } from '../../shared/ui/dialog/dialog-shell';
import { AdminPolicy } from './admin-api';
import { prettyJson } from './proposal-review-dialog';

/** Same rule as the backend (`^[a-z0-9][a-z0-9_.-]{2,63}$`). */
export const POLICY_KEY = /^[a-z0-9][a-z0-9_.-]{2,63}$/;

export interface PolicyDialogResult {
  readonly key: string;
  readonly value: unknown;
  /** Set when editing an existing policy; omitted when creating one. */
  readonly expectedVersion?: number;
}

/** Create or edit a system policy. The value is JSON and is validated before it is sent. */
@Component({
  selector: 'bm-policy-dialog',
  imports: [DialogShell, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './policy-dialog.html',
  styleUrl: './policy-dialog.css',
})
export class PolicyDialog {
  protected readonly data = inject<{ policy?: AdminPolicy }>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<PolicyDialogResult>>(DialogRef);

  protected readonly key = signal(this.data.policy?.key ?? '');
  protected readonly text = signal(this.data.policy ? prettyJson(this.data.policy.valueJson) : '');

  protected readonly keyError = computed(() =>
    this.key() !== '' && !POLICY_KEY.test(this.key()) ? 'Invalid key' : '',
  );
  protected readonly valueError = computed(() => {
    const raw = this.text().trim();
    if (raw === '') return '';
    try {
      JSON.parse(raw);
      return '';
    } catch {
      return 'The value is not valid JSON.';
    }
  });
  protected readonly valid = computed(
    () => POLICY_KEY.test(this.key()) && this.text().trim() !== '' && this.valueError() === '',
  );

  protected save(): void {
    if (!this.valid()) return;
    const policy = this.data.policy;
    this.ref.close({
      key: this.key(),
      value: JSON.parse(this.text()),
      ...(policy ? { expectedVersion: policy.version } : {}),
    });
  }
}
