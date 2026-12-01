import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RuntimeConfigService } from '../../../core/config/runtime-config.service';
import { Icon } from '../icon/icon';

/**
 * Shown instead of a feature whose configuration is missing (e.g. no API base URL, no map token).
 * Explains the gap honestly rather than failing silently or showing fake data.
 */
@Component({
  selector: 'bm-config-missing',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './config-missing.html',
  styleUrl: './config-missing.css',
})
export class ConfigMissing {
  readonly feature = input.required<string>();
  readonly explanation = input(
    'An administrator needs to provide the required settings before this can be used.',
  );
  /** Show config.json problems (developer-facing; off by default). */
  readonly showDetails = input(false);
  protected readonly config = inject(RuntimeConfigService);
}
