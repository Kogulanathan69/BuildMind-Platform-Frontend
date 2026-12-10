import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export interface AdminStat {
  readonly label: string;
  readonly value: number | string;
  /** One of the Admin tint tokens: blue, purple, copper, emerald, amber, pink. */
  readonly tint?: 'blue' | 'purple' | 'copper' | 'emerald' | 'amber' | 'pink';
  readonly hint?: string;
}

/** A row of summary cards. Values must come from loaded data; this component never invents any. */
@Component({
  selector: 'bm-admin-stats',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <dl class="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="stats">
      @for (s of stats(); track s.label) {
        <div class="bm-stat" [style.--tint]="'var(--admin-' + (s.tint ?? 'purple') + ')'">
          <dd class="bm-metric-value">{{ s.value }}</dd>
          <dt class="bm-metric-label">{{ s.label }}</dt>
          @if (s.hint) {
            <p class="mt-1 text-xs text-muted">{{ s.hint }}</p>
          }
        </div>
      }
    </dl>
  `,
})
export class AdminStats {
  readonly stats = input.required<readonly AdminStat[]>();
}
