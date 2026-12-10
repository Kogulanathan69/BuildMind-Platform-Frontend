import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Button } from '../../shared/ui/button/button';
import { DialogShell } from '../../shared/ui/dialog/dialog-shell';
import { AdminProposal } from './admin-api';

export interface ProposalReviewResult {
  readonly approve: boolean;
  readonly note?: string;
}

/** Pretty-prints a proposal payload; shows the raw text when it is not valid JSON. */
export function prettyJson(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

/** Shows what a staff member proposes and lets an admin approve or reject it with an optional note. */
@Component({
  selector: 'bm-proposal-review-dialog',
  imports: [DialogShell, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './proposal-review-dialog.html',
  styleUrl: './proposal-review-dialog.css',
})
export class ProposalReviewDialog {
  protected readonly data = inject<{ proposal: AdminProposal }>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<ProposalReviewResult>>(DialogRef);
  protected readonly note = signal('');
  protected readonly payload = computed(() => prettyJson(this.data.proposal.payloadJson));

  protected decide(approve: boolean): void {
    const note = this.note().trim();
    this.ref.close(note ? { approve, note } : { approve });
  }
}
