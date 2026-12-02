import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  signal,
  effect,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { FileDrop } from '../../../shared/ui/file-drop/file-drop';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { CustomerApi, SurveySummary } from '../customer-api';

import { SURVEY_ACCEPT, SURVEY_FORMATS_TEXT, SURVEY_MAX_BYTES } from './survey-formats';
@Component({
  selector: 'bm-survey-page',
  imports: [DatePipe, RouterLink, Button, FileDrop, FormAlert, ErrorState, Skeleton],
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
  private readonly destroyRef = inject(DestroyRef);
  protected readonly surveys = signal<readonly SurveySummary[]>([]);
  protected readonly selectedFile = signal<File | null>(null);
  protected readonly loading = signal(true);
  protected readonly uploading = signal(false);
  protected readonly uploadDone = signal(false);
  protected readonly loadError = signal<AppError | null>(null);
  protected readonly uploadError = signal<AppError | null>(null);

  constructor() {
    // Load again when the route switches to another project on the same page.
    effect(() => {
      this.id();
      untracked(() => this.load());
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
        },
        error: (error: AppError) => {
          this.loadError.set(error);
          this.loading.set(false);
        },
      });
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
    this.api
      .uploadSurvey(this.id(), file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.uploading.set(false);
          this.uploadDone.set(true);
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
