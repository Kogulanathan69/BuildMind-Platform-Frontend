import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { Icon } from '../../../shared/ui/icon/icon';
import { ASSISTANT_MAX_QUESTION } from './assistant-api';
import { assistantContextFor } from './assistant-context';
import { AssistantStore } from './assistant-store';

/**
 * BuildMind AI launcher and chat panel, mounted once by the customer shell (signed-in pages only).
 * Desktop: a floating panel at the bottom right. Small screens: a full-screen sheet.
 */
@Component({
  selector: 'bm-assistant-widget',
  imports: [FormsModule, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './assistant-widget.html',
  styleUrl: './assistant-widget.css',
  host: { '(document:keydown.escape)': 'onEscape()' },
})
export class AssistantWidget {
  protected readonly store = inject(AssistantStore);
  private readonly router = inject(Router);
  protected readonly maxLength = ASSISTANT_MAX_QUESTION;
  protected readonly draft = signal('');
  private readonly input = viewChild<ElementRef<HTMLTextAreaElement>>('input');
  private readonly launcher = viewChild<ElementRef<HTMLButtonElement>>('launcher');
  private readonly log = viewChild<ElementRef<HTMLElement>>('log');

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  protected readonly context = computed(() => assistantContextFor(this.url()));
  protected readonly canSend = computed(
    () =>
      this.draft().trim().length > 0 &&
      !this.store.pending() &&
      this.store.availability() !== 'unavailable',
  );
  protected readonly statusLabel = computed(() => {
    switch (this.store.availability()) {
      case 'available':
        return 'Live';
      case 'unavailable':
        return 'Live AI unavailable · guide only';
      default:
        return 'Ready';
    }
  });

  constructor() {
    // Keep the newest message in view.
    effect(() => {
      this.store.messages();
      this.store.pending();
      queueMicrotask(() => {
        const el = this.log()?.nativeElement;
        if (el) el.scrollTop = el.scrollHeight;
      });
    });
  }

  protected toggle(): void {
    if (this.store.open()) this.close();
    else {
      this.store.open.set(true);
      queueMicrotask(() => this.input()?.nativeElement.focus());
    }
  }

  protected close(): void {
    this.store.open.set(false);
    queueMicrotask(() => this.launcher()?.nativeElement.focus());
  }

  protected onEscape(): void {
    if (this.store.open()) this.close();
  }

  protected send(text?: string): void {
    const question = (text ?? this.draft()).trim();
    if (!question || this.store.pending() || this.store.availability() === 'unavailable') return;
    this.store.ask(question);
    this.draft.set('');
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.send();
    }
  }
}
