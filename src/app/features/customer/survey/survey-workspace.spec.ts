import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AppError } from '../../../core/api/app-error';
import { CustomerApi } from '../customer-api';
import { SurveyEvidencePage } from './survey-evidence-page';

/** Synthetic values only: an invented plan, not a real document. */
const field = (key: string, value: string, extra: Record<string, unknown> = {}) => ({
  key,
  value,
  original_text: value,
  page_number: 1,
  method: 'PDF_TEXT',
  classification: 'RELIABLE',
  evidence: [],
  warnings: [],
  ...extra,
});

const NO_NORTH = {
  status: 'UNAVAILABLE',
  reference: 'DOCUMENT_RELATIVE',
  angle_deg: null,
  region: null,
};

const drawing = (outline: 'DRAFT_CLOSED' | 'UNAVAILABLE', north: object = NO_NORTH) => ({
  analysed: true,
  page_number: 1,
  dimensions: [
    {
      value: 20,
      original_text: '20,00',
      unit: null,
      unit_status: 'NOT_STATED',
      status: 'CANDIDATE',
      method: 'VECTOR_OCR',
      region: [0.3, 0.3, 0.45, 0.33],
      warnings: [],
    },
  ],
  scale: {
    stated: '1:500',
    implied_if_metres: 562,
    status: 'INCONSISTENT',
    warning: 'Do not measure distances from this page.',
  },
  outline:
    outline === 'DRAFT_CLOSED'
      ? {
          status: 'DRAFT_CLOSED',
          reference: 'DOCUMENT_RELATIVE',
          points: [
            [0.3, 0.36],
            [0.64, 0.34],
            [0.66, 0.6],
            [0.3, 0.58],
          ],
          edges: [],
          open_segments: [],
          reason: null,
          warnings: ['Review the outline before relying on it.'],
        }
      : {
          status: 'UNAVAILABLE',
          reference: 'DOCUMENT_RELATIVE',
          points: [],
          edges: [],
          open_segments: [],
          reason: 'The lines around the lot label do not form a closed shape.',
          warnings: [],
        },
  north,
});

const extraction = (
  outline: 'DRAFT_CLOSED' | 'UNAVAILABLE' = 'UNAVAILABLE',
  north: object = NO_NORTH,
) => ({
  surveyId: 'survey-1',
  processingStatus: 'Completed',
  failureCode: null,
  notice: 'Survey values were read from your document.',
  extraction: {
    extractionId: 'e1',
    outcome: 'NEEDS_REVIEW',
    method: 'PDF text',
    createdAtUtc: '2026-12-06T00:00:00Z',
    evidence: {
      extraction_id: 'e1',
      file_id: 'f1',
      status: 'NEEDS_REVIEW',
      completed_at_utc: null,
      measurements: [],
      lot_reference: null,
      reported_area: null,
      diagnostics: [],
      fields: [
        field('lot_number', '7', { region: [0.4, 0.4, 0.5, 0.45] }),
        field('area_m2', '512.40', { number: 512.4, unit: 'm²' }),
        field('district', 'Jaffna', {
          classification: 'NEEDS_REVIEW',
          warnings: ['Read from an image.'],
        }),
        field('province', 'Northern', { classification: 'CONFLICTING' }),
      ],
      not_detected: ['village', 'north'],
      coverage: 'PARTIAL',
      pages: [
        { page_number: 1, width: 595, height: 842, text_source: 'PDF_TEXT' },
        { page_number: 2, width: 595, height: 842, text_source: 'PDF_TEXT' },
      ],
      drawing: drawing(outline, north),
    },
  },
});

const check = (
  outcome: string,
  requiresAcknowledgement = false,
  acknowledgement: unknown = null,
) => ({
  comparison: {
    outcome,
    exactParcel: 'NOT_VERIFIED',
    reasons: ['The area name you entered names a different district from the survey.'],
    evidence: [
      { source: 'SELECTED', field: 'localityName', value: 'Peradeniya, Kandy' },
      { source: 'SURVEY', field: 'district', value: 'Jaffna' },
    ],
    distanceMetres: null,
    requiresAcknowledgement,
    uncertainty: ['This comparison cannot identify or verify the exact parcel.'],
  },
  selected: {
    localityName: 'Peradeniya, Kandy',
    latitude: 7.25,
    longitude: 80.6,
    origin: 'PROJECT_PIN',
  },
  acknowledgement,
});

const review = (version: number, fields: unknown[], acknowledgement: unknown = null) => ({
  review: {
    reviewId: 'r1',
    extractionId: 'e1',
    surveyId: 'survey-1',
    version,
    reviewedBy: 'u',
    createdAtUtc: '2026-12-06T00:00:00Z',
    fields,
    locationAcknowledgement: acknowledgement,
    note: null,
  },
  notice: 'Your decisions were recorded.',
});

function render(api: Record<string, unknown>) {
  TestBed.configureTestingModule({
    imports: [SurveyEvidencePage],
    providers: [
      provideRouter([]),
      {
        provide: CustomerApi,
        useValue: {
          listSurveyReviews: () => of({ reviews: [] }),
          getSurveyExtraction: () => of(extraction()),
          getSurveyFile: () => of(new Blob(['pdf'], { type: 'application/pdf' })),
          getSurveyPageImage: () => of(new Blob(['<svg/>'], { type: 'image/svg+xml' })),
          listSurveyFieldReviews: () => of({ reviews: [] }),
          getSurveyLocationCheck: () => of(check('POSSIBLE_MATCH')),
          ...api,
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(SurveyEvidencePage);
  fixture.componentRef.setInput('id', 'project-1');
  fixture.componentRef.setInput('surveyId', 'survey-1');
  return fixture;
}

async function settle(fixture: ReturnType<typeof render>) {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

const host = (f: ReturnType<typeof render>) => f.nativeElement as HTMLElement;
const button = (root: HTMLElement, label: string | RegExp) =>
  Array.from(root.querySelectorAll('button')).find((b) => {
    const name = b.getAttribute('aria-label') ?? b.textContent ?? '';
    return typeof label === 'string' ? name.trim() === label : label.test(name);
  }) as HTMLButtonElement | undefined;
const row = (root: HTMLElement, key: string) =>
  root.querySelector(`[data-field="${key}"]`) as HTMLElement;

describe('Survey analysis workspace', () => {
  it('lists each value with where it came from, and says plainly what was not found', async () => {
    const fixture = render({});
    await settle(fixture);
    const root = host(fixture);

    expect(root.textContent).toContain('Review required');
    expect(row(root, 'lot_number').textContent).toContain('Extracted');
    expect(row(root, 'lot_number').textContent).toContain('Reliable');
    expect(row(root, 'district').textContent).toContain('Needs review');
    expect(row(root, 'district').textContent).toContain('Read from an image.');
    expect(row(root, 'province').textContent).toContain('Conflicting');
    expect(row(root, 'village').textContent).toContain('Not found in the document');
    expect(row(root, 'village').textContent).toContain('Unavailable');
    // Software readings are never shown as a percentage of accuracy.
    expect(root.textContent).not.toMatch(/\d+\s?%\s*(confidence|accurate|sure)/i);
  });

  it('records a confirmation against the version it was made on and then shows it as confirmed', async () => {
    const reviewSurveyFields = vi.fn().mockReturnValue(
      of(
        review(1, [
          {
            key: 'lot_number',
            fieldIndex: 0,
            action: 'CONFIRM',
            extractedValue: '7',
            value: '7',
            basis: 'CUSTOMER_CONFIRMED',
            classification: 'RELIABLE',
          },
        ]),
      ),
    );
    const fixture = render({ reviewSurveyFields });
    await settle(fixture);
    const root = host(fixture);

    button(row(root, 'lot_number'), 'Confirm')!.click();
    fixture.detectChanges();
    button(root, /Save 1 decision/)!.click();
    await settle(fixture);

    expect(reviewSurveyFields).toHaveBeenCalledWith('project-1', 'survey-1', {
      extractionId: 'e1',
      expectedVersion: 0,
      decisions: [{ key: 'lot_number', fieldIndex: 0, action: 'CONFIRM' }],
      locationAcknowledgement: null,
    });
    expect(row(root, 'lot_number').textContent).toContain('Confirmed');
    expect(root.textContent).toContain('Your decisions were recorded.');
  });

  it('does not let a conflicting value be confirmed without saying it was checked', async () => {
    const reviewSurveyFields = vi.fn();
    const fixture = render({ reviewSurveyFields });
    await settle(fixture);
    const root = host(fixture);

    button(row(root, 'province'), 'Confirm')!.click();
    fixture.detectChanges();
    expect(button(root, /Save 1 decision/)!.disabled).toBe(true);
    const box = row(root, 'province').querySelector('input[type="checkbox"]') as HTMLInputElement;
    box.click();
    fixture.detectChanges();
    expect(button(root, /Save 1 decision/)!.disabled).toBe(false);
    expect(reviewSurveyFields).not.toHaveBeenCalled();
  });

  it('asks for a corrected value and will not save an empty one', async () => {
    const fixture = render({});
    await settle(fixture);
    const root = host(fixture);

    button(row(root, 'village'), 'Enter value')!.click();
    fixture.detectChanges();
    expect(button(root, /Save 1 decision/)!.disabled).toBe(true);
    expect(root.textContent).toContain('Enter a value for every correction before saving.');
  });

  it('keeps a location mismatch in front of the customer until they explain it', async () => {
    const reviewSurveyFields = vi.fn().mockReturnValue(
      of(
        review(1, [], {
          outcome: 'CLEAR_MISMATCH',
          explanation: 'The family home is in Kandy; the land is in Jaffna.',
        }),
      ),
    );
    const fixture = render({
      getSurveyLocationCheck: () => of(check('CLEAR_MISMATCH', true)),
      reviewSurveyFields,
    });
    await settle(fixture);
    const root = host(fixture);

    expect(root.textContent).toContain('Administrative mismatch');
    expect(root.textContent).toContain('Exact parcel: not verified');
    expect(root.textContent).toContain('Peradeniya, Kandy');

    button(row(root, 'lot_number'), 'Confirm')!.click();
    fixture.detectChanges();
    button(root, /Save 1 decision/)!.click();
    await settle(fixture);
    expect(reviewSurveyFields).not.toHaveBeenCalled();
    expect(root.textContent).toContain('Explain the difference in the location section');

    const explanation = root.querySelector(
      'bm-survey-location-panel textarea',
    ) as HTMLTextAreaElement;
    explanation.value = 'The family home is in Kandy; the land is in Jaffna.';
    explanation.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    button(root, /Save 1 decision/)!.click();
    await settle(fixture);

    expect(reviewSurveyFields).toHaveBeenCalledWith(
      'project-1',
      'survey-1',
      expect.objectContaining({
        locationAcknowledgement: {
          outcome: 'CLEAR_MISMATCH',
          explanation: 'The family home is in Kandy; the land is in Jaffna.',
        },
      }),
    );
  });

  it('shows the page image with page controls, and marks the source of a value on request', async () => {
    const fixture = render({});
    await settle(fixture);
    const root = host(fixture);

    expect(root.querySelector('iframe')).toBeNull();
    expect(root.querySelector('img[alt="Survey page 1"]')).not.toBeNull();
    expect(root.textContent).toContain('Page 1 of 2');
    expect(root.querySelector('.source-mark')).toBeNull();

    button(row(root, 'lot_number'), 'Show on page')!.click();
    await settle(fixture);
    expect(root.querySelector('.source-mark')).not.toBeNull();

    button(root, 'Next page')!.click();
    await settle(fixture);
    expect(root.textContent).toContain('Page 2 of 2');
    // A mark belongs to its own page only.
    expect(root.querySelector('.source-mark')).toBeNull();
  });

  it('presents a draft outline as a draft and never as a boundary', async () => {
    const fixture = render({ getSurveyExtraction: () => of(extraction('DRAFT_CLOSED')) });
    await settle(fixture);
    const root = host(fixture);

    expect(root.querySelector('svg[aria-label^="Draft outline"]')).not.toBeNull();
    expect(root.textContent).toContain('Draft from the document only');
    expect(root.textContent).toContain('Not placed on a map');
    expect(root.textContent).toContain('20,00');
    expect(root.textContent).toContain('unit not stated on the drawing');
    expect(root.textContent).toContain('Scale does not agree with the lettered values');
  });

  it('draws nothing when the lines do not close, and says so', async () => {
    const fixture = render({});
    await settle(fixture);
    const root = host(fixture);

    expect(root.querySelector('svg[aria-label^="Draft outline"]')).toBeNull();
    expect(root.textContent).toContain('Nothing was joined up or guessed');
  });

  it('reports an unlabelled north-arrow-like symbol as a symbol, never as a direction', async () => {
    const symbol = {
      status: 'SYMBOL',
      reference: 'DOCUMENT_RELATIVE',
      angle_deg: null,
      axis_deg: 0.1,
      region: [0.85, 0.12, 0.87, 0.24],
      warning: 'A symbol shaped like a north arrow is drawn here, but it is not labelled N.',
    };
    const fixture = render({ getSurveyExtraction: () => of(extraction('UNAVAILABLE', symbol)) });
    await settle(fixture);
    const root = host(fixture);

    expect(root.textContent).toContain('A symbol that looks like a north arrow');
    expect(root.textContent).toContain('does not say which end is north');
    expect(root.textContent).not.toContain('points about');
    expect(root.textContent).not.toContain('No north arrow could be identified');
    button(root, 'Show symbol on page')!.click();
    await settle(fixture);
    expect(root.querySelector('.source-mark')).not.toBeNull();
  });

  it('continues straight to the survey boundary editor, not the land method chooser', async () => {
    const fixture = render({});
    await settle(fixture);
    const link = Array.from(host(fixture).querySelectorAll('a')).find((a) =>
      a.textContent?.includes('Continue to survey boundary'),
    );
    expect(link?.getAttribute('href')).toBe('/app/projects/project-1/survey/survey-1/boundary');
  });
});

describe('Survey plan tabs, overview and reprocess', () => {
  const panel = (root: HTMLElement, id: string) =>
    root.querySelector(`#panel-${id}`) as HTMLElement;

  it('opens on the overview with real values, and shows one section at a time', async () => {
    const fixture = render({});
    await settle(fixture);
    const root = host(fixture);
    const tabs = Array.from(root.querySelectorAll('[role="tab"]')).map((t) =>
      t.textContent?.trim(),
    );
    expect(tabs).toEqual(['Overview', 'Measurements', 'Location', 'Roads & Access', 'Evidence']);
    expect(panel(root, 'overview').hidden).toBe(false);
    expect(panel(root, 'evidence').hidden).toBe(true);
    expect(panel(root, 'overview').textContent).toContain('512.40');
    expect(panel(root, 'overview').textContent).toContain('Jaffna');
    // A conflict stays visible without opening another tab.
    expect(panel(root, 'overview').textContent).toContain('Province');
  });

  it('switches with the keyboard and keeps the selected tab announced', async () => {
    const fixture = render({});
    await settle(fixture);
    const root = host(fixture);
    const first = root.querySelector('#tab-overview') as HTMLElement;
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await settle(fixture);
    expect(
      (root.querySelector('#tab-measurements') as HTMLElement).getAttribute('aria-selected'),
    ).toBe('true');
    expect(panel(root, 'measurements').hidden).toBe(false);
    expect(panel(root, 'overview').hidden).toBe(true);
  });

  it('offers the boundary editor as the primary next step', async () => {
    const fixture = render({});
    await settle(fixture);
    const link = Array.from(host(fixture).querySelectorAll('a')).find((a) =>
      a.textContent?.includes('Review & Continue to Boundary'),
    );
    expect(link?.getAttribute('href')).toBe('/app/projects/project-1/survey/survey-1/boundary');
  });

  it('reprocesses into a new survey without touching the current one', async () => {
    const reprocessSurvey = vi.fn().mockReturnValue(
      of({
        surveyId: 'survey-2',
        status: 'Queued',
        reprocessedFrom: 'survey-1',
        alreadyRunning: false,
      }),
    );
    const fixture = render({ reprocessSurvey });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await settle(fixture);
    expect(host(fixture).textContent).toContain(
      'decisions and any confirmed land stay as they are',
    );
    button(host(fixture), 'Reprocess survey')!.click();
    await settle(fixture);
    expect(reprocessSurvey).toHaveBeenCalledWith('project-1', 'survey-1');
    expect(navigate).toHaveBeenCalledWith(['/app/projects', 'project-1', 'survey', 'survey-2']);
  });

  it('tells the customer when reprocessing could not start and lets them retry', async () => {
    const reprocessSurvey = vi.fn().mockReturnValue(
      throwError(
        () =>
          new AppError({
            kind: 'server',
            status: 503,
            code: 'SURVEY_FILE_UNAVAILABLE',
            message: 'The stored document is unavailable.',
          }),
      ),
    );
    const fixture = render({ reprocessSurvey });
    await settle(fixture);
    button(host(fixture), 'Reprocess survey')!.click();
    await settle(fixture);
    expect(host(fixture).textContent).toContain('Reprocessing did not start');
    expect(button(host(fixture), 'Reprocess survey')!.disabled).toBe(false);
  });
});

describe('Location outcomes from a geocoder that was only partly available', () => {
  it.each([
    ['APPROXIMATE_CONSISTENT', 'Approximately consistent with the survey'],
    ['GEOCODING_UNAVAILABLE', 'Pin position could not be compared'],
  ])(
    'names %s in plain words and still says the parcel is not verified',
    async (outcome, title) => {
      const fixture = render({ getSurveyLocationCheck: () => of(check(outcome)) });
      await settle(fixture);
      expect(host(fixture).textContent).toContain(title);
      expect(host(fixture).textContent).toMatch(/exact parcel/i);
    },
  );
});

describe('Roads and access', () => {
  it('lists the street and road references read from the survey, and implies no right of access', async () => {
    const base = extraction();
    const withRoads = {
      ...base,
      extraction: {
        ...base.extraction,
        evidence: {
          ...base.extraction.evidence,
          fields: [
            ...base.extraction.evidence.fields,
            field('street', 'Sample Road'),
            field('access_lane', 'Lane (6 ft)'),
          ],
        },
      },
    };
    const fixture = render({ getSurveyExtraction: () => of(withRoads) });
    await settle(fixture);
    const roads = host(fixture).querySelector('#panel-roads') as HTMLElement;
    expect(roads.textContent).toContain('Sample Road');
    expect(roads.textContent).toContain('Lane (6 ft)');
    expect(roads.textContent).toContain('does not give you any right of access');
    expect(host(fixture).querySelector('#panel-overview')?.textContent).toContain('Sample Road');
  });
});
