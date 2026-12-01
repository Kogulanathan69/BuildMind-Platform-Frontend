import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { CustomerApi } from '../customer-api';
import { SurveyEvidencePage } from './survey-evidence-page';

describe('SurveyEvidencePage', () => {
  it('shows the actual backend limitation when no extraction exists', async () => {
    TestBed.configureTestingModule({
      imports: [SurveyEvidencePage],
      providers: [
        provideRouter([]),
        {
          provide: CustomerApi,
          useValue: {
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
  });

  it('renders nullable extraction evidence without inventing a value or page reference', async () => {
    TestBed.configureTestingModule({
      imports: [SurveyEvidencePage],
      providers: [
        provideRouter([]),
        {
          provide: CustomerApi,
          useValue: {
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
  });

  it('guides completed zero-evidence extraction to manual boundary entry', async () => {
    TestBed.configureTestingModule({
      imports: [SurveyEvidencePage],
      providers: [
        provideRouter([]),
        {
          provide: CustomerApi,
          useValue: {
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
});
