import { SiteContextView } from './site-context-view';
import { levelFloor } from '../../../shared/plan/planning-frame';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
  effect,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AppError } from '../../../core/api/app-error';
import { areaBreakdown, formatArea } from '../../../shared/plan/architectural-drawing';
import { boundsHeight, boundsWidth, roomBounds } from '../../../shared/plan/plan-geometry';
import { Button } from '../../../shared/ui/button/button';
import { Icon } from '../../../shared/ui/icon/icon';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { CustomerApi, EditCandidate, PlanRevision, ProjectPlan } from '../customer-api';
import { V3Studio } from './v3/v3-studio';
import { PlanAssistantBridge, PlanAssistantHost } from '../assistant/plan-assistant-bridge';
import { AssistantStore } from '../assistant/assistant-store';
import { StudioHeroHeader } from '../studio/studio-hero-header';
import { PlanExports } from './plan-exports';
import { Building3d } from './building-3d';
import { PlanCanvas, PlanSelection } from './plan-canvas';
import { PlanCommandPanel } from './plan-command-panel';
import { PlanEditApi } from './plan-edit-api';
import { EditFailure, editFailure } from './plan-edit-messages';
import { NeighborPolicy, PlanIntent, buildEditRequest, describeIntent } from './plan-intents';

/** The three steps every edit goes through. Nothing is applied before the last one is chosen. */
type EditStep = 'idle' | 'previewing' | 'review';

import { OutdatedNotice, PlanCurrency, planCurrency } from './plan-currency';

@Component({
  selector: 'bm-plan-page',
  imports: [
    SiteContextView,
    OutdatedNotice,
    PlanExports,
    V3Studio,
    StudioHeroHeader,
    Building3d,
    FormsModule,
    RouterLink,
    Button,
    Icon,
    FormAlert,
    ErrorState,
    Skeleton,
    PlanCanvas,
    PlanCommandPanel,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './plan-page.html',
  styleUrl: './plan-page.css',
})
export class PlanPage {
  readonly id = input.required<string>();
  readonly planId = input.required<string>();
  protected readonly Math = Math;
  private readonly api = inject(CustomerApi);
  private readonly edits = inject(PlanEditApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  protected readonly plan = signal<ProjectPlan | null>(null);
  protected readonly candidate = signal<EditCandidate | null>(null);
  /** Who made the preview on screen: a manual edit (reviewed in the side card) or the Design Assistant (reviewed in its chat). */
  protected readonly candidateSource = signal<'manual' | 'assistant' | null>(null);
  protected readonly revisions = signal<readonly PlanRevision[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly zoom = signal(100);
  protected readonly drawingView = signal<'floor' | 'site' | 'combined'>('floor');
  protected readonly drawingViews = [
    { id: 'floor', label: 'Floor Plan' },
    { id: 'site', label: 'Site Context' },
    { id: 'combined', label: 'Site Context + Floor Plan' },
  ] as const;
  protected readonly selection = signal<PlanSelection | null>(null);
  protected readonly neighborPolicy = signal<NeighborPolicy>('reject');
  protected readonly step = signal<EditStep>('idle');
  protected readonly summary = signal('');
  protected readonly status = signal('');
  protected readonly failure = signal<EditFailure | null>(null);
  protected readonly applying = signal(false);
  protected readonly rejecting = signal(false);
  protected readonly confirming = signal(false);
  protected readonly creatingReport = signal(false);
  protected readonly confirmationId = signal<string | null>(null);
  protected readonly warningsAcknowledged = signal(false);
  protected readonly editWarningsAcknowledged = signal(false);

  /** Which floor of a multi-storey plan is shown and edited (ground floor first). */
  protected readonly level = signal(0);
  protected readonly currency = signal<PlanCurrency | null>(null);
  protected readonly outdated = computed(() => this.currency()?.current === false);
  protected readonly floors = computed(() => this.plan()?.geometry.floors ?? []);
  protected readonly floor = computed(() =>
    levelFloor(this.floors().find((f) => f.level === this.level()) ?? this.floors()[0]),
  );
  protected floorName(level: number): string {
    return level === 0 ? 'Ground floor' : level === 1 ? 'First floor' : `Floor ${level + 1}`;
  }
  protected setLevel(level: number): void {
    if (this.step() !== 'idle') return;
    this.level.set(level);
    this.selection.set(null);
  }
  protected previewFloor(geometry: ProjectPlan['geometry']) {
    return geometry.floors.find((f) => f.level === this.level()) ?? geometry.floors[0];
  }
  protected readonly formatArea = formatArea;
  protected readonly floorSummary = computed(() => {
    const f = this.floor();
    return f ? areaBreakdown(f) : null;
  });
  protected readonly selectedRoomStats = computed(() => {
    const s = this.selection();
    const f = this.floor();
    if (!s || s.kind !== 'room' || !f) return null;
    const room = f.rooms.find((r) => r.id === s.id);
    if (!room) return null;
    const b = roomBounds(room);
    const w = boundsWidth(b);
    const h = boundsHeight(b);
    return { name: room.name, widthM: w, depthM: h, areaM2: w * h };
  });
  protected readonly selectedLabel = computed(() => {
    const s = this.selection();
    const floor = this.floor();
    if (!s || !floor) return '';
    if (s.kind === 'room') return floor.rooms.find((r) => r.id === s.id)?.name ?? '';
    if (s.kind === 'wall') return 'Wall';
    const o = floor.openings.find((x) => x.id === s.id);
    return o ? (o.type === 'window' ? 'Window' : 'Door') : '';
  });

  private readonly assistant = inject(AssistantStore, { optional: true });

  constructor() {
    this.connectAssistant();
    // Load again when the route switches to another project on the same page.
    effect(() => {
      this.id();
      untracked(() => this.load());
    });
  }

  /** Hands this plan to the floating BuildMind AI panel for as long as the page is open. */
  private connectAssistant(): void {
    const bridge = inject(PlanAssistantBridge);
    const host: PlanAssistantHost = {
      projectId: this.id,
      plan: this.plan,
      selection: this.selection,
      candidate: (candidate) => this.onAssistantCandidate(candidate),
      level: (level) => this.level.set(level),
      applied: () => this.onAssistantApplied(),
    };
    bridge.host.set(host);
    this.destroyRef.onDestroy(() => {
      if (bridge.host() === host) bridge.host.set(null);
    });
  }

  /** Opens the BuildMind AI panel, which is already connected to this plan. */
  protected openAssistant(event: Event): void {
    if (!this.assistant?.open()) this.assistant?.toggle(event.currentTarget as HTMLElement);
  }

  protected load(silent = false): void {
    if (!silent) this.loading.set(true);
    this.error.set(null);
    this.api
      .getPlan(this.id(), this.planId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (plan) => {
          this.plan.set(plan);
          this.confirmationId.set(plan.confirmation?.confirmationId ?? null);
          this.warningsAcknowledged.set(false);
          this.editWarningsAcknowledged.set(false);
          this.dropStaleSelection(plan);
          this.loading.set(false);
          this.checkCurrency();
          this.api
            .listPlanVersions(this.id(), this.planId())
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({ next: (revisions) => this.revisions.set(revisions) });
        },
        error: (error: AppError) => {
          this.error.set(error);
          this.loading.set(false);
        },
      });
  }

  /** Asked on every load: roles or rules can change without a new plan revision. */
  protected checkCurrency(): void {
    planCurrency(this.api, this.id(), this.planId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((answer) => this.currency.set(answer));
  }

  /** Reload after "This changed since you opened it": throws away any preview made on the old plan. */
  protected reload(): void {
    this.candidate.set(null);
    this.candidateSource.set(null);
    this.failure.set(null);
    this.step.set('idle');
    this.load();
  }

  private dropStaleSelection(plan: ProjectPlan): void {
    const s = this.selection();
    const f = plan.geometry.floors.find((x) => x.level === this.level()) ?? plan.geometry.floors[0];
    if (!s || !f) return;
    const list = s.kind === 'room' ? f.rooms : s.kind === 'wall' ? f.walls : f.openings;
    if (!list.some((x) => x.id === s.id)) this.selection.set(null);
  }

  protected select(selection: PlanSelection | null): void {
    if (this.step() === 'idle') this.selection.set(selection);
  }

  /**
   * Step 1: ask the planner to preview the change as a candidate. The plan on screen is not touched.
   * The request is checked against the edit contract before it is sent.
   */
  protected submit(plan: ProjectPlan, intent: PlanIntent, retried = false): void {
    const floor =
      plan.geometry.floors.find((x) => x.level === this.level()) ?? plan.geometry.floors[0];
    if (!floor || (!retried && this.step() !== 'idle')) return;
    this.step.set('previewing');
    this.failure.set(null);
    this.editWarningsAcknowledged.set(false);
    this.summary.set(describeIntent(intent, floor));
    this.status.set(`Previewing: ${this.summary()}`);
    this.edits
      .createCandidate(this.id(), buildEditRequest(plan, floor.id, intent))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (candidate) => {
          this.candidate.set(candidate);
          this.candidateSource.set('manual');
          this.step.set('review');
          this.status.set(
            candidate.validation.hasBlockingIssues
              ? 'Preview ready. It has blocking problems and cannot be applied.'
              : 'Preview ready. Review it, then apply or reject.',
          );
        },
        error: (error: AppError) => {
          // On connected architectural plans, moving/resizing a room with `reject` returns 422
          // INVALID_DEPENDENCY_RESPONSE when a shared wall touches a neighbour. Retry once with
          // server-validated `adjustAdjacent` so shared walls move cleanly without weakening checks.
          if (
            !retried &&
            error.code === 'INVALID_DEPENDENCY_RESPONSE' &&
            (intent.type === 'moveRoom' || intent.type === 'resizeRoom') &&
            intent.neighborPolicy === 'reject'
          ) {
            this.submit(plan, { ...intent, neighborPolicy: 'adjustAdjacent' }, true);
            return;
          }
          this.step.set('idle');
          this.failure.set(editFailure(error));
          this.status.set('The change could not be previewed.');
        },
      });
  }

  /** Step 3a: the person explicitly applies the previewed change. */
  protected apply(plan: ProjectPlan, candidate: EditCandidate): void {
    this.applying.set(true);
    this.failure.set(null);
    this.api
      .applyEditCandidate(
        this.id(),
        plan.planId,
        candidate.candidateId,
        this.editWarningsAcknowledged(),
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.candidate.set(null);
          this.candidateSource.set(null);
          this.step.set('idle');
          this.editWarningsAcknowledged.set(false);
          this.applying.set(false);
          this.status.set('Change applied. A new revision was saved.');
          this.load();
        },
        error: (error: AppError) => {
          this.failure.set(editFailure(error, 'The change could not be applied'));
          this.applying.set(false);
        },
      });
  }

  /** Step 3b: the person explicitly rejects it. Nothing was saved. */
  protected reject(plan: ProjectPlan, candidate: EditCandidate): void {
    this.rejecting.set(true);
    this.failure.set(null);
    this.api
      .rejectEditCandidate(this.id(), plan.planId, candidate.candidateId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.candidate.set(null);
          this.candidateSource.set(null);
          this.step.set('idle');
          this.editWarningsAcknowledged.set(false);
          this.rejecting.set(false);
          this.status.set('Change rejected. The plan is unchanged.');
        },
        error: (error: AppError) => {
          this.failure.set(editFailure(error, 'The change could not be rejected'));
          this.rejecting.set(false);
        },
      });
  }

  /**
   * The Design Assistant made (or discarded) a planner-validated preview. It is shown beside the saved plan, and the
   * canvas is locked so a manual edit cannot compete with it until the customer applies or rejects it.
   */
  protected onAssistantCandidate(candidate: EditCandidate | null): void {
    this.candidate.set(candidate);
    this.candidateSource.set(candidate ? 'assistant' : null);
    this.step.set(candidate ? 'review' : 'idle');
    this.failure.set(null);
    this.status.set(
      candidate
        ? 'Preview ready from the Design Assistant. Review it, then apply or reject it.'
        : 'The preview was closed. The plan is unchanged.',
    );
  }

  /** The assistant's change was saved as a new revision: load it. */
  protected onAssistantApplied(): void {
    this.candidate.set(null);
    this.candidateSource.set(null);
    this.step.set('idle');
    this.load(true); // silent: keep the conversation mounted
  }

  protected hasEditWarnings(validation: {
    regulatoryEvidenceStatus: string;
    requirementsMatch: boolean;
  }): boolean {
    return (
      validation.regulatoryEvidenceStatus.toUpperCase() !== 'VERIFIED' ||
      !validation.requirementsMatch
    );
  }

  protected hasConfirmationWarnings(plan: ProjectPlan): boolean {
    return (
      plan.validation.regulatoryEvidenceStatus.toUpperCase() !== 'VERIFIED' ||
      !plan.validation.requirementsMatch
    );
  }

  protected confirm(plan: ProjectPlan): void {
    this.confirming.set(true);
    this.failure.set(null);
    this.api
      .confirmPlan(this.id(), plan, this.warningsAcknowledged())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (confirmation) => {
          this.confirmationId.set(confirmation.confirmationId);
          this.confirming.set(false);
        },
        error: (error: AppError) => {
          this.failure.set(editFailure(error, 'The plan could not be confirmed'));
          this.confirming.set(false);
        },
      });
  }

  protected createReport(plan: ProjectPlan): void {
    const confirmationId = this.confirmationId();
    if (!confirmationId) return;
    this.creatingReport.set(true);
    this.failure.set(null);
    this.api
      .createReport(this.id(), plan, confirmationId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => void this.router.navigate(['/app/projects', this.id(), 'reports']),
        error: (error: AppError) => {
          this.failure.set(editFailure(error, 'The report could not be created'));
          this.creatingReport.set(false);
        },
      });
  }

  protected revert(plan: ProjectPlan, revision: PlanRevision): void {
    this.api
      .revertPlan(this.id(), plan.planId, plan.revisionId, revision.revisionId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.load(),
        error: (error: AppError) =>
          this.failure.set(editFailure(error, 'The revision could not be restored')),
      });
  }
}
