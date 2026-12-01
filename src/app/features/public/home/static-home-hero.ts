import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '../../../shared/ui/icon/icon';
import type { IconName } from '../../../shared/ui/icon/icon-paths';

interface Highlight {
  readonly icon: IconName;
  readonly title: string;
  readonly detail: string;
}

interface JourneyStage {
  readonly icon: IconName;
  readonly title: string;
}

@Component({
  selector: 'bm-static-home-hero',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './static-home-hero.html',
  styleUrl: './static-home-hero.css',
})
export class StaticHomeHero {
  protected readonly highlights: readonly Highlight[] = [
    { icon: 'file-text', title: 'Survey to Plan', detail: 'Extract & interpret' },
    { icon: 'shield', title: 'Regulation Aware', detail: 'Sri Lanka context' },
    { icon: 'sparkles', title: 'AI Assisted', detail: 'Refine with natural language' },
    { icon: 'users', title: 'Professional Review', detail: 'Collaborate & consent' },
  ];

  protected readonly journey: readonly JourneyStage[] = [
    { icon: 'map-pin', title: 'Land Intelligence' },
    { icon: 'file-text', title: 'Blueprint Formation' },
    { icon: 'layers', title: '3D Structure' },
    { icon: 'sparkles', title: 'Material Transformation' },
    { icon: 'check-circle', title: 'Final Experience' },
  ];
}
