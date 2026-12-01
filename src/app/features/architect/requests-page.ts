import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AppError } from '../../core/api/app-error';
import { ErrorState } from '../../shared/ui/states/error-state';
import { ArchitectApi, ArchitectRequest } from './architect-api';

@Component({
  selector: 'bm-architect-requests',
  imports: [RouterLink, ErrorState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './requests-page.html',
  styleUrl: './requests-page.css',
})
export class ArchitectRequestsPage {
  private readonly api = inject(ArchitectApi);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly requests = signal<readonly ArchitectRequest[]>([]);
  protected readonly error = signal<AppError | null>(null);
  constructor() {
    this.load();
  }
  protected load(): void {
    this.error.set(null);
    this.api
      .requests()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => this.requests.set(value),
        error: (error: AppError) => this.error.set(error),
      });
  }
}
