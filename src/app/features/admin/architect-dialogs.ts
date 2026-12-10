import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Button } from '../../shared/ui/button/button';
import { DialogShell } from '../../shared/ui/dialog/dialog-shell';
import { AdminArchitect } from './admin-api';

export interface VerificationResult {
  readonly status: string;
  readonly reference?: string;
}

export interface ListingResult {
  readonly isListed: boolean;
  readonly acceptingRequests: boolean;
}

/**
 * Set an architect's verification. This records what an admin checked; BuildMind does not certify
 * professional registration. VERIFIED needs a reference to the evidence.
 */
@Component({
  selector: 'bm-architect-verification-dialog',
  imports: [DialogShell, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './architect-dialogs.architect-verification-dialog.html',
  styleUrl: './architect-dialogs.architect-verification-dialog.css',
})
export class ArchitectVerificationDialog {
  protected readonly data = inject<{ architect: AdminArchitect }>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<VerificationResult>>(DialogRef);
  protected readonly status = signal(this.data.architect.verificationStatus);
  protected readonly reference = signal(this.data.architect.verificationReference ?? '');
  protected readonly valid = computed(
    () => this.status() !== 'VERIFIED' || this.reference().trim() !== '',
  );

  protected save(): void {
    if (!this.valid()) return;
    const reference = this.reference().trim();
    this.ref.close(reference ? { status: this.status(), reference } : { status: this.status() });
  }
}

/** Directory listing: only a verified architect can be listed. */
@Component({
  selector: 'bm-architect-listing-dialog',
  imports: [DialogShell, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './architect-dialogs.architect-listing-dialog.html',
  styleUrl: './architect-dialogs.architect-listing-dialog.css',
})
export class ArchitectListingDialog {
  protected readonly data = inject<{ architect: AdminArchitect }>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<ListingResult>>(DialogRef);
  protected readonly listed = signal(this.data.architect.isListed);
  protected readonly accepting = signal(this.data.architect.acceptingRequests);
}
