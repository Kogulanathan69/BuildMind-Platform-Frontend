import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom, take } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { AccessService } from '../../core/auth/access.service';
import { ToastService } from '../../core/feedback/toast.service';
import { toAppError } from '../../core/http/error-mapping';
import { Badge, BadgeTone } from '../../shared/ui/badge/badge';
import { Button } from '../../shared/ui/button/button';
import { BmCell, DataTable, TableColumn } from '../../shared/ui/data-table/data-table';
import { ConfirmService } from '../../shared/ui/dialog/confirm.service';
import { Paginator } from '../../shared/ui/paginator/paginator';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../shared/ui/states/empty-state';
import { ErrorState } from '../../shared/ui/states/error-state';
import { AdminFailure } from '../admin/admin-failure';
import { createLoader } from '../admin/loader';
import { ProposalDialogData, ProposalSubmitDialog } from './proposal-submit-dialog';
import { ProposalInput, StaffApi, StaffProposal } from './staff-api';

const PAGE_SIZE = 25;
const TONE: Record<string, BadgeTone> = {
  PENDING: 'info',
  APPLIED: 'success',
  REJECTED: 'danger',
  STALE: 'warning',
  WITHDRAWN: 'neutral',
};

/** The staff member's own proposals. Staff never save changes directly: an admin approves each one. */
@Component({
  selector: 'bm-staff-proposals',
  imports: [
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
  templateUrl: './staff-proposals-page.html',
  styleUrl: './staff-proposals-page.css',
})
export class StaffProposalsPage implements OnInit {
  private readonly api = inject(StaffApi);
  private readonly access = inject(AccessService);
  private readonly dialog = inject(Dialog);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);

  protected readonly columns: readonly TableColumn[] = [
    { key: 'target', header: 'Proposal' },
    { key: 'status', header: 'Status' },
    { key: 'proposedAtUtc', header: 'Proposed', hideOnMobile: true },
    { key: 'actions', header: '', align: 'end' },
  ];
  protected readonly status = signal('');
  private readonly pageNumber = signal(1);
  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);
  protected readonly failure = signal<AppError | null>(null);
  protected readonly view = createLoader(() =>
    this.api.proposals({ page: this.pageNumber(), pageSize: PAGE_SIZE, status: this.status() }),
  );

  ngOnInit(): void {
    this.view.load();
  }

  protected tone(status: string): BadgeTone {
    return TONE[status] ?? 'neutral';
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

  protected async propose(): Promise<void> {
    const ref = this.dialog.open<ProposalInput, ProposalDialogData>(ProposalSubmitDialog, {
      data: { modules: this.access.modules() },
      ariaLabelledBy: 'proposal-submit-title',
      restoreFocus: true,
      backdropClass: 'bm-dialog-backdrop',
    });
    const input = await firstValueFrom(ref.closed);
    if (!input || this.busy()) return;
    this.busy.set(true);
    this.failure.set(null);
    this.submitted.set(false);
    this.api
      .submitProposal(input)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.submitted.set(true);
          this.toast.success('Proposal submitted for admin approval');
          this.status.set('');
          this.pageNumber.set(1);
          this.view.load();
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(toAppError(e));
        },
      });
  }

  protected async withdraw(row: StaffProposal): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'Withdraw this proposal?',
      message: `The proposal for ${row.targetKey} will no longer be reviewed. You can submit a new one later.`,
      confirmLabel: 'Withdraw proposal',
      tone: 'danger',
    });
    if (!ok || this.busy()) return;
    this.busy.set(true);
    this.failure.set(null);
    this.submitted.set(false);
    this.api
      .withdrawProposal(row.proposalId, row.rowVersion)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.toast.success('Proposal withdrawn');
          this.view.load();
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(toAppError(e));
        },
      });
  }
}
