import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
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
import { AdminApi, Integrity, SystemDependencies, SystemWorkers } from './admin-api';

/**
 * Operational system health dashboard (`/admin/system-health`).
 * Reads live sanitized dependency probes (`/api/v1/admin/system/dependencies`), background worker
 * heartbeats (`/api/v1/admin/system/workers`), and audit-chain integrity (`/api/v1/admin/audit/verify`).
 */
@Component({
  selector: 'bm-admin-system-health-page',
  imports: [DatePipe, DecimalPipe, RouterLink, Badge, Button, Icon, Skeleton, ErrorState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <p class="bm-eyebrow">System · Operations</p>
        <h1 class="bm-display bm-display-md mt-2">System health</h1>
        <p class="mt-2 max-w-3xl text-sm text-muted">
          Live dependency probes, background worker heartbeats, and audit-chain integrity from the
          active API host. Services held by governance remain explicitly marked.
        </p>
      </div>
      <div class="flex items-center gap-2">
        <a routerLink="/admin/audit" bmButton variant="secondary" size="sm">Audit log</a>
        <button bmButton type="button" size="sm" [disabled]="loading()" (click)="load()">
          <bm-icon name="refresh" [size]="16" /> Refresh probes
        </button>
      </div>
    </div>

    @if (loading()) {
      <div class="mt-6 grid gap-4 md:grid-cols-3">
        <bm-skeleton height="7rem" />
        <bm-skeleton height="7rem" />
        <bm-skeleton height="7rem" />
      </div>
    } @else if (error(); as failure) {
      <div class="mt-6"><bm-error-state [error]="failure" (retry)="load()" /></div>
    } @else {
      @if (deps(); as d) {
        <section class="mt-6" aria-labelledby="deps-heading">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 id="deps-heading" class="text-base font-semibold text-text">
              Service dependencies
            </h2>
            <div class="flex items-center gap-2 text-xs text-muted">
              <bm-badge [tone]="statusTone(d.status)">{{ d.status }}</bm-badge>
              <span>Total probe: {{ d.totalDurationMs | number: '1.1-1' }} ms</span>
            </div>
          </div>
          <div class="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            @for (check of d.checks; track check.name) {
              <article class="rounded-lg border border-border bg-surface p-4">
                <div class="flex items-center justify-between gap-2">
                  <h3 class="text-sm font-semibold text-text uppercase">{{ check.name }}</h3>
                  <bm-badge [tone]="statusTone(check.status)">{{ check.status }}</bm-badge>
                </div>
                <p class="mt-2 text-sm text-muted">
                  {{ check.description || 'No probe detail reported.' }}
                </p>
                <p class="mt-3 text-xs text-subtle">
                  Response time: {{ check.durationMs | number: '1.1-1' }} ms
                </p>
              </article>
            }
          </div>
        </section>
      }

      @if (workers(); as w) {
        <section class="mt-8" aria-labelledby="workers-heading">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 id="workers-heading" class="text-base font-semibold text-text">
              Background workers
            </h2>
            <span class="text-xs text-muted">
              Observed {{ w.observedAtUtc | date: 'medium' }}
            </span>
          </div>
          <div class="mt-3 overflow-x-auto rounded-lg border border-border bg-surface">
            <table class="w-full text-left text-sm">
              <thead class="border-b border-border bg-bg-deep text-xs text-muted uppercase">
                <tr>
                  <th class="px-4 py-3 font-semibold">Worker</th>
                  <th class="px-4 py-3 font-semibold">Health</th>
                  <th class="px-4 py-3 font-semibold">Successes</th>
                  <th class="px-4 py-3 font-semibold">Failures</th>
                  <th class="px-4 py-3 font-semibold">Last success</th>
                  <th class="px-4 py-3 font-semibold">Last failure</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-border">
                @for (item of w.items; track item.worker) {
                  <tr>
                    <td class="px-4 py-3 font-medium text-text">{{ item.worker }}</td>
                    <td class="px-4 py-3">
                      <bm-badge [tone]="item.healthy ? 'success' : 'warning'">
                        {{ item.healthy ? 'Healthy' : 'Attention' }}
                      </bm-badge>
                    </td>
                    <td class="px-4 py-3 text-text">{{ item.successes }}</td>
                    <td class="px-4 py-3 text-text">{{ item.failures }}</td>
                    <td class="px-4 py-3 text-xs text-muted">
                      {{ item.lastSuccessUtc ? (item.lastSuccessUtc | date: 'short') : '—' }}
                    </td>
                    <td class="px-4 py-3 text-xs text-muted">
                      @if (item.lastFailureUtc) {
                        <span>{{ item.lastFailureUtc | date: 'short' }}</span>
                        @if (item.lastFailureType) {
                          <span class="block text-subtle">{{ item.lastFailureType }}</span>
                        }
                      } @else {
                        <span>None</span>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="6" class="px-4 py-6 text-center text-muted">
                      No background workers reported by the host.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      <section class="mt-8 grid gap-4 lg:grid-cols-2" aria-labelledby="integrity-heading">
        <article class="rounded-lg border border-border bg-surface p-5">
          <div class="flex items-center justify-between gap-2">
            <h2 id="integrity-heading" class="text-base font-semibold text-text">
              Audit chain integrity
            </h2>
            @if (integrity(); as ig) {
              <bm-badge [tone]="ig.intact ? 'success' : 'danger'">
                {{ ig.intact ? 'Verified' : 'Mismatch' }}
              </bm-badge>
            } @else {
              <bm-badge tone="neutral">Unavailable</bm-badge>
            }
          </div>
          @if (integrity(); as ig) {
            <p class="mt-2 text-sm text-muted">
              Checked {{ ig.eventsChecked }} audit event{{ ig.eventsChecked === 1 ? '' : 's' }} in
              the tamper-evident hash chain.
            </p>
          } @else {
            <p class="mt-2 text-sm text-muted">
              Audit integrity verification did not return a result on this probe.
            </p>
          }
        </article>

        <article class="rounded-lg border border-border bg-surface p-5">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-base font-semibold text-text">Governance holds</h2>
            <bm-badge tone="info">Local integration</bm-badge>
          </div>
          <ul class="mt-2 space-y-1.5 text-sm text-muted">
            <li>
              • Real Sri Lankan statutory regulations &amp; RAG corpus (STEP 8B / G06): ON HOLD
            </li>
            <li>
              • External Gmail SMTP &amp; Google Maps providers: ON HOLD (Mailpit active locally)
            </li>
            <li>• Production deployment status: NO-GO</li>
          </ul>
        </article>
      </section>
    }
  `,
})
export class AdminSystemHealthPage {
  private readonly api = inject(AdminApi);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly deps = signal<SystemDependencies | null>(null);
  protected readonly workers = signal<SystemWorkers | null>(null);
  protected readonly integrity = signal<Integrity | null>(null);

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      deps: this.api.systemDependencies(),
      workers: this.api.systemWorkers(),
      integrity: this.api.verifyAudit().pipe(catchError(() => of(null))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ deps, workers, integrity }) => {
          this.deps.set(deps);
          this.workers.set(workers);
          this.integrity.set(integrity);
          this.loading.set(false);
        },
        error: (err: AppError) => {
          this.error.set(err);
          this.loading.set(false);
        },
      });
  }

  protected statusTone(status: string): 'success' | 'warning' | 'danger' | 'neutral' {
    const s = status.toLowerCase();
    if (s === 'healthy' || s === 'ok') return 'success';
    if (s === 'degraded') return 'warning';
    if (s === 'unhealthy' || s === 'failed') return 'danger';
    return 'neutral';
  }
}
