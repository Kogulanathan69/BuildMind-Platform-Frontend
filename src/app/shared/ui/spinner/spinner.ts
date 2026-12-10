import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Indeterminate spinner. Decorative unless `label` is set (then it is announced as status). */
@Component({
  selector: 'bm-spinner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'inline-flex',
    '[attr.role]': "label() ? 'status' : null",
    '[attr.aria-label]': 'label() || null',
    '[attr.aria-hidden]': "label() ? null : 'true'",
  },
  templateUrl: './spinner.html',
  styleUrl: './spinner.css',
})
export class Spinner {
  readonly size = input(18);
  readonly label = input('');
}
