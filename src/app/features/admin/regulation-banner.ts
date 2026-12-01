import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Shown on every regulation review screen. Extracted rules are unverified drafts, never regulations. */
@Component({
  selector: 'bm-regulation-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './regulation-banner.html',
  styleUrl: './regulation-banner.css',
})
export class RegulationBanner {}
