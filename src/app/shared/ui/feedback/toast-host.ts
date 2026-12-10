import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastKind, ToastService } from '../../../core/feedback/toast.service';
import { Icon } from '../icon/icon';
import { IconName } from '../icon/icon-paths';

const ICON: Record<ToastKind, IconName> = {
  success: 'check-circle',
  info: 'info',
  warning: 'alert-triangle',
  error: 'alert-circle',
};
const TONE: Record<ToastKind, string> = {
  success: 'text-success',
  info: 'text-info',
  warning: 'text-warning',
  error: 'text-danger',
};

/** Renders ToastService toasts and the live regions that announce them to screen readers. */
@Component({
  selector: 'bm-toast-host',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './toast-host.html',
  styleUrl: './toast-host.css',
})
export class ToastHost {
  protected readonly toasts = inject(ToastService);
  protected readonly icon = ICON;
  protected readonly tone = TONE;
}
