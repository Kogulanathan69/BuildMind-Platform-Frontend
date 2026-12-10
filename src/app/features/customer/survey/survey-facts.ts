import { SurveyField, SurveyFieldReview } from '../customer-api';

/** Where a shown value came from. */
export type Provenance = 'Extracted' | 'Entered' | 'Corrected' | 'Calculated' | 'Unavailable';
/** How far the reading can be relied on before the customer looks at it. */
export type ReadingClass = 'Reliable' | 'Needs review' | 'Conflicting' | 'Not detected';

export interface SurveyFact {
  readonly key: string;
  readonly label: string;
  readonly value: string | null;
  readonly extractedValue: string | null;
  readonly number: number | null;
  readonly unit: string | null;
  readonly provenance: Provenance;
  readonly reading: ReadingClass;
  readonly review: ReadingClass;
  readonly confirmed: boolean;
  readonly rejected: boolean;
  /** Position in the stored evidence; null for values the document did not give. */
  readonly fieldIndex: number | null;
  readonly page: number | null;
  readonly method: string | null;
  readonly originalText: string | null;
  readonly region: readonly number[] | null;
  readonly warnings: readonly string[];
}

const LABELS: Readonly<Record<string, string>> = {
  lot_number: 'Lot number',
  survey_plan_number: 'Survey plan number',
  survey_date: 'Survey date',
  land_name: 'Land name',
  earlier_plan_reference: 'Earlier plan reference',
  plan_reference: 'Plan reference',
  area_m2: 'Area (m²)',
  area_ft2: 'Area (ft²)',
  area_perches: 'Area (perches)',
  area_roods: 'Area (roods)',
  area_acres: 'Area (acres)',
  area_hectares: 'Area (hectares)',
  area_lachchams: 'Area (lachchams)',
  area_kulies: 'Area (kulies)',
  area_in_words: 'Extent in words',
  area_unrecognised: 'Area in an unrecognised unit',
  country: 'Country',
  province: 'Province',
  district: 'District',
  ds_division: 'DS division',
  gn_division: 'GN division',
  village: 'Village',
  town: 'Town or city',
  street: 'Street or road address',
  assessment_number: 'Assessment number',
  ward: 'Ward',
  postal_address: 'Postal address',
  local_authority: 'Local authority',
  road: 'Road',
  road_note: 'Road note',
  access_lane: 'Access lane',
  road_authority: 'Road authority named',
  lot_label: 'Lot label on the drawing',
  scale: 'Stated scale',
  north: 'North direction',
  boundary_lengths: 'Boundary lengths',
  bearings: 'Bearings',
  coordinates: 'Coordinates',
};

export function factLabel(key: string): string {
  return LABELS[key] ?? key.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
}

const READING: Readonly<Record<string, ReadingClass>> = {
  RELIABLE: 'Reliable',
  NEEDS_REVIEW: 'Needs review',
  CONFLICTING: 'Conflicting',
};

/** Merges what the document said with what the customer decided. Extracted values are never overwritten. */
export function surveyFacts(
  fields: readonly SurveyField[],
  notDetected: readonly string[],
  review: SurveyFieldReview | null,
): SurveyFact[] {
  const decisions = review?.fields ?? [];
  const facts: SurveyFact[] = fields.map((field, fieldIndex) => {
    const decision = decisions.find((d) => d.key === field.key && d.fieldIndex === fieldIndex);
    const rejected = decision?.action === 'REJECT';
    const corrected = decision?.action === 'CORRECT';
    const reading = READING[field.classification] ?? 'Needs review';
    return {
      key: field.key,
      label: factLabel(field.key),
      value: corrected ? (decision.value ?? null) : field.value,
      extractedValue: field.value,
      number: corrected ? (decision.number ?? null) : (field.number ?? null),
      unit: field.unit ?? null,
      provenance: corrected
        ? 'Corrected'
        : field.method === 'CALCULATED'
          ? 'Calculated'
          : 'Extracted',
      reading,
      review: reading,
      confirmed: !!decision && !rejected,
      rejected,
      fieldIndex,
      page: field.page_number,
      method: field.method,
      originalText: field.original_text,
      region: field.region ?? null,
      warnings: field.warnings ?? [],
    };
  });

  const supplied = decisions.filter((d) => d.action === 'SUPPLY');
  for (const decision of supplied) {
    facts.push({
      ...missing(decision.key),
      value: decision.value ?? null,
      number: decision.number ?? null,
      unit: decision.unit ?? null,
      provenance: 'Entered',
      confirmed: true,
    });
  }
  for (const key of notDetected) {
    if (!facts.some((fact) => fact.key === key)) facts.push(missing(key));
  }
  return facts;
}

function missing(key: string): SurveyFact {
  return {
    key,
    label: factLabel(key),
    value: null,
    extractedValue: null,
    number: null,
    unit: null,
    provenance: 'Unavailable',
    reading: 'Not detected',
    review: 'Not detected',
    confirmed: false,
    rejected: false,
    fieldIndex: null,
    page: null,
    method: null,
    originalText: null,
    region: null,
    warnings: [],
  };
}

export interface ConfirmedArea {
  readonly originalValue: number;
  readonly unit: 'M2' | 'FT2';
  readonly page: number | null;
  readonly text: string | null;
}

/** The reported area the land record may carry: only one the customer confirmed, corrected or entered. */
export function confirmedArea(facts: readonly SurveyFact[]): ConfirmedArea | null {
  for (const [key, unit] of [
    ['area_m2', 'M2'],
    ['area_ft2', 'FT2'],
  ] as const) {
    const matches = facts.filter((f) => f.key === key && f.confirmed && (f.number ?? 0) > 0);
    // Two confirmed values that disagree are not a confirmation.
    if (matches.length === 0 || new Set(matches.map((f) => f.number)).size > 1) continue;
    const fact = matches[0]!;
    return { originalValue: fact.number!, unit, page: fact.page, text: fact.originalText };
  }
  return null;
}

export type SurveyState =
  | 'Uploaded'
  | 'Processing'
  | 'Extraction completed'
  | 'Partial extraction'
  | 'Review required'
  | 'Extraction failed'
  | 'Customer confirmed';

export function surveyState(
  processingStatus: string,
  extraction: { readonly outcome: string; readonly coverage?: string } | null,
  reviewed: boolean,
): SurveyState {
  const status = processingStatus.toLowerCase();
  if (status === 'failed' || extraction?.outcome === 'FAILED') return 'Extraction failed';
  if (!extraction) return status === 'processing' ? 'Processing' : 'Uploaded';
  if (reviewed) return 'Customer confirmed';
  if (extraction.outcome === 'NEEDS_REVIEW') return 'Review required';
  if (extraction.coverage && extraction.coverage !== 'COMPLETE') return 'Partial extraction';
  return 'Extraction completed';
}

/** Fields a customer may enter when the document did not give them (the server accepts exactly these). */
export const SUPPLYABLE: ReadonlySet<string> = new Set([
  'area_m2',
  'area_ft2',
  'area_perches',
  'area_roods',
  'area_acres',
  'area_hectares',
  'area_lachchams',
  'area_kulies',
  'lot_number',
  'survey_plan_number',
  'survey_date',
  'country',
  'province',
  'district',
  'ds_division',
  'gn_division',
  'village',
  'town',
  'street',
  'assessment_number',
  'ward',
  'postal_address',
  'local_authority',
  'road',
  'access_lane',
]);

export interface FactGroup {
  readonly id: string;
  readonly title: string;
  readonly facts: readonly SurveyFact[];
}

const GROUPS: readonly { id: string; title: string; match: (key: string) => boolean }[] = [
  {
    id: 'plan',
    title: 'Plan and lot',
    match: (k) =>
      [
        'lot_number',
        'survey_plan_number',
        'survey_date',
        'land_name',
        'earlier_plan_reference',
        'plan_reference',
        'lot_label',
        'scale',
      ].includes(k),
  },
  { id: 'area', title: 'Area as reported', match: (k) => k.startsWith('area_') },
  {
    id: 'location',
    title: 'Administrative location',
    match: (k) =>
      [
        'country',
        'province',
        'district',
        'ds_division',
        'gn_division',
        'village',
        'town',
        'street',
        'assessment_number',
        'ward',
        'postal_address',
        'local_authority',
      ].includes(k),
  },
  {
    id: 'roads',
    title: 'Roads and access',
    match: (k) => k.startsWith('road') || k === 'access_lane',
  },
];

/** Facts under the headings a customer reads them by. Drawing facts (north, bearings, lengths) are shown with the drawing. */
export function groupFacts(facts: readonly SurveyFact[]): FactGroup[] {
  return GROUPS.map((group) => ({
    id: group.id,
    title: group.title,
    facts: facts.filter((fact) => group.match(fact.key)),
  })).filter((group) => group.facts.length > 0);
}

/** How many facts are in each reading class, for the summary. */
export function readingCounts(facts: readonly SurveyFact[]): Record<ReadingClass, number> {
  const counts: Record<ReadingClass, number> = {
    Reliable: 0,
    'Needs review': 0,
    Conflicting: 0,
    'Not detected': 0,
  };
  for (const fact of facts) counts[fact.reading]++;
  return counts;
}
