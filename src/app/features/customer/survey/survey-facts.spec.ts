import { SurveyField, SurveyFieldReview } from '../customer-api';
import {
  SUPPLYABLE,
  confirmedArea,
  groupFacts,
  readingCounts,
  surveyFacts,
  surveyState,
} from './survey-facts';

const field = (key: string, value: string, extra: Partial<SurveyField> = {}): SurveyField => ({
  key,
  value,
  original_text: `${key}: ${value}`,
  page_number: 1,
  method: 'PDF_TEXT',
  classification: 'RELIABLE',
  evidence: [],
  warnings: [],
  ...extra,
});

const review = (fields: SurveyFieldReview['fields'], version = 1): SurveyFieldReview => ({
  reviewId: 'r',
  extractionId: 'e',
  surveyId: 's',
  version,
  reviewedBy: 'u',
  createdAtUtc: '2026-12-06T00:00:00Z',
  fields,
  locationAcknowledgement: null,
  note: null,
});

const fields = [
  field('lot_number', '4'),
  field('area_m2', '512.5', { number: 512.5, unit: 'm2' }),
  field('area_perches', '20.26', { number: 20.26, unit: 'perch', method: 'CALCULATED' }),
  field('district', 'Kandy', { classification: 'CONFLICTING', warnings: ['Two readings.'] }),
];

describe('survey facts', () => {
  it('labels extracted, calculated, conflicting and undetected values without confirming any', () => {
    const facts = surveyFacts(fields, ['survey_date'], null);
    const by = (key: string) => facts.find((f) => f.key === key)!;

    expect(by('lot_number')).toMatchObject({
      label: 'Lot number',
      value: '4',
      provenance: 'Extracted',
      review: 'Reliable',
      confirmed: false,
    });
    expect(by('area_perches').provenance).toBe('Calculated');
    expect(by('district')).toMatchObject({ review: 'Conflicting', warnings: ['Two readings.'] });
    expect(by('survey_date')).toMatchObject({
      value: null,
      provenance: 'Unavailable',
      review: 'Not detected',
      fieldIndex: null,
    });
  });

  it('keeps the extracted value beside a correction and shows supplied values as entered', () => {
    const facts = surveyFacts(
      fields,
      ['survey_date'],
      review([
        {
          key: 'lot_number',
          fieldIndex: 0,
          action: 'CORRECT',
          extractedValue: '4',
          value: '9',
          basis: 'CUSTOMER_CORRECTED',
        },
        {
          key: 'district',
          fieldIndex: 3,
          action: 'REJECT',
          extractedValue: 'Kandy',
          value: null,
          basis: 'CUSTOMER_REJECTED',
        },
        {
          key: 'survey_date',
          fieldIndex: null,
          action: 'SUPPLY',
          extractedValue: null,
          value: '2020-01-02',
          basis: 'CUSTOMER_SUPPLIED',
        },
      ]),
    );
    const by = (key: string) => facts.find((f) => f.key === key)!;

    expect(by('lot_number')).toMatchObject({
      value: '9',
      extractedValue: '4',
      provenance: 'Corrected',
      confirmed: true,
    });
    expect(by('district')).toMatchObject({ rejected: true, confirmed: false });
    expect(by('survey_date')).toMatchObject({
      value: '2020-01-02',
      provenance: 'Entered',
      confirmed: true,
    });
    expect(facts.filter((f) => f.key === 'survey_date')).toHaveLength(1);
  });

  it('offers a reported area to the land record only after the customer confirmed it', () => {
    expect(confirmedArea(surveyFacts(fields, [], null))).toBeNull();

    const confirmed = surveyFacts(
      fields,
      [],
      review([
        {
          key: 'area_m2',
          fieldIndex: 1,
          action: 'CONFIRM',
          extractedValue: '512.5',
          value: '512.5',
          number: 512.5,
          basis: 'EXTRACTED_VALUE_CONFIRMED',
        },
      ]),
    );
    expect(confirmedArea(confirmed)).toEqual({
      originalValue: 512.5,
      unit: 'M2',
      page: 1,
      text: 'area_m2: 512.5',
    });
  });

  it.each([
    ['Queued', null, false, 'Uploaded'],
    ['Processing', null, false, 'Processing'],
    ['Failed', null, false, 'Extraction failed'],
    ['Completed', { outcome: 'COMPLETED', coverage: 'COMPLETE' }, false, 'Extraction completed'],
    ['Completed', { outcome: 'COMPLETED', coverage: 'PARTIAL' }, false, 'Partial extraction'],
    ['Completed', { outcome: 'NEEDS_REVIEW', coverage: 'PARTIAL' }, false, 'Review required'],
    ['Completed', { outcome: 'FAILED', coverage: 'NONE' }, false, 'Extraction failed'],
    ['Completed', { outcome: 'COMPLETED', coverage: 'PARTIAL' }, true, 'Customer confirmed'],
  ] as const)('names the state of a %s survey', (status, extraction, reviewed, label) => {
    expect(surveyState(status, extraction, reviewed)).toBe(label);
  });
});

describe('grouping facts for the workspace', () => {
  it('puts each fact under the heading a customer looks for and leaves drawing facts out', () => {
    const facts = surveyFacts(
      [
        field('lot_number', '1'),
        field('area_m2', '701.58'),
        field('area_lachchams', '2'),
        field('district', 'Jaffna'),
        field('road', 'Sampleturai Road'),
        field('access_lane', 'Lane'),
      ],
      ['north', 'bearings', 'village'],
      null,
    );
    const groups = groupFacts(facts);
    expect(groups.map((g) => g.id)).toEqual(['plan', 'area', 'location', 'roads']);
    expect(groups.find((g) => g.id === 'area')!.facts.map((f) => f.key)).toEqual([
      'area_m2',
      'area_lachchams',
    ]);
    // A value the document never gave is still listed, as unavailable, so it can be entered.
    expect(groups.find((g) => g.id === 'location')!.facts.map((f) => f.key)).toContain('village');
    expect(groups.flatMap((g) => g.facts).map((f) => f.key)).not.toContain('north');
  });

  it('counts readings without inventing a percentage', () => {
    const facts = surveyFacts(
      [field('lot_number', '1'), field('district', 'x', { classification: 'CONFLICTING' })],
      ['village'],
      null,
    );
    expect(readingCounts(facts)).toEqual({
      Reliable: 1,
      'Needs review': 0,
      Conflicting: 1,
      'Not detected': 1,
    });
  });

  it('allows entering only fields the server accepts', () => {
    expect(SUPPLYABLE.has('area_m2')).toBe(true);
    expect(SUPPLYABLE.has('north')).toBe(false);
    expect(SUPPLYABLE.has('boundary_lengths')).toBe(false);
  });
});
