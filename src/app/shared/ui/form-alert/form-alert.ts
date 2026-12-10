import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Icon } from '../icon/icon';
import { IconName } from '../icon/icon-paths';

export type FormAlertTone = 'error' | 'warning' | 'info' | 'success';

const TONE: Record<FormAlertTone, { icon: IconName; cls: string }> = {
  error: { icon: 'alert-circle', cls: 'border-danger/60 text-danger' },
  warning: { icon: 'alert-triangle', cls: 'border-warning/60 text-warning' },
  info: { icon: 'info', cls: 'border-info/60 text-info' },
  success: { icon: 'check-circle', cls: 'border-success/60 text-success' },
};

/**
 * Message block at the top of a form. Errors use role="alert" so they are announced when they
 * appear; other tones use role="status".
 */
@Component({
  selector: 'bm-form-alert',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './form-alert.html',
  styleUrl: './form-alert.css',
})
export class FormAlert {
  readonly tone = input<FormAlertTone>('error');
  readonly heading = input('');
  readonly message = input.required<string>();
  readonly reference = input<string | undefined>(undefined);
  protected readonly meta = computed(() => TONE[this.tone()]);
}
