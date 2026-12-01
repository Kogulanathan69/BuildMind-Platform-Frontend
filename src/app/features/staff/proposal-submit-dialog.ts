import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Button } from '../../shared/ui/button/button';
import { DialogShell } from '../../shared/ui/dialog/dialog-shell';
import { ProposalInput } from './staff-api';
import { PROPOSAL_TARGETS } from './staff.contracts';

export interface ProposalDialogData {
  /** Modules the staff member holds. Only targets owned by these can be proposed. */
  readonly modules: readonly string[];
  /** Pre-fills the form, for example "propose a change" on a policy row. */
  readonly prefill?: {
    readonly targetType: string;
    readonly changeType?: 'CREATE' | 'UPDATE' | 'DELETE';
    readonly targetKey?: string;
    readonly baseVersion?: number;
    readonly payload?: unknown;
  };
}

type Change = 'CREATE' | 'UPDATE' | 'DELETE';

/**
 * Propose a change. Staff never save directly: this creates a proposal that an admin approves or
 * rejects, and the wording says so.
 */
@Component({
  selector: 'bm-proposal-submit-dialog',
  imports: [DialogShell, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './proposal-submit-dialog.html',
  styleUrl: './proposal-submit-dialog.css',
})
export class ProposalSubmitDialog {
  protected readonly data = inject<ProposalDialogData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<ProposalInput>>(DialogRef);

  protected readonly targets = computed(() =>
    PROPOSAL_TARGETS.filter((t) => this.data.modules.includes(t.module)),
  );
  protected readonly targetType = signal(
    this.data.prefill?.targetType ??
      PROPOSAL_TARGETS.find((t) => this.data.modules.includes(t.module))?.targetType ??
      '',
  );
  protected readonly target = computed(() =>
    this.targets().find((t) => t.targetType === this.targetType()),
  );
  protected readonly changeType = signal<Change>(this.data.prefill?.changeType ?? 'CREATE');
  protected readonly key = signal(this.data.prefill?.targetKey ?? '');
  protected readonly baseVersion = signal(
    this.data.prefill?.baseVersion === undefined ? '' : String(this.data.prefill.baseVersion),
  );
  protected readonly payload = signal(
    this.data.prefill?.payload === undefined
      ? ''
      : JSON.stringify(this.data.prefill.payload, null, 2),
  );

  protected readonly payloadError = computed(() => {
    const raw = this.payload().trim();
    if (this.changeType() === 'DELETE' || raw === '') return '';
    try {
      JSON.parse(raw);
      return '';
    } catch {
      return 'The proposed value is not valid JSON.';
    }
  });

  protected readonly valid = computed(() => {
    const target = this.target();
    if (!target || !target.changes.includes(this.changeType())) return false;
    if (this.key().trim() === '' || this.key().trim().length > 128) return false;
    if (this.changeType() !== 'CREATE' && !/^\d+$/.test(this.baseVersion().trim())) return false;
    if (this.changeType() !== 'DELETE')
      return this.payload().trim() !== '' && this.payloadError() === '';
    return true;
  });

  protected changeLabel(change: string): string {
    return change === 'CREATE' ? 'Create' : change === 'UPDATE' ? 'Update' : 'Delete';
  }

  protected setTarget(targetType: string): void {
    this.targetType.set(targetType);
    const allowed = this.targets().find((t) => t.targetType === targetType)?.changes ?? [];
    if (!allowed.includes(this.changeType())) this.changeType.set(allowed[0] ?? 'CREATE');
  }

  protected submit(): void {
    const target = this.target();
    if (!target || !this.valid()) return;
    const change = this.changeType();
    this.ref.close({
      module: target.module,
      targetType: target.targetType,
      targetKey: this.key().trim(),
      changeType: change,
      ...(change === 'CREATE' ? {} : { baseVersion: Number(this.baseVersion().trim()) }),
      ...(change === 'DELETE' ? {} : { payload: JSON.parse(this.payload()) as unknown }),
    });
  }
}
