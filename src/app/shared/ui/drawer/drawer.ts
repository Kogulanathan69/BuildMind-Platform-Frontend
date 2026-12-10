import { CdkTrapFocus } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, effect, inject, input, model } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { Icon } from '../icon/icon';

/**
 * Slide-in panel for mobile navigation and editor tool panels.
 * Traps focus while open, closes on Escape or backdrop click, and returns focus to the opener.
 */
@Component({
  selector: 'bm-drawer',
  imports: [CdkTrapFocus, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'open() && close()' },
  templateUrl: './drawer.html',
  styleUrl: './drawer.css',
})
export class Drawer {
  readonly open = model(false);
  readonly label = input.required<string>();
  readonly side = input<'left' | 'right'>('left');

  private readonly document = inject(DOCUMENT);
  private opener: HTMLElement | null = null;

  constructor() {
    effect(() => {
      if (this.open()) {
        this.opener = this.document.activeElement as HTMLElement | null;
        this.document.body.style.overflow = 'hidden';
      } else {
        this.document.body.style.overflow = '';
        this.opener?.focus?.();
        this.opener = null;
      }
    });
  }

  close(): void {
    this.open.set(false);
  }
}
