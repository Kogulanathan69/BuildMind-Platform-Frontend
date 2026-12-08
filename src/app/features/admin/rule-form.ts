import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RegulationApi, RegulationDocument } from './regulation-api';
import { RuleVersion } from './rule-v3-api';

/** The unit and comparison each category must be expressed in (bm-rule/3.0 refuses any other combination). */
export const CATEGORY_RULES: Readonly<Record<string, { unit: string; operator: string }>> = {
  SETBACK_FRONT: { unit: 'm', operator: '>=' },
  SETBACK_REAR: { unit: 'm', operator: '>=' },
  SETBACK_SIDE: { unit: 'm', operator: '>=' },
  ROAD_RESERVATION: { unit: 'm', operator: '>=' },
  PLOT_COVERAGE_MAX: { unit: 'percent', operator: '<=' },
  FLOOR_AREA_RATIO_MAX: { unit: 'ratio', operator: '<=' },
  BUILDING_HEIGHT_MAX: { unit: 'm', operator: '<=' },
  FLOOR_COUNT_MAX: { unit: 'count', operator: '<=' },
  MIN_PLOT_AREA: { unit: 'm2', operator: '>=' },
  MIN_ROOM_AREA: { unit: 'm2', operator: '>=' },
  MIN_ROOM_WIDTH: { unit: 'm', operator: '>=' },
  MIN_STAIR_WIDTH: { unit: 'm', operator: '>=' },
  MIN_PARKING_SPACES: { unit: 'count', operator: '>=' },
};

interface Draft {
  ruleId: string;
  version: number;
  category: string;
  value: number | null;
  jurisdictionIds: string;
  buildingTypes: string;
  roomTypes: string;
  minFloors: number | null;
  maxFloors: number | null;
  minPlotAreaM2: number | null;
  exceptions: string;
  effectiveFrom: string;
  effectiveTo: string;
  documentId: string;
  documentVersion: string;
  issuingAuthority: string;
  pdfPage: number | null;
  clause: string;
  originalText: string;
  reviewerId: string;
  reviewedOn: string;
  evidenceNote: string;
  synthetic: boolean;
}

const EMPTY: Draft = {
  ruleId: '',
  version: 1,
  category: 'SETBACK_FRONT',
  value: null,
  jurisdictionIds: '',
  buildingTypes: '',
  roomTypes: '',
  minFloors: null,
  maxFloors: null,
  minPlotAreaM2: null,
  exceptions: '',
  effectiveFrom: '',
  effectiveTo: '',
  documentId: '',
  documentVersion: '',
  issuingAuthority: '',
  pdfPage: null,
  clause: '',
  originalText: '',
  reviewerId: '',
  reviewedOn: '',
  evidenceNote: '',
  synthetic: true,
};

/**
 * Structured registration of a bm-rule/3.0 version (WP13).
 *
 * The form carries the fields the schema defines and fills in only what the schema itself fixes — the unit and the
 * direction of the comparison, which follow from the category. It never supplies a threshold, a date, an authority
 * or a page: an unknown legal value stays empty and the form refuses to submit. The source is an uploaded document
 * and its checksum, so a rule always points at an immutable document version and a page. Publication is not part of
 * this form: a registered version is stored UNPUBLISHED and published by a second administrator.
 */
@Component({
  selector: 'bm-rule-form',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './rule-form.html',
  styleUrl: './rule-form.css',
})
export class RuleForm {
  readonly existing = input<readonly RuleVersion[]>([]);
  readonly busy = input(false);
  readonly submitted = output<Record<string, unknown>>();

  private readonly regulations = inject(RegulationApi);

  protected readonly draft = signal<Draft>({ ...EMPTY });
  protected readonly documents = signal<readonly RegulationDocument[]>([]);
  protected readonly documentError = signal<string | null>(null);
  protected readonly advanced = signal(false);
  protected readonly importError = signal<string | null>(null);
  protected readonly categories = Object.keys(CATEGORY_RULES);

  constructor() {
    this.regulations.documents().subscribe({
      next: (list) => this.documents.set(list.documents),
      error: () =>
        this.documentError.set(
          'The uploaded regulatory documents could not be listed, so a source document cannot be selected here.',
        ),
    });
  }

  protected readonly unit = computed(() => CATEGORY_RULES[this.draft().category]?.unit ?? '');
  protected readonly operator = computed(
    () => CATEGORY_RULES[this.draft().category]?.operator ?? '',
  );

  protected readonly document = computed(() =>
    this.documents().find((d) => d.documentId === this.draft().documentId),
  );

  /** Everything that stops this draft being registered, in the order a person would fix it. */
  protected readonly problems = computed<readonly string[]>(() => {
    const d = this.draft();
    const out: string[] = [];
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{2,99}$/.test(d.ruleId))
      out.push('Rule identifier is required (3–100 characters).');
    if (!Number.isInteger(d.version) || d.version < 1)
      out.push('Version must be a whole number from 1.');
    if (d.value === null || Number.isNaN(d.value) || d.value < 0)
      out.push('A threshold is required; it is never assumed.');
    if (d.value !== null && this.unit() === 'percent' && (d.value <= 0 || d.value > 100))
      out.push('A coverage limit must be above 0 and at most 100 percent.');
    if (d.value !== null && this.unit() === 'count' && !Number.isInteger(d.value))
      out.push('A count limit must be a whole number.');
    if (!d.jurisdictionIds.trim()) out.push('At least one jurisdiction must be named.');
    if (d.minFloors !== null && d.maxFloors !== null && d.minFloors > d.maxFloors)
      out.push('The storey range is empty: the minimum is above the maximum.');
    if (!d.effectiveFrom) out.push('An effective-from date is required.');
    if (d.effectiveTo && d.effectiveTo <= d.effectiveFrom)
      out.push('Effective-to must be after effective-from.');
    if (!d.documentId) out.push('Select the uploaded source document this rule comes from.');
    if (!d.documentVersion.trim())
      out.push('The source document has no recorded checksum to pin the version to.');
    if (!d.issuingAuthority.trim()) out.push('The issuing authority is required.');
    if (!d.pdfPage || d.pdfPage < 1) out.push('A source page is required.');
    if (!d.originalText.trim()) out.push('Paste the supporting excerpt from that page.');
    if (!d.reviewerId.trim() || !d.reviewedOn) out.push('Reviewer and review date are required.');
    if (!d.evidenceNote.trim()) out.push('A review note recording what was checked is required.');
    if (!d.synthetic)
      out.push(
        'Real rule activation is on hold (STEP 8B / G06): only synthetic test rules can be registered.',
      );
    if (this.existing().some((r) => r.ruleId === d.ruleId && r.version === d.version))
      out.push(`${d.ruleId} version ${d.version} is already stored. Use the next version number.`);
    const conflict = this.existing().find(
      (r) => r.category === d.category && r.publication === 'PUBLISHED' && r.ruleId !== d.ruleId,
    );
    if (conflict)
      out.push(
        `${conflict.ruleId} is already published for ${d.category}; publishing both would conflict.`,
      );
    return out;
  });

  protected readonly payload = computed<Record<string, unknown>>(() => {
    const d = this.draft();
    const list = (text: string) =>
      text
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
    const optional = (text: string) => (list(text).length ? list(text) : null);
    return {
      schemaVersion: 'bm-rule/3.0',
      ruleId: d.ruleId,
      version: d.version,
      category: d.category,
      operator: this.operator(),
      value: d.value ?? 0,
      unit: this.unit(),
      applicability: {
        jurisdictionIds: list(d.jurisdictionIds),
        zones: null,
        buildingUses: null,
        buildingTypes: optional(d.buildingTypes),
        roadClasses: null,
        roomTypes: optional(d.roomTypes),
        minFloors: d.minFloors,
        maxFloors: d.maxFloors,
        minPlotAreaM2: d.minPlotAreaM2,
        maxPlotAreaM2: null,
      },
      exceptions: list(d.exceptions),
      source: {
        documentId: d.documentId,
        documentVersion: d.documentVersion,
        issuingAuthority: d.issuingAuthority,
        pdfPage: d.pdfPage ?? 1,
        clause: d.clause.trim() || null,
        originalText: d.originalText,
      },
      effectiveFrom: d.effectiveFrom,
      effectiveTo: d.effectiveTo || null,
      review: {
        status: 'APPROVED',
        reviewerId: d.reviewerId,
        reviewedOn: d.reviewedOn,
        evidenceNote: d.evidenceNote,
      },
      synthetic: d.synthetic,
    };
  });

  protected readonly preview = computed(() => JSON.stringify(this.payload(), null, 2));

  protected set<K extends keyof Draft>(key: K, value: Draft[K]): void {
    this.draft.update((d) => ({ ...d, [key]: value }));
  }

  protected number(value: string): number | null {
    return value.trim() === '' ? null : Number(value);
  }

  /** Choosing a document fills the fields that document already answers; nothing else is guessed. */
  protected chooseDocument(documentId: string): void {
    const doc = this.documents().find((d) => d.documentId === documentId);
    this.draft.update((d) => ({
      ...d,
      documentId,
      documentVersion: doc?.documentSha256 ?? '',
      issuingAuthority: doc?.authority ?? d.issuingAuthority,
      jurisdictionIds: d.jurisdictionIds || (doc?.jurisdiction ?? ''),
      synthetic: doc ? doc.synthetic : d.synthetic,
    }));
  }

  /** Advanced mode: paste a payload a technical administrator prepared elsewhere. */
  protected importJson(text: string): void {
    this.importError.set(null);
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      this.importError.set('That is not valid JSON.');
      return;
    }
    const source = (parsed['source'] ?? {}) as Record<string, unknown>;
    const applicability = (parsed['applicability'] ?? {}) as Record<string, unknown>;
    const review = (parsed['review'] ?? {}) as Record<string, unknown>;
    const text_ = (value: unknown) => (typeof value === 'string' ? value : '');
    const num = (value: unknown) => (typeof value === 'number' ? value : null);
    const joined = (value: unknown) => (Array.isArray(value) ? value.join(', ') : '');
    this.draft.set({
      ...EMPTY,
      ruleId: text_(parsed['ruleId']),
      version: num(parsed['version']) ?? 1,
      category: text_(parsed['category']) || EMPTY.category,
      value: num(parsed['value']),
      jurisdictionIds: joined(applicability['jurisdictionIds']),
      buildingTypes: joined(applicability['buildingTypes']),
      roomTypes: joined(applicability['roomTypes']),
      minFloors: num(applicability['minFloors']),
      maxFloors: num(applicability['maxFloors']),
      minPlotAreaM2: num(applicability['minPlotAreaM2']),
      exceptions: joined(parsed['exceptions']),
      effectiveFrom: text_(parsed['effectiveFrom']),
      effectiveTo: text_(parsed['effectiveTo']),
      documentId: text_(source['documentId']),
      documentVersion: text_(source['documentVersion']),
      issuingAuthority: text_(source['issuingAuthority']),
      pdfPage: num(source['pdfPage']),
      clause: text_(source['clause']),
      originalText: text_(source['originalText']),
      reviewerId: text_(review['reviewerId']),
      reviewedOn: text_(review['reviewedOn']),
      evidenceNote: text_(review['evidenceNote']),
      synthetic: parsed['synthetic'] === true,
    });
  }

  protected submit(): void {
    if (this.problems().length) return;
    this.submitted.emit(this.payload());
  }

  protected reset(): void {
    this.draft.set({ ...EMPTY });
  }
}
