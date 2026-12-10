import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '../../shared/ui/icon/icon';
import { StepItem, Stepper } from '../../shared/ui/stepper/stepper';

/**
 * Page frame for multi-step flows (requirements wizard, generation, editor hand-offs), used
 * inside the customer layout. Matches the reference: back arrow, title, subtitle, optional
 * assistant card, stepper, content, and an action bar (Back / Save draft / Next) that sticks to
 * the bottom of the screen on small devices. Owner: F — Foundation.
 */
@Component({
  selector: 'bm-wizard-layout',
  imports: [RouterLink, Icon, Stepper],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-6' },
  templateUrl: './wizard-layout.html',
  styleUrl: './wizard-layout.css',
})
export class WizardLayout {
  readonly heading = input.required<string>();
  readonly subheading = input('');
  readonly steps = input<readonly StepItem[]>([]);
  readonly stepsLabel = input('Progress');
  readonly backLink = input<string | null>(null);
  readonly backLabel = input('Back');
}
