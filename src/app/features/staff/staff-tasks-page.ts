import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Badge } from '../../shared/ui/badge/badge';
import { BmCell, DataTable, TableColumn } from '../../shared/ui/data-table/data-table';
import { Paginator } from '../../shared/ui/paginator/paginator';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../shared/ui/states/empty-state';
import { ErrorState } from '../../shared/ui/states/error-state';
import { createLoader } from '../admin/loader';
import { TASK_LABELS, TASK_STATUSES, taskLabel, taskTone } from '../admin/task-status';
import { StaffApi } from './staff-api';

const PAGE_SIZE = 25;

/** Tasks assigned to the signed-in staff member. */
@Component({
  selector: 'bm-staff-tasks',
  imports: [
    FormsModule,
    RouterLink,
    Badge,
    BmCell,
    DataTable,
    EmptyState,
    ErrorState,
    Paginator,
    Skeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './staff-tasks-page.html',
  styleUrl: './staff-tasks-page.css',
})
export class StaffTasksPage implements OnInit {
  private readonly api = inject(StaffApi);

  protected readonly statuses = TASK_STATUSES;
  protected readonly labels = TASK_LABELS;
  protected readonly label = taskLabel;
  protected readonly tone = taskTone;
  protected readonly columns: readonly TableColumn[] = [
    { key: 'title', header: 'Task' },
    { key: 'module', header: 'Module', hideOnMobile: true },
    { key: 'status', header: 'Status' },
    { key: 'updatedAtUtc', header: 'Updated', hideOnMobile: true },
  ];
  protected readonly status = signal('');
  private readonly pageNumber = signal(1);
  protected readonly view = createLoader(() =>
    this.api.tasks({ page: this.pageNumber(), pageSize: PAGE_SIZE, status: this.status() }),
  );

  ngOnInit(): void {
    this.view.load();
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
}
