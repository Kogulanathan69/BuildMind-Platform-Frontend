import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Observable, take } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { toAppError } from '../../core/http/error-mapping';
import { ToastService } from '../../core/feedback/toast.service';
import { Badge } from '../../shared/ui/badge/badge';
import { Button } from '../../shared/ui/button/button';
import { ConfirmService } from '../../shared/ui/dialog/confirm.service';
import { FormAlert } from '../../shared/ui/form-alert/form-alert';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { ErrorState } from '../../shared/ui/states/error-state';
import { AdminApi, GrantableRole } from './admin-api';
import { formatWhen, readable } from './admin-format';
import { AdminHeader } from './ui/admin-header';
import { AdminStats } from './ui/admin-stats';
import { EntitlementGrant } from './entitlement-grant';
import { createLoader } from './loader';

const GRANTABLE: readonly { role: GrantableRole; label: string; hint: string }[] = [
  { role: 'ADMIN', label: 'Administrator', hint: 'Full access to every admin screen.' },
  { role: 'ARCHITECT', label: 'Architect', hint: 'Can use the architect portal when verified.' },
];

/** One account: profile, counts, suspend or activate, and role grants. */
@Component({
  selector: 'bm-admin-account-detail',
  imports: [
    RouterLink,
    AdminHeader,
    AdminStats,
    Badge,
    Button,
    EntitlementGrant,
    ErrorState,
    FormAlert,
    Skeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './account-detail-page.html',
  styleUrl: './account-detail-page.css',
})
export class AdminAccountDetailPage implements OnInit {
  /** Route parameter `:userId` (component input binding). */
  readonly userId = input.required<string>();
  private readonly admin = inject(AdminApi);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);

  protected readonly grantable = GRANTABLE;
  protected readonly when = formatWhen;

  protected roleList(values: readonly string[]): string {
    return values.map((v) => readable(v)).join(', ');
  }

  protected readonly busy = signal(false);
  protected readonly failure = signal<AppError | null>(null);
  protected readonly view = createLoader(() => this.admin.account(this.userId()));

  ngOnInit(): void {
    this.view.load();
  }

  protected isStale(): boolean {
    return this.failure()?.kind === 'conflict';
  }

  protected reload(): void {
    this.failure.set(null);
    this.view.load();
  }

  protected async toggleActive(userId: string, isActive: boolean, email: string): Promise<void> {
    const reason = await this.confirm.confirmWithReason({
      title: isActive ? 'Suspend this account?' : 'Activate this account?',
      message: isActive
        ? `${email} will be signed out everywhere and cannot sign in until it is activated again.`
        : `${email} will be able to sign in again.`,
      confirmLabel: isActive ? 'Suspend account' : 'Activate account',
      tone: isActive ? 'danger' : 'default',
      reason: { label: 'Reason (kept in the audit log)' },
    });
    if (reason === null) return;
    this.run(
      this.admin.setAccountActive(userId, !isActive, reason),
      isActive ? 'Account suspended' : 'Account activated',
    );
  }

  protected async toggleRole(
    userId: string,
    role: GrantableRole,
    label: string,
    has: boolean,
    email: string,
  ): Promise<void> {
    const ok = await this.confirm.confirm({
      title: has ? `Revoke ${label} from this account?` : `Grant ${label} to this account?`,
      message: has
        ? `${email} will lose the ${label} role immediately.`
        : `${email} will gain the ${label} role immediately.`,
      confirmLabel: has ? `Revoke ${label}` : `Grant ${label}`,
      tone: role === 'ADMIN' || has ? 'danger' : 'default',
    });
    if (!ok) return;
    this.run(this.admin.setRole(userId, role, !has), has ? `${label} revoked` : `${label} granted`);
  }

  private run(action: Observable<unknown>, success: string): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.failure.set(null);
    action.pipe(take(1)).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.success(success);
        this.view.load();
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.failure.set(toAppError(e));
      },
    });
  }
}
