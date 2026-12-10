import { DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Button } from '../../shared/ui/button/button';
import { DialogShell } from '../../shared/ui/dialog/dialog-shell';

export interface VerifyResult {
  readonly reviewReference: string;
  readonly note?: string;
}

export interface PublishResult {
  readonly constraintKey: string;
  readonly ruleSetVersion: string;
  readonly note?: string;
}

/** Verify a candidate rule. This records a qualified human review; it does not make it a regulation by itself. */
@Component({
  selector: 'bm-verify-candidate-dialog',
  imports: [DialogShell, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './regulation-dialogs.verify-candidate-dialog.html',
  styleUrl: './regulation-dialogs.verify-candidate-dialog.css',
})
export class VerifyCandidateDialog {
  protected readonly ref = inject<DialogRef<VerifyResult>>(DialogRef);
  protected readonly reference = signal('');
  protected readonly note = signal('');
  protected readonly valid = computed(() => this.reference().trim() !== '');

  protected save(): void {
    if (!this.valid()) return;
    const note = this.note().trim();
    this.ref.close({
      reviewReference: this.reference().trim(),
      ...(note ? { note } : {}),
    });
  }
}

/** Submit a verified rule as an ordinary publication proposal. */
@Component({
  selector: 'bm-publish-candidate-dialog',
  imports: [DialogShell, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './regulation-dialogs.publish-candidate-dialog.html',
  styleUrl: './regulation-dialogs.publish-candidate-dialog.css',
})
export class PublishCandidateDialog {
  protected readonly ref = inject<DialogRef<PublishResult>>(DialogRef);
  protected readonly key = signal('');
  protected readonly version = signal('');
  protected readonly note = signal('');
  protected readonly valid = computed(
    () => this.key().trim() !== '' && this.version().trim() !== '',
  );

  protected save(): void {
    if (!this.valid()) return;
    const note = this.note().trim();
    this.ref.close({
      constraintKey: this.key().trim(),
      ruleSetVersion: this.version().trim(),
      ...(note ? { note } : {}),
    });
  }
}
