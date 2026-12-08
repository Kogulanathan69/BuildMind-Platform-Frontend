import {
  ChangeDetectionStrategy,
  Component,
  afterNextRender,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { catchError, firstValueFrom, of } from 'rxjs';
import { areaBreakdown } from '../../../../shared/plan/architectural-drawing';
import { CustomerApi, ProjectPlan } from '../../customer-api';
import { EnvelopeViewer } from '../../envelope/envelope-viewer';
import { Building3d } from '../building-3d';
import { PlanCanvas } from '../plan-canvas';
import { EnvelopeView, V3Api } from '../v3/v3-api';
import {
  NarrationLanguage,
  PresentationKind,
  PresentationLength,
  ProjectFacts,
  productSections,
  projectSections,
} from './viva-narration';
import { VoiceSession } from './voice-session';

/**
 * Full-screen presentation of the product or of the open project, with narration, the matching visual and examiner
 * questions. It only reads: it never edits, confirms or saves anything.
 */
@Component({
  selector: 'bm-viva-presentation',
  imports: [FormsModule, PlanCanvas, Building3d, EnvelopeViewer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [VoiceSession],
  template: `
    <dialog
      #frame
      class="bm-viva text-text"
      aria-label="Viva presentation"
      data-testid="viva"
      (cancel)="close()"
    >
      <header class="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 text-xs">
        <h2 class="mr-2 text-sm font-semibold text-accent">BuildMind presentation</h2>
        <select
          aria-label="Presentation type"
          class="bm-viva-field"
          data-testid="viva-kind"
          [value]="kind()"
          (change)="choose('kind', $any($event.target).value)"
        >
          <option value="project">This project</option>
          <option value="product">Product overview</option>
        </select>
        <select
          aria-label="Length"
          class="bm-viva-field"
          data-testid="viva-length"
          [value]="length()"
          (change)="choose('length', $any($event.target).value)"
        >
          <option value="quick">About 1 minute</option>
          <option value="standard" selected>About 3 minutes</option>
          <option value="detailed">About 5 minutes</option>
        </select>
        <select
          aria-label="Narration language"
          class="bm-viva-field"
          data-testid="viva-language"
          [value]="language()"
          (change)="choose('language', $any($event.target).value)"
        >
          <option value="en">English</option>
          <option value="ta">தமிழ்</option>
        </select>
        <label class="flex items-center gap-1">
          <input type="checkbox" [checked]="voiceOn()" (change)="toggleVoice()" /> Voice
        </label>
        <button type="button" class="bm-viva-btn" [disabled]="preparing()" (click)="prepare()">
          {{ preparing() ? 'Preparing…' : 'Prepare voice' }}
        </button>
        @if (preparedNote()) {
          <span class="text-muted" role="status">{{ preparedNote() }}</span>
        }
        <span class="ml-auto flex gap-2">
          <button type="button" class="bm-viva-btn" (click)="fullscreen()">Fullscreen</button>
          <button type="button" class="bm-viva-btn" data-testid="viva-close" (click)="close()">
            Close
          </button>
        </span>
      </header>

      <div
        class="grid min-h-0 flex-1 gap-3 overflow-auto p-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(18rem,1fr)] lg:overflow-hidden"
      >
        <div class="min-h-72 overflow-auto rounded-xl border border-border bg-surface p-3">
          @switch (current()?.visual) {
            @case ('plan') {
              <bm-plan-canvas [floor]="plan().geometry.floors[0]" [compact]="true" />
            }
            @case ('rooms') {
              <ul class="grid gap-1.5 text-sm sm:grid-cols-2">
                @for (r of facts()?.rooms ?? []; track r.name) {
                  <li class="flex justify-between rounded-lg border border-border px-3 py-1.5">
                    <span>{{ r.name }}</span>
                    <span class="text-muted tabular-nums">{{ r.netM2.toFixed(1) }} m² net</span>
                  </li>
                }
              </ul>
            }
            @case ('model') {
              <bm-building-3d [floors]="plan().geometry.floors" />
            }
            @case ('land') {
              @if (envelope(); as view) {
                <bm-envelope-viewer [view]="view" [compact]="true" />
              } @else {
                <p class="text-sm text-muted">
                  No buildable envelope view is available for this project.
                </p>
              }
            }
            @default {
              <div class="flex h-full flex-col items-center justify-center gap-3 text-center">
                <p class="text-3xl font-semibold text-accent">BuildMind</p>
                <p class="text-sm text-muted">From survey plan to checked house concept</p>
              </div>
            }
          }
        </div>

        <div class="flex min-h-0 flex-col gap-2">
          <section
            class="min-h-0 flex-1 overflow-auto rounded-xl border border-border bg-surface p-4"
          >
            @if (current(); as s) {
              <p class="text-xs text-muted">
                Section {{ index() + 1 }} of {{ sections().length }}
                @if (kind() === 'project') {
                  · revision {{ plan().versionNumber }}
                }
              </p>
              <h3 class="mt-1 text-lg font-semibold">{{ s.title }}</h3>
              <p class="mt-2 text-sm leading-relaxed" data-testid="viva-text">{{ s.text }}</p>
            } @else {
              <p class="text-sm text-muted">Loading the project facts…</p>
            }
            @if (voice.playback() === 'playing') {
              <p class="mt-3 text-xs text-accent" role="status">
                ▮▮▮
                {{
                  voice.source() === 'browser' ? 'Browser voice (fallback)' : 'AI-generated voice'
                }}
              </p>
            }
            @if (voice.notice()) {
              <p class="mt-2 text-xs text-muted" role="status">{{ voice.notice() }}</p>
            }
          </section>

          <div class="flex flex-wrap gap-2 text-xs">
            <button type="button" class="bm-viva-btn" data-testid="viva-prev" (click)="move(-1)">
              Previous
            </button>
            @if (!running()) {
              <button
                type="button"
                class="bm-viva-btn bm-viva-primary"
                data-testid="viva-start"
                (click)="start()"
              >
                Start
              </button>
            } @else if (voice.playback() === 'paused') {
              <button type="button" class="bm-viva-btn bm-viva-primary" (click)="voice.resume()">
                Resume
              </button>
            } @else {
              <button type="button" class="bm-viva-btn" (click)="voice.pause()">Pause</button>
            }
            <button type="button" class="bm-viva-btn" (click)="stop()">Stop</button>
            <button type="button" class="bm-viva-btn" (click)="play()">Replay</button>
            <button type="button" class="bm-viva-btn" data-testid="viva-next" (click)="move(1)">
              Next
            </button>
          </div>

          <section class="rounded-xl border border-border bg-surface p-3 text-xs">
            <h3 class="font-semibold">Examiner questions</h3>
            @if (answer()) {
              <p class="mt-1 max-h-32 overflow-auto leading-relaxed" data-testid="viva-answer">
                {{ answer() }}
              </p>
            }
            <form class="mt-2 flex gap-2" (ngSubmit)="ask()">
              <input
                class="bm-viva-field min-w-0 flex-1"
                name="question"
                aria-label="Ask a question"
                maxlength="500"
                data-testid="viva-question"
                [ngModel]="question()"
                (ngModelChange)="question.set($event)"
              />
              <button
                type="button"
                class="bm-viva-btn"
                [attr.aria-pressed]="voice.recording()"
                (click)="mic()"
              >
                {{ voice.recording() ? 'Finish' : 'Speak' }}
              </button>
              <button type="submit" class="bm-viva-btn" [disabled]="asking() || !question().trim()">
                {{ asking() ? '…' : 'Ask' }}
              </button>
            </form>
          </section>
        </div>
      </div>
    </dialog>
  `,
  styles: `
    /* A modal dialog sits in the browser's top layer, above the app header. */
    .bm-viva {
      position: fixed;
      inset: 0;
      display: flex;
      flex-direction: column;
      width: 100%;
      max-width: 100%;
      height: 100%;
      max-height: 100%;
      margin: 0;
      padding: 0;
      border: 0;
      overflow: hidden;
      background: var(--color-bg-deep);
    }
    .bm-viva-btn,
    .bm-viva-field {
      border: 1px solid var(--color-border);
      border-radius: 0.5rem;
      padding: 0.3rem 0.65rem;
      background: var(--color-surface);
      color: var(--color-text);
    }
    .bm-viva-btn:hover:not(:disabled) {
      border-color: var(--color-accent);
    }
    .bm-viva-primary {
      background: var(--color-accent);
      color: var(--color-on-accent);
    }
  `,
})
export class VivaPresentation {
  readonly projectId = input.required<string>();
  readonly plan = input.required<ProjectPlan>();
  readonly closed = output<void>();

  private readonly api = inject(CustomerApi);
  private readonly v3 = inject(V3Api);
  protected readonly voice = inject(VoiceSession);
  private readonly frame = viewChild<ElementRef<HTMLElement>>('frame');

  protected readonly kind = signal<PresentationKind>('project');
  protected readonly length = signal<PresentationLength>('standard');
  protected readonly language = signal<NarrationLanguage>('en');
  protected readonly voiceOn = signal(true);
  protected readonly index = signal(0);
  protected readonly running = signal(false);
  protected readonly preparing = signal(false);
  protected readonly preparedFor = signal<{ revision: number; note: string } | null>(null);
  protected readonly question = signal('');
  protected readonly answer = signal('');
  protected readonly asking = signal(false);
  protected readonly envelope = signal<EnvelopeView | null>(null);
  private readonly project = signal<{ name: string } | null>(null);
  private readonly land = signal<{
    areaM2: number;
    estimated: boolean;
    surveyLinked: boolean;
  } | null>(null);

  protected readonly facts = computed<ProjectFacts | null>(() => {
    const project = this.project();
    if (!project) return null;
    const plan = this.plan();
    const floors = plan.geometry.floors.map(areaBreakdown);
    const envelope = this.envelope()?.envelope;
    const validation = (plan as { validation?: Record<string, unknown> }).validation;
    return {
      name: project.name,
      revision: plan.versionNumber,
      floors: plan.geometry.floors.length,
      rooms: floors.flatMap((f) =>
        f.rooms.map((r) => ({
          name: r.name,
          type: r.type,
          widthM: r.widthM,
          depthM: r.depthM,
          netM2: r.clearAreaM2,
        })),
      ),
      grossM2: floors.reduce((s, f) => s + f.grossM2, 0),
      netM2: floors.reduce((s, f) => s + f.netRoomM2, 0),
      circulationM2: floors.reduce((s, f) => s + f.circulationM2, 0),
      landAreaM2: this.land()?.areaM2 ?? null,
      landEstimated: this.land()?.estimated ?? false,
      surveyLinked: this.land()?.surveyLinked ?? false,
      edgeRoles: [
        ...new Set(
          (envelope?.layers.edges ?? []).map((e) => e.role.toLowerCase().replace(/_/g, ' ')),
        ),
      ],
      envelopeStatus: envelope?.status ?? null,
      buildableM2: envelope?.buildableAreaM2 ?? envelope?.envelopeAreaM2 ?? null,
      maxFootprintM2: envelope?.maxFootprintM2 ?? null,
      geometryValid: (validation?.['geometryValid'] as boolean | undefined) ?? null,
      requirementsMatch: (validation?.['requirementsMatch'] as boolean | undefined) ?? null,
      evidenceStatus: (validation?.['regulatoryEvidenceStatus'] as string | undefined) ?? null,
    };
  });

  protected readonly sections = computed(() => {
    if (this.kind() === 'product') return productSections(this.length(), this.language());
    const facts = this.facts();
    return facts ? projectSections(facts, this.length(), this.language()) : [];
  });
  protected readonly current = computed(() => this.sections()[this.index()] ?? null);
  protected readonly preparedNote = computed(() => {
    const prepared = this.preparedFor();
    if (!prepared) return '';
    return prepared.revision === this.plan().versionNumber
      ? prepared.note
      : `Prepared for revision ${prepared.revision}; the plan changed, so prepare again.`;
  });

  constructor() {
    void this.voice.load();
    afterNextRender(() => {
      const dialog = this.frame()?.nativeElement as HTMLDialogElement | undefined;
      if (!dialog?.showModal) return;
      dialog.removeAttribute('open');
      dialog.showModal();
    });
    queueMicrotask(() => void this.loadFacts());
  }

  private async loadFacts(): Promise<void> {
    const id = this.projectId();
    const [project, land, envelope] = await Promise.all([
      firstValueFrom(this.api.getProject(id).pipe(catchError(() => of(null)))),
      firstValueFrom(this.api.getLand(id).pipe(catchError(() => of(null)))),
      firstValueFrom(this.v3.envelope(id).pipe(catchError(() => of(null)))),
    ]);
    this.envelope.set(envelope);
    this.land.set(
      land
        ? {
            areaM2: land.areaM2,
            estimated: land.measurementEstimated ?? false,
            surveyLinked: !!land.surveyId,
          }
        : null,
    );
    this.project.set({ name: project?.name ?? 'this project' });
  }

  protected choose(what: 'kind' | 'length' | 'language', value: string): void {
    this.stop();
    this.index.set(0);
    this.preparedFor.set(null);
    if (what === 'kind') this.kind.set(value as PresentationKind);
    else if (what === 'length') this.length.set(value as PresentationLength);
    else {
      this.language.set(value as NarrationLanguage);
      this.voice.language.set(value as NarrationLanguage);
    }
  }

  protected start(): void {
    this.running.set(true);
    this.play();
  }

  /** Speaks the current section; while running, moves on when it finishes. */
  protected play(): void {
    const section = this.current();
    if (!section || !this.voiceOn()) return;
    void this.voice.speak(this.projectId(), section.text, () => {
      if (!this.running()) return;
      if (this.index() >= this.sections().length - 1) {
        this.running.set(false);
        return;
      }
      this.index.update((i) => i + 1);
      this.play();
    });
  }

  protected stop(): void {
    this.running.set(false);
    this.voice.stop();
  }

  protected move(delta: number): void {
    const last = this.sections().length - 1;
    this.index.set(Math.max(0, Math.min(last, this.index() + delta)));
    this.voice.stop();
    if (this.running()) this.play();
  }

  protected toggleVoice(): void {
    this.voiceOn.update((v) => !v);
    if (!this.voiceOn()) this.stop();
  }

  protected async prepare(): Promise<void> {
    const texts = this.sections().map((s) => s.text);
    const revision = this.plan().versionNumber;
    this.preparing.set(true);
    const ready = await this.voice.prepare(this.projectId(), texts);
    this.preparing.set(false);
    this.preparedFor.set({
      revision,
      note: `Voice ready for ${ready} of ${texts.length} sections (revision ${revision}).`,
    });
  }

  protected mic(): void {
    if (this.voice.recording()) {
      this.voice.stopRecording();
      return;
    }
    this.stop();
    void this.voice.startRecording(this.projectId(), (heard) =>
      this.question.set(heard.slice(0, 500)),
    );
  }

  protected async ask(): Promise<void> {
    const message = this.question().trim();
    if (!message || this.asking()) return;
    this.stop();
    this.asking.set(true);
    this.answer.set('');
    try {
      const plan = this.plan();
      const turn = await firstValueFrom(
        this.api.assistantTurn(this.projectId(), plan.planId, {
          expectedBaseRevisionId: plan.revisionId,
          message,
          history: [],
          language: this.language(),
          readOnly: true,
        }),
      );
      if (turn.kind !== 'reply' || !turn.reply) {
        this.answer.set(
          `The AI service did not answer (${turn.reason ?? 'unavailable'}). The prepared presentation still works.`,
        );
        return;
      }
      this.answer.set(turn.reply);
      if (this.voiceOn()) void this.voice.speak(this.projectId(), turn.reply);
    } catch {
      this.answer.set('The question could not be sent. The prepared presentation still works.');
    } finally {
      this.asking.set(false);
    }
  }

  protected fullscreen(): void {
    void this.frame()?.nativeElement.requestFullscreen?.();
  }

  protected close(): void {
    this.stop();
    this.closed.emit();
  }
}
