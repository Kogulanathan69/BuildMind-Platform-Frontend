import { Injectable, computed, signal } from '@angular/core';
import { VoiceLanguage } from '../plans/design-assistant/voice-session';

export type AssistantTab = 'chat' | 'voice' | 'viva';

export interface VoicePreferences {
  readonly language: VoiceLanguage;
  readonly voice: string;
  readonly autoRead: boolean;
  readonly handsFree: boolean;
  readonly muted: boolean;
}

const DEFAULT_PREFERENCES: VoicePreferences = {
  language: 'auto',
  voice: '',
  autoRead: false,
  handsFree: false,
  muted: false,
};

/**
 * BuildMind AI state for one signed-in session. Provided by the customer shell, so it is created at
 * sign-in and discarded with the shell; `reset()` also runs on sign-out. Conversations are held in
 * memory only, one per project (and one for pages without a project), so nothing crosses between
 * projects or accounts and nothing is stored in the browser.
 */
@Injectable()
export class AssistantStore {
  readonly open = signal(false);
  readonly tab = signal<AssistantTab>('chat');
  /** Optional planning area typed by the customer; limits regulation passages to that area. */
  readonly jurisdiction = signal('');
  /** Planning area of the open project, derived from its saved land location; null on other screens. */
  readonly projectArea = signal<string | null>(null);
  /** What is sent: the area the customer typed, otherwise the open project's area. */
  readonly effectiveArea = computed(() => this.jurisdiction().trim() || this.projectArea() || '');
  readonly preferences = signal<VoicePreferences>(DEFAULT_PREFERENCES);
  /** Changes at sign-out, so an assistant still on screen is replaced by an empty one. */
  readonly session = signal(0);
  /** Conversation per project id ('' = no project). The shape belongs to the assistant component. */
  private readonly conversations = new Map<string, unknown>();
  /** The trigger that opened the panel; focus goes back to it on close. */
  opener: HTMLElement | null = null;

  toggle(trigger: HTMLElement | null): void {
    if (!this.open()) this.opener = trigger;
    this.open.update((open) => !open);
  }

  conversation<T>(projectId: string): T | undefined {
    return this.conversations.get(projectId) as T | undefined;
  }

  /** `session` is the one the assistant started in: a late write after sign-out is dropped. */
  remember(session: number, projectId: string, conversation: unknown): void {
    if (session === this.session()) this.conversations.set(projectId, conversation);
  }

  /** Sign-out or account switch: forget everything. */
  reset(): void {
    this.session.update((n) => n + 1);
    this.conversations.clear();
    this.preferences.set(DEFAULT_PREFERENCES);
    this.open.set(false);
    this.tab.set('chat');
    this.opener = null;
    this.jurisdiction.set('');
    this.projectArea.set(null);
  }
}
