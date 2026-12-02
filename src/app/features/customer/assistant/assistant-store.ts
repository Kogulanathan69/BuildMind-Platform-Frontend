import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AppError } from '../../../core/api/app-error';
import { ASSISTANT_MAX_QUESTION, AssistantApi, AssistantCitation } from './assistant-api';

export type AssistantAvailability = 'unknown' | 'available' | 'unavailable';

export interface AssistantMessage {
  readonly id: number;
  readonly role: 'user' | 'assistant' | 'error';
  readonly text: string;
  readonly citations?: readonly AssistantCitation[];
  readonly disclaimer?: string;
  readonly warnings?: readonly string[];
  /** For an error: the question to send again. */
  readonly retry?: string;
}

/**
 * Conversation state for one signed-in session. Provided by the customer shell, so it is created at
 * sign-in and discarded with the shell; `reset()` also runs on sign-out. Nothing is stored in the
 * browser or on the server. The assistant never changes anything in a project.
 */
@Injectable()
export class AssistantStore {
  private readonly api = inject(AssistantApi);
  private readonly destroyRef = inject(DestroyRef);
  private serial = 0;
  readonly open = signal(false);
  readonly messages = signal<readonly AssistantMessage[]>([]);
  readonly pending = signal(false);
  readonly availability = signal<AssistantAvailability>('unknown');

  ask(raw: string): void {
    const question = raw.trim().slice(0, ASSISTANT_MAX_QUESTION);
    if (!question || this.pending() || this.availability() === 'unavailable') return;
    this.push({ role: 'user', text: question });
    this.pending.set(true);
    this.api
      .ask(question)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.availability.set('available');
          this.pending.set(false);
          this.push({
            role: 'assistant',
            text: r.answer,
            citations: r.citations,
            disclaimer: r.disclaimer,
            warnings: r.warnings,
          });
        },
        error: (e: AppError) => {
          this.pending.set(false);
          if (e.kind === 'not-found') {
            this.availability.set('unavailable');
            this.push({
              role: 'error',
              text: 'Live AI chat is not enabled on this BuildMind server yet. The guide for this screen still applies.',
            });
            return;
          }
          this.push({
            role: 'error',
            text:
              e.kind === 'rate-limited'
                ? 'Too many questions at once. Wait a moment, then try again.'
                : e.kind === 'offline' || e.kind === 'network'
                  ? 'You appear to be offline. Check your connection and try again.'
                  : 'The assistant could not answer right now. Try again in a moment.',
            retry: question,
          });
        },
      });
  }

  retry(message: AssistantMessage): void {
    if (!message.retry) return;
    this.messages.update((list) => list.filter((m) => m.id !== message.id));
    this.ask(message.retry);
  }

  /** New conversation: forget every message. Availability stays known. */
  clear(): void {
    this.messages.set([]);
  }

  /** Sign-out or account switch: forget everything. */
  reset(): void {
    this.messages.set([]);
    this.open.set(false);
    this.pending.set(false);
    this.availability.set('unknown');
  }

  private push(message: Omit<AssistantMessage, 'id'>): void {
    this.messages.update((list) => [...list, { ...message, id: ++this.serial }]);
  }
}
