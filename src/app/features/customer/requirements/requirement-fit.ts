import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { displayMeasure } from '../../../shared/format/area.pipe';
import { Capacity } from '../customer-api';

export type CapacityAlternative = Capacity['alternatives'][number];
export type CapacityState = 'idle' | 'checking' | 'ready' | 'unavailable';

const label = (code: string): string => {
  const words = code
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim()
    .toLocaleLowerCase();
  return words ? words[0]!.toLocaleUpperCase() + words.slice(1) : code;
};

/** Short, customer-facing reason a "+" (or a space / floor change) is locked. Codes come from the server. */
export function capacityReason(code: string | null | undefined): string | null {
  switch (code) {
    case null:
    case undefined:
      return null;
    case 'NO_SPACE_LEFT':
      return 'No space left on your buildable area';
    case 'AT_MAXIMUM':
      return 'Maximum for this plan reached';
    case 'ALREADY_EXCEEDS':
      return 'Current selection already exceeds the buildable area';
    case 'REQUIRES_UPPER_FLOOR':
      return 'Needs 2 or more floors (sits on an upper floor)';
    case 'REQUIRES_MULTIPLE_FLOORS':
      return 'Needs 2 or more floors';
    case 'ADDED_AUTOMATICALLY':
      return 'Added automatically for multi-floor homes';
    case 'UNSUPPORTED_ROOM_TYPE':
      return 'No verified size rule yet, so it cannot be checked';
    case 'DEPENDENCY_UNMET':
      return 'Fewer floors would leave a balcony or staircase without a floor';
    case 'NOT_CHECKABLE':
      return 'Cannot be checked yet';
    default:
      return null;
  }
}

/**
 * Does the current, unsaved selection fit the confirmed land? Presents the server's what-if capacity (the same
 * feasibility engine, floors and sizing policy used for generation): required area, buildable area, what is left and,
 * when the selection does not fit, complete alternatives that do. It speaks only about geometry; the constraints are
 * synthetic development data until the real rules are approved, and the screen says so.
 */
@Component({
  selector: 'bm-requirement-fit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="mt-4 rounded-lg border border-border/70 bg-bg-deep/60 p-3"
      aria-live="polite"
      data-testid="requirement-fit"
    >
      <h3 class="text-sm font-semibold text-text">Does it fit your land?</h3>
      @if (capacity(); as c) {
        @switch (verdict()) {
          @case ('fits') {
            <p class="mt-1 text-sm font-medium text-success">Fits the buildable area</p>
          }
          @case ('too-large') {
            <p class="mt-1 text-sm font-medium text-warning">Too large for the buildable area</p>
          }
          @case ('dependency') {
            <p class="mt-1 text-sm font-medium text-warning">Needs more floors</p>
          }
          @default {
            <p class="mt-1 text-sm font-medium text-text">Could not be decided</p>
          }
        }
        @if (state() === 'checking') {
          <p class="mt-1 text-[0.7rem] text-muted" role="status">Updating…</p>
        }
        <dl class="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-xs tabular-nums">
          <dt class="text-muted">
            Estimated area needed{{ c.floorCount > 1 ? ' (largest floor)' : '' }}
          </dt>
          <dd class="text-right text-text" data-testid="fit-required">
            {{ area(c.requiredAreaM2) }}
          </dd>
          <dt class="text-muted">Buildable area{{ c.floorCount > 1 ? ' per floor' : '' }}</dt>
          <dd class="text-right text-text" data-testid="fit-buildable">
            {{ area(c.buildableAreaM2) }}
          </dd>
          <dt class="text-muted">Remaining capacity</dt>
          <dd
            class="text-right font-medium"
            [class.text-success]="(c.remainingAreaM2 ?? 0) >= 0"
            [class.text-warning]="(c.remainingAreaM2 ?? 0) < 0"
            data-testid="fit-remaining"
          >
            {{ area(c.remainingAreaM2) }}
          </dd>
          @if (c.floorCount > 1) {
            <dt class="text-muted">All {{ c.floorCount }} floors need</dt>
            <dd class="text-right text-text">
              {{ area(c.requiredTotalM2) }} of {{ area(c.availableTotalM2) }}
            </dd>
          }
          <dt class="text-muted">Land</dt>
          <dd class="text-right text-text">{{ area(c.landAreaM2) }}</dd>
        </dl>
        @for (d of c.dependencies; track d.roomType) {
          <p class="mt-1 text-xs text-warning">
            {{ roomName(d.roomType) }} needs at least {{ d.minimumFloors }} floors. Add a floor or
            remove it.
          </p>
        }
        @if (c.unsupportedRoomTypes.length) {
          <p class="mt-1 text-xs text-muted">
            No verified size rule yet for {{ unsupportedNames() }}, so this selection cannot be
            checked against your land.
          </p>
        }
        @if (blocked()) {
          <p class="mt-2 text-xs text-text">
            You can save this as a draft, but layouts cannot be generated until it fits.
            @if (c.alternatives.length) {
              These selections would fit:
            }
          </p>
          @if (c.alternatives.length) {
            <ul class="mt-1 space-y-1">
              @for (alt of c.alternatives; track alt.summary) {
                <li class="flex flex-wrap items-center justify-between gap-2 text-xs text-text">
                  <span>
                    {{ alt.summary }}
                    @if (alt.requiredAreaM2 !== null) {
                      <span class="text-muted">(needs {{ area(alt.requiredAreaM2) }})</span>
                    }
                  </span>
                  <button
                    type="button"
                    class="rounded-md border border-border px-2 py-0.5 text-[0.7rem] text-accent"
                    (click)="apply.emit(alt)"
                  >
                    Use this
                  </button>
                </li>
              }
            </ul>
          } @else if (c.unsupportedRoomTypes.length === 0) {
            <p class="mt-1 text-xs text-muted">No single change fits. Reduce several selections.</p>
          }
        }
        <p class="mt-2 text-[0.7rem] text-subtle" data-testid="fit-provenance">
          Preliminary planning estimate.
          @if (c.syntheticConstraints) {
            Planning constraints are synthetic development data, not official UDA regulations; the
            real rules are pending human approval.
          } @else {
            Setbacks and rules are not a legal finding.
          }
          @if (c.landMeasurementEstimated) {
            The land boundary scale is estimated, not a verified measurement.
          }
        </p>
      } @else if (state() === 'unavailable') {
        <p class="mt-1 text-xs text-muted" role="status">{{ message() }}</p>
      } @else {
        <p class="mt-1 text-xs text-muted" role="status">Checking your selection…</p>
      }
    </section>
  `,
})
export class RequirementFit {
  readonly capacity = input<Capacity | null>(null);
  readonly state = input<CapacityState>('idle');
  readonly message = input('');
  readonly apply = output<CapacityAlternative>();

  protected readonly area = (value: number | null): string =>
    value === null ? 'not checked' : `${displayMeasure(value)} m²`;
  protected readonly roomName = label;
  protected readonly unsupportedNames = computed(() =>
    (this.capacity()?.unsupportedRoomTypes ?? []).map(label).join(', '),
  );
  protected readonly verdict = computed(() => {
    const c = this.capacity();
    if (!c) return 'unknown';
    if (c.dependencies.length) return 'dependency';
    if (c.status === 'INFEASIBLE') return 'too-large';
    return c.status === 'FEASIBLE' || c.status === 'NEEDS_REVIEW' ? 'fits' : 'unknown';
  });
  /** The selection cannot be generated as it stands (it can still be saved as a draft). */
  protected readonly blocked = computed(() => {
    const v = this.verdict();
    return v === 'too-large' || v === 'dependency' || this.capacity()?.status === 'UNSUPPORTED';
  });
}
