import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { EMPTY, Observable, expand, forkJoin, of, reduce } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AppError } from '../../core/api/app-error';
import { Badge } from '../../shared/ui/badge/badge';
import { Button } from '../../shared/ui/button/button';
import { Icon } from '../../shared/ui/icon/icon';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../shared/ui/states/empty-state';
import { ErrorState } from '../../shared/ui/states/error-state';
import { Paged } from '../admin/admin-api';
import { StaffApi, StaffMonitorRow, StaffProposal, StaffTask } from './staff-api';

const PAGE_SIZE = 100;
const MAX_PAGES = 20;

/**
 * Fetches all pages of a paged endpoint up to `MAX_PAGES`, or stops early when `stopWhen` matches.
 * Propagates real HTTP/network errors rather than silently swallowing them into empty arrays.
 */
function fetchAllPages<T>(
  fetchPage: (page: number) => Observable<Paged<T>>,
  stopWhen?: (items: readonly T[]) => boolean,
): Observable<readonly T[]> {
  return fetchPage(1).pipe(
    expand((res) => {
      if (stopWhen?.(res.items)) return EMPTY;
      const nextPage = res.page + 1;
      const loaded = res.page * res.pageSize;
      if (loaded >= res.total || res.items.length === 0 || nextPage > MAX_PAGES) return EMPTY;
      return fetchPage(nextPage);
    }),
    reduce((acc: T[], res) => acc.concat(res.items), []),
  );
}

/**
 * Permitted Staff project detail view (`/staff/projects/:id`).
 * Guarded by `roleGuard('STAFF')` + `moduleGuard('PROJECTS')`; server decides every API request.
 * Paginates across permitted project monitoring metadata, assigned tasks, and governance proposals,
 * and surfaces truthful loading, empty/not-found, permission-denied, unavailable, and section-level
 * error states without ever turning API failures into empty results.
 */
@Component({
  selector: 'bm-staff-project-detail-page',
  imports: [DatePipe, RouterLink, Badge, Button, Icon, Skeleton, EmptyState, ErrorState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a
      routerLink="/staff/monitoring/projects"
      class="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline"
    >
      <bm-icon name="chevron-left" [size]="16" /> Back to projects
    </a>

    <div class="mt-4 flex flex-wrap items-start justify-between gap-4">
      <div>
        <p class="bm-eyebrow">Staff · Permitted project detail</p>
        <h1 class="bm-display bm-display-md mt-2">Project {{ id() }}</h1>
        <p class="mt-2 max-w-3xl text-sm text-muted">
          Operational summary, assigned staff tasks, and governance proposals for this project.
          Architectural drawing review remains restricted to the Architect portal.
        </p>
      </div>
      <button
        bmButton
        type="button"
        variant="secondary"
        size="sm"
        [disabled]="loading()"
        (click)="load()"
      >
        <bm-icon name="refresh" [size]="16" /> Refresh
      </button>
    </div>

    @if (loading()) {
      <div class="mt-6 grid gap-4 md:grid-cols-2">
        <bm-skeleton height="8rem" />
        <bm-skeleton height="8rem" />
      </div>
    } @else if (error(); as failure) {
      <div class="mt-6"><bm-error-state [error]="failure" (retry)="load()" /></div>
    } @else if (!project() && relatedTasks().length === 0 && !tasksError() && !proposalsError()) {
      <div class="mt-6">
        <bm-empty-state
          title="Project not found in your permitted scope"
          description="This project ID was not returned by your permitted Staff project monitoring view or assigned task queue."
          icon="folder"
        />
      </div>
    } @else {
      @if (project(); as proj) {
        <section
          class="mt-6 rounded-lg border border-border bg-surface p-5"
          aria-labelledby="proj-meta"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 id="proj-meta" class="text-base font-semibold text-text">Project metadata</h2>
            <bm-badge tone="accent">{{ proj.status }}</bm-badge>
          </div>
          <dl class="mt-4 grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <dt class="text-xs font-medium text-muted uppercase">Project ID</dt>
              <dd class="mt-1 font-mono text-xs text-text">{{ proj.projectId || proj.id }}</dd>
            </div>
            <div>
              <dt class="text-xs font-medium text-muted uppercase">Summary</dt>
              <dd class="mt-1 text-text">{{ proj.detail || 'No detail recorded' }}</dd>
            </div>
            <div>
              <dt class="text-xs font-medium text-muted uppercase">Last activity</dt>
              <dd class="mt-1 text-muted">{{ proj.atUtc | date: 'medium' }}</dd>
            </div>
          </dl>
        </section>
      }

      <section class="mt-8" aria-labelledby="tasks-heading">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 id="tasks-heading" class="text-base font-semibold text-text">
            Assigned staff tasks ({{ relatedTasks().length }})
          </h2>
          <a routerLink="/staff/tasks" class="text-sm font-medium text-accent hover:underline">
            All tasks
          </a>
        </div>
        @if (tasksError(); as tErr) {
          <div class="mt-3"><bm-error-state [error]="tErr" (retry)="load()" /></div>
        } @else if (relatedTasks().length) {
          <div class="mt-3 overflow-x-auto rounded-lg border border-border bg-surface">
            <table class="w-full text-left text-sm">
              <thead class="border-b border-border bg-bg-deep text-xs text-muted uppercase">
                <tr>
                  <th class="px-4 py-3 font-semibold">Task</th>
                  <th class="px-4 py-3 font-semibold">Status</th>
                  <th class="px-4 py-3 font-semibold">Module</th>
                  <th class="px-4 py-3 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-border">
                @for (t of relatedTasks(); track t.taskId) {
                  <tr>
                    <td class="px-4 py-3 font-medium text-text">{{ t.title }}</td>
                    <td class="px-4 py-3">
                      <bm-badge tone="info">{{ t.status }}</bm-badge>
                    </td>
                    <td class="px-4 py-3 text-muted">{{ t.module }}</td>
                    <td class="px-4 py-3">
                      <a
                        [routerLink]="['/staff/tasks', t.taskId]"
                        class="text-sm font-medium text-accent hover:underline"
                      >
                        Open task &amp; review
                      </a>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <p class="mt-3 rounded-lg border border-border bg-surface p-4 text-sm text-muted">
            No staff tasks are currently assigned to you for this project.
          </p>
        }
      </section>

      <section class="mt-8" aria-labelledby="proposals-heading">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 id="proposals-heading" class="text-base font-semibold text-text">
            Related proposals ({{ relatedProposals().length }})
          </h2>
          <a routerLink="/staff/proposals" class="text-sm font-medium text-accent hover:underline">
            All proposals
          </a>
        </div>
        @if (proposalsError(); as pErr) {
          <div class="mt-3"><bm-error-state [error]="pErr" (retry)="load()" /></div>
        } @else if (relatedProposals().length) {
          <ul class="mt-3 space-y-2">
            @for (p of relatedProposals(); track p.proposalId) {
              <li
                class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-4 text-sm"
              >
                <div>
                  <span class="font-medium text-text">{{ p.targetType }} · {{ p.targetKey }}</span>
                  <span class="ml-2 text-xs text-muted">{{ p.changeType }}</span>
                </div>
                <bm-badge tone="neutral">{{ p.status }}</bm-badge>
              </li>
            }
          </ul>
        } @else {
          <p class="mt-3 rounded-lg border border-border bg-surface p-4 text-sm text-muted">
            No governance proposals reference this project.
          </p>
        }
      </section>
    }
  `,
})
export class StaffProjectDetailPage {
  /** Route parameter `:id`. */
  readonly id = input.required<string>();
  private readonly api = inject(StaffApi);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly tasksError = signal<AppError | null>(null);
  protected readonly proposalsError = signal<AppError | null>(null);
  protected readonly project = signal<StaffMonitorRow | null>(null);
  protected readonly tasks = signal<readonly StaffTask[]>([]);
  protected readonly proposals = signal<readonly StaffProposal[]>([]);

  protected readonly relatedTasks = computed(() => {
    const pid = this.id();
    return this.tasks().filter((t) => t.projectId === pid);
  });
  protected readonly relatedProposals = computed(() => {
    const pid = this.id();
    return this.proposals().filter((p) => p.targetKey.includes(pid));
  });

  constructor() {
    effect(() => {
      this.id();
      untracked(() => this.load());
    });
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.tasksError.set(null);
    this.proposalsError.set(null);
    const pid = this.id();

    const projects$ = fetchAllPages(
      (page) => this.api.monitor('projects', { page, pageSize: PAGE_SIZE }),
      (items) => items.some((row) => row.id === pid || row.projectId === pid),
    );
    const tasks$ = fetchAllPages((page) => this.api.tasks({ page, pageSize: PAGE_SIZE })).pipe(
      catchError((err: AppError) => {
        this.tasksError.set(err);
        return of<readonly StaffTask[]>([]);
      }),
    );
    const proposals$ = fetchAllPages((page) =>
      this.api.proposals({ page, pageSize: PAGE_SIZE }),
    ).pipe(
      catchError((err: AppError) => {
        this.proposalsError.set(err);
        return of<readonly StaffProposal[]>([]);
      }),
    );

    forkJoin({ projects: projects$, tasks: tasks$, proposals: proposals$ })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ projects, tasks, proposals }) => {
          this.project.set(projects.find((row) => row.id === pid || row.projectId === pid) ?? null);
          this.tasks.set(tasks);
          this.proposals.set(proposals);
          this.loading.set(false);
        },
        error: (err: AppError) => {
          this.error.set(err);
          this.loading.set(false);
        },
      });
  }
}
