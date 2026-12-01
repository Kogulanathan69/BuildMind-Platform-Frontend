import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Eyebrow + heading + intro used by every Home Page section. */
@Component({
  selector: 'bm-section-heading',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block max-w-3xl' },
  templateUrl: './section-heading.section-heading.html',
  styleUrl: './section-heading.section-heading.css',
})
export class SectionHeading {
  readonly eyebrow = input.required<string>();
  readonly heading = input.required<string>();
  readonly intro = input('');
  readonly headingId = input.required<string>();
}

/** Small label that marks example content as illustrative. */
@Component({
  selector: 'bm-illustrative-tag',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './section-heading.illustrative-tag.html',
  styleUrl: './section-heading.illustrative-tag.css',
})
export class IllustrativeTag {}
