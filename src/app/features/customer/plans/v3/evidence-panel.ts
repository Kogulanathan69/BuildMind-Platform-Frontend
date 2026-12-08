import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { Evidence } from './v3-api';

type Check = Evidence['checks'][number];

/** Every outcome the validator can report, with the words and mark shown for it (never colour alone). */
const OUTCOMES: Readonly<Record<string, { label: string; mark: string; meaning: string }>> = {
  PASS: { label: 'Pass', mark: '✓', meaning: 'The measured value satisfies the stored rule.' },
  FAIL: {
    label: 'Fail',
    mark: '✕',
    meaning: 'The measured value does not satisfy the stored rule.',
  },
  REVIEW_REQUIRED: {
    label: 'Review required',
    mark: '!',
    meaning:
      'A person has to decide this one: the rule applies but the check cannot be made automatically.',
  },
  INSUFFICIENT_EVIDENCE: {
    label: 'Insufficient evidence',
    mark: '?',
    meaning: 'The rule may apply, but the information needed to measure it is not established.',
  },
  NOT_APPLICABLE: {
    label: 'Not applicable',
    mark: '–',
    meaning: 'This rule does not apply to this design.',
  },
};

/**
 * Per-rule regulation evidence for one exact plan revision (WP12).
 *
 * Each check is one card: readable at 360 px and laid out as a row from 768 px up, so nothing is ever clipped and
 * no column — least of all the outcome — can be scrolled out of reach. The outcome is carried by a word and a mark
 * as well as a colour. The revision and geometry hash the evidence belongs to are always on screen, and evidence
 * from another revision is refused by the caller rather than shown as current.
 */
@Component({
  selector: 'bm-evidence-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './evidence-panel.html',
  styleUrl: './evidence-panel.css',
})
export class EvidencePanel {
  readonly evidence = input.required<Evidence>();
  readonly revision = input.required<number>();

  protected readonly outcomeFilter = signal<string>('ALL');
  protected readonly categoryFilter = signal<string>('ALL');
  protected readonly expanded = signal<ReadonlySet<number>>(new Set());

  protected readonly outcomes = computed(() =>
    [...new Set(this.evidence().checks.map((c) => c.outcome))].sort(),
  );

  protected readonly categories = computed(() =>
    [...new Set(this.evidence().checks.map((c) => c.category))].sort(),
  );

  protected readonly shown = computed(() =>
    this.evidence().checks.filter(
      (c) =>
        (this.outcomeFilter() === 'ALL' || c.outcome === this.outcomeFilter()) &&
        (this.categoryFilter() === 'ALL' || c.category === this.categoryFilter()),
    ),
  );

  protected readonly synthetic = computed(() => this.evidence().syntheticEvidence);

  protected label(outcome: string): string {
    return OUTCOMES[outcome]?.label ?? outcome.replaceAll('_', ' ');
  }

  protected mark(outcome: string): string {
    return OUTCOMES[outcome]?.mark ?? '·';
  }

  protected meaning(outcome: string): string {
    return OUTCOMES[outcome]?.meaning ?? '';
  }

  protected tone(outcome: string): string {
    return outcome.toLowerCase().replaceAll('_', '-');
  }

  protected limit(check: Check): string {
    if (check.limit === null || check.limit === undefined) return 'not established';
    return `${check.operator ?? ''} ${check.limit} ${check.unit ?? ''}`.trim();
  }

  protected measured(check: Check): string {
    return check.measured === null || check.measured === undefined
      ? 'not measured'
      : `${check.measured} ${check.unit ?? ''}`.trim();
  }

  protected source(check: Check): string {
    const page = check.sourcePage ? ` p.${check.sourcePage}` : '';
    return check.sourceDocument ? `${check.sourceDocument}${page}` : 'no source document recorded';
  }

  protected isOpen(index: number): boolean {
    return this.expanded().has(index);
  }

  protected toggle(index: number): void {
    this.expanded.update((set) => {
      const next = new Set(set);
      if (!next.delete(index)) next.add(index);
      return next;
    });
  }

  protected count(outcome: string): number {
    return this.evidence().counts[outcome] ?? 0;
  }
}
