import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ToastService } from '../../core/feedback/toast.service';
import { createSubmitState } from '../../shared/forms/submit-state';
import { Badge } from '../../shared/ui/badge/badge';
import { Button } from '../../shared/ui/button/button';
import { BmCell, DataTable, TableColumn } from '../../shared/ui/data-table/data-table';
import { FormField } from '../../shared/ui/form-field/form-field';
import { BmInput } from '../../shared/ui/form-field/input.directive';
import { Paginator } from '../../shared/ui/paginator/paginator';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../shared/ui/states/empty-state';
import { ErrorState } from '../../shared/ui/states/error-state';
import { AdminApi } from './admin-api';
import { AdminFailure } from './admin-failure';
import { createLoader } from './loader';
import { TASK_LABELS, TASK_STATUSES, taskLabel, taskTone } from './task-status';
import { AdminHeader } from './ui/admin-header';
import { AdminStat, AdminStats } from './ui/admin-stats';

const PAGE_SIZE = 25;
const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/** Operational tasks: list with a status filter, and create a task for a staff member. */
@Component({
  selector: 'bm-admin-tasks',
  imports: [
    AdminHeader,
    AdminStats,
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    AdminFailure,
    Badge,
    BmCell,
    BmInput,
    Button,
    DataTable,
    EmptyState,
    ErrorState,
    FormField,
    Paginator,
    Skeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tasks-page.html',
  styleUrl: './tasks-page.css',
})
export class AdminTasksPage implements OnInit {
  protected taskStats(items: readonly { status: string }[], total: number): AdminStat[] {
    const n = (s: string) => items.filter((t) => t.status === s).length;
    return [
      { label: 'Tasks matching', value: total, tint: 'pink' },
      { label: 'Open (this page)', value: n('OPEN'), tint: 'blue' },
      { label: 'In progress (this page)', value: n('IN_PROGRESS'), tint: 'amber' },
      { label: 'Done (this page)', value: n('DONE'), tint: 'emerald' },
    ];
  }

  private readonly admin = inject(AdminApi);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly statuses = TASK_STATUSES;
  protected readonly labels = TASK_LABELS;
  protected readonly label = taskLabel;
  protected readonly tone = taskTone;
  protected readonly status = signal('');
  private readonly pageNumber = signal(1);
  protected readonly columns: readonly TableColumn[] = [
    { key: 'title', header: 'Task' },
    { key: 'module', header: 'Module', hideOnMobile: true },
    { key: 'status', header: 'Status' },
    { key: 'assignee', header: 'Assignee', hideOnMobile: true },
    { key: 'updatedAtUtc', header: 'Updated', hideOnMobile: true },
  ];

  protected readonly view = createLoader(() =>
    this.admin.tasks({ page: this.pageNumber(), pageSize: PAGE_SIZE, status: this.status() }),
  );
  // Authorised, metadata-only project references (the monitoring list); an id can still be pasted.
  private readonly projectLoader = createLoader(() =>
    this.admin.monitor('projects', { page: 1, pageSize: 100 }),
  );
  protected readonly projectOptions = computed(() =>
    (this.projectLoader.data()?.items ?? []).map((p) => ({
      id: p.projectId,
      label: `Project ${p.projectId.slice(0, 8)} · ${p.status.toLowerCase()}`,
    })),
  );
  private readonly staffLoader = createLoader(() => this.admin.staff({ page: 1, pageSize: 100 }));
  protected readonly staff = computed(() => this.staffLoader.data()?.items ?? []);

  protected readonly form = this.fb.group({
    assigneeId: ['', [Validators.required]],
    module: ['', [Validators.required]],
    title: ['', [Validators.required, Validators.maxLength(200)]],
    projectId: ['', [Validators.pattern(UUID)]],
    description: ['', [Validators.maxLength(2000)]],
  });
  private readonly assignee = signal('');
  protected readonly assigneeModules = computed(
    () => this.staff().find((s) => s.userId === this.assignee())?.modules ?? [],
  );
  protected readonly submit$ = createSubmitState();
  protected readonly createdTitle = signal<string | null>(null);

  constructor() {
    this.form.controls.assigneeId.valueChanges.subscribe((v) => this.assignee.set(v));
  }

  ngOnInit(): void {
    this.view.load();
    this.staffLoader.load();
    this.projectLoader.load();
  }

  protected assigneeName(userId: string): string {
    const s = this.staff().find((x) => x.userId === userId);
    return s ? s.fullName || s.email : userId.slice(0, 8);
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

  protected create(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.createdTitle.set(null);
    this.submit$.run(
      () =>
        this.admin.createTask({
          assigneeId: v.assigneeId,
          module: v.module,
          title: v.title.trim(),
          ...(v.description.trim() ? { description: v.description.trim() } : {}),
          ...(v.projectId.trim() ? { projectId: v.projectId.trim() } : {}),
        }),
      (task) => {
        this.createdTitle.set(task.title);
        this.toast.success('Task created');
        this.form.reset({ assigneeId: '', module: '', title: '', projectId: '', description: '' });
        this.pageNumber.set(1);
        this.view.load();
      },
    );
  }
}
