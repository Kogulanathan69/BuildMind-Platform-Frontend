import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { BUILD_ENV } from '../../../core/config/build-env.token';
import { Icon } from '../icon/icon';

/**
 * Permanent banner in the mock build: every number and name on screen is demo data,
 * not a BuildMind result. Never rendered in production or development builds.
 */
@Component({
  selector: 'bm-demo-data-banner',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './demo-data-banner.html',
  styleUrl: './demo-data-banner.css',
})
export class DemoDataBanner {
  protected readonly env = inject(BUILD_ENV);
}
