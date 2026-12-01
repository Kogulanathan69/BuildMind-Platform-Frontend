import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AppError } from '../../core/api/app-error';
import { ErrorState } from '../../shared/ui/states/error-state';
import { ArchitectApi, ArchitectDashboard } from './architect-api';

@Component({
  selector: 'bm-architect-dashboard',
  imports: [RouterLink, ErrorState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.css',
})
export class ArchitectDashboardPage {
  private readonly api = inject(ArchitectApi);
  private readonly destroyRef = inject(DestroyRef);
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
  }
}
