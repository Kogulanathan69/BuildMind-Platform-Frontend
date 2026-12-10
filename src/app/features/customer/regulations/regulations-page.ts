import { displayMeasure } from '../../../shared/format/area.pipe';
import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { createLoader } from '../../admin/loader';
import { reviewLabel } from '../../../shared/review-label';
import { Button } from '../../../shared/ui/button/button';
import { EnvelopeView, V3Api } from '../plans/v3/v3-api';
import { AiAgentButton } from '../assistant/ai-agent-button';
import { RegulationRetrievalApi, RetrievalResult } from './regulation-retrieval-api';
@Component({
  selector: 'bm-regulations-page',
  imports: [AiAgentButton, RouterLink, ErrorState, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './regulations-page.html',
  styleUrl: './regulations-page.css',
})
export class RegulationsPage {
  readonly id = input.required<string>();
  private readonly api = inject(V3Api);
  protected readonly label = reviewLabel;
  private readonly retrieval = inject(RegulationRetrievalApi);
  protected readonly query = signal('');
  protected readonly jurisdiction = signal('');
  protected readonly searching = signal(false);
  protected readonly searchError = signal<string | null>(null);
  protected readonly result = signal<RetrievalResult | null>(null);

  /** Cited source passages only. Nothing here is a compliance conclusion or legal verification. */
  protected search(): void {
    const q = this.query().trim();
    if (!q || this.searching()) return;
    this.searching.set(true);
    this.searchError.set(null);
    this.retrieval.retrieve(q.slice(0, 500), this.jurisdiction().trim() || null).subscribe({
      next: (r) => {
        this.result.set(r);
        this.searching.set(false);
      },
      error: () => {
        this.result.set(null);
        this.searchError.set('Source search is unavailable right now.');
        this.searching.set(false);
      },
    });
  }

  protected setQuery(e: Event): void {
    this.query.set((e.target as HTMLInputElement).value);
  }

  protected setJurisdiction(e: Event): void {
    this.jurisdiction.set((e.target as HTMLInputElement).value);
  }

  protected readonly evidence = createLoader(() => this.api.envelope(this.id()));

  /** Envelope figures the server actually returned; absent ones are not listed. */
  protected limits(view: EnvelopeView): readonly { name: string; value: string }[] {
    const e = view.envelope;
    return [
      { name: 'Buildable area', value: e.buildableAreaM2, unit: ' m²' },
      { name: 'Maximum footprint', value: e.maxFootprintM2, unit: ' m²' },
      { name: 'Maximum gross floor area', value: e.maxGrossFloorAreaM2, unit: ' m²' },
      { name: 'Maximum storeys', value: e.maxFloors, unit: '' },
    ].flatMap((row) =>
      row.value === null || row.value === undefined
        ? []
        : [
            {
              name: row.name,
              value: `${typeof row.value === 'number' ? displayMeasure(row.value) : row.value}${row.unit}`,
            },
          ],
    );
  }

  constructor() {
    effect(() => {
      this.id();
      untracked(() => this.evidence.load());
    });
  }
}
