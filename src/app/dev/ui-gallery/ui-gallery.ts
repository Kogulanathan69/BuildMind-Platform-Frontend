import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { timer } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { USER_MESSAGES } from '../../core/api/user-messages';
import { SessionEventsService } from '../../core/auth/session-events.service';
import { LoadingService } from '../../core/feedback/loading.service';
import { ToastService } from '../../core/feedback/toast.service';
import { applyServerErrors } from '../../shared/forms/form-errors';
import { createSubmitState } from '../../shared/forms/submit-state';
import {
  fieldsMatch,
  notBlank,
  passwordPolicy,
  sriLankaPhone,
} from '../../shared/forms/validators';
import { AreaPipe, LengthPipe } from '../../shared/pipes/units.pipes';
import { Badge } from '../../shared/ui/badge/badge';
import { StatusChip, UiStatus } from '../../shared/ui/badge/status-chip';
import { Breadcrumb } from '../../shared/ui/breadcrumb/breadcrumb';
import { Button } from '../../shared/ui/button/button';
import { Card } from '../../shared/ui/card/card';
import { BmCell, DataTable, SortState, TableColumn } from '../../shared/ui/data-table/data-table';
import { ConfirmService } from '../../shared/ui/dialog/confirm.service';
import { Drawer } from '../../shared/ui/drawer/drawer';
import { FileDrop, RejectedFile } from '../../shared/ui/file-drop/file-drop';
import { FieldError } from '../../shared/ui/form-field/field-error';
import { FormField } from '../../shared/ui/form-field/form-field';
import { BmInput } from '../../shared/ui/form-field/input.directive';
import { Icon } from '../../shared/ui/icon/icon';
import { ICON_PATHS, IconName } from '../../shared/ui/icon/icon-paths';
import { Paginator } from '../../shared/ui/paginator/paginator';
import { PasswordInput } from '../../shared/ui/password-input/password-input';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { ConfigMissing } from '../../shared/ui/states/config-missing';
import { EmptyState } from '../../shared/ui/states/empty-state';
import { ErrorState } from '../../shared/ui/states/error-state';
import { StepItem, Stepper } from '../../shared/ui/stepper/stepper';
import { TabItem, Tabs } from '../../shared/ui/tabs/tabs';

interface SampleRow {
  readonly id: string;
  readonly name: string;
  readonly status: UiStatus;
  readonly updated: string;
}

/**
 * DEV ONLY — component gallery for visual review against the reference screens.
 * Not shipped in production. All rows and texts are component-review placeholders, not data.
 */
@Component({
  selector: 'bm-ui-gallery',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Badge,
    StatusChip,
    Breadcrumb,
    Button,
    Card,
    DataTable,
    BmCell,
    Drawer,
    FileDrop,
    FieldError,
    FormField,
    BmInput,
    Icon,
    Paginator,
    PasswordInput,
    Skeleton,
    ConfigMissing,
    EmptyState,
    ErrorState,
    Stepper,
    Tabs,
    LengthPipe,
    AreaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-gallery.html',
  styleUrl: './ui-gallery.css',
})
export class UiGallery {
  protected readonly toasts = inject(ToastService);
  protected readonly session = inject(SessionEventsService);
  private readonly loading = inject(LoadingService);
  private readonly confirmService = inject(ConfirmService);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly swatches = [
    { name: 'bg', cls: 'bg-bg' },
    { name: 'bg-deep', cls: 'bg-bg-deep' },
    { name: 'surface', cls: 'bg-surface' },
    { name: 'surface-raised', cls: 'bg-surface-raised' },
    { name: 'border', cls: 'bg-border' },
    { name: 'border-strong', cls: 'bg-border-strong' },
    { name: 'accent', cls: 'bg-accent' },
    { name: 'accent-hover', cls: 'bg-accent-hover' },
    { name: 'text', cls: 'bg-text' },
    { name: 'muted', cls: 'bg-muted' },
    { name: 'success', cls: 'bg-success' },
    { name: 'warning', cls: 'bg-warning' },
    { name: 'danger', cls: 'bg-danger' },
    { name: 'info', cls: 'bg-info' },
    { name: 'paper', cls: 'bg-paper' },
    { name: 'ink', cls: 'bg-ink' },
  ];
  protected readonly statuses: UiStatus[] = [
    'draft',
    'in-progress',
    'completed',
    'queued',
    'running',
    'failed',
    'blocked',
    'confirmed',
  ];
  protected readonly steps: StepItem[] = [
    { id: '1', label: 'Ground floor', state: 'complete', link: '/dev/ui' },
    { id: '2', label: 'Additional spaces', state: 'complete' },
    { id: '3', label: 'Relationships & summary', state: 'current' },
    { id: '4', label: 'Generate plans', state: 'upcoming' },
  ];
  protected readonly tabs: TabItem[] = [
    { id: 'critical', label: 'Critical', count: 0 },
    { id: 'warnings', label: 'Warnings', count: 2 },
    { id: 'info', label: 'Info' },
    { id: 'unknown', label: 'Unverified' },
  ];
  protected readonly tab = signal('critical');

  protected readonly columns: TableColumn[] = [
    { key: 'id', header: 'ID', hideOnMobile: true },
    { key: 'name', header: 'Name', sortable: true },
    { key: 'status', header: 'Status' },
    { key: 'updated', header: 'Updated', sortable: true, align: 'end' },
  ];
  protected readonly rows: SampleRow[] = [
    { id: 'row-1', name: 'Placeholder row A', status: 'draft', updated: '—' },
    { id: 'row-2', name: 'Placeholder row B', status: 'in-progress', updated: '—' },
    { id: 'row-3', name: 'Placeholder row C', status: 'completed', updated: '—' },
  ];
  protected readonly sort = signal<SortState | null>(null);
  protected readonly page = signal(1);

  protected readonly networkError = new AppError({
    kind: 'network',
    message: USER_MESSAGES.network,
    correlationId: 'demo-ref-001',
  });
  protected readonly forbiddenError = new AppError({
    kind: 'forbidden',
    message: USER_MESSAGES.forbidden,
  });
  protected readonly conflictError = new AppError({
    kind: 'conflict',
    message: USER_MESSAGES.conflict,
  });

  protected readonly form = this.fb.group(
    {
      name: ['', [Validators.required, notBlank, Validators.maxLength(80)]],
      email: ['', [Validators.required, Validators.email]],
      phone: ['', [sriLankaPhone]],
      district: ['', [Validators.required]],
      password: ['', [Validators.required, passwordPolicy()]],
      confirm: ['', [Validators.required]],
    },
    { validators: [fieldsMatch('password', 'confirm')] },
  );
  protected readonly submitState = createSubmitState();
  protected readonly submitCount = signal(0);
  protected readonly acceptedNames = signal<string[]>([]);
  protected readonly drawerOpen = signal(false);
  protected readonly icons = Object.keys(ICON_PATHS) as IconName[];

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.toasts.warning('Please check the form', 'Some fields need your attention.');
      return;
    }
    // Local timer only: demonstrates double-submit protection without any network call.
    this.submitState.run(
      () => timer(1500),
      () => this.submitCount.update((n) => n + 1),
    );
  }

  protected simulateServerErrors(): void {
    const unmatched = applyServerErrors(
      this.form,
      new AppError({
        kind: 'validation',
        message: 'x',
        fieldErrors: { email: ['This email is already registered.'] },
      }),
    );
    if (unmatched.length) this.toasts.error(unmatched.join(' '));
  }

  protected onAccepted(files: File[]): void {
    this.acceptedNames.set(files.map((f) => f.name));
  }

  protected onRejected(files: RejectedFile[]): void {
    this.toasts.warning('Some files were not accepted', `${files.length} file(s) rejected.`);
  }

  protected showLoading(): void {
    this.loading.track(timer(2000)).subscribe();
  }

  protected async confirmDelete(): Promise<void> {
    const ok = await this.confirmService.confirm({
      title: 'Delete this draft?',
      message: 'The draft and its uploaded files will be removed. This cannot be undone.',
      confirmLabel: 'Delete draft',
      tone: 'danger',
    });
    this.toasts.info(ok ? 'Confirmed' : 'Cancelled');
  }

  protected async confirmReason(): Promise<void> {
    const reason = await this.confirmService.confirmWithReason({
      title: 'Suspend this account?',
      message: 'The user will be signed out and cannot sign in until reactivated.',
      confirmLabel: 'Suspend',
      tone: 'danger',
      reason: { label: 'Reason for suspension', minLength: 10 },
    });
    this.toasts.info(reason ? `Confirmed with reason: ${reason}` : 'Cancelled');
  }

  protected simulateOffline(): void {
    window.dispatchEvent(new Event('offline'));
    setTimeout(() => window.dispatchEvent(new Event('online')), 3000);
  }
}
