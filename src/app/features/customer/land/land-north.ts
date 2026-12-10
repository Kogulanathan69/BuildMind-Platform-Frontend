import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  CustomerApi,
  type LandGeometry,
  type LandOrientation,
  type NorthSource,
} from '../customer-api';

const DIRECTIONS = [
  [0, 'Up'],
  [45, 'Up and right'],
  [90, 'Right'],
  [135, 'Down and right'],
  [180, 'Down'],
  [225, 'Down and left'],
  [270, 'Left'],
  [315, 'Up and left'],
] as const;

/** North on the confirmed land. It is only ever what the customer confirmed; otherwise it is not established. */
@Component({
  selector: 'bm-land-north',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="rounded-xl border border-border/80 bg-bg-deep/60 p-3.5"
      aria-labelledby="north-heading"
    >
      <h3 id="north-heading" class="text-sm font-semibold text-text">North direction</h3>
      <p class="text-text-muted mt-1 text-sm" data-testid="north-state">{{ summary() }}</p>
      <div class="mt-2 flex flex-wrap items-end gap-2">
        <label class="text-text-muted text-sm">
          North points (on your boundary drawing)
          <select
            class="mt-1 block rounded-lg border border-border bg-bg-deep px-2 py-1.5 text-text"
            data-testid="north-select"
            (change)="choose($any($event.target).value)"
          >
            <option value="" [selected]="bearing() === null">Not established</option>
            @for (d of directions; track d[0]) {
              <option [value]="d[0]" [selected]="bearing() === d[0]">{{ d[1] }}</option>
            }
          </select>
        </label>
        <label class="text-text-muted text-sm">
          or degrees clockwise from the top
          <input
            type="number"
            min="0"
            max="359.9"
            step="any"
            class="mt-1 block w-32 rounded-lg border border-border bg-bg-deep px-2 py-1.5 text-text"
            data-testid="north-degrees"
            [value]="bearing() ?? ''"
            (change)="choose($any($event.target).value)"
          />
        </label>
      </div>
      @if (problem()) {
        <p class="mt-2 text-sm text-warning" role="alert">{{ problem() }}</p>
      }
    </section>
  `,
})
export class LandNorth {
  readonly projectId = input.required<string>();
  readonly land = input.required<LandGeometry>();

  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly state = signal<LandOrientation | null>(null);
  private shape = '';
  protected readonly problem = signal<string | null>(null);
  protected readonly directions = DIRECTIONS;
  protected readonly bearing = computed(() => this.state()?.northBearingDeg ?? null);
  protected readonly summary = computed(() => {
    const bearing = this.bearing();
    if (bearing === null) return 'North not established. Drawings will not show a north arrow.';
    if (this.state()?.source === 'MAP_GRID')
      return 'North is up on your map-located boundary. You can correct it.';
    const source =
      this.state()?.source === 'SURVEY_ARROW'
        ? 'confirmed by you from the survey arrow'
        : 'entered by you';
    return `North is ${Math.round(bearing * 10) / 10}° clockwise from the top of your boundary drawing, ${source}.`;
  });

  constructor() {
    effect(() => {
      const land = this.land();
      untracked(() => this.load(land));
    });
  }

  /** Confirming the land makes a new revision of the same shape, so a confirmed north moves with it. */
  private load(land: LandGeometry): void {
    const shape = JSON.stringify(land.exterior);
    const held = shape === this.shape ? this.state() : null;
    this.shape = shape;
    if (typeof this.api.getLandOrientation !== 'function') return;
    this.api
      .getLandOrientation(this.projectId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (next) => {
          this.state.set(next);
          if (
            held?.northBearingDeg != null &&
            held.source !== 'MAP_GRID' &&
            (next.northBearingDeg == null || next.source === 'MAP_GRID') &&
            held.landRevisionId !== next.landRevisionId
          )
            this.save(held.northBearingDeg, held.source as NorthSource);
        },
        error: () => this.state.set(null),
      });
  }

  protected choose(value: string): void {
    const bearing = value === '' ? null : Number(value);
    if (bearing !== null && !(bearing >= 0 && bearing < 360)) {
      this.problem.set('Enter a direction from 0 to 359.9 degrees.');
      return;
    }
    this.save(bearing, 'CUSTOMER_DECLARED');
  }

  private save(bearing: number | null, source: NorthSource): void {
    const revision = this.state()?.landRevisionId;
    if (!revision) return;
    this.problem.set(null);
    this.api
      .setLandOrientation(this.projectId(), revision, bearing, source)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (next) => this.state.set(next),
        error: () => this.problem.set('North could not be saved. Reload the page and try again.'),
      });
  }
}
