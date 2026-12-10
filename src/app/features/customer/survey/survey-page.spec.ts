import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { CustomerApi } from '../customer-api';
import { SurveyPage } from './survey-page';

describe('SurveyPage', () => {
  it('shows a stored document only after the customer chooses its survey', async () => {
    const requested: string[] = [];
    TestBed.configureTestingModule({
      imports: [SurveyPage],
      providers: [
        provideRouter([]),
        {
          provide: CustomerApi,
          useValue: {
            listSurveys: () =>
              of([{ surveyId: 'survey-1', originalFileName: 'site.pdf', status: 'Completed' }]),
            getSurveyPageImage: () => throwError(() => new Error('unavailable')),
            getSurveyFile: (_: string, surveyId: string) => {
              requested.push(surveyId);
              return of(new Blob(['survey'], { type: 'application/pdf' }));
            },
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(SurveyPage);
    fixture.componentRef.setInput('id', 'project-1');
    const host = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await fixture.whenStable();

    expect(host.textContent).toContain('Document preview & verification');
    expect(host.querySelector('iframe')).toBeNull();
    expect(requested).toEqual([]);

    const preview = Array.from(host.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Preview',
    );
    preview!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(requested).toEqual(['survey-1']);
    expect(host.querySelector('iframe')).not.toBeNull();
    expect(preview!.getAttribute('aria-pressed')).toBe('true');
  });

  it('follows a new upload and opens its extracted results once the server has read it', async () => {
    let status = 'Processing';
    TestBed.configureTestingModule({
      imports: [SurveyPage],
      providers: [
        provideRouter([]),
        {
          provide: CustomerApi,
          useValue: {
            listSurveys: () => of([{ surveyId: 's-new', originalFileName: 'plan.pdf', status }]),
            uploadSurvey: () => {
              status = 'Completed';
              return of({ surveyId: 's-new', status: 'Submitted', uploadedAtUtc: 'now' });
            },
          },
        },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(SurveyPage);
    fixture.componentRef.setInput('id', 'project-1');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(navigate).not.toHaveBeenCalled();

    (fixture.componentInstance as unknown as { selectFile(f: File[]): void }).selectFile([
      new File(['x'], 'plan.pdf', { type: 'application/pdf' }),
    ]);
    (fixture.componentInstance as unknown as { upload(): void }).upload();
    await fixture.whenStable();

    expect(navigate).toHaveBeenCalledWith(['/app/projects', 'project-1', 'survey', 's-new']);
  });

  it('keeps the customer on the page with a clear message when the server could not read the file', async () => {
    TestBed.configureTestingModule({
      imports: [SurveyPage],
      providers: [
        provideRouter([]),
        {
          provide: CustomerApi,
          useValue: {
            listSurveys: () =>
              of([{ surveyId: 's-bad', originalFileName: 'bad.pdf', status: 'Failed' }]),
            uploadSurvey: () =>
              of({ surveyId: 's-bad', status: 'Submitted', uploadedAtUtc: 'now' }),
          },
        },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(SurveyPage);
    fixture.componentRef.setInput('id', 'project-1');
    fixture.detectChanges();
    await fixture.whenStable();
    (fixture.componentInstance as unknown as { selectFile(f: File[]): void }).selectFile([
      new File(['x'], 'bad.pdf', { type: 'application/pdf' }),
    ]);
    (fixture.componentInstance as unknown as { upload(): void }).upload();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(navigate).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('could not be read');
  });
});
