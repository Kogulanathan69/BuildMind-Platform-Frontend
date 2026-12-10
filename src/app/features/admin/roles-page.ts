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
import { forkJoin } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { Badge } from '../../shared/ui/badge/badge';
import { Button } from '../../shared/ui/button/button';
import { Icon } from '../../shared/ui/icon/icon';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { ErrorState } from '../../shared/ui/states/error-state';
import { AdminApi, AdminDashboard, AdminModules, AdminStaff } from './admin-api';
import { readable } from './admin-format';

interface RoleDescriptor {
  readonly code: string;
  readonly label: string;
  readonly scope: string;
  readonly boundary: string;
}

const ROLE_DESCRIPTORS: readonly RoleDescriptor[] = [
  {
    code: 'CUSTOMER',
    label: 'Customer',
    scope:
      'Owner-scoped projects, land boundaries, requirements, layouts, drawings, and review requests.',
    boundary:
      'Strictly isolated to own projects; zero access to Admin, Staff, or Architect queues.',
  },
  {
    code: 'ARCHITECT',
    label: 'Architect',
    scope:
      'Verified design review queue (/architect), plan/drawing inspection, comments, and review closure.',
    boundary:
      'Separate from Staff; requires explicit customer consent; cannot issue legal/official approval.',
  },
  {
    code: 'STAFF',
    label: 'Staff',
    scope: 'Assigned operational tasks, proposals, and server-checked module views.',
    boundary:
      'Every module route is enforced server-side; zero access to Admin role or account governance.',
  },
  {
    code: 'ADMIN',
    label: 'Administrator',
    scope:
      'Account governance, role/module grants, V3 rule publishing, audit integrity, and system health.',
    boundary:
      'Server prevents self-privilege escalation and enforces two-person V3 rule publishing.',
  },
];

/**
 * Dedicated Roles and Permissions governance page (`/admin/roles`).
 * Displays live roles and staff modules from `/api/v1/admin/modules`, live account counts from
 * `/api/v1/admin/dashboard`, and active staff module assignments from `/api/v1/admin/staff`.
 */
@Component({
  selector: 'bm-admin-roles-page',
  imports: [RouterLink, Badge, Button, Icon, Skeleton, ErrorState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <p class="bm-eyebrow">People · Governance</p>
        <h1 class="bm-display bm-display-md mt-2">Roles &amp; permissions</h1>
        <p class="mt-2 max-w-3xl text-sm text-muted">
          Live server role boundaries and staff module assignments. Role grants are verified per
          request on the server; privilege escalation and self-lockout are blocked server-side.
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <a routerLink="/admin/accounts" bmButton variant="secondary" size="sm"
          >Manage account roles</a
        >
        <a routerLink="/admin/staff" bmButton size="sm">Manage staff modules</a>
      </div>
    </div>

    @if (loading()) {
      <div class="mt-6 grid gap-4 md:grid-cols-2">
        <bm-skeleton height="9rem" />
        <bm-skeleton height="9rem" />
      </div>
    } @else if (error(); as failure) {
      <div class="mt-6"><bm-error-state [error]="failure" (retry)="load()" /></div>
    } @else {
      <section class="mt-6" aria-labelledby="roles-heading">
        <h2 id="roles-heading" class="text-base font-semibold text-text">System roles</h2>
        <div class="mt-3 grid gap-4 md:grid-cols-2">
          @for (role of roleDescriptors; track role.code) {
            <article class="rounded-lg border border-border bg-surface p-5">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <bm-icon name="shield" [size]="18" />
                  <h3 class="text-sm font-semibold text-text">{{ role.label }}</h3>
                </div>
                <div class="flex items-center gap-2">
                  <bm-badge tone="accent">{{ role.code }}</bm-badge>
                  @if (roleCount(role.code); as count) {
                    <bm-badge tone="neutral">{{ count }} active</bm-badge>
                  }
                </div>
              </div>
              <p class="mt-2 text-sm text-muted">{{ role.scope }}</p>
              <p class="mt-2 text-xs text-subtle">Security boundary: {{ role.boundary }}</p>
            </article>
          }
        </div>
      </section>

      @if (modules(); as mod) {
        <section class="mt-8" aria-labelledby="modules-heading">
          <h2 id="modules-heading" class="text-base font-semibold text-text">
            Registered staff permission modules ({{ mod.modules.length }})
          </h2>
          <p class="mt-1 text-sm text-muted">
            Grantable roles from backend: {{ mod.roles.join(', ') }}.
          </p>
          <div class="mt-3 flex flex-wrap gap-2">
            @for (m of moduleCodes(); track m) {
              <bm-badge tone="info">{{ readable(m) }}</bm-badge>
            }
          </div>
        </section>
      }

      <section class="mt-8" aria-labelledby="staff-matrix-heading">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 id="staff-matrix-heading" class="text-base font-semibold text-text">
            Staff module assignments ({{ staffList().length }})
          </h2>
          <button bmButton type="button" variant="ghost" size="sm" (click)="load()">
            <bm-icon name="refresh" [size]="16" /> Refresh
          </button>
        </div>
        <p class="mt-1 text-xs text-muted">
          Permission matrix: each column is a registered module, each row a staff account. A tick
          means the module is granted now; changes go through Staff and are enforced by the server.
        </p>
        <div class="relative mt-3 overflow-x-auto rounded-lg border border-border bg-surface">
          <table class="w-full text-left text-sm" data-testid="permission-matrix">
            <caption class="sr-only">
              Staff accounts by permission module
            </caption>
            <thead class="border-b border-border bg-bg-deep text-xs text-muted uppercase">
              <tr>
                <th scope="col" class="px-4 py-3 font-semibold">Staff member</th>
                <th scope="col" class="px-3 py-3 font-semibold">Status</th>
                @for (m of moduleCodes(); track m) {
                  <th scope="col" class="px-3 py-3 text-center font-semibold">
                    {{ readable(m) }}
                  </th>
                }
                <th scope="col" class="px-4 py-3 font-semibold">Account</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-border">
              @for (s of staffList(); track s.userId) {
                <tr>
                  <th scope="row" class="px-4 py-3 text-left font-normal">
                    <span class="block font-medium text-text">{{ s.fullName || s.email }}</span>
                    <span class="block text-xs text-muted">{{ s.email }}</span>
                  </th>
                  <td class="px-3 py-3">
                    <bm-badge [tone]="s.isActive ? 'success' : 'warning'">
                      {{ s.isActive ? 'Active' : 'Suspended' }}
                    </bm-badge>
                  </td>
                  @for (m of moduleCodes(); track m) {
                    <td class="px-3 py-3 text-center">
                      @if (s.modules.includes(m)) {
                        <bm-icon name="check-circle" [size]="18" class="text-success" />
                        <span class="sr-only">Granted</span>
                      } @else {
                        <span aria-hidden="true" class="text-muted">–</span>
                        <span class="sr-only">Not granted</span>
                      }
                    </td>
                  }
                  <td class="px-4 py-3">
                    <a
                      [routerLink]="['/admin/accounts', s.userId]"
                      class="text-sm font-medium text-accent hover:underline"
                    >
                      Inspect
                    </a>
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td
                    [attr.colspan]="moduleCodes().length + 3"
                    class="px-4 py-6 text-center text-muted"
                  >
                    No staff accounts are registered yet.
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
export class AdminRolesPage {
  protected readonly moduleCodes = computed(() => this.modules()?.modules ?? []);

  protected readonly readable = readable;

  private readonly api = inject(AdminApi);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly roleDescriptors = ROLE_DESCRIPTORS;
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly modules = signal<AdminModules | null>(null);
  protected readonly dashboard = signal<AdminDashboard | null>(null);
  protected readonly staffList = signal<readonly AdminStaff[]>([]);

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      modules: this.api.modules(),
      dashboard: this.api.dashboard(),
      staff: this.api.staff({ page: 1, pageSize: 50 }),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ modules, dashboard, staff }) => {
          this.modules.set(modules);
          this.dashboard.set(dashboard);
          this.staffList.set(staff.items);
          this.loading.set(false);
        },
        error: (err: AppError) => {
          this.error.set(err);
          this.loading.set(false);
        },
      });
  }

  protected roleCount(code: string): string | null {
    const d = this.dashboard();
    if (!d) return null;
    if (code === 'CUSTOMER') return String(d.customers);
    if (code === 'STAFF') return String(d.staff);
    if (code === 'ADMIN') return String(d.admins);
    return null;
  }
}
