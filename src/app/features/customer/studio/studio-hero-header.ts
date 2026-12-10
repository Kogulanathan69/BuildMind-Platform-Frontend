import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '../../../shared/ui/icon/icon';
import { AiAgentButton } from '../assistant/ai-agent-button';

/** Page header of the locked studio screens: step eyebrow, title, one line of context, actions. */
@Component({
  selector: 'bm-studio-hero-header',
  imports: [AiAgentButton, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <header
      class="bm-workspace-banner flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4"
    >
      <div class="min-w-0 flex-1 basis-72">
        @if (eyebrow(); as tag) {
          <p class="text-[0.7rem] font-semibold tracking-[0.16em] text-accent uppercase">
            {{ tag }}
          </p>
        }
        <h1 class="mt-0.5 text-2xl font-bold tracking-tight text-text">
          {{ lead() }} {{ accent() }}
        </h1>
        @if (subtitle(); as sub) {
          <p class="mt-1 max-w-2xl text-xs text-muted sm:text-sm">{{ sub }}</p>
        }
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <ng-content />
        <bm-ai-agent />
        @if (backLink(); as link) {
          <a
            [routerLink]="link"
            class="inline-flex shrink-0 items-center gap-1.5 rounded-pill border border-border bg-surface px-3.5 py-1.5 text-xs font-medium text-text no-underline transition hover:border-accent hover:text-accent"
          >
            <bm-icon name="arrow-left" [size]="14" />{{ backLabel() }}
          </a>
        }
      </div>
    </header>
  `,
})
export class StudioHeroHeader {
  readonly eyebrow = input<string | null>(null);
  readonly lead = input<string>('');
  readonly accent = input<string>('');
  readonly subtitle = input<string | null>(null);
  readonly backLink = input<string | readonly string[] | null>(null);
  readonly backLabel = input<string>('Back');
}
