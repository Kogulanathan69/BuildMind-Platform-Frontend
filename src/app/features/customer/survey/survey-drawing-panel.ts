import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { SurveyDrawing } from '../customer-api';
import { PageRegion } from './survey-document-preview';

const SCALE_TITLES: Readonly<Record<string, string>> = {
  UNVERIFIED: 'Scale not verified',
  NOT_CALIBRATED: 'Scale not calibrated',
  INCONSISTENT: 'Scale does not agree with the lettered values',
};

/**
 * What the drawing appears to show. Everything is a candidate to review: no value here is a measured boundary,
 * and no outline is placed on the map.
 */
@Component({
  selector: 'bm-survey-drawing-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (drawing(); as data) {
      <p class="rounded-md border border-warning px-3 py-2 text-xs text-warning">
        Draft from the document only. These values are candidates for you to check; they are not a
        confirmed boundary and are not placed on a map.
      </p>

      <h3 class="mt-4 text-sm font-medium text-text">Dimension candidates</h3>
      @if (data.dimensions.length === 0) {
        <p class="mt-1 text-sm text-muted">
          No dimension lines were found on page {{ data.page_number }}.
        </p>
      } @else {
        <ul class="mt-2 divide-y divide-border">
          @for (item of data.dimensions; track $index) {
            <li class="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span>
                @if (item.value !== null && item.value !== undefined) {
                  <strong class="text-text tabular-nums">{{
                    item.original_text ?? item.value
                  }}</strong>
                  <span class="text-muted"> · unit not stated on the drawing</span>
                } @else {
                  <span class="text-warning">Value could not be read reliably</span>
                }
                <span class="block text-xs text-muted">
                  Candidate {{ $index + 1 }}, page {{ data.page_number }}: not confirmed as a
                  boundary side
                </span>
              </span>
              @if (item.region && item.region.length === 4) {
                <button
                  type="button"
                  class="link-button"
                  (click)="
                    show.emit({
                      page: data.page_number,
                      region: item.region!,
                      label: 'Dimension candidate ' + ($index + 1),
                    })
                  "
                >
                  Show on page
                </button>
              }
            </li>
          }
        </ul>
      }

      <h3 class="mt-4 text-sm font-medium text-text">North direction</h3>
      @if (data.north.status === 'CANDIDATE') {
        <p class="mt-1 text-sm text-text">
          An arrow marked north points about
          <span class="tabular-nums">{{ data.north.angle_deg }}°</span> clockwise from the top of
          the page.
          <span class="text-muted"
            >This is relative to the document, not a geographic bearing.</span
          >
        </p>
        @if (data.north.region && data.north.region.length === 4) {
          <button
            type="button"
            class="link-button"
            (click)="
              show.emit({
                page: data.page_number,
                region: data.north.region!,
                label: 'North arrow',
              })
            "
          >
            Show on page
          </button>
        }
      } @else if (data.north.status === 'SYMBOL') {
        <p class="mt-1 text-sm text-text">
          A symbol that looks like a north arrow is drawn on the page, but it is not labelled N, so
          the drawing does not say which end is north.
          <span class="text-muted"
            >It is not a bearing. Enter the north direction yourself in the boundary step.</span
          >
        </p>
        @if (data.north.region && data.north.region.length === 4) {
          <button
            type="button"
            class="link-button"
            (click)="
              show.emit({
                page: data.page_number,
                region: data.north.region!,
                label: 'North arrow symbol',
              })
            "
          >
            Show symbol on page
          </button>
        }
      } @else {
        <p class="mt-1 text-sm text-muted">
          No north arrow could be identified. Enter it in the boundary step if you know it.
        </p>
      }

      <h3 class="mt-4 text-sm font-medium text-text">Scale</h3>
      <p class="mt-1 text-sm text-text">
        {{ scaleTitle() }}
        @if (data.scale.stated) {
          <span class="text-muted"> · stated as {{ data.scale.stated }}</span>
        }
      </p>
      @if (data.scale.warning) {
        <p class="mt-1 text-xs text-warning">{{ data.scale.warning }}</p>
      }

      <h3 class="mt-4 text-sm font-medium text-text">Outline</h3>
      @if (data.outline.status === 'DRAFT_CLOSED') {
        <figure class="mt-2">
          <svg
            viewBox="0 0 1 1"
            class="outline"
            role="img"
            aria-label="Draft outline of the lot, relative to the document"
            preserveAspectRatio="xMidYMid meet"
          >
            <polygon [attr.points]="polygonPoints()" class="outline-shape"></polygon>
          </svg>
          <figcaption class="mt-1 text-xs text-muted">
            Draft outline in the document's own orientation, with
            {{ data.outline.points.length }} corners. Not placed on a map.
          </figcaption>
        </figure>
      } @else {
        <p class="mt-1 text-sm text-muted">
          {{ data.outline.reason ?? 'An outline could not be drawn from this document.' }} Nothing
          was joined up or guessed. You can enter the boundary yourself in the next step.
        </p>
      }
      @for (warning of data.outline.warnings; track $index) {
        <p class="mt-1 text-xs text-warning">{{ warning }}</p>
      }
      @for (note of data.notes ?? []; track $index) {
        <p class="mt-1 text-xs text-muted">{{ note }}</p>
      }
    } @else {
      <p class="text-sm text-muted">
        The drawing was not analysed for this document. Enter the boundary yourself in the next
        step.
      </p>
    }
  `,
  styles: `
    .link-button {
      text-decoration: underline;
      text-underline-offset: 3px;
      color: var(--color-accent);
      min-height: 2rem;
    }
    .outline-shape {
      fill: color-mix(in srgb, var(--color-accent) 18%, transparent);
      stroke: var(--color-accent-strong);
      stroke-width: 0.014;
      stroke-linejoin: round;
    }
    .outline {
      width: 100%;
      max-width: 16rem;
      aspect-ratio: 1;
      background: var(--color-paper);
      border-radius: 0.375rem;
    }
  `,
})
export class SurveyDrawingPanel {
  readonly drawing = input<SurveyDrawing | null>(null);
  readonly show = output<PageRegion>();
  protected readonly scaleTitle = computed(
    () => SCALE_TITLES[this.drawing()?.scale.status ?? ''] ?? 'Scale not verified',
  );
  /** Corners scaled to fill the square, keeping the shape. */
  protected readonly polygonPoints = computed(() => {
    const points = this.drawing()?.outline.points ?? [];
    if (points.length === 0) return '';
    const xs = points.map((p) => p[0]!);
    const ys = points.map((p) => p[1]!);
    const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
    const span = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0) || 1;
    const pad = 0.06;
    const scale = (1 - 2 * pad) / span;
    return points
      .map(
        (p) =>
          `${(pad + (p[0]! - x0) * scale).toFixed(4)},${(pad + (p[1]! - y0) * scale).toFixed(4)}`,
      )
      .join(' ');
  });
}
