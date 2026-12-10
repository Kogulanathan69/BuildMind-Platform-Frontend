import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, firstValueFrom, take } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { ToastService } from '../../core/feedback/toast.service';
import { toAppError } from '../../core/http/error-mapping';
import { createSubmitState } from '../../shared/forms/submit-state';
import { Badge, BadgeTone } from '../../shared/ui/badge/badge';
import { Button } from '../../shared/ui/button/button';
import { BmCell, DataTable, TableColumn } from '../../shared/ui/data-table/data-table';
import { FormField } from '../../shared/ui/form-field/form-field';
import { BmInput } from '../../shared/ui/form-field/input.directive';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../shared/ui/states/empty-state';
import { ErrorState } from '../../shared/ui/states/error-state';
import { AdminApi, AdminArchitect } from './admin-api';
import { AdminFailure } from './admin-failure';
import {
  ArchitectListingDialog,
  ArchitectVerificationDialog,
  ListingResult,
  VerificationResult,
} from './architect-dialogs';
import { createLoader } from './loader';
import { AdminHeader } from './ui/admin-header';
import { AdminStat, AdminStats } from './ui/admin-stats';

const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const TONE: Record<string, BadgeTone> = {
  VERIFIED: 'success',
  REJECTED: 'danger',
  UNVERIFIED: 'neutral',
};

/** Architect directory: create entries, record verification and control the public listing. */
@Component({
  selector: 'bm-admin-architects',
  imports: [
    AdminHeader,
    AdminStats,
    ReactiveFormsModule,
    AdminFailure,
    Badge,
    BmCell,
    BmInput,
    Button,
    DataTable,
    EmptyState,
    ErrorState,
    FormField,
    Skeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './architects-page.html',
  styleUrl: './architects-page.css',
})
export class AdminArchitectsPage implements OnInit {
  // Active accounts the admin may pick from. Choosing one does not grant any role: the directory
  // entry only points at the account, and the server still decides what it may do.
  private readonly accountLoader = createLoader(() =>
    this.admin.accounts({ page: 1, pageSize: 100, status: 'ACTIVE' }),
  );
  protected readonly accountOptions = computed(() => this.accountLoader.data()?.items ?? []);

  protected architectStats(
    list: readonly { verificationStatus: string; isListed: boolean; acceptingRequests: boolean }[],
  ): AdminStat[] {
    return [
      { label: 'Architects', value: list.length, tint: 'purple' },
      {
        label: 'Verified by an admin',
        value: list.filter((a) => a.verificationStatus === 'VERIFIED').length,
        tint: 'emerald',
      },
      { label: 'Listed to customers', value: list.filter((a) => a.isListed).length, tint: 'blue' },
      {
        label: 'Accepting requests',
        value: list.filter((a) => a.acceptingRequests).length,
        tint: 'copper',
      },
    ];
  }

  private readonly admin = inject(AdminApi);
  private readonly dialog = inject(Dialog);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly columns: readonly TableColumn[] = [
    { key: 'displayName', header: 'Architect' },
    { key: 'verificationStatus', header: 'Verification' },
    { key: 'isListed', header: 'Directory', hideOnMobile: true },
    { key: 'actions', header: '', align: 'end' },
  ];
  protected readonly view = createLoader(() => this.admin.architects());
  protected readonly busy = signal(false);
  protected readonly failure = signal<AppError | null>(null);

  protected readonly form = this.fb.group({
    userId: ['', [Validators.required, Validators.pattern(UUID)]],
    displayName: ['', [Validators.required, Validators.maxLength(100)]],
    registrationNumber: ['', [Validators.maxLength(64)]],
  });
  protected readonly submit$ = createSubmitState();
  protected readonly createdName = signal<string | null>(null);

  ngOnInit(): void {
    this.view.load();
    this.accountLoader.load();
  }

  protected tone(status: string): BadgeTone {
    return TONE[status] ?? 'neutral';
  }

  protected reload(): void {
    this.failure.set(null);
    this.view.load();
  }

  protected create(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.createdName.set(null);
    this.submit$.run(
      () =>
        this.admin.createArchitect({
          userId: v.userId.trim(),
          displayName: v.displayName.trim(),
          ...(v.registrationNumber.trim()
            ? { registrationNumber: v.registrationNumber.trim() }
            : {}),
        }),
      (created) => {
        this.createdName.set(created.displayName);
        this.form.reset({ userId: '', displayName: '', registrationNumber: '' });
        this.view.load();
      },
    );
  }

  protected async verification(row: AdminArchitect): Promise<void> {
    const ref = this.dialog.open<VerificationResult, { architect: AdminArchitect }>(
      ArchitectVerificationDialog,
      {
        data: { architect: row },
        ariaLabelledBy: 'architect-verification-title',
        restoreFocus: true,
        backdropClass: 'bm-dialog-backdrop',
      },
    );
    const result = await firstValueFrom(ref.closed);
    if (!result) return;
    this.run(
      this.admin.setArchitectVerification(
        row.recipientId,
        result.status,
        result.reference,
        row.rowVersion,
      ),
      `Verification saved for ${row.displayName}`,
    );
  }

  protected async listing(row: AdminArchitect): Promise<void> {
    const ref = this.dialog.open<ListingResult, { architect: AdminArchitect }>(
      ArchitectListingDialog,
      {
        data: { architect: row },
        ariaLabelledBy: 'architect-listing-title',
        restoreFocus: true,
        backdropClass: 'bm-dialog-backdrop',
      },
    );
    const result = await firstValueFrom(ref.closed);
    if (!result) return;
    this.run(
      this.admin.setArchitectListing(
        row.recipientId,
        result.isListed,
        result.acceptingRequests,
        row.rowVersion,
      ),
      `Listing saved for ${row.displayName}`,
    );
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
