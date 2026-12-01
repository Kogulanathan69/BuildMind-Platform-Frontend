import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** First focusable element on every page: jumps keyboard users past the navigation. */
@Component({
  selector: 'bm-skip-link',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './skip-link.html',
  styleUrl: './skip-link.css',
})
export class SkipLink {
  readonly target = input('main-content');

  protected focusTarget(event: Event): void {
    const el = document.getElementById(this.target());
    if (!el) return;
    event.preventDefault();
    el.focus();
  }
}
