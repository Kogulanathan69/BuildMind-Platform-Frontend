import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon } from '../../../shared/ui/icon/icon';
import { IconName } from '../../../shared/ui/icon/icon-paths';

export interface ProviderCard {
  readonly id: 'model' | 'stt' | 'tts';
  readonly label: string;
  readonly icon: IconName;
  /** What the server reported; never assumed. */
  readonly value: string;
  readonly state: 'ok' | 'down' | 'checking';
  readonly title?: string;
  /** Test id for the value, only once the server has answered. */
  readonly valueTestId?: string | null;
}

/** The three AI service cards at the top of the BuildMind AI panel. */
@Component({
  selector: 'bm-ai-status-cards',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0.5rem;
    }
    .card {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      min-width: 0;
      border: 1px solid var(--color-border);
      border-radius: 0.9rem;
      background: color-mix(in srgb, var(--color-surface) 70%, transparent);
      padding: 0.5rem 0.6rem;
    }
    .dot {
      width: 0.45rem;
      height: 0.45rem;
      flex: none;
      border-radius: 9999px;
      background: var(--color-muted);
    }
    [data-state='ok'] .dot {
      background: var(--color-success);
      box-shadow: 0 0 6px var(--color-success);
    }
    [data-state='down'] .dot {
      background: var(--color-warning);
    }
    @media (width < 30rem) {
      .card bm-icon {
        display: none;
      }
    }
  `,
  template: `
    @for (c of cards(); track c.id) {
      <div
        class="card"
        [attr.data-state]="c.state"
        [attr.data-testid]="'status-' + c.id"
        [title]="c.title ?? ''"
      >
        <bm-icon class="shrink-0 text-accent" [name]="c.icon" [size]="20" />
        <div class="min-w-0 flex-1">
          <p class="flex items-center gap-1.5 text-[0.68rem] leading-tight text-muted">
            <span class="truncate">{{ c.label }}</span>
            <span class="dot" aria-hidden="true"></span>
          </p>
          <p
            class="truncate text-[0.72rem] leading-tight font-semibold text-text"
            [attr.data-testid]="c.valueTestId ?? null"
          >
            {{ c.value }}
          </p>
        </div>
      </div>
    }
  `,
})
export class AiStatusCards {
  readonly cards = input.required<readonly ProviderCard[]>();
}
