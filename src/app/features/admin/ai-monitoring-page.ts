import { DatePipe, DecimalPipe } from '@angular/common';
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
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AppError } from '../../core/api/app-error';
import { Badge } from '../../shared/ui/badge/badge';
import { Button } from '../../shared/ui/button/button';
import { Icon } from '../../shared/ui/icon/icon';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { ErrorState } from '../../shared/ui/states/error-state';
import { AdminApi, AiProviders, MonitorRow, SystemDependencies, SystemWorkers } from './admin-api';

/**
 * Dedicated AI & RAG monitoring screen (`/admin/ai-monitoring`).
 * Combines live generation job monitoring (`/api/v1/admin/monitoring/generation-jobs`), live
 * Python & RAG dependency checks, and `generation-worker` telemetry. Never fabricates RAG metrics.
 */
@Component({
  selector: 'bm-admin-ai-monitoring-page',
  imports: [DatePipe, DecimalPipe, RouterLink, Badge, Button, Icon, Skeleton, ErrorState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <p class="bm-eyebrow">Monitoring · Planning &amp; RAG</p>
        <h1 class="bm-display bm-display-md mt-2">AI &amp; RAG monitoring</h1>
        <p class="mt-2 max-w-3xl text-sm text-muted">
          Live architectural generation jobs, Python compute readiness, and RAG dependency status.
          Real statutory RAG corpus activation remains on hold (STEP 8B / G06); deterministic
          rule-based refinement fallback is active locally.
        </p>
      </div>
      <div class="flex items-center gap-2">
        <a routerLink="/admin/system-health" bmButton variant="secondary" size="sm"
          >System health</a
        >
        <button bmButton type="button" size="sm" [disabled]="loading()" (click)="load()">
          <bm-icon name="refresh" [size]="16" /> Refresh
        </button>
      </div>
    </div>

    @if (loading()) {
      <div class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <bm-skeleton height="6rem" />
        <bm-skeleton height="6rem" />
        <bm-skeleton height="6rem" />
        <bm-skeleton height="6rem" />
      </div>
    } @else if (error(); as failure) {
      <div class="mt-6"><bm-error-state [error]="failure" (retry)="load()" /></div>
    } @else {
      <section class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Job summary">
        <article class="rounded-lg border border-border bg-surface p-4">
          <p class="text-xs font-medium text-muted uppercase">Total generation jobs</p>
          <p class="mt-2 text-2xl font-semibold text-text">{{ totalJobs() }}</p>
        </article>
        <article class="rounded-lg border border-border bg-surface p-4">
          <p class="text-xs font-medium text-muted uppercase">Succeeded (page)</p>
          <p class="mt-2 text-2xl font-semibold text-success">{{ succeededCount() }}</p>
        </article>
        <article class="rounded-lg border border-border bg-surface p-4">
          <p class="text-xs font-medium text-muted uppercase">Failed (page)</p>
          <p class="mt-2 text-2xl font-semibold text-warning">{{ failedCount() }}</p>
        </article>
        <article class="rounded-lg border border-border bg-surface p-4">
          <p class="text-xs font-medium text-muted uppercase">Python engine probe</p>
          <div class="mt-2 flex items-center gap-2">
            @if (pythonCheck(); as py) {
              <bm-badge [tone]="py.status === 'Healthy' ? 'success' : 'warning'">
                {{ py.status }}
              </bm-badge>
              <span class="text-xs text-muted">{{ py.durationMs | number: '1.1-1' }} ms</span>
            } @else {
              <bm-badge tone="neutral">Unavailable</bm-badge>
            }
          </div>
        </article>
      </section>

      <section class="mt-6 grid gap-4 lg:grid-cols-2" aria-label="Engine and RAG readiness">
        <article class="rounded-lg border border-border bg-surface p-5">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-sm font-semibold text-text">Generation worker heartbeat</h2>
            @if (genWorker(); as gw) {
              <bm-badge [tone]="gw.healthy ? 'success' : 'warning'">
                {{ gw.healthy ? 'Healthy' : 'Attention' }}
              </bm-badge>
            } @else {
              <bm-badge tone="neutral">Not reported</bm-badge>
            }
          </div>
          @if (genWorker(); as gw) {
            <p class="mt-2 text-sm text-muted">
              Successes: {{ gw.successes }} · Failures: {{ gw.failures }}
            </p>
            <p class="mt-1 text-xs text-subtle">
              Last job completed:
              {{
                gw.lastSuccessUtc
                  ? (gw.lastSuccessUtc | date: 'short')
                  : 'none since the service started'
              }}
              · Last heartbeat:
              {{ gw.lastHeartbeatUtc ? (gw.lastHeartbeatUtc | date: 'mediumTime') : '—' }}
            </p>
            <p class="mt-1 text-xs text-subtle">
              Counts reset when the API restarts. An idle worker with no jobs is healthy.
            </p>
          } @else {
            <p class="mt-2 text-sm text-muted">No generation-worker heartbeat recorded yet.</p>
          }
        </article>

        <article class="rounded-lg border border-border bg-surface p-5">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-sm font-semibold text-text">RAG service &amp; refinement fallback</h2>
            @if (ragCheck(); as rag) {
              <bm-badge [tone]="rag.status === 'Healthy' ? 'success' : 'warning'">
                {{ rag.status }}
              </bm-badge>
            } @else {
              <bm-badge tone="neutral">Unavailable</bm-badge>
            }
          </div>
          <p class="mt-2 text-sm text-muted">
            @if (ragCheck(); as rag) {
              Probe status: {{ rag.description || rag.status }} ({{
                rag.durationMs | number: '1.1-1'
              }}
              ms).
            } @else {
              RAG dependency probe did not return data.
            }
            Reachability of the RAG service does not mean any regulation is approved. Real statutory
            RAG corpus activation is ON HOLD (STEP 8B / G06).
          </p>
          @if (providers(); as p) {
            <dl class="mt-3 grid gap-1 text-sm" data-testid="ai-providers">
              <div class="flex justify-between gap-3">
                <dt class="text-muted">Design assistant (language model)</dt>
                <dd class="text-text">
                  {{ p.assistant.enabled ? 'Enabled' : 'Not enabled' }} ·
                  {{ providerText(p.assistant.status)
                  }}{{ p.assistant.model ? ' · ' + p.assistant.model : '' }}
                </dd>
              </div>
              <div class="flex justify-between gap-3">
                <dt class="text-muted">Voice (transcription and speech)</dt>
                <dd class="text-text">
                  {{ p.voice.enabled ? 'Enabled' : 'Not enabled' }} ·
                  {{ providerText(p.voice.status) }} (not probed)
                </dd>
              </div>
              <div class="flex justify-between gap-3">
                <dt class="text-muted">Fallback when the assistant is unavailable</dt>
                <dd class="text-text">Deterministic rules</dd>
              </div>
            </dl>
            <p class="mt-2 text-xs text-subtle">
              API keys are never shown. "Reachable" is a free provider metadata check, not proof the
              assistant is being used for a given request.
            </p>
          } @else {
            <p class="mt-3 text-sm text-muted">AI provider status is unavailable.</p>
          }
        </article>
      </section>

      <section class="mt-8" aria-labelledby="jobs-table-heading">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 id="jobs-table-heading" class="text-base font-semibold text-text">
            Recent generation jobs ({{ filteredJobs().length }})
          </h2>
          <div class="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
            @for (opt of statusFilters; track opt) {
              <button
                type="button"
                bmButton
                size="sm"
                [variant]="statusFilter() === opt ? 'primary' : 'ghost'"
                (click)="statusFilter.set(opt)"
              >
                {{ opt }}
              </button>
            }
          </div>
        </div>

        <div class="mt-3 overflow-x-auto rounded-lg border border-border bg-surface">
          <table class="w-full text-left text-sm">
            <thead class="border-b border-border bg-bg-deep text-xs text-muted uppercase">
              <tr>
                <th class="px-4 py-3 font-semibold">Job ID</th>
                <th class="px-4 py-3 font-semibold">Project ID</th>
                <th class="px-4 py-3 font-semibold">Status</th>
                <th class="px-4 py-3 font-semibold">Detail</th>
                <th class="px-4 py-3 font-semibold">Timestamp</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-border">
              @for (job of filteredJobs(); track job.id) {
                <tr>
                  <td class="px-4 py-3 font-mono text-xs text-text">{{ job.id }}</td>
                  <td class="px-4 py-3 font-mono text-xs text-muted">{{ job.projectId || '—' }}</td>
                  <td class="px-4 py-3">
                    <bm-badge [tone]="jobTone(job.status)">{{ job.status }}</bm-badge>
                  </td>
                  <td class="px-4 py-3 text-muted">{{ job.detail || '—' }}</td>
                  <td class="px-4 py-3 text-xs text-muted">
                    {{ job.atUtc | date: 'short' }}
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="5" class="px-4 py-6 text-center text-muted">
                    No generation jobs match this filter.
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }
  `,
})
export class AdminAiMonitoringPage {
  private readonly api = inject(AdminApi);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly statusFilters = ['All', 'Succeeded', 'Failed'] as const;
  protected readonly statusFilter = signal<(typeof this.statusFilters)[number]>('All');
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly jobs = signal<readonly MonitorRow[]>([]);
  protected readonly totalJobs = signal(0);
  protected readonly deps = signal<SystemDependencies | null>(null);
  protected readonly workers = signal<SystemWorkers | null>(null);
  protected readonly providers = signal<AiProviders | null>(null);

  protected readonly succeededCount = computed(
    () => this.jobs().filter((j) => j.status.toLowerCase() === 'succeeded').length,
  );
  protected readonly failedCount = computed(
    () => this.jobs().filter((j) => j.status.toLowerCase() === 'failed').length,
  );
  protected readonly filteredJobs = computed(() => {
    const f = this.statusFilter();
    if (f === 'All') return this.jobs();
    return this.jobs().filter((j) => j.status.toLowerCase() === f.toLowerCase());
  });
  protected readonly pythonCheck = computed(
    () => this.deps()?.checks.find((c) => c.name.toLowerCase() === 'python') ?? null,
  );
  protected readonly ragCheck = computed(
    () => this.deps()?.checks.find((c) => c.name.toLowerCase() === 'rag') ?? null,
  );
  protected readonly genWorker = computed(
    () => this.workers()?.items.find((w) => w.worker === 'generation-worker') ?? null,
  );

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      jobs: this.api.monitor('generation-jobs', { page: 1, pageSize: 50 }),
      deps: this.api.systemDependencies().pipe(catchError(() => of(null))),
      workers: this.api.systemWorkers().pipe(catchError(() => of(null))),
      providers: this.api.aiProviders().pipe(catchError(() => of(null))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ jobs, deps, workers, providers }) => {
          this.providers.set(providers);
          this.jobs.set(jobs.items);
          this.totalJobs.set(jobs.total);
          this.deps.set(deps);
          this.workers.set(workers);
          this.loading.set(false);
        },
        error: (err: AppError) => {
          this.error.set(err);
          this.loading.set(false);
        },
      });
  }

  protected providerText(code: string): string {
    return code
      .replaceAll('_', ' ')
      .toLowerCase()
      .replace(/^./, (c) => c.toUpperCase());
  }

  protected jobTone(status: string): 'success' | 'danger' | 'info' | 'neutral' {
    const s = status.toLowerCase();
    if (s === 'succeeded') return 'success';
    if (s === 'failed') return 'danger';
    if (s === 'running' || s === 'queued') return 'info';
    return 'neutral';
  }
}
