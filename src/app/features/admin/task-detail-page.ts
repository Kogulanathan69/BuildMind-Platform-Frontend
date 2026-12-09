import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { take } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { ToastService } from '../../core/feedback/toast.service';
import { toAppError } from '../../core/http/error-mapping';
import { Badge } from '../../shared/ui/badge/badge';
import { Button } from '../../shared/ui/button/button';
import { ConfirmService } from '../../shared/ui/dialog/confirm.service';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { ErrorState } from '../../shared/ui/states/error-state';
import { AdminApi } from './admin-api';
import { formatWhen, readable } from './admin-format';
import { AdminHeader } from './ui/admin-header';
import { AdminFailure } from './admin-failure';
import { createLoader } from './loader';
import { TaskStatus, nextStatuses, taskLabel, taskTone } from './task-status';

/** Moving a task to these statuses needs a written note (escalation) or is an admin decision (cancel). */
const NEEDS_NOTE: readonly TaskStatus[] = ['ESCALATED', 'CANCELLED'];

/** One task: details, notes and status changes. Every change sends the version the admin saw. */
@Component({
  selector: 'bm-admin-task-detail',
  imports: [RouterLink, AdminFailure, AdminHeader, Badge, Button, ErrorState, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './task-detail-page.html',
  styleUrl: './task-detail-page.css',
})
export class AdminTaskDetailPage implements OnInit {
  /** Route parameter `:taskId`. */
  readonly taskId = input.required<string>();
  private readonly admin = inject(AdminApi);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);

  protected readonly label = taskLabel;
  protected readonly when = formatWhen;
  protected readonly readable = readable;
  protected readonly tone = taskTone;
  protected readonly next = nextStatuses;
  protected readonly busy = signal(false);
  protected readonly failure = signal<AppError | null>(null);
  protected readonly view = createLoader(() => this.admin.task(this.taskId()));

  ngOnInit(): void {
    this.view.load();
  }

  protected reload(): void {
    this.failure.set(null);
    this.view.load();
  }

  protected async move(taskId: string, version: number, status: TaskStatus): Promise<void> {
    let note: string | undefined;
    if (NEEDS_NOTE.includes(status)) {
      const reason = await this.confirm.confirmWithReason({
        title: status === 'CANCELLED' ? 'Cancel this task?' : 'Escalate this task?',
        message:
          status === 'CANCELLED'
            ? 'A cancelled task cannot be reopened.'
            : 'Explain why this task needs attention. The note is kept with the task.',
        confirmLabel: status === 'CANCELLED' ? 'Cancel task' : 'Escalate',
        tone: status === 'CANCELLED' ? 'danger' : 'default',
        reason: { label: status === 'CANCELLED' ? 'Reason' : 'Why is it escalated?', minLength: 5 },
      });
      if (reason === null) return;
      note = reason;
    } else if (status === 'DONE') {
      const ok = await this.confirm.confirm({
        title: 'Mark this task done?',
        message: 'A finished task cannot be reopened.',
        confirmLabel: 'Mark done',
      });
      if (!ok) return;
    }
    if (this.busy()) return;
    this.busy.set(true);
    this.failure.set(null);
    this.admin
      .moveTask(taskId, status, version, note)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.toast.success(`Task is now ${taskLabel(status).toLowerCase()}`);
          this.view.load();
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(toAppError(e));
        },
      });
  }
}
