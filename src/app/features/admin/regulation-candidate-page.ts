import { readable } from './admin-format';
import { AdminHeader } from './ui/admin-header';
import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Observable, firstValueFrom, take } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { ToastService } from '../../core/feedback/toast.service';
import { toAppError } from '../../core/http/error-mapping';
import { Badge } from '../../shared/ui/badge/badge';
import { Button } from '../../shared/ui/button/button';
import { ConfirmService } from '../../shared/ui/dialog/confirm.service';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { ErrorState } from '../../shared/ui/states/error-state';
import { AdminFailure } from './admin-failure';
import { createLoader } from './loader';
import { RegulationApi, RuleCandidate } from './regulation-api';
import { RegulationBanner } from './regulation-banner';
import {
  PublishCandidateDialog,
  PublishResult,
  VerifyCandidateDialog,
  VerifyResult,
} from './regulation-dialogs';
import { canPropose, canReview, reviewTone } from './regulation-status';

/** True when a JSON list column holds at least one entry. */
const hasEntries = (json: string): boolean => {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value)
      ? value.length > 0
      : value !== null && typeof value === 'object' && Object.keys(value).length > 0;
  } catch {
    return json.trim() !== '' && json.trim() !== '[]';
  }
};

/** One rule candidate with its source page and excerpt, and the review actions. */
@Component({
  selector: 'bm-admin-regulation-candidate',
  imports: [
    AdminHeader,
    RouterLink,
    AdminFailure,
    Badge,
    Button,
    ErrorState,
    RegulationBanner,
    Skeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './regulation-candidate-page.html',
  styleUrl: './regulation-candidate-page.css',
})
export class AdminRegulationCandidatePage implements OnInit {
  protected readonly readable = readable;

  /** Route parameter `:candidateId`. */
  readonly candidateId = input.required<string>();
  private readonly api = inject(RegulationApi);
  private readonly dialog = inject(Dialog);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);

  protected readonly tone = reviewTone;
  protected readonly reviewable = (c: RuleCandidate): boolean => canReview(c.reviewStatus);
  protected readonly proposable = (c: RuleCandidate): boolean => canPropose(c.reviewStatus);
  protected readonly conflicts = (c: RuleCandidate): boolean => hasEntries(c.conflictIdsJson);
  protected readonly busy = signal(false);
  protected readonly failure = signal<AppError | null>(null);
  protected readonly proposalId = signal<string | null>(null);
  protected readonly view = createLoader(() => this.api.candidate(this.candidateId()));

  ngOnInit(): void {
    this.view.load();
  }

  protected canVerify(c: RuleCandidate): boolean {
    return c.reviewStatus === 'PENDING_REVIEW' || c.reviewStatus === 'NEEDS_CORRECTION';
  }

  protected reload(): void {
    this.failure.set(null);
    this.view.load();
  }

  protected async verify(c: RuleCandidate): Promise<void> {
    const ref = this.dialog.open<VerifyResult>(VerifyCandidateDialog, {
      ariaLabelledBy: 'verify-candidate-title',
      restoreFocus: true,
      backdropClass: 'bm-dialog-backdrop',
    });
    const result = await firstValueFrom(ref.closed);
    if (!result) return;
    this.run(
      this.api.verify(c.id, c.rowVersion, result.reviewReference, result.note),
      'Rule verified. It is not published.',
    );
  }

  protected async reject(c: RuleCandidate): Promise<void> {
    const reason = await this.confirm.confirmWithReason({
      title: 'Reject this rule?',
      message: 'A rejected rule cannot be verified or published.',
      confirmLabel: 'Reject rule',
      tone: 'danger',
      reason: { label: 'Why is it rejected?', minLength: 5 },
    });
    if (reason === null) return;
    this.run(this.api.reject(c.id, c.rowVersion, reason), 'Rule rejected');
  }

  protected async propose(c: RuleCandidate): Promise<void> {
    const ref = this.dialog.open<PublishResult>(PublishCandidateDialog, {
      ariaLabelledBy: 'publish-candidate-title',
      restoreFocus: true,
      backdropClass: 'bm-dialog-backdrop',
    });
    const result = await firstValueFrom(ref.closed);
    if (!result || this.busy()) return;
    this.busy.set(true);
    this.failure.set(null);
    this.api
      .proposePublication(c.id, result.constraintKey, result.ruleSetVersion, result.note)
      .pipe(take(1))
      .subscribe({
        next: (id) => {
          this.busy.set(false);
          this.proposalId.set(id);
          this.toast.success('Publication proposal created');
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(toAppError(e));
        },
      });
  }

  private run(action: Observable<unknown>, success: string): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.failure.set(null);
    action.pipe(take(1)).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.success(success);
        this.view.load();
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.failure.set(toAppError(e));
      },
    });
  }
}
