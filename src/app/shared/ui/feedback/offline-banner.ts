import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { OnlineStatusService } from '../../../core/network/online-status.service';
import { Icon } from '../icon/icon';

@Component({
  selector: 'bm-offline-banner',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './offline-banner.html',
  styleUrl: './offline-banner.css',
})
export class OfflineBanner {
  protected readonly status = inject(OnlineStatusService);
}
