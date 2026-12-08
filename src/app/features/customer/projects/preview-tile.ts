import { MeasurePipe } from '../../../shared/format/area.pipe';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { PlanCanvas } from '../plans/plan-canvas';
import { ProjectCard } from './project-preview';

/** Ivory drawing tile of a project: only the saved plan or parcel is drawn. */
@Component({
  selector: 'bm-preview-tile',
  imports: [MeasurePipe, PlanCanvas],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <figure
      class="flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-lg bg-paper p-1.5 text-center text-ink"
    >
      @if (item().plan; as plan) {
        <bm-plan-canvas
          [floor]="plan.geometry.floors[0]"
          [compact]="true"
          class="block w-full"
          [style.--bm-plan-preview-height]="height()"
          label="Confirmed floor plan thumbnail"
        />
        @if (captions()) {
          <figcaption class="mt-1 text-[0.65rem] font-medium">
            Confirmed plan · Revision {{ plan.versionNumber }}
          </figcaption>
        }
      } @else if (item().plot; as plot) {
        <svg
          class="block w-full"
          [style.height]="height()"
          role="img"
          aria-label="Saved plot boundary"
          [attr.viewBox]="plot.viewBox"
        >
          <polygon
            [attr.points]="plot.points"
            fill="currentColor"
            fill-opacity="0.12"
            stroke="currentColor"
            stroke-width="1.5"
            vector-effect="non-scaling-stroke"
          />
        </svg>
        @if (captions()) {
          <figcaption class="mt-1 text-[0.65rem] font-medium">
            {{ plot.areaM2 | measure }} m² plot
          </figcaption>
        }
      } @else {
        <figcaption class="text-[0.7rem]">No confirmed boundary yet</figcaption>
      }
    </figure>
  `,
})
export class PreviewTile {
  readonly item = input.required<ProjectCard>();
  readonly height = input('6rem');
  readonly captions = input(true);
}
