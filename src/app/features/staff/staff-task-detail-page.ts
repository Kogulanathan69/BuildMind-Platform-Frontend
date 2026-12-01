import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { take } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { ToastService } from '../../core/feedback/toast.service';
import { toAppError } from '../../core/http/error-mapping';
import { createSubmitState } from '../../shared/forms/submit-state';
import { Badge } from '../../shared/ui/badge/badge';
import { Button } from '../../shared/ui/button/button';
import { ConfirmService } from '../../shared/ui/dialog/confirm.service';
import { FormField } from '../../shared/ui/form-field/form-field';
import { BmInput } from '../../shared/ui/form-field/input.directive';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { ErrorState } from '../../shared/ui/states/error-state';
import { AdminFailure } from '../admin/admin-failure';
import { createLoader } from '../admin/loader';
import { TaskStatus, nextStatuses, taskLabel, taskTone } from '../admin/task-status';
import { ProjectReview, StaffApi } from './staff-api';

const ACTIVE = ['OPEN', 'IN_PROGRESS', 'ESCALATED'];

/** One assigned task: notes, status changes (staff cannot cancel) and a read-only project review. */
@Component({
  selector: 'bm-staff-task-detail',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    AdminFailure,
    Badge,
    BmInput,
    Button,
    ErrorState,
    FormField,
    Skeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './staff-task-detail-page.html',
  styleUrl: './staff-task-detail-page.css',
})
export class StaffTaskDetailPage implements OnInit {
  /** Route parameter `:taskId`. */
  readonly taskId = input.required<string>();
  private readonly api = inject(StaffApi);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly label = taskLabel;
  protected readonly tone = taskTone;
  /** Staff cannot cancel a task: that is an admin decision. */
  protected readonly next = (status: string): readonly TaskStatus[] =>
    nextStatuses(status).filter((s) => s !== 'CANCELLED');
  protected readonly active = (status: string): boolean => ACTIVE.includes(status);

  protected readonly busy = signal(false);
  protected readonly failure = signal<AppError | null>(null);
  protected readonly project = signal<ProjectReview | null>(null);
  protected readonly view = createLoader(() => this.api.task(this.taskId()));

  protected readonly noteForm = this.fb.group({
    body: ['', [Validators.required, Validators.maxLength(2000)]],
  });
  protected readonly noteSubmit$ = createSubmitState();
  protected readonly reviewForm = this.fb.group({
    purpose: ['', [Validators.required, Validators.maxLength(500)]],
  });
  protected readonly reviewSubmit$ = createSubmitState();

  ngOnInit(): void {
    this.view.load();
  }

  protected reload(): void {
    this.failure.set(null);
    this.view.load();
  }

  protected async move(taskId: string, version: number, status: TaskStatus): Promise<void> {
    let note: string | undefined;
    if (status === 'ESCALATED') {
      const reason = await this.confirm.confirmWithReason({
        title: 'Escalate this task?',
        message: 'Explain why this task needs attention. The note is kept with the task.',
        confirmLabel: 'Escalate',
        reason: { label: 'Why is it escalated?', minLength: 5 },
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
    this.api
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

  protected addNote(): void {
    this.noteForm.markAllAsTouched();
    if (this.noteForm.invalid) return;
    this.noteSubmit$.run(
      () => this.api.addNote(this.taskId(), this.noteForm.getRawValue().body.trim()),
      () => {
        this.noteForm.reset({ body: '' });
        this.toast.success('Note added');
        this.view.load();
      },
    );
  }

  protected review(taskId: string): void {
    this.reviewForm.markAllAsTouched();
    if (this.reviewForm.invalid) return;
    this.reviewSubmit$.run(
      () => this.api.reviewProject(taskId, this.reviewForm.getRawValue().purpose.trim()),
      (project) => this.project.set(project),
    );
  }
}
