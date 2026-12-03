import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { V3Api } from '../customer/plans/v3/v3-api';
import { ArchitectV3ReviewsPage } from './v3-reviews-page';

const review = (state: string) => ({
  id: 'r1',
  projectId: 'p',
  planId: 'pl',
  revision: 2,
  integrityHash: 'sha256:' + 'a'.repeat(64),
  artifactJobId: 'j',
  architectId: 'arch',
  state,
  policyVersion: 'v',
  entries: [
    {
      id: 'e',
      authorId: 'c',
      role: 'CUSTOMER',
      kind: 'NOTE',
      text: 'Check the kitchen',
      atUtc: '',
    },
  ],
  createdAtUtc: '',
  updatedAtUtc: '',
  version: 1,
  disclaimer: 'Architect review comments only. Not a professional approval.',
});

describe('ArchitectV3ReviewsPage', () => {
  async function render(state: string, superseded = false) {
    const closes: string[] = [];
    const api = {
      assignedReviews: () => of([review(state)]),
      review: () =>
        of({
          review: review(state),
          superseded,
          latestRevision: superseded ? 3 : 2,
          files: [
            {
              id: 'f',
              kind: 'PDF_A1',
              fileName: 'plan-a1.pdf',
              mediaType: 'application/pdf',
              sizeBytes: 2048,
              sha256: 'b'.repeat(64),
              revision: 2,
              downloadUrl: '',
            },
          ],
        }),
      closeReview: (_id: string, outcome: string) => {
        closes.push(outcome);
        return of(review(outcome));
      },
    };
    TestBed.configureTestingModule({ providers: [{ provide: V3Api, useValue: api }] });
    const fixture = TestBed.createComponent(ArchitectV3ReviewsPage);
    await (fixture.componentInstance as unknown as { open(id: string): Promise<void> }).open('r1');
    fixture.detectChanges();
    return { fixture, closes, text: fixture.nativeElement.textContent as string };
  }

  it('offers no approval action, only the two non-approval outcomes', async () => {
    const { fixture, text } = await render('IN_REVIEW');
    const buttons = [...fixture.nativeElement.querySelectorAll('button')].map((b: Element) =>
      b.textContent?.trim(),
    );
    expect(buttons).toContain('Close: changes requested');
    expect(buttons).toContain('Close: no further comments');
    expect(buttons.some((b) => /approv/i.test(b ?? ''))).toBe(false);
    expect(text).toContain('not a professional approval');
    expect(text).toContain('plan-a1.pdf');
  });

  it('warns when the customer has moved on to a newer revision and hides actions once closed', async () => {
    const { text, fixture } = await render('NO_FURTHER_COMMENTS', true);
    expect(text).toContain('revision 3');
    expect(text).toContain('applies to revision 2 only');
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
  });
});
