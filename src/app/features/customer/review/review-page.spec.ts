import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ArchitectRequest, CustomerApi } from '../customer-api';
import { V3Api } from '../plans/v3/v3-api';
import { ReviewPage } from './review-page';

describe('ReviewPage', () => {
  it('shows consent evidence without offering an unsafe request', async () => {
    TestBed.configureTestingModule({
      imports: [ReviewPage],
      providers: [
        provideRouter([]),
        // No revision-review service in this build: nothing can be submitted.
        {
          provide: V3Api,
          useValue: {
            drawingPackages: () => throwError(() => new Error('off')),
            projectReviews: () => throwError(() => new Error('off')),
          },
        },
        {
          provide: CustomerApi,
          useValue: {
            listArchitects: () =>
              of([
                { recipientId: 'a1', displayName: 'Asha Perera', verificationStatus: 'Verified' },
              ]),
            listArchitectRequests: () =>
              of([
                {
                  requestId: 'r1',
                  projectId: 'p1',
                  recipientId: 'a1',
                  reportId: 'report-1',
                  documentIds: [],
                  policyVersion: 'policy-7',
                  consentedAtUtc: '2026-11-28T00:00:00Z',
                  requestedAtUtc: '2026-11-28T00:00:00Z',
                  stateVersion: 1,
                  status: 'Accepted',
                  withdrawnAtUtc: null,
                  delivery: 'Delivered',
                },
              ]),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(ReviewPage);
    fixture.componentRef.setInput('id', 'p1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Asha Perera');
    expect(fixture.nativeElement.textContent).toContain('Policy policy-7');
    expect(fixture.nativeElement.textContent).toContain('will not guess or hard-code a version');
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });
  it('cancels an in-flight history request when the active project changes', async () => {
    let cancelled = false;
    const projects: string[] = [];
    const listArchitectRequests = (projectId: string) => {
      projects.push(projectId);
      return projectId === 'p1'
        ? new Observable<ArchitectRequest[]>(() => () => {
            cancelled = true;
          })
        : of([]);
    };
    TestBed.configureTestingModule({
      imports: [ReviewPage],
      providers: [
        provideRouter([]),
        { provide: CustomerApi, useValue: { listArchitects: () => of([]), listArchitectRequests } },
        {
          provide: V3Api,
          useValue: { drawingPackages: () => of([]), projectReviews: () => of([]) },
        },
      ],
    });
    const fixture = TestBed.createComponent(ReviewPage);
    fixture.componentRef.setInput('id', 'p1');
    fixture.detectChanges();
    expect(projects).toEqual(['p1']);

    fixture.componentRef.setInput('id', 'p2');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(cancelled).toBe(true);
    expect(projects).toEqual(['p1', 'p2']);
    expect(fixture.nativeElement.textContent).toContain('No architect review has been requested.');
  });

  it('shares an exact revision only after an architect is chosen and consent is given', async () => {
    const sent: unknown[] = [];
    const reviews: unknown[] = [];
    TestBed.configureTestingModule({
      imports: [ReviewPage],
      providers: [
        provideRouter([]),
        {
          provide: CustomerApi,
          useValue: {
            listArchitects: () =>
              of([
                { recipientId: 'a1', displayName: 'Asha Perera', verificationStatus: 'VERIFIED' },
              ]),
            listArchitectRequests: () => of([]),
          },
        },
        {
          provide: V3Api,
          useValue: {
            drawingPackages: () =>
              of([{ id: 'j1', planId: 'pl', revision: 3, state: 'SUCCEEDED' }]),
            projectReviews: () => of(reviews),
            submitReview: (project: string, plan: string, body: unknown) => {
              sent.push([project, plan, body]);
              reviews.push({ id: 'v1', revision: 3, state: 'SUBMITTED', entries: [] });
              return of({});
            },
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(ReviewPage);
    fixture.componentRef.setInput('id', 'p1');
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await settle();
    const root = fixture.nativeElement as HTMLElement;
    const submit = () => root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(submit().disabled).toBe(true);
    root.querySelector<HTMLInputElement>('input[type="radio"]')!.click();
    await settle();
    expect(submit().disabled).toBe(true); // consent still missing
    root.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
    await settle();
    submit().click();
    await settle();
    expect(sent).toEqual([
      [
        'p1',
        'pl',
        {
          revision: 3,
          artifactJobId: 'j1',
          architectId: 'a1',
          explicitConsent: true,
          policyVersion: 'architect-share-v3-2026-12',
          note: undefined,
        },
      ],
    ]);
    expect(root.textContent).toContain('Revision 3 review');
    expect(root.textContent).toContain('Submitted');
    expect(submit().disabled).toBe(true); // consent is per request
  });
});
