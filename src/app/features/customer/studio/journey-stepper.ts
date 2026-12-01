import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '../../../shared/ui/icon/icon';
import { JourneyStep } from './journey';

/**
 * The six planning steps as a horizontal stepper (wraps to a 3×2 grid on small screens). Done steps
 * show a tick, the current step is gold; each step links to the page where it is done.
 */
@Component({
  selector: 'bm-journey-stepper',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './journey-stepper.html',
  styleUrl: './journey-stepper.css',
})
export class JourneyStepper {
  readonly steps = input.required<readonly JourneyStep[]>();
  readonly projectId = input.required<string>();
  readonly compact = input(false);
  protected readonly position = computed(() => {
    const steps = this.steps();
    const i = steps.findIndex((s) => s.current);
    return { index: i < 0 ? steps.length : i + 1, total: steps.length };
  });

  protected link(step: JourneyStep): string[] {
    return step.segment
      ? ['/app/projects', this.projectId(), step.segment]
      : ['/app/projects', this.projectId()];
  }

  protected state(step: JourneyStep): string {
    return step.done ? 'completed' : step.current ? 'current step' : 'not started';
  }
}
