import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { Button } from '../../shared/ui/button/button';
import { AppError } from '../../core/api/app-error';
import { ErrorState } from '../../shared/ui/states/error-state';
import { ArchitectApi, ArchitectRequest } from './architect-api';

@Component({
  selector: 'bm-architect-request',
  imports: [DatePipe, RouterLink, Button, ErrorState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './request-page.html',
  styleUrl: './request-page.css',
})
export class ArchitectRequestPage {
  readonly requestId = input.required<string>();
  private readonly api = inject(ArchitectApi);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly request = signal<ArchitectRequest | null>(null);
  protected readonly error = signal<AppError | null>(null);
  protected readonly note = signal('');
  protected readonly body = signal('');
  protected readonly kind = signal<'FEEDBACK' | 'REVISION_REQUEST'>('FEEDBACK');
  protected readonly busy = signal(false);
  protected readonly message = signal('');
  constructor() {
    queueMicrotask(() => this.load());
  }
  protected load() {
    this.error.set(null);
    this.api
      .request(this.requestId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => this.request.set(value),
        error: (error: AppError) => this.error.set(error),
      });
  }
  protected respond(decision: 'ACCEPTED' | 'DECLINED') {
    this.busy.set(true);
    this.api
      .respond(this.requestId(), decision, this.note().trim() || null)
      .pipe(
        finalize(() => this.busy.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((v) => {
        this.request.set(v);
        this.message.set('Response recorded.');
      });
  }
  protected sendFeedback() {
    this.busy.set(true);
    this.api
      .feedback(this.requestId(), this.kind(), this.body().trim())
      .pipe(
        finalize(() => this.busy.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.body.set('');
        this.message.set('Feedback sent to the customer.');
      });
  }
  protected complete() {
    this.busy.set(true);
    this.api
      .complete(this.requestId())
      .pipe(
        finalize(() => this.busy.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((v) => {
        this.request.set(v);
        this.message.set('Review completed; consent-bound access has ended.');
      });
  }
  protected download() {
    this.busy.set(true);
    this.api
      .report(this.requestId())
      .pipe(
        finalize(() => this.busy.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `buildmind-review-${this.requestId()}.pdf`;
        link.click();
        URL.revokeObjectURL(url);
      });
  }
}
