import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnDestroy,
  inject,
  input,
  signal,
  effect,
  untracked,
} from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AppError } from '../../../core/api/app-error';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { Button } from '../../../shared/ui/button/button';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { CustomerApi, SurveyExtraction, SurveyReviewDecision } from '../customer-api';

@Component({
  selector: 'bm-survey-evidence-page',
  imports: [FormsModule, RouterLink, Button, FormAlert, ErrorState, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './survey-evidence-page.html',
  styleUrl: './survey-evidence-page.css',
})
export class SurveyEvidencePage implements OnDestroy {
  readonly id = input.required<string>();
  readonly surveyId = input.required<string>();
  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly result = signal<SurveyExtraction | null>(null);
  protected readonly fileUrl = signal<string | null>(null);
  protected readonly safeFileUrl = signal<SafeResourceUrl | null>(null);
  protected readonly fileType = signal<string | null>(null);
  protected readonly fileError = signal<string | null>(null);
  protected readonly zoom = signal(100);
  protected readonly decisions = signal<SurveyReviewDecision[]>([]);
  protected readonly reviewNote = signal('');
  protected readonly reviewing = signal(false);
  protected readonly reviewDone = signal(false);
  protected readonly reviewError = signal<string | null>(null);
  private reviewVersion = 0;

  constructor() {
    // Load again when the route switches to another project on the same page.
    effect(() => {
      this.id();
      untracked(() => this.load());
    });
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .getSurveyExtraction(this.id(), this.surveyId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.result.set(result);
          this.decisions.set(
            result.extraction?.evidence.measurements.map((measurement, measurementIndex) => ({
              measurementIndex,
              action: measurement.value === null ? ('REJECT' as const) : ('CONFIRM' as const),
            })) ?? [],
          );
          this.loading.set(false);
        },
        error: (error: AppError) => {
          this.error.set(error);
          this.loading.set(false);
        },
      });
    this.loadFile();
  }

  private loadFile(): void {
    this.fileError.set(null);
    this.api
      .getSurveyFile(this.id(), this.surveyId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          if (!['application/pdf', 'image/png', 'image/jpeg'].includes(blob.type)) {
            this.fileError.set(
              'The stored document has an unsupported media type and cannot be previewed safely.',
            );
            return;
          }
          this.revokeFileUrl();
          const url = URL.createObjectURL(blob);
          this.fileType.set(blob.type);
          this.fileUrl.set(url);
          this.safeFileUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(url));
        },
        error: () =>
          this.fileError.set(
            'The original document is unavailable. Your extraction evidence remains unchanged.',
          ),
      });
  }

  protected zoomIn(): void {
    this.zoom.update((value) => Math.min(200, value + 25));
  }
  protected zoomOut(): void {
    this.zoom.update((value) => Math.max(50, value - 25));
  }
  protected decisionAt(index: number): SurveyReviewDecision {
    return this.decisions()[index] ?? { measurementIndex: index, action: 'CONFIRM' };
  }
  protected setAction(index: number, action: SurveyReviewDecision['action']): void {
    this.updateDecision(index, { measurementIndex: index, action });
  }
  protected setCorrectedValue(index: number, value: number): void {
    this.updateDecision(index, { ...this.decisionAt(index), correctedValue: Number(value) });
  }
  protected setCorrectedUnit(index: number, unit: 'm' | 'ft'): void {
    this.updateDecision(index, { ...this.decisionAt(index), correctedUnit: unit });
  }
  private updateDecision(index: number, decision: SurveyReviewDecision): void {
    this.decisions.update((items) => items.map((item, i) => (i === index ? decision : item)));
  }
  protected submitReview(data: SurveyExtraction): void {
    if (!data.extraction || this.reviewing()) return;
    this.reviewing.set(true);
    this.reviewError.set(null);
    this.reviewDone.set(false);
    this.api
      .submitSurveyReview(
        this.id(),
        this.surveyId(),
        data.extraction.extractionId,
        this.reviewVersion,
        this.decisions(),
        this.reviewNote().trim() || null,
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.reviewVersion = response.review.version;
          this.reviewing.set(false);
          this.reviewDone.set(true);
        },
        error: (error: AppError) => {
          this.reviewing.set(false);
          this.reviewError.set(error.message);
        },
      });
  }
  ngOnDestroy(): void {
    this.revokeFileUrl();
  }
  private revokeFileUrl(): void {
    const url = this.fileUrl();
    if (url) URL.revokeObjectURL(url);
    this.fileUrl.set(null);
    this.safeFileUrl.set(null);
  }
}
