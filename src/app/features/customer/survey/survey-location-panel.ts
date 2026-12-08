import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
  model,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MapboxGisProvider } from '../../../core/gis/mapbox-provider';
import { RuntimeConfigService } from '../../../core/config/runtime-config.service';
import { SurveyLocationCheck } from '../customer-api';

interface Candidate {
  readonly marker: string;
  readonly level: string;
  readonly name: string;
  readonly lat: number;
  readonly lng: number;
  readonly pinDistance: string | null;
  readonly pinVerdict: string;
}

const metres = (a: { lat: number; lng: number }, b: { lat: number; lng: number }): number => {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
};
const formatDistance = (m: number): string =>
  m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;

export const EXPLANATION_MIN = 10;
export const EXPLANATION_MAX = 500;

const OUTCOMES: Readonly<Record<string, { title: string; tone: string }>> = {
  CONSISTENT: { title: 'Consistent with the survey', tone: 'good' },
  APPROXIMATE_CONSISTENT: { title: 'Approximately consistent with the survey', tone: 'info' },
  POSSIBLE_MATCH: { title: 'Possible match', tone: 'info' },
  POSSIBLE_MISMATCH: { title: 'Possible mismatch', tone: 'warn' },
  CLEAR_MISMATCH: { title: 'Administrative mismatch', tone: 'bad' },
  INSUFFICIENT_INFORMATION: { title: 'Not enough information to compare', tone: 'muted' },
  VALIDATION_UNAVAILABLE: { title: 'Location check unavailable', tone: 'muted' },
  GEOCODING_UNAVAILABLE: { title: 'Pin position could not be compared', tone: 'muted' },
};

const SOURCES: Readonly<Record<string, string>> = {
  SELECTED: 'You selected',
  SURVEY: 'The survey states',
};

/**
 * Does the place the customer selected agree with the place the survey names? Never moves the pin, replaces a
 * boundary or verifies the parcel; a mismatch can be explained, never hidden.
 */
@Component({
  selector: 'bm-survey-location-panel',
  imports: [FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (error(); as message) {
      <p class="text-sm text-warning" role="alert">{{ message }}</p>
    } @else if (check(); as data) {
      <div class="flex flex-wrap items-center gap-2">
        <span class="chip" [class]="'chip chip-' + tone()">{{ title() }}</span>
        <span class="chip chip-muted">Exact parcel: not verified</span>
      </div>
      <ul class="mt-3 space-y-1 text-sm text-text">
        @for (reason of data.comparison.reasons; track $index) {
          <li>{{ reason }}</li>
        }
      </ul>
      @if (
        data.comparison.distanceMetres !== null && data.comparison.distanceMetres !== undefined
      ) {
        <p class="mt-2 text-sm text-muted tabular-nums">
          About {{ data.comparison.distanceMetres }} m between the pin and the coordinates the
          survey states.
        </p>
      }
      <dl class="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        @for (item of data.comparison.evidence; track $index) {
          <dt class="text-muted">{{ sourceLabel(item.source) }} · {{ fieldLabel(item.field) }}</dt>
          <dd class="min-w-0 break-words text-text">{{ item.value }}</dd>
        }
        @if (data.selected; as selected) {
          @if (
            selected.latitude !== null &&
            selected.latitude !== undefined &&
            selected.longitude !== null &&
            selected.longitude !== undefined
          ) {
            <dt class="text-muted">Pin position</dt>
            <dd class="text-text tabular-nums">
              {{ selected.latitude }}, {{ selected.longitude }}
            </dd>
          }
        }
      </dl>
      @if (data.comparison.uncertainty.length) {
        <ul class="mt-3 list-disc space-y-1 pl-5 text-xs text-muted">
          @for (note of data.comparison.uncertainty; track $index) {
            <li>{{ note }}</li>
          }
        </ul>
      }
      @if (data.comparison.requiresAcknowledgement) {
        @if (data.acknowledgement; as acknowledged) {
          <p class="mt-4 border-t border-border pt-3 text-sm text-text">
            You recorded this explanation: “{{ acknowledged.explanation }}” The difference is still
            shown; it has not been resolved.
          </p>
        } @else {
          <div class="mt-4 border-t border-border pt-3">
            <p class="text-sm text-warning">
              Please decide before saving any survey value: change the location, check the document,
              or explain the difference.
            </p>
            <label class="mt-2 block text-xs text-muted">
              Explanation of the difference ({{ EXPLANATION_MIN }}–{{ EXPLANATION_MAX }} characters)
              <textarea
                class="mt-1 min-h-20 w-full rounded-md border border-border bg-surface p-2 text-sm text-text"
                [maxlength]="EXPLANATION_MAX"
                [ngModel]="explanation()"
                (ngModelChange)="explanation.set($event)"
              ></textarea>
            </label>
            @if (explanation().trim().length > 0 && !explanationValid()) {
              <p class="mt-1 text-xs text-warning">
                Write at least {{ EXPLANATION_MIN }} characters.
              </p>
            }
          </div>
        }
      }
      @if (canSuggest()) {
        <div class="mt-4 border-t border-border pt-3">
          <button
            type="button"
            class="rounded-md border border-border px-3 py-1 text-sm text-accent"
            [disabled]="suggesting() || !queries().length"
            (click)="suggest()"
          >
            Suggest a place on the map from this address
          </button>
          @if (suggesting()) {
            <p class="mt-2 text-xs text-muted" role="status">Looking up the address…</p>
          }
          @if (candidates().length) {
            <div class="mt-2 text-sm text-text" role="status">
              <p>
                The map search found {{ candidates().length === 1 ? 'one place' : 'these places' }}
                for the address on the survey. These are approximate address matches, not the exact
                parcel, and nothing is saved until you confirm a pin.
              </p>
              @if (disagreement(); as far) {
                <p class="mt-1 text-xs text-warning">
                  The area search and the road search are about {{ far }} apart, so please check
                  which one is right.
                </p>
              }
              @if (previewUrl(); as src) {
                <img
                  class="mt-2 h-auto w-full max-w-md rounded-md border border-border"
                  [src]="src"
                  width="420"
                  height="240"
                  alt="Suggested places from the address search on a Mapbox map"
                />
              }
              <ul class="mt-2 space-y-2">
                @for (c of candidates(); track c.marker) {
                  <li class="rounded-md border border-border/70 p-2">
                    <span class="font-semibold">{{ c.marker }}</span> · {{ c.level }} match: “{{
                      c.name
                    }}” ({{ c.lat }}, {{ c.lng }})
                    @if (c.pinDistance !== null) {
                      <span class="block text-xs text-muted">
                        {{ c.pinDistance }} from your saved pin ({{ c.pinVerdict }}).
                      </span>
                    } @else {
                      <span class="block text-xs text-muted">No saved pin to compare with.</span>
                    }
                    @if (mapboxMap()) {
                      <a
                        class="mt-1 inline-block text-accent"
                        [routerLink]="['/app/projects', projectId(), 'land']"
                        [queryParams]="{
                          suggestLat: c.lat,
                          suggestLng: c.lng,
                          suggestName: c.name,
                        }"
                        >Use this as my pin starting point</a
                      >
                    }
                  </li>
                }
              </ul>
              @if (!mapboxMap()) {
                <p class="mt-2 text-xs text-muted">
                  Your land map is not a Mapbox map, and Mapbox search results are kept to Mapbox
                  maps. Look at the map above, then find the place yourself in the land step and
                  place your own pin there.
                </p>
              }
            </div>
          }
          @if (suggestMessage(); as note) {
            <p class="mt-2 text-xs text-muted" role="status">{{ note }}</p>
          }
        </div>
      }
      <p class="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <a
          [routerLink]="['/app/projects', projectId(), 'land']"
          [queryParams]="{ survey: surveyId() }"
          >Review the location</a
        >
        <a [routerLink]="['/app/projects', projectId(), 'survey']">Upload another survey</a>
      </p>
    } @else if (loading()) {
      <p class="text-sm text-muted">Checking the location against the survey…</p>
    }
  `,
  styles: `
    .chip {
      border: 1px solid var(--color-border);
      border-radius: 999px;
      padding: 0.125rem 0.625rem;
      font-size: 0.75rem;
    }
    .chip-good {
      border-color: var(--color-success);
      color: var(--color-success);
    }
    .chip-warn {
      border-color: var(--color-warning);
      color: var(--color-warning);
    }
    .chip-bad {
      border-color: var(--color-danger);
      color: var(--color-danger);
    }
    .chip-info {
      border-color: var(--color-accent);
      color: var(--color-accent);
    }
    .chip-muted {
      color: var(--color-muted);
    }
  `,
})
export class SurveyLocationPanel {
  readonly projectId = input.required<string>();
  readonly surveyId = input.required<string>();
  readonly check = input<SurveyLocationCheck | null>(null);
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  /** What the customer wrote to explain a mismatch. */
  readonly explanation = model('');
  protected readonly EXPLANATION_MIN = EXPLANATION_MIN;
  protected readonly EXPLANATION_MAX = EXPLANATION_MAX;
  protected readonly title = computed(
    () => OUTCOMES[this.check()?.comparison.outcome ?? '']?.title ?? 'Location check unavailable',
  );
  protected readonly tone = computed(
    () => OUTCOMES[this.check()?.comparison.outcome ?? '']?.tone ?? 'muted',
  );
  protected readonly explanationValid = computed(() => {
    const length = this.explanation().trim().length;
    return length >= EXPLANATION_MIN && length <= EXPLANATION_MAX;
  });
  private readonly injector = inject(Injector);
  /** The map token, read only when the suggestion is considered; none where runtime config is not available. */
  private provider(): string {
    try {
      return this.injector.get(RuntimeConfigService).config().map.provider;
    } catch {
      return '';
    }
  }
  private token(): string {
    try {
      return this.injector.get(RuntimeConfigService).config().map.publicToken;
    } catch {
      return '';
    }
  }
  protected readonly suggesting = signal(false);
  protected readonly candidates = signal<readonly Candidate[]>([]);
  protected readonly suggestMessage = signal<string | null>(null);
  /** Offered only where a Mapbox token is configured. Google geocoding stays off. Never runs by itself. */
  protected readonly canSuggest = computed(
    () => this.token().length > 0 && this.queries().length > 0,
  );
  /** True only when the land map is itself a Mapbox map: search results are not carried onto other providers' maps. */
  protected readonly mapboxMap = computed(() => this.provider() === 'mapbox');
  /** What the survey states, never anything the system added: the area first, then the road within it. */
  protected readonly queries = computed((): readonly { level: string; text: string }[] => {
    const items = this.check()?.comparison.evidence ?? [];
    const pick = (field: string) =>
      items.find((i) => i.source === 'SURVEY' && i.field === field)?.value;
    const [street, village, district] = [pick('street'), pick('village'), pick('district')];
    const area = [village, district].filter((p): p is string => !!p);
    const out: { level: string; text: string }[] = [];
    if (area.length >= 2) out.push({ level: 'Area', text: area.join(', ') });
    if (street && area.length >= 1) out.push({ level: 'Road', text: [street, ...area].join(', ') });
    return out;
  });
  private readonly savedPin = computed(() => {
    const s = this.check()?.selected;
    return s && typeof s.latitude === 'number' && typeof s.longitude === 'number'
      ? { lat: s.latitude, lng: s.longitude }
      : null;
  });
  protected readonly disagreement = computed(() => {
    const [a, b] = this.candidates();
    return a && b && metres(a, b) > 3000 ? formatDistance(metres(a, b)) : null;
  });
  protected readonly previewUrl = computed(() => {
    const list = this.candidates();
    if (!list.length) return null;
    const pins = list.map((c) => `pin-s-${c.marker.toLowerCase()}+d33(${c.lng},${c.lat})`);
    const saved = this.savedPin();
    if (saved) pins.push(`pin-s-p+36c(${saved.lng},${saved.lat})`);
    return `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/${pins.join(',')}/auto/420x240?padding=40&access_token=${encodeURIComponent(this.token())}`;
  });
  protected async suggest(): Promise<void> {
    if (!this.queries().length || this.suggesting()) return;
    this.suggesting.set(true);
    this.candidates.set([]);
    this.suggestMessage.set(null);
    try {
      const provider = new MapboxGisProvider(this.token(), (...a) => fetch(...a));
      const found: Candidate[] = [];
      let failed = 0;
      for (const q of this.queries()) {
        try {
          const place = await provider.geocode(q.text, {});
          if (!place) continue;
          const point = { lat: place.point.lat, lng: place.point.lng };
          // The same place found twice is shown once.
          if (found.some((c) => metres(c, point) < 300)) continue;
          const pin = this.savedPin();
          const d = pin ? metres(pin, point) : null;
          found.push({
            marker: found.length ? 'B' : 'A',
            level: q.level,
            name: place.name,
            ...point,
            pinDistance: d === null ? null : formatDistance(d),
            pinVerdict:
              d === null ? '' : d <= 1500 ? 'close' : d <= 5000 ? 'some distance away' : 'far away',
          });
        } catch {
          failed++;
        }
      }
      this.candidates.set(found);
      if (!found.length)
        this.suggestMessage.set(
          failed
            ? 'The map search is not available right now. Place the pin yourself.'
            : 'The map search found nothing for this address. Place the pin yourself.',
        );
    } finally {
      this.suggesting.set(false);
    }
  }
  protected sourceLabel(source: string): string {
    return SOURCES[source] ?? source;
  }
  protected fieldLabel(field: string): string {
    return field === 'localityName' ? 'area name' : field.replaceAll('_', ' ');
  }
}
