import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  signal,
  effect,
  untracked,
  computed,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AppError } from '../../../core/api/app-error';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { Button } from '../../../shared/ui/button/button';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import {
  CustomerApi,
  SurveyExtraction,
  SurveyFieldDecision,
  SurveyFieldReview,
  SurveyLocationCheck,
  SurveyReviewDecision,
} from '../customer-api';
import { PageRegion, SurveyDocumentPreview } from './survey-document-preview';
import { SurveyFieldsPanel } from './survey-fields-panel';
import { SurveyLocationPanel, EXPLANATION_MAX, EXPLANATION_MIN } from './survey-location-panel';
import { SurveyDrawingPanel } from './survey-drawing-panel';
import { groupFacts, readingCounts, surveyFacts, surveyState } from './survey-facts';
import { AiAgentButton } from '../assistant/ai-agent-button';

export type SurveyTab = 'overview' | 'measurements' | 'location' | 'roads' | 'evidence';
export const SURVEY_TABS: readonly { id: SurveyTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'measurements', label: 'Measurements' },
  { id: 'location', label: 'Location' },
  { id: 'roads', label: 'Roads & Access' },
  { id: 'evidence', label: 'Evidence' },
];
const OVERVIEW_ROWS: readonly { label: string; keys: readonly string[] }[] = [
  { label: 'Lot', keys: ['lot_number'] },
  { label: 'Survey plan', keys: ['survey_plan_number'] },
  {
    label: 'Reported area',
    keys: ['area_m2', 'area_ft2', 'area_perches', 'area_acres', 'area_hectares'],
  },
  { label: 'Assessment no.', keys: ['assessment_number'] },
  { label: 'Road', keys: ['street', 'road', 'road_name'] },
  { label: 'Village / town', keys: ['village', 'town'] },
  { label: 'District', keys: ['district'] },
  { label: 'Local authority', keys: ['local_authority'] },
  { label: 'Stated scale', keys: ['scale'] },
];

@Component({
  selector: 'bm-survey-evidence-page',
  imports: [
    AiAgentButton,
    FormsModule,
    RouterLink,
    Button,
    FormAlert,
    ErrorState,
    Skeleton,
    SurveyDocumentPreview,
    SurveyFieldsPanel,
    SurveyLocationPanel,
    SurveyDrawingPanel,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './survey-evidence-page.html',
  styleUrl: './survey-evidence-page.css',
})
export class SurveyEvidencePage {
  readonly id = input.required<string>();
  readonly surveyId = input.required<string>();
  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private polls = 0;
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly result = signal<SurveyExtraction | null>(null);
  protected readonly decisions = signal<SurveyReviewDecision[]>([]);
  protected readonly reviewNote = signal('');
  protected readonly reviewing = signal(false);
  protected readonly reviewDone = signal(false);
  protected readonly reviewError = signal<string | null>(null);
  protected readonly reviewVersion = signal<number | null>(null);
  // Survey intelligence: what the document says, how it compares with the saved location, what the customer decided.
  protected readonly fieldReview = signal<SurveyFieldReview | null>(null);
  protected readonly fieldReviewVersion = signal<number | null>(null);
  protected readonly locationCheck = signal<SurveyLocationCheck | null>(null);
  protected readonly locationLoading = signal(false);
  protected readonly locationError = signal<string | null>(null);
  protected readonly explanation = signal('');
  protected readonly highlight = signal<PageRegion | null>(null);
  protected readonly page = signal(1);
  protected readonly savingFields = signal(false);
  protected readonly fieldError = signal<string | null>(null);
  protected readonly fieldNotice = signal<string | null>(null);
  private readonly fieldsPanel = viewChild(SurveyFieldsPanel);

  // Tabbed layout. Every panel stays in the page so nothing typed is lost when the customer switches tab.
  protected readonly tabs = SURVEY_TABS;
  protected readonly tab = signal<SurveyTab>('overview');
  // Reprocess: a new survey is created from the stored original; this one and its decisions are never touched.
  protected readonly reprocessing = signal(false);
  protected readonly reprocessError = signal<string | null>(null);
  protected readonly reprocessNotice = signal<string | null>(null);

  /** The few facts a customer recognises their plan by, from what was read (not from anything assumed). */
  protected readonly overview = computed(() => {
    const all = this.facts();
    const pick = (keys: readonly string[]) => {
      for (const key of keys) {
        const fact = all.find((f) => f.key === key && f.value !== null && !f.rejected);
        if (fact) return fact;
      }
      return null;
    };
    return OVERVIEW_ROWS.map((row) => {
      const fact = pick(row.keys);
      return {
        label: row.label,
        value: fact
          ? `${fact.value}${fact.unit && fact.provenance !== 'Corrected' ? ' ' + fact.unit : ''}`
          : null,
        state: fact ? (fact.confirmed ? 'Confirmed by you' : fact.reading) : 'Not found',
      };
    });
  });
  /** What needs a decision. Conflicts stay visible on the overview; the rest are counted. */
  protected readonly attention = computed(() => {
    const all = this.facts();
    const conflicts = all.filter((f) => f.reading === 'Conflicting' && !f.confirmed && !f.rejected);
    const review = all.filter((f) => f.reading === 'Needs review' && !f.confirmed && !f.rejected);
    return { conflicts, review };
  });
  protected readonly roadFacts = computed(() =>
    this.facts().filter(
      (f) => f.key === 'street' || f.key.startsWith('road') || f.key === 'access_lane',
    ),
  );
  protected readonly locationFacts = computed(
    () => this.groups().find((g) => g.id === 'location')?.facts ?? [],
  );
  protected readonly canDraw = computed(() => !!this.result()?.extraction);
  /** Whether a closed outline was read from the drawing. If not, the boundary step asks for the sides itself. */
  protected readonly outlineRead = computed(() => {
    const points = this.evidence()?.drawing?.outline?.points;
    return !!points && points.length >= 3;
  });

  protected readonly evidence = computed(() => this.result()?.extraction?.evidence ?? null);
  protected readonly facts = computed(() => {
    const evidence = this.evidence();
    const review = this.fieldReview();
    const current = this.result()?.extraction?.extractionId;
    return evidence?.fields
      ? surveyFacts(
          evidence.fields,
          evidence.not_detected ?? [],
          review && review.extractionId === current ? review : null,
        )
      : [];
  });
  protected readonly groups = computed(() => groupFacts(this.facts()));
  protected readonly counts = computed(() => readingCounts(this.facts()));
  protected readonly pageCount = computed(() => Math.max(1, this.evidence()?.pages?.length ?? 1));
  protected readonly state = computed(() => {
    const data = this.result();
    if (!data) return null;
    const reviewed = !!this.fieldReview() || (this.reviewVersion() ?? 0) > 0;
    return surveyState(data.processingStatus, data.extraction, reviewed);
  });
  protected readonly needsExplanation = computed(() => {
    const check = this.locationCheck();
    return !!check?.comparison.requiresAcknowledgement && !check.acknowledgement;
  });
  protected readonly explanationReady = computed(() => {
    const length = this.explanation().trim().length;
    return length >= EXPLANATION_MIN && length <= EXPLANATION_MAX;
  });

  constructor() {
    // Load again when the route switches to another project on the same page.
    effect(() => {
      this.id();
      this.surveyId();
      untracked(() => {
        this.polls = 0;
        this.tab.set('overview');
        this.reprocessError.set(null);
        this.load();
      });
    });
    this.destroyRef.onDestroy(() => {
      if (this.pollTimer) clearTimeout(this.pollTimer);
    });
  }

  /** A survey that is still being read is checked again until it finishes. */
  private schedulePoll(status: string): void {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    if (
      !['queued', 'processing', 'uploaded', 'submitted', 'pending'].includes(status.toLowerCase())
    )
      return;
    if (this.polls++ >= 60) return;
    this.pollTimer = setTimeout(() => this.refreshQuietly(), 3000);
  }

  private refreshQuietly(): void {
    const projectId = this.id();
    const surveyId = this.surveyId();
    this.api
      .getSurveyExtraction(projectId, surveyId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          if (this.id() !== projectId || this.surveyId() !== surveyId) return;
          if (
            result.extraction ||
            !['queued', 'processing'].includes(result.processingStatus.toLowerCase())
          )
            this.load();
          else this.schedulePoll(result.processingStatus);
        },
        error: () => this.schedulePoll('processing'),
      });
  }

  protected reprocess(): void {
    if (this.reprocessing()) return;
    this.reprocessing.set(true);
    this.reprocessError.set(null);
    this.reprocessNotice.set(null);
    const projectId = this.id();
    this.api
      .reprocessSurvey(projectId, this.surveyId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (started) => {
          this.reprocessing.set(false);
          void this.router.navigate(['/app/projects', projectId, 'survey', started.surveyId]);
        },
        error: (error: AppError) => {
          this.reprocessing.set(false);
          this.reprocessError.set(error.message);
        },
      });
  }

  protected labelOf = (fact: { label: string }): string => fact.label;

  protected selectTab(tab: SurveyTab): void {
    this.tab.set(tab);
  }

  protected onTabKey(event: KeyboardEvent, index: number): void {
    const last = SURVEY_TABS.length - 1;
    const next =
      event.key === 'ArrowRight'
        ? (index + 1) % (last + 1)
        : event.key === 'ArrowLeft'
          ? (index - 1 + last + 1) % (last + 1)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    const target = SURVEY_TABS[next];
    if (!target) return;
    this.tab.set(target.id);
    queueMicrotask(() => document.getElementById('tab-' + target.id)?.focus());
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.reviewVersion.set(null);
    this.reviewError.set(null);
    this.reviewDone.set(false);
    this.reviewNote.set('');
    this.fieldReview.set(null);
    this.fieldReviewVersion.set(null);
    this.locationCheck.set(null);
    this.locationError.set(null);
    this.fieldError.set(null);
    this.fieldNotice.set(null);
    this.explanation.set('');
    this.highlight.set(null);
    this.page.set(1);
    const projectId = this.id();
    const surveyId = this.surveyId();
    const isCurrent = () => this.id() === projectId && this.surveyId() === surveyId;
    this.api
      .getSurveyExtraction(this.id(), this.surveyId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          if (!isCurrent()) return;
          this.result.set(result);
          if (result.extraction) {
            this.loadFieldReviews(projectId, surveyId, result.extraction.extractionId, isCurrent);
            this.loadLocation(projectId, surveyId, isCurrent);
          }
          if (result.extraction?.evidence.measurements.length) {
            this.api
              .listSurveyReviews(projectId, surveyId)
              .pipe(takeUntilDestroyed(this.destroyRef))
              .subscribe({
                next: ({ reviews }) => {
                  if (isCurrent())
                    this.reviewVersion.set(Math.max(0, ...reviews.map((r) => r.version)));
                },
                error: () => {
                  if (isCurrent())
                    this.reviewError.set(
                      'Review history could not be loaded. Reopen the survey to try again.',
                    );
                },
              });
          }
          this.decisions.set(
            result.extraction?.evidence.measurements.map((measurement, measurementIndex) => ({
              measurementIndex,
              action: measurement.value === null ? ('REJECT' as const) : ('CONFIRM' as const),
            })) ?? [],
          );
          this.loading.set(false);
          this.schedulePoll(result.processingStatus);
        },
        error: (error: AppError) => {
          this.error.set(error);
          this.loading.set(false);
        },
      });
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
    const version = this.reviewVersion();
    if (!data.extraction || this.reviewing() || version === null) return;
    this.reviewing.set(true);
    this.reviewError.set(null);
    this.reviewDone.set(false);
    this.api
      .submitSurveyReview(
        this.id(),
        this.surveyId(),
        data.extraction.extractionId,
        version,
        this.decisions(),
        this.reviewNote().trim() || null,
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.reviewVersion.set(response.review.version);
          this.reviewing.set(false);
          this.reviewDone.set(true);
        },
        error: (error: AppError) => {
          this.reviewing.set(false);
          this.reviewError.set(error.message);
        },
      });
  }

  private loadFieldReviews(
    projectId: string,
    surveyId: string,
    extractionId: string,
    isCurrent: () => boolean,
  ): void {
    this.api
      .listSurveyFieldReviews(projectId, surveyId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ reviews }) => {
          if (!isCurrent()) return;
          const latest = [...reviews].sort((a, b) => b.version - a.version)[0] ?? null;
          this.fieldReviewVersion.set(latest?.version ?? 0);
          this.fieldReview.set(latest && latest.extractionId === extractionId ? latest : null);
        },
        error: () => {
          if (isCurrent())
            this.fieldError.set(
              'Your earlier decisions could not be loaded. Reopen the survey to try again.',
            );
        },
      });
  }

  private loadLocation(projectId: string, surveyId: string, isCurrent: () => boolean): void {
    this.locationLoading.set(true);
    this.api
      .getSurveyLocationCheck(projectId, surveyId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (check) => {
          if (!isCurrent()) return;
          this.locationCheck.set(check);
          this.locationLoading.set(false);
        },
        error: () => {
          if (!isCurrent()) return;
          this.locationError.set(
            'The location could not be compared with the survey right now. Nothing has been verified.',
          );
          this.locationLoading.set(false);
        },
      });
  }

  protected showRegion(target: PageRegion): void {
    this.page.set(target.page);
    this.highlight.set(target);
  }

  /** Records the customer's decisions, with their explanation when the location disagrees with the survey. */
  protected saveFields(decisions: SurveyFieldDecision[]): void {
    const data = this.result();
    const version = this.fieldReviewVersion();
    if (!data?.extraction || this.savingFields() || version === null || decisions.length === 0)
      return;
    const accepting = decisions.some((d) => d.action !== 'REJECT');
    const check = this.locationCheck();
    if (accepting && this.needsExplanation() && !this.explanationReady()) {
      this.fieldError.set(
        'The saved location does not agree with the survey. Explain the difference in the location section before accepting survey values.',
      );
      return;
    }
    this.savingFields.set(true);
    this.fieldError.set(null);
    this.fieldNotice.set(null);
    const acknowledgement =
      check && this.needsExplanation() && this.explanationReady()
        ? { outcome: check.comparison.outcome, explanation: this.explanation().trim() }
        : null;
    const projectId = this.id();
    const surveyId = this.surveyId();
    this.api
      .reviewSurveyFields(projectId, surveyId, {
        extractionId: data.extraction.extractionId,
        expectedVersion: version,
        decisions,
        locationAcknowledgement: acknowledgement,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ review, notice }) => {
          if (projectId !== this.id() || surveyId !== this.surveyId()) return;
          this.fieldReview.set(review);
          this.fieldReviewVersion.set(review.version);
          this.fieldNotice.set(notice);
          this.savingFields.set(false);
          this.fieldsPanel()?.reset();
          if (acknowledgement) this.loadLocation(projectId, surveyId, () => true);
        },
        error: (error: AppError) => {
          this.savingFields.set(false);
          this.fieldError.set(error.message);
          // Another visit may have recorded a decision first: reload so the next attempt starts from it.
          if (error.status === 409 && data.extraction)
            this.loadFieldReviews(projectId, surveyId, data.extraction.extractionId, () => true);
        },
      });
  }
}
