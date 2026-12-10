import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { forkJoin, of, switchMap } from 'rxjs';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { Icon } from '../../../shared/ui/icon/icon';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { CustomerApi, ProjectSummary } from '../customer-api';
import { friendlyCode, studioStages } from '../studio/journey';
import { PreviewTile } from '../projects/preview-tile';
import { ProjectCard, loadPreview } from '../projects/project-preview';
import { byRecent, loadProgress } from '../studio/project-progress';
import { AiAgentButton } from '../assistant/ai-agent-button';

/** How many active projects the dashboard follows up (one lifecycle request each). */
const CONTINUE_LIMIT = 3;

/**
 * C06 customer overview. Every number comes from the project list; design and report counts are
 * not shown because no endpoint returns them across projects.
 */
@Component({
  selector: 'bm-dashboard-page',
  imports: [AiAgentButton, RouterLink, Button, Icon, Skeleton, ErrorState, PreviewTile],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.css',
})
export class DashboardPage {
  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly projects = signal<readonly ProjectSummary[]>([]);
  protected readonly recent = signal<readonly ProjectCard[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly codeLabel = friendlyCode;
  protected readonly stagesOf = studioStages;

  protected readonly stats = computed(() => {
    const all = this.projects();
    const archived = all.filter((p) => p.status === 'Archived').length;
    return [
      { label: 'Total projects', value: all.length },
      { label: 'Active in progress', value: all.length - archived },
      { label: 'Archived', value: archived },
    ];
  });

  constructor() {
    this.load();
  }

  protected pad(n: number): string {
    return n < 10 ? `0${n}` : String(n);
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .listProjects()
      .pipe(
        switchMap((projects) => {
          this.projects.set(projects);
          const active = projects.filter((p) => p.status !== 'Archived').sort(byRecent);
          return loadProgress(this.api, active.slice(0, CONTINUE_LIMIT), CONTINUE_LIMIT);
        }),
        switchMap((items) =>
          items.length ? forkJoin(items.map((item) => loadPreview(this.api, item))) : of([]),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (recent) => {
          this.recent.set(recent);
          this.loading.set(false);
        },
        error: (e: AppError) => {
          this.error.set(e);
          this.loading.set(false);
        },
      });
  }
}
