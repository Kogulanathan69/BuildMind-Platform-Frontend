import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { switchMap } from 'rxjs';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { Icon } from '../../../shared/ui/icon/icon';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { CustomerApi } from '../customer-api';
import { friendlyStatus, projectTypeLabel } from '../studio/journey';
import { ProjectProgress, byRecent, loadProgress, progressOf } from '../studio/project-progress';

export type ProjectFilter = 'all' | 'active' | 'archived';

/** Projects whose next step is looked up (one lifecycle request each); later cards just open. */
const PROGRESS_LIMIT = 12;

/** C07 My projects: a card gallery with search and All / In progress / Archived tabs. */
@Component({
  selector: 'bm-projects-page',
  imports: [FormsModule, RouterLink, Button, Icon, ErrorState, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './projects-page.html',
  styleUrl: './projects-page.css',
})
export class ProjectsPage {
  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly items = signal<readonly ProjectProgress[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly query = signal('');
  protected readonly filter = signal<ProjectFilter>('all');
  protected readonly menuFor = signal<string | null>(null);
  protected readonly typeLabel = projectTypeLabel;
  protected readonly statusLabel = friendlyStatus;
  protected readonly tabs: readonly { key: ProjectFilter; label: string }[] = [
    { key: 'all', label: 'All projects' },
    { key: 'active', label: 'In progress' },
    { key: 'archived', label: 'Archived' },
  ];

  protected readonly counts = computed(() => {
    const all = this.items();
    const archived = all.filter((i) => i.project.status === 'Archived').length;
    return { all: all.length, active: all.length - archived, archived };
  });

  protected readonly filteredProjects = computed(() => {
    const query = this.query().trim().toLocaleLowerCase();
    const tab = this.filter();
    return this.items().filter(({ project }) => {
      const archived = project.status === 'Archived';
      if (tab === 'active' && archived) return false;
      if (tab === 'archived' && !archived) return false;
      if (!query) return true;
      return [
        project.name,
        project.locationReference ?? '',
        project.status,
        project.projectType ?? '',
        projectTypeLabel(project.projectType),
      ].some((value) => value.toLocaleLowerCase().includes(query));
    });
  });

  constructor() {
    this.load();
  }

  protected toggleMenu(id: string): void {
    this.menuFor.set(this.menuFor() === id ? null : id);
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .listProjects()
      .pipe(
        switchMap((projects) => {
          const sorted = [...projects].sort(byRecent);
          this.items.set(sorted.map((p) => progressOf(p, null)));
          return loadProgress(this.api, sorted, PROGRESS_LIMIT);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (items) => {
          this.items.set(items);
          this.loading.set(false);
        },
        error: (error: AppError) => {
          this.error.set(error);
          this.loading.set(false);
        },
      });
  }
}
