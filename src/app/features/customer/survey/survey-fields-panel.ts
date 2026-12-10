import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Button } from '../../../shared/ui/button/button';
import { SurveyFieldDecision } from '../customer-api';
import { PageRegion } from './survey-document-preview';
import { FactGroup, SUPPLYABLE, SurveyFact } from './survey-facts';

interface Draft {
  readonly action: SurveyFieldDecision['action'];
  readonly value: string;
  readonly acknowledged: boolean;
}

const rowKey = (fact: SurveyFact) => `${fact.key}#${fact.fieldIndex ?? 'entered'}`;

/**
 * What the survey says, field by field, with where it was read. Nothing here is accepted until the customer
 * decides: confirm, correct, reject, or enter what the document did not give.
 */
@Component({
  selector: 'bm-survey-fields-panel',
  imports: [FormsModule, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @for (group of groups(); track group.id) {
      <section
        class="border-t border-border py-4 first:border-t-0 first:pt-0"
        [attr.aria-labelledby]="'group-' + group.id"
      >
        <h3 [id]="'group-' + group.id" class="text-sm font-medium text-text">{{ group.title }}</h3>
        <ul class="mt-3 divide-y divide-border">
          @for (fact of group.facts; track rowKeyOf(fact)) {
            <li class="py-3" [attr.data-field]="fact.key">
              <div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <div class="min-w-0">
                  <p class="text-xs text-muted">{{ fact.label }}</p>
                  @if (fact.value !== null) {
                    <p class="mt-0.5 text-sm font-medium break-words text-text tabular-nums">
                      {{ fact.value }}
                      @if (fact.unit && fact.provenance !== 'Corrected') {
                        <span class="font-normal text-muted"> {{ fact.unit }}</span>
                      }
                    </p>
                  } @else {
                    <p class="mt-0.5 text-sm text-muted">Not found in the document</p>
                  }
                  @if (fact.provenance === 'Corrected' && fact.extractedValue !== null) {
                    <p class="text-xs text-muted">Document said: {{ fact.extractedValue }}</p>
                  }
                </div>
                <div class="flex flex-wrap items-center gap-1.5 text-xs">
                  <span class="chip" [class]="'chip ' + provenanceTone(fact)">{{
                    fact.provenance
                  }}</span>
                  <span class="chip" [class]="'chip ' + readingTone(fact)">{{ fact.reading }}</span>
                  @if (fact.confirmed) {
                    <span class="chip chip-good">Confirmed</span>
                  } @else if (fact.rejected) {
                    <span class="chip chip-bad">Rejected</span>
                  }
                  @if (draftOf(fact); as draft) {
                    <span class="chip chip-info">Unsaved: {{ actionLabel(draft.action) }}</span>
                  }
                </div>
              </div>
              @if (fact.originalText) {
                <p class="mt-1 text-xs break-words text-muted">
                  Read as “{{ fact.originalText }}”
                  @if (fact.page) {
                    · page {{ fact.page }}
                  }
                  @if (fact.method) {
                    · {{ methodLabel(fact.method) }}
                  }
                </p>
              }
              @for (warning of fact.warnings; track $index) {
                <p class="mt-1 text-xs text-warning">{{ warning }}</p>
              }
              <div class="mt-2 flex flex-wrap items-center gap-2 text-sm">
                @if (fact.region && fact.page) {
                  <button
                    type="button"
                    class="link-button"
                    (click)="
                      show.emit({ page: fact.page!, region: fact.region!, label: fact.label })
                    "
                  >
                    Show on page
                  </button>
                }
                @if (fact.fieldIndex !== null) {
                  <button
                    type="button"
                    class="act"
                    [attr.aria-pressed]="draftOf(fact)?.action === 'CONFIRM'"
                    (click)="choose(fact, 'CONFIRM')"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    class="act"
                    [attr.aria-pressed]="draftOf(fact)?.action === 'CORRECT'"
                    (click)="choose(fact, 'CORRECT')"
                  >
                    Correct
                  </button>
                  <button
                    type="button"
                    class="act"
                    [attr.aria-pressed]="draftOf(fact)?.action === 'REJECT'"
                    (click)="choose(fact, 'REJECT')"
                  >
                    Reject
                  </button>
                } @else if (canSupply(fact)) {
                  <button
                    type="button"
                    class="act"
                    [attr.aria-pressed]="draftOf(fact)?.action === 'SUPPLY'"
                    (click)="choose(fact, 'SUPPLY')"
                  >
                    Enter value
                  </button>
                }
                @if (draftOf(fact); as draft) {
                  <button type="button" class="link-button" (click)="clear(fact)">Undo</button>
                }
              </div>
              @if (draftOf(fact); as draft) {
                @if (draft.action === 'CORRECT' || draft.action === 'SUPPLY') {
                  <label class="mt-2 block text-xs text-muted">
                    {{
                      draft.action === 'CORRECT' ? 'Corrected value' : 'Value from your own records'
                    }}
                    for {{ fact.label }}
                    <input
                      class="field-input mt-1"
                      type="text"
                      maxlength="200"
                      [ngModel]="draft.value"
                      (ngModelChange)="edit(fact, $event)"
                    />
                  </label>
                }
                @if (draft.action === 'CONFIRM' && fact.reading === 'Conflicting') {
                  <label class="mt-2 flex items-start gap-2 text-xs text-warning">
                    <input
                      type="checkbox"
                      [ngModel]="draft.acknowledged"
                      (ngModelChange)="acknowledge(fact, $event)"
                    />
                    <span
                      >The document gives conflicting values for this. I have checked it and accept
                      this one.</span
                    >
                  </label>
                }
              }
            </li>
          }
        </ul>
      </section>
    }
    @if (error(); as message) {
      <p class="mt-3 text-sm text-danger" role="alert">{{ message }}</p>
    }
    <div class="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-4">
      <button
        type="button"
        class="act"
        (click)="confirmReliable()"
        [disabled]="reliableCount() === 0"
      >
        Select all reliable values ({{ reliableCount() }})
      </button>
      <button
        bmButton
        type="button"
        [loading]="busy()"
        [disabled]="pending().length === 0 || !complete()"
        (click)="save.emit(pending())"
      >
        Save {{ pending().length }} decision{{ pending().length === 1 ? '' : 's' }}
      </button>
      @if (pending().length > 0 && !complete()) {
        <span class="text-xs text-muted">Enter a value for every correction before saving.</span>
      }
    </div>
  `,
  styles: `
    .chip {
      border: 1px solid var(--color-border);
      border-radius: 999px;
      padding: 0.0625rem 0.5rem;
      white-space: nowrap;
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
    .act {
      border: 1px solid var(--color-border);
      border-radius: 0.375rem;
      padding: 0.25rem 0.75rem;
      min-height: 2rem;
    }
    .act[aria-pressed='true'] {
      border-color: var(--color-accent);
    }
    .act:disabled {
      opacity: 0.45;
    }
    .link-button {
      text-decoration: underline;
      text-underline-offset: 3px;
      color: var(--color-accent);
      min-height: 2rem;
    }
    .field-input {
      width: 100%;
      border: 1px solid var(--color-border);
      border-radius: 0.375rem;
      background: var(--color-surface);
      color: var(--color-text);
      padding: 0.5rem 0.75rem;
    }
  `,
})
export class SurveyFieldsPanel {
  readonly groups = input.required<readonly FactGroup[]>();
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly show = output<PageRegion>();
  readonly save = output<SurveyFieldDecision[]>();
  private readonly drafts = signal<ReadonlyMap<string, Draft>>(new Map());

  protected readonly facts = computed(() => this.groups().flatMap((g) => g.facts));
  protected readonly reliableCount = computed(
    () => this.facts().filter((f) => this.canConfirm(f)).length,
  );
  protected readonly pending = computed<SurveyFieldDecision[]>(() => {
    const out: SurveyFieldDecision[] = [];
    for (const fact of this.facts()) {
      const draft = this.drafts().get(rowKey(fact));
      if (!draft) continue;
      const value = draft.value.trim();
      out.push({
        key: fact.key,
        fieldIndex: fact.fieldIndex,
        action: draft.action,
        ...(draft.action === 'CORRECT' || draft.action === 'SUPPLY' ? { value } : {}),
        ...(draft.action === 'CONFIRM' && draft.acknowledged ? { acknowledgeConflict: true } : {}),
      });
    }
    return out;
  });
  /** Corrections and entries need a value, and a conflicting value needs its acknowledgement. */
  protected readonly complete = computed(() =>
    this.facts().every((fact) => {
      const draft = this.drafts().get(rowKey(fact));
      if (!draft) return true;
      if (draft.action === 'CORRECT' || draft.action === 'SUPPLY')
        return draft.value.trim().length > 0;
      if (draft.action === 'CONFIRM' && fact.reading === 'Conflicting') return draft.acknowledged;
      return true;
    }),
  );

  protected rowKeyOf = rowKey;
  protected draftOf(fact: SurveyFact): Draft | undefined {
    return this.drafts().get(rowKey(fact));
  }
  protected canSupply(fact: SurveyFact): boolean {
    return fact.fieldIndex === null && SUPPLYABLE.has(fact.key) && !fact.confirmed;
  }
  private canConfirm(fact: SurveyFact): boolean {
    return (
      fact.fieldIndex !== null &&
      fact.reading === 'Reliable' &&
      !fact.confirmed &&
      !fact.rejected &&
      !this.drafts().has(rowKey(fact))
    );
  }

  protected choose(fact: SurveyFact, action: Draft['action']): void {
    this.put(fact, {
      action,
      value: action === 'CORRECT' ? (fact.value ?? '') : '',
      acknowledged: false,
    });
  }
  protected edit(fact: SurveyFact, value: string): void {
    const draft = this.draftOf(fact);
    if (draft) this.put(fact, { ...draft, value });
  }
  protected acknowledge(fact: SurveyFact, acknowledged: boolean): void {
    const draft = this.draftOf(fact);
    if (draft) this.put(fact, { ...draft, acknowledged });
  }
  protected clear(fact: SurveyFact): void {
    this.drafts.update((map) => {
      const next = new Map(map);
      next.delete(rowKey(fact));
      return next;
    });
  }
  protected confirmReliable(): void {
    for (const fact of this.facts()) if (this.canConfirm(fact)) this.choose(fact, 'CONFIRM');
  }
  /** Forgets the unsaved choices once they have been recorded. */
  reset(): void {
    this.drafts.set(new Map());
  }
  private put(fact: SurveyFact, draft: Draft): void {
    this.drafts.update((map) => new Map(map).set(rowKey(fact), draft));
  }

  protected provenanceTone(fact: SurveyFact): string {
    return fact.provenance === 'Unavailable' ? 'chip-warn' : '';
  }
  protected readingTone(fact: SurveyFact): string {
    return fact.reading === 'Reliable'
      ? 'chip-good'
      : fact.reading === 'Conflicting'
        ? 'chip-bad'
        : fact.reading === 'Needs review'
          ? 'chip-warn'
          : '';
  }
  protected actionLabel(action: Draft['action']): string {
    return { CONFIRM: 'confirm', CORRECT: 'correct', REJECT: 'reject', SUPPLY: 'enter' }[action];
  }
  protected methodLabel(method: string): string {
    const labels: Record<string, string> = {
      PDF_TEXT: 'text in the PDF',
      OCR: 'text recognised from the image',
      TABLE: 'table in the document',
      CALCULATED: 'calculated',
    };
    return labels[method] ?? method.toLowerCase().replaceAll('_', ' ');
  }
}
