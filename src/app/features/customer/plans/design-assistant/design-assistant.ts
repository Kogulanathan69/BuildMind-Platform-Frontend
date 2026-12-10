import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TitleCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import * as z from 'zod/mini';
import { AppError } from '../../../../core/api/app-error';
import { ListenFailure, VoiceLanguage, VoiceSession } from './voice-session';
import {
  ASSISTANT_MAX_JURISDICTION,
  AssistantApi,
  AssistantCitation,
  readableExcerpt,
} from '../../assistant/assistant-api';
import { AssistantStore, AssistantTab } from '../../assistant/assistant-store';
import { AssistantContext } from '../../assistant/assistant-context';
import { AiStatusCards, ProviderCard } from '../../assistant/status-cards';
import { VivaPresentation } from './viva-presentation';
import { Button } from '../../../../shared/ui/button/button';
import { Icon } from '../../../../shared/ui/icon/icon';
import {
  AssistantTurn,
  CustomerApi,
  EditCandidate,
  PageAnswer,
  ProjectPlan,
  editCandidateSchema,
} from '../../customer-api';
import { PlanSelection } from '../plan-canvas';
import { PlanEditApi } from '../plan-edit-api';
import { editFailure } from '../plan-edit-messages';
import { buildEditRequest } from '../plan-intents';
import {
  Alternative,
  alternativeMoves,
  alternativeResizes,
  readMovePayload,
  readResizePayload,
} from './assistant-alternatives';
import { ProposalSummary, summariseProposal } from './assistant-diff';
import { GEOMETRY_REFUSALS, explainProposalFailure } from './assistant-explain';
import {
  ChatOption,
  NluContext,
  RoomRef,
  describeRoom,
  exampleOptions,
  interpret,
} from './assistant-nlu';
import { boundsHeight, boundsWidth, roomBounds } from '../../../../shared/plan/plan-geometry';

type CardState = 'pending' | 'applying' | 'applied' | 'rejected' | 'stale' | 'superseded';

interface ProposalCard {
  readonly candidate: EditCandidate;
  readonly summary: ProposalSummary;
  readonly source: string;
  readonly roomId: string | null;
  readonly state: CardState;
  readonly acknowledged: boolean;
  readonly error: string;
}

interface AlternativeItem {
  readonly label: string;
  readonly alternative: Alternative;
}

type Message =
  | { readonly id: number; readonly role: 'user'; readonly text: string }
  | {
      readonly id: number;
      readonly role: 'assistant';
      readonly kind: 'text';
      readonly text: string;
      readonly options?: readonly ChatOption[];
      readonly tone?: 'warn';
      /** Who produced the words: the language model, or the built-in rule-based parser. */
      readonly source?: 'llm' | 'rule';
      /** What the model was given: the plan on screen, or the page and saved project. */
      readonly grounding?: 'plan' | 'page';
      /** The Design Studio's opening line; not part of the conversation elsewhere. */
      readonly greeting?: boolean;
      /** Regulation passages and notice, for answers from the regulation assistant. */
      readonly citations?: readonly AssistantCitation[];
      readonly disclaimer?: string;
    }
  | {
      readonly id: number;
      readonly role: 'assistant';
      readonly kind: 'proposal';
      readonly card: ProposalCard;
    }
  | {
      readonly id: number;
      readonly role: 'assistant';
      readonly kind: 'alternatives';
      readonly items: readonly AlternativeItem[];
    };

interface Conversation {
  readonly messages: readonly Message[];
  readonly nextId: number;
}

/** Questions answered from regulation documents, with their sources, rather than by the page assistant. */
const REGULATION_QUESTION =
  /\b(setbacks?|by-?laws?|building lines?|plot coverage|rear space|road frontage|ceiling height|UDA|minimum (room|floor|ceiling|road|plot)|regulations? (say|require|for))\b/i;

const WAVE_BARS = 30;
const PROBE_LIMIT = 8;
const OFFER_LIMIT = 3;

/**
 * BuildMind AI, on every customer page. In the Design Studio (`editable`) it turns a plain request into a proposal that
 * the planner has already validated; it never changes the saved plan by itself, and a proposal only becomes a new
 * revision when the customer chooses Apply. Everywhere else it only answers, from the page and the saved project.
 */
@Component({
  selector: 'bm-design-assistant',
  imports: [FormsModule, TitleCasePipe, Button, Icon, VivaPresentation, AiStatusCards],
  providers: [VoiceSession],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './design-assistant.html',
  styleUrls: ['./design-assistant.css', './design-assistant-more.css'],
})
export class DesignAssistant implements OnInit {
  /** The open project, or '' on pages without one. */
  readonly projectId = input('');
  /** The saved plan in context, or null when the project has none (or there is no project). */
  readonly plan = input<ProjectPlan | null>(null);
  /** True only in the Design Studio, where the plan on screen may be changed with Preview and Apply. */
  readonly editable = input(true);
  /** Which page the customer is on, and the guide BuildMind wrote for it. */
  readonly page = input('plan');
  readonly guide = input<AssistantContext | null>(null);
  readonly selection = input<PlanSelection | null>(null);
  /** The panel tab on screen. */
  readonly view = input<AssistantTab>('chat');
  /** False while the panel is closed: nothing records or plays then. */
  readonly visible = input(true);
  /** Planning area sent with a regulation question. */
  readonly area = input('');
  readonly vivaClosed = output<void>();
  /** The planner-validated preview to show beside the saved plan, or null when there is none. */
  readonly candidateChange = output<EditCandidate | null>();
  /** The floor the previewed change is on. */
  readonly levelRequested = output<number>();
  /** A change was saved as a new revision: reload the plan. */
  readonly planChanged = output<void>();

  private readonly api = inject(CustomerApi);
  private readonly edits = inject(PlanEditApi);
  protected readonly voice = inject(VoiceSession);
  private readonly injector = inject(Injector);
  private readonly store = inject(AssistantStore, { optional: true });
  private session = 0;
  private conversationKey = '';
  protected readonly maxArea = ASSISTANT_MAX_JURISDICTION;
  protected readonly excerpt = readableExcerpt;
  /** The customer's choice: speak and be answered without pressing Send. */
  protected readonly handsFree = signal(false);
  /** A hands-free conversation is running. */
  protected readonly conversing = signal(false);
  private again: ReturnType<typeof setTimeout> | null = null;
  private misses = 0;
  private viewBefore: AssistantTab = 'chat';
  /** A reply or transcript is on its way: the panel keeps this assistant until it arrives. */
  readonly working = computed(() => this.busy() || this.voice.transcribing());
  protected readonly typedArea = computed(() => this.store?.jurisdiction() ?? '');
  protected readonly projectArea = computed(() => this.store?.projectArea() ?? null);
  private readonly log = viewChild<ElementRef<HTMLDivElement>>('log');
  private nextId = 1;

  protected readonly messages = signal<readonly Message[]>([]);
  protected readonly draft = signal('');
  protected readonly busy = signal(false);
  protected readonly busyText = signal('');
  /** unknown until the first turn; "llm" only after the real provider has answered; "rule" when the fallback is active. */
  protected readonly mode = signal<'unknown' | 'llm' | 'rule'>('unknown');
  protected readonly modelName = signal('');
  /** Why the rule-based fallback is active (a plain sentence), or '' when it is not. */
  protected readonly modeReason = signal('');
  private fallbackNoticeShown = false;
  private appliedMessageId: number | null = null;

  protected readonly rooms = computed<readonly RoomRef[]>(() =>
    (this.plan()?.geometry.floors ?? []).flatMap((floor) =>
      floor.rooms.map((room) => {
        const b = roomBounds(room);
        const widthM = boundsWidth(b);
        const depthM = boundsHeight(b);
        return {
          id: room.id,
          name: room.name,
          type: room.type,
          level: floor.level,
          widthM,
          depthM,
          areaM2: widthM * depthM,
        };
      }),
    ),
  );
  protected readonly selectedRoom = computed(() => {
    const s = this.selection();
    return s?.kind === 'room' ? (this.rooms().find((r) => r.id === s.id) ?? null) : null;
  });
  private readonly context = computed<NluContext>(() => ({
    rooms: this.rooms(),
    selectedRoomId: this.selectedRoom()?.id ?? null,
  }));
  /** The Design Studio's greeting belongs to the studio only. */
  protected readonly shown = computed(() =>
    this.editable()
      ? this.messages()
      : this.messages().filter((m) => !(m.role === 'assistant' && m.kind === 'text' && m.greeting)),
  );
  protected readonly hasConversation = computed(() =>
    this.messages().some((m) => m.role === 'user'),
  );
  protected readonly cards = computed<readonly ProviderCard[]>(() => {
    const mode = this.mode();
    const status = this.voice.status();
    const speechCard = (
      id: 'stt' | 'tts',
      label: string,
      part: { available: boolean; model?: string | null } | undefined,
    ): ProviderCard => ({
      id,
      label,
      icon: id === 'stt' ? 'waveform' : 'volume',
      value: !part ? 'Checking…' : part.available ? (part.model ?? 'Available') : 'Unavailable',
      state: !part ? 'checking' : part.available ? 'ok' : 'down',
    });
    return [
      {
        id: 'model',
        label: 'AI Model',
        icon: 'sparkles',
        value:
          mode === 'unknown'
            ? 'Checking…'
            : mode === 'llm'
              ? this.modelName() || 'Available'
              : 'Rule-based fallback' + (this.modeReason() ? ' · ' + this.modeReason() : ''),
        state: mode === 'unknown' ? 'checking' : mode === 'llm' ? 'ok' : 'down',
        title: mode === 'rule' ? this.modeReason() : '',
        valueTestId: mode === 'unknown' ? null : 'assistant-mode',
      },
      speechCard('stt', 'Speech (STT)', status?.transcription),
      speechCard('tts', 'Voice (TTS)', status?.speech),
    ];
  });
  protected readonly voiceState = computed(() => {
    if (this.voice.recording()) return 'Listening...';
    if (this.voice.transcribing()) return 'Transcribing...';
    if (this.busy()) return 'Thinking...';
    const playback = this.voice.playback();
    if (playback === 'loading') return 'Preparing voice...';
    if (playback === 'playing') return 'Speaking...';
    if (playback === 'paused') return 'Paused';
    return 'Ready';
  });
  /** Bar heights (percent) for one side of the waveform: the microphone while listening, otherwise at rest. */
  protected readonly wave = computed(() => {
    const levels = this.voice.levels();
    return Array.from({ length: WAVE_BARS }, (_, i) => {
      // Bars grow towards the microphone button; neighbouring bars differ, like a sound wave.
      const envelope = 0.15 + 0.85 * (i / (WAVE_BARS - 1));
      const rest = Math.round(5 + envelope * (10 + ((i * 7) % 5) * 7));
      if (!this.voice.recording()) return rest;
      const level = levels[(WAVE_BARS - 1 - i) % (levels.length || 1)] ?? 0;
      return Math.max(rest, Math.round(level * envelope * 100));
    });
  });
  /** The newest reply that can be read aloud. */
  protected readonly lastReply = computed(() => {
    for (const m of [...this.shown()].reverse())
      if (m.role === 'assistant' && m.kind === 'text') return m.text;
    return '';
  });
  protected readonly hasPending = computed(() =>
    this.messages().some(
      (m) => m.role === 'assistant' && m.kind === 'proposal' && m.card.state === 'pending',
    ),
  );

  ngOnInit(): void {
    this.conversationKey = this.projectId();
    this.session = this.store?.session() ?? 0;
    const saved = this.store?.conversation<Conversation>(this.conversationKey);
    if (saved) {
      this.messages.set(saved.messages);
      this.nextId = saved.nextId;
    }
    const preferences = this.store?.preferences();
    if (preferences) {
      this.voice.language.set(preferences.language);
      if (preferences.voice) this.voice.voice.set(preferences.voice);
      this.voice.autoRead.set(preferences.autoRead);
      this.handsFree.set(preferences.handsFree);
      this.voice.muted.set(preferences.muted);
    }
  }

  private keep(messages: readonly Message[]): void {
    this.store?.remember(this.session, this.conversationKey, {
      messages,
      nextId: this.nextId,
    } satisfies Conversation);
  }

  private greet(): void {
    if (this.messages().some((m) => m.role === 'assistant' && m.kind === 'text' && m.greeting))
      return;
    this.messages.update((list) => [
      {
        id: 0,
        role: 'assistant',
        kind: 'text',
        greeting: true,
        text: 'Hi, I can resize or move a room for you. Tell me what to change, for example “make Bedroom 1 bigger” or “increase the kitchen width by 5%”. I will check it with the planner and show you a preview first. Nothing is saved until you apply it.',
        options: [
          { label: 'Explain my plan', send: 'Explain my house plan' },
          { label: 'Room sizes', send: 'Explain the room dimensions and areas' },
          { label: 'Suggest improvements', send: 'Suggest layout improvements for this plan' },
        ],
      },
      ...list,
    ]);
  }

  constructor() {
    // The newest messages are kept even if the panel closes before the next screen update.
    inject(DestroyRef).onDestroy(() => {
      this.stopWaiting();
      this.keep(this.messages());
    });
    // Closing the panel or leaving voice mode stops the microphone and the sound.
    effect(() => {
      const visible = this.visible();
      const view = this.view();
      untracked(() => {
        if (!visible || (this.viewBefore === 'voice' && view !== 'voice')) this.endConversation();
        this.viewBefore = view;
      });
    });
    void this.checkStatus();
    void this.voice.load();

    effect(() => {
      if (this.editable() && this.plan()) untracked(() => this.greet());
    });

    // The conversation and the customer's voice choices outlive this page.
    effect(() => {
      const messages = this.messages();
      untracked(() => this.keep(messages));
    });
    effect(() => {
      const preferences = {
        language: this.voice.language(),
        voice: this.voice.voice(),
        autoRead: this.voice.autoRead(),
        handsFree: this.handsFree(),
        muted: this.voice.muted(),
      };
      untracked(() => {
        if (this.store && this.session === this.store.session())
          this.store.preferences.set(preferences);
      });
    });

    // Back in the Design Studio, show an unanswered preview beside the plan again.
    effect(() => {
      const planId = this.editable() ? this.plan()?.planId : undefined;
      if (!planId) return;
      untracked(() => {
        const open = this.messages().find(
          (m) =>
            m.role === 'assistant' &&
            m.kind === 'proposal' &&
            m.card.state === 'pending' &&
            m.card.candidate.planId === planId,
        );
        if (open && open.role === 'assistant' && open.kind === 'proposal')
          this.candidateChange.emit(open.card.candidate);
      });
    });

    // A newer saved revision makes any open proposal out of date; say so and drop its preview.
    effect(() => {
      const plan = this.plan();
      if (!plan) return;
      const { planId, revisionId, versionNumber } = plan;
      untracked(() => {
        const stale = this.messages().find(
          (m) =>
            m.role === 'assistant' &&
            m.kind === 'proposal' &&
            (m.card.state === 'pending' || m.card.state === 'applying') &&
            m.card.candidate.planId === planId &&
            m.card.candidate.baseRevisionId !== revisionId,
        );
        if (stale) {
          this.patchCard(stale.id, { state: 'stale' });
          this.candidateChange.emit(null);
        }
        if (this.appliedMessageId !== null) {
          const id = this.appliedMessageId;
          this.appliedMessageId = null;
          this.replaceText(
            id,
            `Saved as revision ${versionNumber}. Your plan now includes this change.`,
          );
        }
      });
    });

    // Keep the newest message in view.
    effect(() => {
      this.messages();
      this.busy();
      queueMicrotask(() => {
        const el = this.log()?.nativeElement;
        if (el) el.scrollTop = el.scrollHeight;
      });
    });
  }

  // ------------------------------------------------------------------ conversation
  protected onEnter(event: Event): void {
    const key = event as KeyboardEvent;
    if (key.shiftKey || key.isComposing) return; // Shift+Enter inserts a new line
    key.preventDefault();
    void this.send();
  }

  protected explainPlan(): void {
    void this.send(this.plan() ? 'Explain my house plan' : 'What can I do on this page?');
  }

  protected projectSummary(): void {
    void this.send(
      !this.projectId()
        ? 'How does BuildMind work?'
        : this.editable()
          ? 'Summarise this house plan and project'
          : 'Summarise my project and tell me what to do next',
    );
  }

  protected modifyRoom(): void {
    if (this.busy()) return;
    this.push({ role: 'user', text: 'Modify a room' });
    if (!this.editable()) {
      this.say(
        'Plan changes are made in Design Studio, where each one is previewed and you choose Apply or Reject. Open your plan in Design Studio, then ask me there. Nothing was changed.',
      );
      return;
    }
    this.say(
      'Which room would you like to change? Choose one of these or describe the change. You will see a preview before anything is saved.',
      exampleOptions(this.context()),
    );
  }

  /** Regulation questions go to the evidence-based regulation assistant: it can never change the plan. */
  protected async checkRegulations(): Promise<void> {
    if (this.busy()) return;
    this.push({ role: 'user', text: 'Check regulations' });
    this.busy.set(true);
    try {
      await this.answerFromRegulations(
        'Which building regulations should be checked for a residential house plan, such as setbacks and minimum room sizes?',
      );
    } finally {
      this.busy.set(false);
      this.busyText.set('');
    }
  }

  private async answerFromRegulations(question: string): Promise<void> {
    this.busyText.set('Looking up regulation sources…');
    try {
      const answer = await firstValueFrom(
        this.injector
          .get(AssistantApi)
          .ask(question, this.area() || undefined, this.voice.language()),
      );
      this.push({
        role: 'assistant',
        kind: 'text',
        text: answer.answer,
        citations: answer.citations,
        disclaimer: answer.disclaimer,
      });
    } catch (error) {
      this.say(
        error instanceof AppError && error.kind === 'not-found'
          ? 'The regulation assistant is not enabled on this BuildMind server.'
          : 'The regulation assistant could not answer right now. Try again in a moment.',
        undefined,
        'warn',
      );
    }
  }

  protected setArea(value: string): void {
    this.store?.jurisdiction.set(value);
  }

  /** Outside the Design Studio: answers only, from the page and the saved project. */
  private async answerFromPage(text: string): Promise<void> {
    if (REGULATION_QUESTION.test(text)) return this.answerFromRegulations(text);
    this.busyText.set('Thinking…');
    const language = this.voice.language();
    const plan = this.plan();
    let answer: PageAnswer;
    try {
      answer = await firstValueFrom(
        this.api.askAssistant({
          message: text,
          page: this.page(),
          ...(this.projectId() ? { projectId: this.projectId() } : {}),
          ...(plan ? { planId: plan.planId } : {}),
          ...(language === 'auto' ? {} : { language }),
          history: this.history(),
        }),
      );
    } catch (error) {
      if (error instanceof AppError && error.status === 404) {
        this.say('This project is not available to your account.', undefined, 'warn');
        return;
      }
      answer = { kind: 'fallback', reason: fallbackCodeOf(error) };
    }
    if (answer.kind === 'reply') {
      this.mode.set('llm');
      this.modelName.set(answer.model ?? '');
      this.modeReason.set('');
      this.push({
        role: 'assistant',
        kind: 'text',
        text: answer.reply ?? '',
        options: answer.options?.length ? answer.options : undefined,
        source: 'llm',
        grounding: 'page',
      });
      return;
    }
    const reason = fallbackReasonText(answer.reason ?? 'AI_UNAVAILABLE');
    this.mode.set('rule');
    this.modeReason.set(reason);
    const instead =
      plan && ASKS_ABOUT_PLAN.test(text)
        ? summarisePlan(this.rooms())
        : (this.guide()?.guide ?? 'Please try again in a moment.');
    this.say(
      `The AI language service did not answer this message (${reason}). ${instead}`,
      undefined,
      'warn',
      'rule',
    );
  }

  /** The last few turns, without the message just sent. */
  private history(): { role: 'user' | 'assistant'; text: string }[] {
    const turns: { role: 'user' | 'assistant'; text: string }[] = [];
    for (const m of this.shown()) {
      if (m.role === 'user') turns.push({ role: 'user', text: m.text });
      else if (m.kind === 'text' && !m.tone) turns.push({ role: 'assistant', text: m.text });
    }
    return turns
      .slice(0, -1)
      .slice(-8)
      .map((h) => ({ role: h.role, text: h.text.slice(0, 300) }));
  }

  protected setLanguage(value: string): void {
    this.voice.language.set(value as VoiceLanguage);
  }

  protected async choose(option: ChatOption): Promise<void> {
    await this.send(option.send);
  }

  protected async send(override?: string): Promise<void> {
    const text = (override ?? this.draft()).trim();
    if (!text || this.busy()) return;
    if (override === undefined) this.draft.set('');
    this.stopWaiting();
    this.voice.cancelRecording();
    this.push({ role: 'user', text });
    this.busy.set(true);
    this.busyText.set('Reading your request…');
    this.voice.notice.set('');
    this.voice.stop(); // a new question makes any reply still playing obsolete
    const before = this.nextId;
    try {
      await this.handle(text);
    } finally {
      this.busy.set(false);
      this.busyText.set('');
    }
    const talking = this.conversing();
    if (!talking && !(this.voice.autoRead() && this.visible())) return;
    // Refusals and fallback answers are read out too: silence would look like broken playback.
    const reply = this.messages()
      .flatMap((m) =>
        m.id >= before && m.role === 'assistant' && m.kind === 'text' ? [m.text] : [],
      )
      .join(' ');
    if (reply) this.aloud(reply);
    else if (talking) this.listenAgain();
  }

  // ------------------------------------------------------------------ voice
  protected toggleMic(): void {
    this.voice.unlock();
    if (this.handsFree() && this.view() === 'voice') {
      if (!this.conversing()) {
        this.conversing.set(true);
        this.misses = 0;
        this.listen();
      } else if (this.voice.recording()) {
        this.voice.stopRecording(); // finished speaking: do not wait for the pause
      } else {
        this.voice.stop(); // interrupt the reply and speak
        this.listen();
      }
      return;
    }
    if (this.voice.recording()) {
      this.voice.stopRecording();
      return;
    }
    // Manual review: the transcript only fills the box; the customer reads it and presses Send.
    void this.voice.startRecording(this.projectId(), (heard) =>
      this.draft.update((d) => (d.trim() ? `${d.trim()} ${heard}` : heard).slice(0, 500)),
    );
  }

  private listen(): void {
    this.stopWaiting();
    if (!this.conversing() || !this.visible()) return;
    void this.voice.startRecording(
      this.projectId(),
      (heard) => {
        this.misses = 0;
        // Spoken words are only a question or a request: a change still needs Apply.
        if (this.conversing()) void this.send(heard.slice(0, 500));
      },
      { autoStop: true, failed: (why) => this.misheard(why) },
    );
  }

  private misheard(why: ListenFailure): void {
    if (!this.conversing()) return;
    if (why === 'unclear' && ++this.misses <= 2) return this.listenAgain();
    this.endConversation(
      why === 'nothing'
        ? 'I did not hear anything, so the conversation ended. Press the microphone to start again.'
        : undefined,
    );
  }

  /** A short gap so the end of the reply is not recorded. */
  private listenAgain(): void {
    this.stopWaiting();
    this.again = setTimeout(() => this.listen(), 400);
  }

  private stopWaiting(): void {
    if (this.again) clearTimeout(this.again);
    this.again = null;
  }

  protected endConversation(note?: string): void {
    this.stopWaiting();
    this.conversing.set(false);
    this.voice.abandon();
    if (note) this.voice.explain(note);
  }

  private aloud(text: string): void {
    const talking = this.conversing();
    void this.voice.speak(
      this.projectId(),
      text,
      talking ? () => this.listenAgain() : undefined,
      talking ? () => this.conversing.set(false) : undefined,
    );
  }

  protected setHandsFree(on: boolean): void {
    this.voice.unlock();
    this.handsFree.set(on);
    if (!on && this.conversing()) this.endConversation();
  }

  protected setAutoRead(on: boolean): void {
    this.voice.unlock();
    this.voice.autoRead.set(on);
  }

  protected stopVoice(): void {
    if (this.conversing()) this.endConversation();
    else if (this.voice.recording()) this.voice.stopRecording();
    else this.voice.stop();
  }

  protected speakMessage(text: string): void {
    this.voice.unlock();
    this.voice.muted.set(false); // asking to hear it is asking for sound
    this.aloud(text);
  }

  protected replay(): void {
    this.speakMessage(this.voice.spoken() || this.lastReply());
  }

  protected clearConversation(): void {
    if (this.busy()) return;
    this.endConversation();
    void this.discardPending('superseded');
    this.candidateChange.emit(null);
    this.fallbackNoticeShown = false;
    this.messages.update((list) =>
      list.filter((m) => m.role === 'assistant' && m.kind === 'text' && m.greeting),
    );
  }

  private async handle(text: string): Promise<void> {
    if (!this.editable() || !this.plan()) return this.answerFromPage(text);
    const turn = await this.askModel(text);
    if (turn === 'handled') return;
    if (typeof turn === 'object' && 'fallbackReason' in turn) {
      this.useFallback(turn.fallbackReason);
      return this.handleLocally(text);
    }
    this.mode.set('llm');
    this.modelName.set(turn.model ?? '');
    this.modeReason.set('');
    this.fallbackNoticeShown = false;
    if (turn.kind === 'reply') {
      this.say(turn.reply ?? '', turn.options?.length ? turn.options : undefined, undefined, 'llm');
      return;
    }
    const candidate = candidateOf(turn);
    if (!candidate) {
      this.say(
        'The planner returned a plan I could not read, so nothing was previewed. Your plan was not changed.',
        undefined,
        'warn',
      );
      return;
    }
    const roomId = this.rooms().find((r) => r.name === turn.roomName)?.id ?? null;
    await this.present(
      candidate,
      roomId,
      sourceLabel(turn.proposalSource ?? ''),
      turn.reply ?? 'Here is the change you asked for.',
    );
  }

  /**
   * Asks the server to understand the message with the language model. Returns the turn, null when the provider is not
   * usable (the rule-based fallback then applies), or 'handled' after explaining a refusal or a stale revision.
   */
  private async askModel(
    text: string,
  ): Promise<AssistantTurn | { readonly fallbackReason: string } | 'handled'> {
    const plan = this.plan()!;
    this.busyText.set('Thinking…');
    const history = this.history();
    try {
      const turn = await firstValueFrom(
        this.api.assistantTurn(this.projectId(), plan.planId, {
          expectedBaseRevisionId: plan.revisionId,
          message: text,
          selectedRoomId: this.selectedRoom()?.id ?? null,
          candidateId: this.pendingCandidateId(),
          ...(this.voice.language() === 'auto'
            ? {}
            : { language: this.voice.language() as 'en' | 'ta' | 'tanglish' }),
          history,
        }),
      );
      return turn.kind === 'fallback' ? { fallbackReason: turn.reason ?? 'AI_UNAVAILABLE' } : turn;
    } catch (error) {
      const status = error instanceof AppError ? error.status : undefined;
      const answered =
        error instanceof AppError && (status === 409 || status === 404 || status === 422);
      // Anything else (network, timeout, 400/401/429/5xx) is NOT hidden: the fallback names the real reason.
      if (!answered) return { fallbackReason: fallbackCodeOf(error) };
      this.mode.set('llm');
      this.modelName.set(this.modelName() || '');
      this.busyText.set('Checking with the planner…');
      await this.explainFailure(error, error.proposedCommand?.targetId ?? '');
      return 'handled';
    }
  }

  /** Asks the server whether the language model is really usable, so the badge is true before the first message. */
  private async checkStatus(): Promise<void> {
    try {
      const status = await firstValueFrom(this.api.assistantStatus());
      if (this.mode() !== 'unknown') return; // a real turn already told the truth
      if (status.available) {
        this.mode.set('llm');
        this.modelName.set(status.model ?? '');
        this.modeReason.set('');
      } else {
        this.mode.set('rule');
        this.modeReason.set(fallbackReasonText(status.reason ?? 'AI_UNAVAILABLE'));
      }
    } catch {
      // The status probe is advisory; the first turn reports the real state.
    }
  }

  private pendingCandidateId(): string | null {
    for (const m of [...this.messages()].reverse()) {
      if (m.role === 'assistant' && m.kind === 'proposal' && m.card.state === 'pending')
        return m.card.candidate.candidateId;
    }
    return null;
  }

  private useFallback(code: string): void {
    this.mode.set('rule');
    const reason = fallbackReasonText(code);
    this.modeReason.set(reason);
    if (this.fallbackNoticeShown) return;
    this.fallbackNoticeShown = true;
    this.say(
      `The AI language service did not answer this message (${reason}), so the built-in rule-based parser is answering instead. It understands plain English requests such as “make Bedroom 1 bigger”, but not Tamil or open questions. Reason code: ${code}.`,
      undefined,
      'warn',
      'rule',
    );
  }

  private async handleLocally(text: string): Promise<void> {
    if (ASKS_ABOUT_PLAN.test(text)) {
      this.say(summarisePlan(this.rooms()), undefined, undefined, 'rule');
      return;
    }
    const result = interpret(text, this.context());
    switch (result.kind) {
      case 'help':
        this.say(
          'I can make a room bigger or smaller, change only its width or depth by a percentage or a length, move it, and tell you what the planner accepts. Try one of these:',
          exampleOptions(this.context()),
        );
        return;
      case 'unsupported':
        this.say(result.message, result.options);
        return;
      case 'clarify':
        this.say(result.question, result.options);
        return;
      case 'propose':
        await this.propose(result.instruction, result.roomId, result.summary);
    }
  }

  private async propose(instruction: string, roomId: string, summary: string): Promise<void> {
    const plan = this.plan()!;
    this.busyText.set('Checking with the planner…');
    try {
      const proposal = await firstValueFrom(
        this.api.proposeAiEdit(this.projectId(), plan.planId, plan.revisionId, instruction),
      );
      const candidate = candidateOf(proposal);
      if (!candidate) {
        this.say(
          'The planner returned a plan I could not read, so nothing was previewed. Your plan was not changed.',
          undefined,
          'warn',
        );
        return;
      }
      await this.present(candidate, roomId, sourceLabel(proposal.proposalSource), `${summary}.`);
    } catch (error) {
      await this.explainFailure(error, roomId);
    }
  }

  private async present(
    candidate: EditCandidate,
    roomId: string | null,
    source: string,
    lead: string,
  ): Promise<void> {
    await this.discardPending('superseded');
    const plan = this.plan()!;
    const summary = combineSummaries(plan, candidate, roomId);
    const card: ProposalCard = {
      candidate,
      summary,
      source,
      roomId,
      state: 'pending',
      acknowledged: false,
      error: '',
    };
    this.say(
      `${lead} I checked it with the planner. The preview is shown beside your saved plan. Review it, then apply or reject it.`,
    );
    this.push({ role: 'assistant', kind: 'proposal', card });
    const level = this.rooms().find((r) => r.id === roomId)?.level;
    if (level !== undefined) this.levelRequested.emit(level);
    this.candidateChange.emit(candidate);
  }

  private async explainFailure(error: unknown, roomId: string): Promise<void> {
    const appError = error instanceof AppError ? error : null;
    const room = this.rooms().find((r) => r.id === roomId);
    if (!appError) {
      this.say(
        'Something went wrong before the planner could check that. Your plan was not changed.',
        undefined,
        'warn',
      );
      return;
    }
    const explanation = explainProposalFailure(appError, room?.name);
    this.say(explanation.text, undefined, explanation.kind === 'infeasible' ? 'warn' : undefined);
    if (explanation.kind === 'stale') this.planChanged.emit();
    if (explanation.kind !== 'infeasible' || !GEOMETRY_REFUSALS.has(appError.code ?? '')) return;
    await this.offerAlternatives(appError, roomId);
  }

  /** Looks for nearby changes the planner really accepts, by asking it (validation only: nothing is saved). */
  private async offerAlternatives(error: AppError, roomId: string): Promise<void> {
    const command = error.proposedCommand;
    const refused =
      command?.commandType === 'resizeRoom' ? readResizePayload(command.payload) : null;
    const refusedMove =
      command?.commandType === 'moveRoom' ? readMovePayload(command.payload) : null;
    const plan = this.plan()!;
    const floor = plan.geometry.floors.find((f) => f.rooms.some((r) => r.id === roomId));
    const room = floor?.rooms.find((r) => r.id === roomId);
    if ((!refused && !refusedMove) || !floor || !room) {
      this.say('Try a smaller change, or a different side of the room.');
      return;
    }
    this.busyText.set('Looking for a change the planner accepts…');
    const candidates = (
      refused ? alternativeResizes(refused, room) : alternativeMoves(refusedMove!, roomId)
    ).slice(0, PROBE_LIMIT);
    const checks = await Promise.allSettled(
      candidates.map((alternative) =>
        firstValueFrom(
          this.edits.checkEdit(
            this.projectId(),
            buildEditRequest(plan, floor.id, alternative.intent),
          ),
        ),
      ),
    );
    const accepted: AlternativeItem[] = [];
    checks.forEach((check, i) => {
      const alternative = candidates[i];
      if (
        alternative &&
        check.status === 'fulfilled' &&
        check.value.accepted &&
        accepted.length < OFFER_LIMIT
      )
        accepted.push({ label: alternative.label, alternative });
    });
    if (accepted.length === 0) {
      this.say(
        'I could not find a nearby version of that change that the planner accepts. You could try a smaller amount, or adjust the neighbouring room first.',
      );
      return;
    }
    this.say(
      'These variations of your request pass the planner’s checks. Choose one to preview it:',
    );
    this.push({ role: 'assistant', kind: 'alternatives', items: accepted });
  }

  protected async previewAlternative(item: AlternativeItem): Promise<void> {
    if (this.busy() || !this.editable()) return;
    const plan = this.plan()!;
    const floor = plan.geometry.floors.find((f) =>
      f.rooms.some((r) => r.id === item.alternative.intent.roomId),
    );
    if (!floor) return;
    this.push({ role: 'user', text: item.label });
    this.busy.set(true);
    this.busyText.set('Checking with the planner…');
    try {
      const candidate = await firstValueFrom(
        this.edits.createCandidate(
          this.projectId(),
          buildEditRequest(plan, floor.id, item.alternative.intent),
        ),
      );
      await this.present(
        candidate,
        item.alternative.intent.roomId,
        'checked by the planner',
        `${item.label}.`,
      );
    } catch (error) {
      await this.explainFailure(error, item.alternative.intent.roomId);
    } finally {
      this.busy.set(false);
      this.busyText.set('');
    }
  }

  // ------------------------------------------------------------------ the decision
  protected setAcknowledged(id: number, value: boolean): void {
    this.patchCard(id, { acknowledged: value });
  }

  /** A preview is applied or rejected only in the Design Studio that shows it. */
  protected canDecide(card: ProposalCard): boolean {
    return this.editable() && card.candidate.planId === this.plan()?.planId;
  }

  protected needsAcknowledgement(card: ProposalCard): boolean {
    const v = card.candidate.validation;
    return v.regulatoryEvidenceStatus.toUpperCase() !== 'VERIFIED' || !v.requirementsMatch;
  }

  protected canApply(card: ProposalCard): boolean {
    return (
      card.state === 'pending' &&
      !card.candidate.validation.hasBlockingIssues &&
      (!this.needsAcknowledgement(card) || card.acknowledged)
    );
  }

  protected async apply(id: number, card: ProposalCard): Promise<void> {
    if (!this.canDecide(card) || !this.canApply(card)) return;
    this.patchCard(id, { state: 'applying', error: '' });
    try {
      await firstValueFrom(
        this.api.applyEditCandidate(
          this.projectId(),
          card.candidate.planId,
          card.candidate.candidateId,
          card.acknowledged,
        ),
      );
      this.patchCard(id, { state: 'applied' });
      const saved = this.say('Applied. Saving your plan as a new revision…');
      this.appliedMessageId = saved;
      this.candidateChange.emit(null);
      this.planChanged.emit();
    } catch (error) {
      const failure =
        error instanceof AppError ? editFailure(error, 'The change could not be applied') : null;
      const stale =
        error instanceof AppError &&
        (error.kind === 'conflict' || error.code === 'REVISION_CONFLICT');
      this.patchCard(id, {
        state: stale ? 'stale' : 'pending',
        error: failure
          ? `${failure.heading}. ${failure.message}`.trim()
          : 'The change could not be applied. Your plan was not changed.',
      });
      if (stale) {
        this.candidateChange.emit(null);
        this.planChanged.emit();
      }
    }
  }

  protected async reject(id: number, card: ProposalCard): Promise<void> {
    if (card.state !== 'pending' || !this.canDecide(card)) return;
    this.patchCard(id, { state: 'applying', error: '' });
    try {
      await firstValueFrom(
        this.api.rejectEditCandidate(
          this.projectId(),
          card.candidate.planId,
          card.candidate.candidateId,
        ),
      );
      this.patchCard(id, { state: 'rejected' });
      this.candidateChange.emit(null);
      this.say('Discarded. Your plan is unchanged. What would you like to try instead?');
    } catch (error) {
      const failure =
        error instanceof AppError ? editFailure(error, 'The change could not be rejected') : null;
      this.patchCard(id, {
        state: 'pending',
        error: failure
          ? `${failure.heading}. ${failure.message}`.trim()
          : 'The change could not be rejected.',
      });
    }
  }

  /** Throws away an open preview on the server when a newer request replaces it. Best effort: it only ever expires otherwise. */
  private async discardPending(as: CardState): Promise<void> {
    const open = this.messages().find(
      (m) => m.role === 'assistant' && m.kind === 'proposal' && m.card.state === 'pending',
    );
    if (!open || open.role !== 'assistant' || open.kind !== 'proposal') return;
    this.patchCard(open.id, { state: as });
    try {
      await firstValueFrom(
        this.api.rejectEditCandidate(
          this.projectId(),
          open.card.candidate.planId,
          open.card.candidate.candidateId,
        ),
      );
    } catch {
      /* the preview expires on its own */
    }
  }

  // ------------------------------------------------------------------ helpers
  protected describe(room: RoomRef): string {
    return describeRoom(room);
  }

  private push(message: DistributiveOmit<Message, 'id'>): number {
    const id = this.nextId++;
    this.messages.update((list) => [...list, { ...message, id } as Message]);
    return id;
  }

  private say(
    text: string,
    options?: readonly ChatOption[],
    tone?: 'warn',
    source?: 'llm' | 'rule',
  ): number {
    return this.push({ role: 'assistant', kind: 'text', text, options, tone, source });
  }

  private replaceText(id: number, text: string): void {
    this.messages.update((list) =>
      list.map((m) =>
        m.id === id && m.role === 'assistant' && m.kind === 'text' ? { ...m, text } : m,
      ),
    );
  }

  private patchCard(id: number, patch: Partial<ProposalCard>): void {
    this.messages.update((list) =>
      list.map((m) =>
        m.id === id && m.role === 'assistant' && m.kind === 'proposal'
          ? { ...m, card: { ...m.card, ...patch } }
          : m,
      ),
    );
  }

  protected card(m: Message): ProposalCard | null {
    return m.role === 'assistant' && m.kind === 'proposal' ? m.card : null;
  }
  protected stateLabel(state: CardState): string {
    return {
      pending: '',
      applying: 'Working…',
      applied: 'Applied',
      rejected: 'Rejected',
      stale: 'Out of date — your plan changed',
      superseded: 'Replaced by a newer proposal',
    }[state];
  }
  protected areaDelta(before: number, after: number): string {
    const d = after - before;
    return `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(2)} m²`;
  }
}

type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;

const ASKS_ABOUT_PLAN =
  /\b(explain|describe|summari[sz]e|overview|tell me about)\b.*\b(plan|house|layout|rooms?|dimensions?|sizes?|areas?)\b|\b(room|plan)\s+(sizes?|dimensions?|areas?)\b/i;

/** What each failure code means for the customer, in one plain clause. */
function fallbackReasonText(code: string): string {
  switch (code) {
    case 'AI_NOT_CONFIGURED':
      return 'the AI service is not configured on the server';
    case 'AI_AUTH_FAILED':
      return 'the server’s AI credentials were rejected by the provider';
    case 'AI_RATE_LIMITED':
      return 'the AI provider is limiting requests right now';
    case 'AI_TIMEOUT':
      return 'the AI provider took too long to answer';
    case 'AI_INVALID_RESPONSE':
      return 'the AI provider returned an answer that could not be used';
    case 'PLAN_UNREADABLE':
      return 'this saved plan could not be read for the AI service';
    case 'ASSISTANT_HTTP_429':
      return 'too many requests were sent; wait a moment';
    case 'ASSISTANT_NETWORK':
      return 'the BuildMind server could not be reached';
    default:
      return code.startsWith('ASSISTANT_HTTP_')
        ? `the assistant service returned an error (${code.replace('ASSISTANT_HTTP_', 'HTTP ')})`
        : 'the AI provider could not be reached';
  }
}

function fallbackCodeOf(error: unknown): string {
  if (error instanceof AppError) {
    if (error.status) return `ASSISTANT_HTTP_${error.status}`;
    return 'ASSISTANT_NETWORK';
  }
  return 'ASSISTANT_NETWORK';
}

/** A plain description of the plan built only from its own rooms (no AI, nothing invented). */
function summarisePlan(rooms: readonly RoomRef[]): string {
  if (rooms.length === 0) return 'This plan has no rooms yet.';
  const total = rooms.reduce((sum, r) => sum + r.areaM2, 0);
  const lines = rooms.map(
    (r) =>
      `${r.name}: ${r.widthM.toFixed(2)} m × ${r.depthM.toFixed(2)} m (${r.areaM2.toFixed(1)} m²)`,
  );
  return `Your plan has ${rooms.length} rooms with about ${total.toFixed(1)} m² of room area in total. ${lines.join('; ')}. These are measured from the saved plan. For layout suggestions or explanations in Tamil, the AI language service needs to be available.`;
}

function sourceLabel(source: string): string {
  return source.startsWith('LLM:')
    ? `understood by ${source.slice(4)}, produced and checked by the BuildMind planner`
    : source === 'RULE_BASED_LOCAL'
      ? 'rule-based parser (not an AI model), checked by the planner'
      : 'checked by the planner';
}

/** The AI proposal carries its geometry as JSON text: read it into the same shape as any other preview. */
function candidateOf(proposal: {
  readonly candidate?: { readonly geometryJson: string };
}): EditCandidate | null {
  try {
    if (!proposal.candidate) return null;
    const { geometryJson, ...rest } = proposal.candidate;
    const parsed = z.safeParse(editCandidateSchema, {
      ...rest,
      candidateGeometry: JSON.parse(geometryJson) as unknown,
      diagnostics: [],
    });
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function combineSummaries(
  plan: ProjectPlan,
  candidate: EditCandidate,
  roomId: string | null,
): ProposalSummary {
  const parts = plan.geometry.floors.flatMap((before) => {
    const after = candidate.candidateGeometry.floors.find((f) => f.id === before.id);
    return after ? [summariseProposal(before, after, roomId)] : [];
  });
  return {
    rooms: parts.flatMap((p) => p.rooms).sort((a, b) => Number(b.requested) - Number(a.requested)),
    grossBeforeM2: parts.reduce((s, p) => s + p.grossBeforeM2, 0),
    grossAfterM2: parts.reduce((s, p) => s + p.grossAfterM2, 0),
  };
}
