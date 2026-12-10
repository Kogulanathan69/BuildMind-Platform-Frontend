import { ChangeDetectionStrategy, Component } from '@angular/core';
import { WizardLayout } from '../../layouts/wizard-layout/wizard-layout';
import { Button } from '../../shared/ui/button/button';
import { Card } from '../../shared/ui/card/card';
import { Icon } from '../../shared/ui/icon/icon';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { StepItem } from '../../shared/ui/stepper/stepper';

/** DEV ONLY — wizard frame inside the customer layout, with placeholder content. */
@Component({
  selector: 'bm-wizard-preview',
  imports: [WizardLayout, Button, Card, Icon, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './wizard-preview.html',
  styleUrl: './wizard-preview.css',
})
export class WizardPreview {
  protected readonly steps: StepItem[] = [
    {
      id: 'rooms',
      label: 'Ground floor rooms',
      state: 'complete',
      link: '/dev/layouts/customer/wizard',
    },
    { id: 'spaces', label: 'Additional spaces', state: 'complete' },
    { id: 'summary', label: 'Relationships & summary', state: 'current' },
    { id: 'method', label: 'Design method', state: 'upcoming' },
  ];
}
