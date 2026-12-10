import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { CustomerApi } from '../customer-api';
import { SurveyEvidencePage } from './survey-evidence-page';

/** The survey intelligence calls every page makes. A page image that cannot be rendered falls back to the PDF frame. */
const intelligence = (extra: Record<string, unknown> = {}) => ({
  listSurveyFieldReviews: () => of({ reviews: [] }),
  getSurveyLocationCheck: () =>
    of({
      comparison: {
        outcome: 'INSUFFICIENT_INFORMATION',
        exactParcel: 'NOT_VERIFIED',
        reasons: ['No location has been selected for this project.'],
        evidence: [],
        distanceMetres: null,
        requiresAcknowledgement: false,
        uncertainty: [],
      },
      selected: null,
      acknowledgement: null,
    }),
  getSurveyPageImage: () => throwError(() => new Error('unavailable')),
  ...extra,
});

describe('SurveyEvidencePage', () => {
  it('shows the actual backend limitation when no extraction exists', async () => {
    TestBed.configureTestingModule({
      imports: [SurveyEvidencePage],
      providers: [
        provideRouter([]),
        {
          provide: CustomerApi,
          useValue: {
            listSurveyReviews: () => of({ reviews: [] }),
            ...intelligence(),
            getSurveyExtraction: () =>
              of({
                extraction: null,
                failureCode: 'OCR_FAILED',
                notice: 'Extraction could not be completed.',
                processingStatus: 'Failed',
                surveyId: 'survey-1',
              }),
            getSurveyFile: () => of(new Blob(['survey'], { type: 'application/pdf' })),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(SurveyEvidencePage);
    fixture.componentRef.setInput('id', 'project-1');
    fixture.componentRef.setInput('surveyId', 'survey-1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Extraction could not be completed.');
    expect(fixture.nativeElement.textContent).not.toContain('0 m');
    // Nothing was read, so the alternative land methods stay available and no survey editor is offered.
    expect(
      fixture.nativeElement.querySelector('[data-testid="continue-survey-boundary"]'),
    ).toBeNull();
  });

  it('renders nullable extraction evidence without inventing a value or page reference', async () => {
    TestBed.configureTestingModule({
      imports: [SurveyEvidencePage],
      providers: [
        provideRouter([]),
        {
          provide: CustomerApi,
          useValue: {
            listSurveyReviews: () => of({ reviews: [] }),
            ...intelligence(),
            getSurveyExtraction: () =>
              of({
                surveyId: 'survey-1',
                processingStatus: 'Completed',
                failureCode: null,
                notice: 'Review evidence.',
                extraction: {
                  extractionId: 'e1',
                  outcome: 'NEEDS_REVIEW',
                  method: 'OCR',
                  createdAtUtc: '2026-11-29T00:00:00Z',
                  evidence: {
                    extraction_id: 'e1',
                    file_id: 'f1',
                    status: 'NEEDS_REVIEW',
                    completed_at_utc: null,
                    measurements: [
                      {
                        measurement_name: 'Boundary',
                        value: null,
                        unit: 'unknown',
                        confidence: null,
                        review_status: 'REVIEW_REQUIRED',
                        source: { file_id: 'f1', page_number: null, reference_text: null },
                      },
                    ],
                    lot_reference: null,
                    reported_area: null,
                    diagnostics: ['Manual review required.'],
                  },
                },
              }),
            getSurveyFile: () => of(new Blob(['survey'], { type: 'application/pdf' })),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(SurveyEvidencePage);
    fixture.componentRef.setInput('id', 'project-1');
    fixture.componentRef.setInput('surveyId', 'survey-1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Not extracted');
    expect(fixture.nativeElement.textContent).toContain('Page unavailable');
    expect(fixture.nativeElement.textContent).toContain('No source text returned');
    // The uploaded survey is reused: Continue opens the survey boundary editor, not the generic land method chooser.
    const next = fixture.nativeElement.querySelector(
      '[data-testid="continue-survey-boundary"]',
    ) as HTMLAnchorElement | null;
    expect(next?.getAttribute('href')).toBe('/app/projects/project-1/survey/survey-1/boundary');
    expect(fixture.nativeElement.textContent).not.toContain('Continue to land boundary');
  });

  it('guides completed zero-evidence extraction to manual boundary entry', async () => {
    TestBed.configureTestingModule({
      imports: [SurveyEvidencePage],
      providers: [
        provideRouter([]),
        {
          provide: CustomerApi,
          useValue: {
            listSurveyReviews: () => of({ reviews: [] }),
            ...intelligence(),
            getSurveyExtraction: () =>
              of({
                surveyId: 'survey-1',
                processingStatus: 'Completed',
                failureCode: null,
                notice: 'Processing completed.',
                extraction: {
                  extractionId: 'e1',
                  outcome: 'NO_EVIDENCE',
                  method: 'OCR',
                  createdAtUtc: '2026-11-29T00:00:00Z',
                  evidence: {
                    extraction_id: 'e1',
                    file_id: 'f1',
                    status: 'COMPLETED',
                    completed_at_utc: '2026-11-29T00:00:01Z',
                    measurements: [],
                    lot_reference: null,
                    reported_area: null,
                    diagnostics: [],
                  },
                },
              }),
            getSurveyFile: () => of(new Blob(['survey'], { type: 'application/pdf' })),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(SurveyEvidencePage);
    fixture.componentRef.setInput('id', 'project-1');
    fixture.componentRef.setInput('surveyId', 'survey-1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'Processing completed, but no reliable measurements were extracted. Please review the original survey or enter the boundary manually.',
    );
    const link = Array.from(
      fixture.nativeElement.querySelectorAll('a') as NodeListOf<HTMLAnchorElement>,
    ).find((item) => item.textContent?.includes('Enter boundary manually'));
    expect(link?.getAttribute('href')).toBe('/app/projects/project-1/land');
  });

  async function renderWithFile(type: string) {
    TestBed.configureTestingModule({
      imports: [SurveyEvidencePage],
      providers: [
        provideRouter([]),
        {
          provide: CustomerApi,
          useValue: {
            listSurveyReviews: () => of({ reviews: [] }),
            ...intelligence(),
            getSurveyExtraction: () =>
              of({
                surveyId: 'survey-1',
                processingStatus: 'Completed',
                failureCode: null,
                notice: 'Processing completed.',
                extraction: {
                  extractionId: 'e1',
                  outcome: 'NO_EVIDENCE',
                  method: 'OCR',
                  createdAtUtc: '2026-11-29T00:00:00Z',
                  evidence: { measurements: [], lot_reference: null, reported_area: null },
                },
              }),
            getSurveyFile: () => of(new Blob(['survey'], { type })),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(SurveyEvidencePage);
    fixture.componentRef.setInput('id', 'project-1');
    fixture.componentRef.setInput('surveyId', 'survey-1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const buttons = (host: HTMLElement) =>
    Array.from(host.querySelectorAll('button'), (b) => b.textContent?.trim());

  it('frames a PDF and leaves zooming to the browser viewer', async () => {
    const host = await renderWithFile('application/pdf');
    expect(host.querySelector('iframe')).not.toBeNull();
    expect(host.querySelector('a[download]')?.getAttribute('href')).toMatch(/^blob:/);
    expect(buttons(host)).not.toContain('Zoom in');
  });

  it('offers the document instead of an empty frame where PDFs cannot display inline', async () => {
    Object.defineProperty(navigator, 'pdfViewerEnabled', { value: false, configurable: true });
    try {
      const host = await renderWithFile('application/pdf');
      expect(host.querySelector('iframe')).toBeNull();
      expect(host.textContent).toContain('This browser cannot show PDF files inside the page.');
      expect(host.querySelector('a[download]')?.getAttribute('href')).toMatch(/^blob:/);
    } finally {
      delete (navigator as { pdfViewerEnabled?: boolean }).pdfViewerEnabled;
    }
  });

  it('keeps zoom controls for an image', async () => {
    const host = await renderWithFile('image/png');
    expect(host.querySelector('img')).not.toBeNull();
    expect(buttons(host)).toContain('Zoom in');
  });
});
