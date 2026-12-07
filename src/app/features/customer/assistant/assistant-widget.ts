import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router } from '@angular/router';
import { catchError, filter, map, of } from 'rxjs';
import { Icon } from '../../../shared/ui/icon/icon';
import { ASSISTANT_MAX_JURISDICTION, ASSISTANT_MAX_QUESTION } from './assistant-api';
import { assistantContextFor, projectIdOf, projectPlanningArea } from './assistant-context';
import { CustomerApi } from '../customer-api';
import { AssistantStore } from './assistant-store';

/**
 * BuildMind AI chat panel, mounted once by the customer shell (signed-in pages only). It is opened by
 * the BuildMind AI Agent button in each page heading.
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
  private readonly destroyRef = inject(DestroyRef);
  protected readonly maxLength = ASSISTANT_MAX_QUESTION;
  protected readonly maxArea = ASSISTANT_MAX_JURISDICTION;
  protected readonly draft = signal('');
  private readonly input = viewChild<ElementRef<HTMLTextAreaElement>>('input');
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

  private readonly injector = inject(Injector);

  constructor() {
    // The open project's planning area follows the saved land location; other screens have none.
    effect(() => {
      const id = projectIdOf(this.url());
      untracked(() => this.loadProjectArea(id));
    });
    // Opening the panel moves focus to the question box.
    effect(() => {
      const box = this.input()?.nativeElement;
      if (box) queueMicrotask(() => box.focus());
    });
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

  private loadProjectArea(id: string | null): void {
    this.store.projectArea.set(null);
    if (!id) return;
    let api: CustomerApi;
    try {
      api = this.injector.get(CustomerApi);
    } catch {
      return;
    }
    api
      .getLand(id)
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((land) => {
        if (projectIdOf(this.url()) === id)
          this.store.projectArea.set(projectPlanningArea(land?.location?.localityName));
      });
  }

  protected close(): void {
    this.store.open.set(false);
    queueMicrotask(() => {
      // The page may have changed since opening: fall back to the trigger now on screen.
      const opener = this.store.opener;
      const target = opener?.isConnected
        ? opener
        : document.querySelector<HTMLElement>('bm-ai-agent button');
      target?.focus();
    });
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
