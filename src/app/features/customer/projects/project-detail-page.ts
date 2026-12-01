import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AppError } from '../../../core/api/app-error';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { CustomerApi, ProjectLifecycle, ProjectSummary } from '../customer-api';
import { ProjectActions } from './project-actions';

@Component({
  selector: 'bm-project-detail-page',
  imports: [DatePipe, RouterLink, ErrorState, Skeleton, ProjectActions],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-detail-page.html',
  styleUrl: './project-detail-page.css',
})
export class ProjectDetailPage {
  readonly id = input.required<string>();
  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly project = signal<ProjectSummary | null>(null);
  protected readonly lifecycle = signal<ProjectLifecycle | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);

  constructor() {
    queueMicrotask(() => this.load());
  }
  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .getProject(this.id())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (project) => {
          this.project.set(project);
          this.loading.set(false);
        },
        error: (error: AppError) => {
          this.error.set(error);
          this.loading.set(false);
        },
      });
    this.api
      .getProjectLifecycle(this.id())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (lifecycle) => this.lifecycle.set(lifecycle),
      });
  }

  protected staleCount(lifecycle: ProjectLifecycle): number {
    return Object.values(lifecycle.stale).reduce((total, count) => total + count, 0);
  }

  protected actionLink(action: string): { id: string; segment: string; label: string } | null {
    const actions: Record<string, { segment: string; label: string }> = {
      UPLOAD_SURVEY: { segment: 'survey', label: 'Open survey workspace' },
      CONFIRM_LAND: { segment: 'land', label: 'Open land workspace' },
      SAVE_REQUIREMENTS: { segment: 'requirements', label: 'Open requirements workspace' },
      GENERATE_LAYOUTS: { segment: 'generation', label: 'Open layout generation' },
      CREATE_REPORT: { segment: 'reports', label: 'Open project reports' },
      REQUEST_ARCHITECT_REVIEW: { segment: 'review', label: 'Open architect review' },
    };
    const item = actions[action];
    return item ? { id: this.id(), ...item } : null;
  }
}
