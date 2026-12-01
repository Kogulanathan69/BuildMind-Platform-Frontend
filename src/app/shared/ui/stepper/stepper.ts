import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Icon } from '../icon/icon';

export type StepState = 'complete' | 'current' | 'upcoming' | 'blocked';

export interface StepItem {
  readonly id: string;
  readonly label: string;
  readonly state: StepState;
  /** Only completed steps may link back. Mandatory steps cannot be skipped forward. */
  readonly link?: string;
}

/**
 * Wizard progress. Full horizontal list from 768px; a compact "Step 3 of 9" summary below that.
 * The state for each step must come from the backend project stage, not from the browser.
 */
@Component({
  selector: 'bm-stepper',
  imports: [RouterLink, NgTemplateOutlet, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './stepper.html',
  styleUrl: './stepper.css',
})
export class Stepper {
  readonly steps = input.required<readonly StepItem[]>();
  readonly label = input('Progress');

  protected readonly currentIndex = computed(() =>
    Math.max(
      0,
      this.steps().findIndex((s) => s.state === 'current'),
    ),
  );
  protected readonly current = computed(() => this.steps()[this.currentIndex()]);

  protected circleClass(state: StepState): string {
    return {
      complete: 'border-success bg-success text-on-accent',
      current: 'border-accent bg-accent text-on-accent',
      upcoming: 'border-border-strong text-muted',
      blocked: 'border-border text-subtle',
    }[state];
  }

  protected labelClass(state: StepState): string {
    return state === 'current'
      ? 'font-semibold text-text'
      : state === 'complete'
        ? 'text-text'
        : 'text-muted';
  }

  protected stateText(state: StepState): string {
    return {
      complete: 'completed',
      current: 'current step',
      upcoming: 'not started',
      blocked: 'locked',
    }[state];
  }
}
