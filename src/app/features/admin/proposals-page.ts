import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom, take } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { ToastService } from '../../core/feedback/toast.service';
import { toAppError } from '../../core/http/error-mapping';
import { Badge, BadgeTone } from '../../shared/ui/badge/badge';
import { Button } from '../../shared/ui/button/button';
import { BmCell, DataTable, TableColumn } from '../../shared/ui/data-table/data-table';
import { Paginator } from '../../shared/ui/paginator/paginator';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../shared/ui/states/empty-state';
import { ErrorState } from '../../shared/ui/states/error-state';
import { AdminFailure } from './admin-failure';
import { AdminApi, AdminProposal } from './admin-api';
import { readable } from './admin-format';
import { createLoader } from './loader';
import { ProposalReviewDialog, ProposalReviewResult } from './proposal-review-dialog';
import { AdminHeader } from './ui/admin-header';
import { AdminStat, AdminStats } from './ui/admin-stats';

const PAGE_SIZE = 25;
const STATUS_TONE: Record<string, BadgeTone> = {
  PENDING: 'info',
  APPLIED: 'success',
  REJECTED: 'danger',
  STALE: 'warning',
  WITHDRAWN: 'neutral',
};

/** Staff change proposals. Staff never save directly: an admin approves or rejects each one. */
@Component({
  selector: 'bm-admin-proposals',
  imports: [
    AdminHeader,
    AdminStats,
    FormsModule,
    AdminFailure,
    Badge,
    BmCell,
    Button,
    DataTable,
    EmptyState,
    ErrorState,
    Paginator,
    Skeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './proposals-page.html',
  styleUrl: './proposals-page.css',
})
export class AdminProposalsPage implements OnInit {
  protected proposalStats(total: number, shown: number): AdminStat[] {
    return [
      { label: 'Proposals in this filter', value: total, tint: 'amber' },
      { label: 'Shown on this page', value: shown, tint: 'purple' },
    ];
  }

  protected readonly readable = readable;

  private readonly admin = inject(AdminApi);
  private readonly dialog = inject(Dialog);
  private readonly toast = inject(ToastService);

  protected readonly status = signal('PENDING');
  private readonly pageNumber = signal(1);
  protected readonly busy = signal(false);
  protected readonly failure = signal<AppError | null>(null);
  protected readonly columns: readonly TableColumn[] = [
    { key: 'module', header: 'Module', hideOnMobile: true },
    { key: 'target', header: 'Target' },
    { key: 'status', header: 'Status' },
    { key: 'proposedAtUtc', header: 'Proposed', hideOnMobile: true },
    { key: 'actions', header: '', align: 'end' },
  ];
  protected readonly view = createLoader(() =>
    this.admin.proposals({ page: this.pageNumber(), pageSize: PAGE_SIZE, status: this.status() }),
  );

  ngOnInit(): void {
    this.view.load();
  }

  protected tone(status: string): BadgeTone {
    return STATUS_TONE[status] ?? 'neutral';
  }

  protected setStatus(value: string): void {
    this.status.set(value);
    this.pageNumber.set(1);
    this.view.load();
  }

  protected setPage(page: number): void {
    this.pageNumber.set(page);
    this.view.load();
  }

  protected reload(): void {
    this.failure.set(null);
    this.view.load();
  }

  protected async review(row: AdminProposal): Promise<void> {
    const ref = this.dialog.open<ProposalReviewResult, { proposal: AdminProposal }>(
      ProposalReviewDialog,
      {
        data: { proposal: row },
        ariaLabelledBy: 'proposal-review-title',
        restoreFocus: true,
        backdropClass: 'bm-dialog-backdrop',
      },
    );
    const result = await firstValueFrom(ref.closed);
    if (!result || this.busy()) return;
    this.busy.set(true);
    this.failure.set(null);
    this.admin
      .reviewProposal(row.proposalId, result.approve, row.rowVersion, result.note)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.toast.success(
            result.approve ? 'Proposal approved and applied' : 'Proposal rejected',
          );
          this.view.load();
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(toAppError(e));
          // A stale proposal is recorded as Stale by the server, so the list has changed.
          if (toAppError(e).code === 'STALE_PROPOSAL') this.view.load();
        },
      });
  }
}
