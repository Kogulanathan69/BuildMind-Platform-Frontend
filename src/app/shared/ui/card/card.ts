import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type CardVariant = 'default' | 'highlight' | 'flat';

/**
 * Surface container. `highlight` adds the gold outline used for the selected option in the
 * reference screens. Optional heading is rendered as the given heading level for a correct outline.
 */
@Component({
  selector: 'bm-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'hostClass()' },
  templateUrl: './card.html',
  styleUrl: './card.css',
})
export class Card {
  readonly heading = input('');
  readonly subheading = input('');
  readonly level = input<2 | 3 | 4>(2);
  readonly variant = input<CardVariant>('default');
  readonly padding = input<'sm' | 'md' | 'lg'>('md');

  protected readonly hostClass = computed(() => {
    const pad = { sm: 'p-4', md: 'p-5 sm:p-6', lg: 'p-6 sm:p-8' }[this.padding()];
    const look = {
      default: 'surface-card',
      highlight: 'surface-card border-accent shadow-glow',
      flat: 'block rounded-lg border border-border bg-surface-raised',
    }[this.variant()];
    return `block ${look} ${pad}`;
  });
}
