import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  signal,
  effect,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { CustomerApi, ProjectReport } from '../customer-api';

/** A report download the plan does not cover answers 402 (`ENTITLEMENT_REQUIRED` on develop). */
export const isEntitlementRequired = (error: AppError): boolean =>
  error.status === 402 || error.code === 'ENTITLEMENT_REQUIRED';

@Component({
  selector: 'bm-reports-page',
  imports: [DatePipe, RouterLink, Button, FormAlert, ErrorState, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reports-page.html',
  styleUrl: './reports-page.css',
})
export class ReportsPage {
  readonly id = input.required<string>();
  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly reports = signal<readonly ProjectReport[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly downloading = signal<string | null>(null);
  protected readonly needsPlan = signal(false);
  protected readonly downloadError = signal<string | null>(null);

  constructor() {
    // Load again when the route switches to another project on the same page.
    effect(() => {
      this.id();
      untracked(() => this.load());
    });
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .listReports(this.id())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.reports.set(r);
          this.loading.set(false);
        },
        error: (e: AppError) => {
          this.error.set(e);
          this.loading.set(false);
        },
      });
  }

  protected download(report: ProjectReport): void {
    this.downloading.set(report.reportId);
    this.needsPlan.set(false);
    this.downloadError.set(null);
    this.api
      .downloadReport(this.id(), report.reportId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `buildmind-report-${report.reportId}.pdf`;
          a.click();
          URL.revokeObjectURL(url);
          this.downloading.set(null);
        },
        error: (e: AppError) => {
          this.downloading.set(null);
          if (isEntitlementRequired(e)) this.needsPlan.set(true);
          else this.downloadError.set(e.message);
        },
      });
  }
}
