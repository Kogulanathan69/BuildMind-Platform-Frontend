import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Page header shared by the Admin screens: eyebrow, title, a description (projected with
 * `bmDescription`) and optional actions (projected with `bmActions`). Decorative imagery sits
 * behind the text and never takes pointer events.
 */
@Component({
  selector: 'bm-admin-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <header class="bm-page-head bm-workspace-banner border-b border-border pb-5">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div class="min-w-0 flex-1">
          @if (eyebrow()) {
            <p class="text-xs font-semibold tracking-widest text-accent uppercase">
              {{ eyebrow() }}
            </p>
          }
          <h1 class="mt-1 text-2xl leading-tight font-bold text-text">{{ title() }}</h1>
          <div class="mt-1 max-w-3xl text-sm text-muted">
            <ng-content select="[bmDescription]" />
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <ng-content select="[bmActions]" />
        </div>
      </div>
    </header>
  `,
})
export class AdminHeader {
  readonly eyebrow = input('');
  readonly title = input.required<string>();
}
