import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { CustomerApi, ProjectPlan } from '../customer-api';
import { Parcel, parcelOf, siteContextSvg } from './saved-drawings';
import { V3Api } from './v3/v3-api';

/** The saved plan on its land: the same drawing Gallery, Reports and the SVG export show. */
@Component({
  selector: 'bm-site-context',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (src(); as url) {
      <div class="overflow-auto rounded-xl border border-border bg-surface">
        <img
          [src]="url"
          alt="Site context drawing of the saved plan on its land"
          class="mx-auto block max-w-none"
          [style.width.%]="zoom()"
          data-testid="site-context-drawing"
        />
      </div>
      <p class="mt-2 text-xs text-muted">
        Preliminary concept only. The road band marks the side you confirmed; it is not a surveyed
        road and does not establish legal access. Professional review is required.
      </p>
    } @else {
      <p class="rounded-xl border border-border bg-surface p-4 text-sm text-muted" role="status">
        {{ message() }}
      </p>
    }
  `,
})
export class SiteContextView {
  readonly plan = input.required<ProjectPlan>();
  readonly zoom = input(100);
  /** `combined` draws the interior floor plan inside the parcel. */
  readonly view = input<'site' | 'combined'>('site');

  private readonly api = inject(CustomerApi);
  private readonly v3 = inject(V3Api);
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly src = signal<SafeUrl | null>(null);
  protected readonly message = signal('Loading the site drawing…');

  constructor() {
    effect(() => {
      const plan = this.plan();
      untracked(() => void this.load(plan));
    });
    effect(() => {
      const view = this.view();
      const plan = this.plan();
      const parcel = untracked(() => this.parcel);
      if (parcel) untracked(() => this.draw(plan, parcel, view));
    });
  }

  private parcel: Parcel | null = null;

  private draw(plan: ProjectPlan, parcel: Parcel, view: 'site' | 'combined'): void {
    // our own generated SVG (text is escaped), shown as an image
    this.src.set(
      this.sanitizer.bypassSecurityTrustUrl(
        `data:image/svg+xml;charset=utf-8,${encodeURIComponent(siteContextSvg(plan.geometry.floors, parcel, view))}`,
      ),
    );
  }

  private async load(plan: ProjectPlan): Promise<void> {
    this.src.set(null);
    this.parcel = null;
    this.message.set('Loading the site drawing…');
    const parcel = await parcelOf(this.api, plan, this.v3);
    if (this.plan() !== plan) return;
    if (!parcel || !plan.geometry.floors.length) {
      this.message.set(
        'The land has changed since this plan was made, so it is not drawn on the current land.',
      );
      return;
    }
    this.parcel = parcel;
    this.draw(plan, parcel, this.view());
  }
}
