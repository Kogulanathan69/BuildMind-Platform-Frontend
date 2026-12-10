import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  effect,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { catchError, firstValueFrom, forkJoin, of } from 'rxjs';
import { AppError } from '../../../core/api/app-error';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { reviewLabel } from '../../../shared/review-label';
import { ArchitectDirectoryEntry, ArchitectRequest, CustomerApi } from '../customer-api';
import { ArtifactJob, Review, V3Api, V3_REVIEW_POLICY } from '../plans/v3/v3-api';
import { AiAgentButton } from '../assistant/ai-agent-button';

@Component({
  selector: 'bm-review-page',
  imports: [AiAgentButton, DatePipe, RouterLink, ErrorState, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './review-page.html',
  styleUrl: './review-page.css',
})
export class ReviewPage {
  readonly id = input.required<string>();
  private readonly api = inject(CustomerApi);
  private readonly v3 = inject(V3Api);
  private readonly reload = signal(0);
  protected readonly architects = signal<readonly ArchitectDirectoryEntry[]>([]);
  protected readonly requests = signal<readonly ArchitectRequest[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);

  /** Drawing packages that can be shared; null when revision reviews are not available. */
  protected readonly packages = signal<readonly ArtifactJob[] | null>(null);
  protected readonly reviews = signal<readonly Review[] | null>(null);
  protected readonly architectId = signal('');
  protected readonly packageId = signal('');
  protected readonly note = signal('');
  protected readonly consent = signal(false);
  protected readonly sending = signal(false);
  protected readonly sendError = signal('');
  protected readonly selectedPackage = computed(
    () => this.packages()?.find((p) => p.id === this.packageId()) ?? this.packages()?.[0] ?? null,
  );
  protected readonly canSubmit = computed(
    () => !!this.architectId() && !!this.selectedPackage() && this.consent() && !this.sending(),
  );
  protected readonly policyVersion = V3_REVIEW_POLICY;
  protected readonly label = reviewLabel;

  constructor() {
    effect((onCleanup) => {
      const projectId = this.id();
      this.reload();
      const request = untracked(() => {
        this.loading.set(true);
        this.error.set(null);
        this.architectId.set('');
        this.packageId.set('');
        this.note.set('');
        this.consent.set(false);
        this.sendError.set('');
        return forkJoin({
          architects: this.api.listArchitects(),
          requests: this.api.listArchitectRequests(projectId),
          packages: this.v3.drawingPackages(projectId).pipe(catchError(() => of(null))),
          reviews: this.v3.projectReviews(projectId).pipe(catchError(() => of(null))),
        }).subscribe({
          next: (value) => {
            this.architects.set(value.architects);
            this.requests.set(value.requests);
            this.packages.set(
              value.packages?.filter((p) => p.state === 'SUCCEEDED' && p.planId) ?? null,
            );
            this.reviews.set(value.reviews);
            this.loading.set(false);
          },
          error: (error: AppError) => {
            this.error.set(error);
            this.loading.set(false);
          },
        });
      });
      onCleanup(() => request.unsubscribe());
    });
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    const projectId = this.id();
    const job = this.selectedPackage();
    if (!this.canSubmit() || !job?.planId) return;
    this.sending.set(true);
    this.sendError.set('');
    try {
      await firstValueFrom(
        this.v3.submitReview(projectId, job.planId, {
          revision: job.revision,
          artifactJobId: job.id,
          architectId: this.architectId(),
          explicitConsent: true,
          policyVersion: this.policyVersion,
          note: this.note().trim() || undefined,
        }),
      );
      const reviews = await firstValueFrom(this.v3.projectReviews(projectId));
      if (this.id() !== projectId) return;
      this.reviews.set(reviews);
      this.note.set('');
      this.consent.set(false);
    } catch (e) {
      if (this.id() === projectId)
        this.sendError.set((e as AppError).message ?? 'The request was not sent.');
    } finally {
      this.sending.set(false);
    }
  }

  protected load(): void {
    this.reload.update((value) => value + 1);
  }
}
