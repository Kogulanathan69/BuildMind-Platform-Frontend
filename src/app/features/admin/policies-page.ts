import { formatWhen } from './admin-format';
import { AdminStats } from './ui/admin-stats';
import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { firstValueFrom, take } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { ToastService } from '../../core/feedback/toast.service';
import { toAppError } from '../../core/http/error-mapping';
import { Button } from '../../shared/ui/button/button';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../shared/ui/states/empty-state';
import { ErrorState } from '../../shared/ui/states/error-state';
import { AdminApi, AdminPolicy } from './admin-api';
import { AdminFailure } from './admin-failure';
import { createLoader } from './loader';
import { PolicyDialog, PolicyDialogResult } from './policy-dialog';
import { prettyJson } from './proposal-review-dialog';
import { AdminHeader } from './ui/admin-header';

/** System policies as key and JSON value. Edits send the version the admin saw. */
@Component({
  selector: 'bm-admin-policies',
  imports: [AdminStats, AdminHeader, AdminFailure, Button, EmptyState, ErrorState, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './policies-page.html',
  styleUrl: './policies-page.css',
})
export class AdminPoliciesPage implements OnInit {
  protected readonly when = formatWhen;

  private readonly admin = inject(AdminApi);
  private readonly dialog = inject(Dialog);
  private readonly toast = inject(ToastService);

  protected readonly pretty = prettyJson;
  protected readonly busy = signal(false);
  protected readonly failure = signal<AppError | null>(null);
  protected readonly view = createLoader(() => this.admin.policies());

  ngOnInit(): void {
    this.view.load();
  }

  protected reload(): void {
    this.failure.set(null);
    this.view.load();
  }

  protected async edit(policy?: AdminPolicy): Promise<void> {
    const ref = this.dialog.open<PolicyDialogResult, { policy?: AdminPolicy }>(PolicyDialog, {
      data: { policy },
      ariaLabelledBy: 'policy-dialog-title',
      restoreFocus: true,
      backdropClass: 'bm-dialog-backdrop',
    });
    const result = await firstValueFrom(ref.closed);
    if (!result || this.busy()) return;
    this.busy.set(true);
    this.failure.set(null);
    this.admin
      .setPolicy(result.key, result.value, result.expectedVersion)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.toast.success(`Policy ${result.key} saved`);
          this.view.load();
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(toAppError(e));
        },
      });
  }
}
