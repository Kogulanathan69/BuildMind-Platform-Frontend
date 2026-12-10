import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { AppError } from '../../core/api/app-error';
import { ErrorState } from '../../shared/ui/states/error-state';
import { Review, V3Api } from '../customer/plans/v3/v3-api';
import { reviewLabel } from '../../shared/review-label';
import { ArchitectApi, ArchitectDashboard } from './architect-api';

@Component({
  selector: 'bm-architect-dashboard',
  imports: [DatePipe, RouterLink, ErrorState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.css',
})
export class ArchitectDashboardPage {
  private readonly api = inject(ArchitectApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly v3 = inject(V3Api);
  /** `null` until loaded or when the V3 queue cannot be read; never shown as a zero. */
  protected readonly reviews = signal<readonly Review[] | null>(null);
  protected readonly queueFailed = signal(false);
  protected readonly label = reviewLabel;
  protected readonly data = signal<ArchitectDashboard | null>(null);
  protected readonly error = signal<AppError | null>(null);
  constructor() {
    this.load();
  }
  protected load(): void {
    this.error.set(null);
    this.api
      .dashboard()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => this.data.set(value),
        error: (error: AppError) => this.error.set(error),
      });
    this.queueFailed.set(false);
    this.v3
      .assignedReviews()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => this.reviews.set(value),
        error: () => this.queueFailed.set(true),
      });
  }
}
