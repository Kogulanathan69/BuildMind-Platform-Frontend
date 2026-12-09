import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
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
import { RegulationApi, RegulationDocument } from './regulation-api';
import { RegulationBanner } from './regulation-banner';
import { AdminHeader } from './ui/admin-header';

/** Regulation review home: source documents, extraction jobs and a way into the rule candidates. */
@Component({
  selector: 'bm-admin-regulations',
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
  templateUrl: './regulations-page.html',
  styleUrl: './regulations-page.css',
})
export class AdminRegulationsPage implements OnInit {
  private readonly api = inject(RegulationApi);
  private readonly confirm = inject(ConfirmService);
  private readonly router = inject(Router);

  protected readonly documents = createLoader(() => this.api.documents());
  protected readonly jobs = createLoader(() => this.api.extractions());
  protected readonly busy = signal(false);
  protected readonly failure = signal<AppError | null>(null);

  ngOnInit(): void {
    this.documents.load();
    this.jobs.load();
  }

  protected reload(): void {
    this.failure.set(null);
    this.documents.load();
    this.jobs.load();
  }

  protected async start(doc: RegulationDocument): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'Start an extraction?',
      message: `Candidate rules will be extracted from "${doc.documentName}". They are unverified drafts until a qualified review verifies them.`,
      confirmLabel: 'Start extraction',
    });
    if (!ok || this.busy()) return;
    this.busy.set(true);
    this.failure.set(null);
    this.api
      .startExtraction(doc.documentId)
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
