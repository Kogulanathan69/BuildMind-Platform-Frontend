import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  signal,
  computed,
  effect,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { FileDrop, formatBytes } from '../../../shared/ui/file-drop/file-drop';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { CustomerApi, SurveySummary } from '../customer-api';

import { SurveyDocumentPreview } from './survey-document-preview';
import { SURVEY_ACCEPT, SURVEY_FORMATS_TEXT, SURVEY_MAX_BYTES } from './survey-formats';
import { AiAgentButton } from '../assistant/ai-agent-button';
@Component({
  selector: 'bm-survey-page',
  imports: [
    AiAgentButton,
    DatePipe,
    RouterLink,
    Button,
    FileDrop,
    FormAlert,
    ErrorState,
    Skeleton,
    SurveyDocumentPreview,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './survey-page.html',
  styleUrl: './survey-page.css',
})
export class SurveyPage {
  protected readonly accept = SURVEY_ACCEPT;
  protected readonly maxBytes = SURVEY_MAX_BYTES;
  protected readonly formats = SURVEY_FORMATS_TEXT;
  readonly id = input.required<string>();
  private readonly api = inject(CustomerApi);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly surveys = signal<readonly SurveySummary[]>([]);
  protected readonly selectedFile = signal<File | null>(null);
  protected readonly loading = signal(true);
  protected readonly previewId = signal<string | null>(null);
  protected readonly uploading = signal(false);
  protected readonly uploadDone = signal(false);
  /** The survey just uploaded: followed until the server has read it, then its results open on their own. */
  protected readonly following = signal<string | null>(null);
  protected readonly loadError = signal<AppError | null>(null);
  protected readonly uploadError = signal<AppError | null>(null);
  protected readonly formatBytes = formatBytes;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private polls = 0;

  /** Whether the server is still working on a survey. The status is the server's own word, never a made-up percentage. */
  protected working(status: string | null | undefined): boolean {
    return /submitted|queued|pending|processing|uploaded|received/i.test(status ?? '');
  }

  protected done(status: string | null | undefined): boolean {
    return /complete|ready|success/i.test(status ?? '') && !this.failed(status);
  }

  /** The status of the survey being followed, from the server's own list. */
  protected readonly followed = computed(() => {
    const id = this.following();
    return id ? (this.surveys().find((s) => s.surveyId === id) ?? null) : null;
  });

  protected failed(status: string | null | undefined): boolean {
    return /fail|reject/i.test(status ?? '');
  }

  constructor() {
    this.destroyRef.onDestroy(() => this.stopPolling());
    // Load again when the route switches to another project on the same page.
    effect(() => {
      this.id();
      untracked(() => {
        this.previewId.set(null);
        this.load();
      });
    });
  }

  protected load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api
      .listSurveys(this.id())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (surveys) => {
          this.surveys.set(surveys);
          this.loading.set(false);
          this.schedulePoll(surveys);
        },
        error: (error: AppError) => {
          this.loadError.set(error);
          this.loading.set(false);
        },
      });
  }

  /** Looks again while a survey is still being processed, for a few minutes at most. */
  private schedulePoll(surveys: readonly SurveySummary[]): void {
    this.stopPolling();
    this.openFinished(surveys);
    if (!surveys.some((s) => this.working(s.status)) || this.polls >= 60) return;
    this.pollTimer = setTimeout(() => {
      this.polls++;
      this.api
        .listSurveys(this.id())
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (latest) => {
            this.surveys.set(latest);
            this.schedulePoll(latest);
          },
          error: () => undefined,
        });
    }, 5000);
  }

  /** A survey the customer just uploaded opens its extracted results as soon as the server has finished reading it. */
  private openFinished(surveys: readonly SurveySummary[]): void {
    const id = this.following();
    const survey = id ? surveys.find((s) => s.surveyId === id) : null;
    if (!id || !survey || !this.done(survey.status)) return;
    this.following.set(null);
    void this.router.navigate(['/app/projects', this.id(), 'survey', id]);
  }

  private stopPolling(): void {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = null;
  }

  protected selectFile(files: File[]): void {
    this.selectedFile.set(files[0] ?? null);
    this.uploadError.set(null);
    this.uploadDone.set(false);
  }

  protected upload(): void {
    const file = this.selectedFile();
    if (!file || this.uploading()) return;
    this.uploading.set(true);
    this.uploadError.set(null);
    this.uploadDone.set(false);
    this.polls = 0;
    this.api
      .uploadSurvey(this.id(), file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (uploaded) => {
          this.uploading.set(false);
          this.uploadDone.set(true);
          this.following.set(uploaded.surveyId);
          this.selectedFile.set(null);
          this.load();
        },
        error: (error: AppError) => {
          this.uploading.set(false);
          this.uploadError.set(error);
        },
      });
  }
}
