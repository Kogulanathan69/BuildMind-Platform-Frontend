import { formatWhen } from './admin-format';
import { AdminHeader } from './ui/admin-header';
import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { take } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { toAppError } from '../../core/http/error-mapping';
import { Badge } from '../../shared/ui/badge/badge';
import { Button } from '../../shared/ui/button/button';
import { ConfirmService } from '../../shared/ui/dialog/confirm.service';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../shared/ui/states/empty-state';
import { ErrorState } from '../../shared/ui/states/error-state';
import { AdminFailure } from './admin-failure';
import { createLoader } from './loader';
import { RegulationApi } from './regulation-api';
import { RegulationBanner } from './regulation-banner';
import { reviewTone } from './regulation-status';

/** One extraction job: the review package (summary and candidates), and a retry. */
@Component({
  selector: 'bm-admin-regulation-job',
  imports: [
    AdminHeader,
    RouterLink,
    AdminFailure,
    Badge,
    Button,
    EmptyState,
    ErrorState,
    RegulationBanner,
    Skeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './regulation-job-page.html',
  styleUrl: './regulation-job-page.css',
})
export class AdminRegulationJobPage implements OnInit {
  protected readonly when = formatWhen;

  /** Route parameter `:jobId`. */
  readonly jobId = input.required<string>();
  private readonly api = inject(RegulationApi);
  private readonly confirm = inject(ConfirmService);
  private readonly router = inject(Router);

  protected readonly tone = reviewTone;
  protected readonly busy = signal(false);
  protected readonly failure = signal<AppError | null>(null);
  protected readonly view = createLoader(() => this.api.reviewPackage(this.jobId()));

  ngOnInit(): void {
    this.view.load();
  }

  protected reload(): void {
    this.failure.set(null);
    this.view.load();
  }

  protected stats(s: {
    total: number;
    pending: number;
    needsCorrection: number;
    expertVerified: number;
    rejected: number;
    unresolvedJurisdiction: number;
    withConflicts: number;
  }): readonly { label: string; value: number }[] {
    return [
      { label: 'Candidates', value: s.total },
      { label: 'Pending review', value: s.pending },
      { label: 'Needs correction', value: s.needsCorrection },
      { label: 'Expert verified', value: s.expertVerified },
      { label: 'Rejected', value: s.rejected },
      { label: 'Jurisdiction unresolved', value: s.unresolvedJurisdiction },
      { label: 'With conflicts', value: s.withConflicts },
    ];
  }

  protected async retry(): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'Retry this extraction?',
      message:
        'A new extraction job is created from the same document. The old job stays as it is.',
      confirmLabel: 'Retry extraction',
    });
    if (!ok || this.busy()) return;
    this.busy.set(true);
    this.failure.set(null);
    this.api
      .retryExtraction(this.jobId())
      .pipe(take(1))
      .subscribe({
        next: (result) => {
          this.busy.set(false);
          void this.router.navigate(['/admin/regulations/extractions', result.job.id]);
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(toAppError(e));
        },
      });
  }
}
