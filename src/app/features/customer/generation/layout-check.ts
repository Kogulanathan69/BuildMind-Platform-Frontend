import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { Subscription } from 'rxjs';
import {
  CapacityAlternative,
  CustomerApi,
  LayoutCheckAnswer,
  LayoutSelection,
} from '../customer-api';

/**
 * Can a layout actually be drawn? A dry run of the layout engine on the selection (nothing saved, no
 * credit used). Enough area alone is never shown as "feasible": until the engine answers, it is
 * "not checked".
 */
@Component({
  selector: 'bm-layout-check',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="mt-3 rounded-lg border border-border/70 bg-bg-deep/60 p-3"
      aria-live="polite"
      data-testid="layout-check"
    >
      @if (checking()) {
        <p class="text-sm text-muted" role="status">Checking whether a layout can be drawn…</p>
      } @else if (answer(); as a) {
        @switch (a.geometry) {
          @case ('VERIFIED') {
            <p class="text-sm font-medium text-success">
              Layout verified: {{ a.layouts }} {{ a.layouts === 1 ? 'layout' : 'layouts' }} can be
              drawn
            </p>
          }
          @case ('INFEASIBLE') {
            <p class="text-sm font-medium text-warning">
              No layout can be drawn for this selection
            </p>
            <p class="mt-1 text-xs text-muted">
              The rooms cannot be arranged inside the shape of your buildable area.
              {{ a.alternatives.length ? 'These changes were checked and do fit:' : '' }}
            </p>
            @for (alternative of a.alternatives; track alternative.summary) {
              <button
                type="button"
                data-testid="layout-alternative"
                class="mt-2 mr-2 rounded-pill border border-border px-3 py-1 text-xs text-text hover:border-accent"
                (click)="apply.emit(alternative)"
              >
                {{ alternative.summary }}
              </button>
            }
          }
          @default {
            <p class="text-sm font-medium text-text">Layout not checked</p>
            <p class="mt-1 text-xs text-muted">
              This could not be decided now. Generating layouts gives the answer.
            </p>
          }
        }
      } @else {
        <p class="text-sm font-medium text-text">Layout not checked yet</p>
      }
      @if (!checking()) {
        <button
          type="button"
          class="mt-2 text-xs font-semibold text-accent underline"
          (click)="run()"
        >
          {{ answer() ? 'Check again' : 'Check layout now' }}
        </button>
      }
    </section>
  `,
})
export class LayoutCheck {
  readonly projectId = input.required<string>();
  readonly selection = input.required<LayoutSelection>();
  readonly delayMs = input(800);
  readonly apply = output<CapacityAlternative>();

  private readonly api = inject(CustomerApi);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private request: Subscription | null = null;
  protected readonly checking = signal(false);
  protected readonly answer = signal<LayoutCheckAnswer | null>(null);
  /** A new object with the same content is the same question. */
  private readonly question = computed(() => JSON.stringify([this.projectId(), this.selection()]));

  constructor() {
    effect(() => {
      this.question();
      untracked(() => {
        this.stop();
        this.answer.set(null);
        this.timer = setTimeout(() => this.run(), this.delayMs());
      });
    });
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  protected run(): void {
    this.stop();
    if (typeof this.api.layoutCheck !== 'function') return;
    this.checking.set(true);
    this.request = this.api.layoutCheck(this.projectId(), this.selection()).subscribe({
      next: (answer) => {
        this.answer.set(answer);
        this.checking.set(false);
      },
      error: () => {
        this.answer.set({
          geometry: 'NOT_CHECKED',
          layouts: 0,
          reasonCode: null,
          alternatives: [],
        });
        this.checking.set(false);
      },
    });
  }

  private stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.request?.unsubscribe();
    this.checking.set(false);
  }
}
