import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { V3Api } from '../plans/v3/v3-api';
import { AssistantApi } from '../assistant/assistant-api';
import { RegulationRetrievalApi } from './regulation-retrieval-api';
import { RegulationsPage } from './regulations-page';

describe('RegulationsPage source search', () => {
  it('shows cited passages and never claims legal verification', async () => {
    const retrieve = vi.fn(() =>
      of({
        status: 'EVIDENCE_FOUND',
        legalStatusVerified: false,
        warnings: ['Legal currency is not verified.'],
        passages: [
          {
            passageId: 'p1',
            documentId: 'd1',
            sourceTitle: 'colombo_eng.pdf',
            jurisdiction: 'Colombo Municipal Council planning area',
            page: 358,
            excerpt: 'Rear setback shall be ...',
            evidenceStatus: 'EVIDENCE_FOUND',
          },
        ],
      }),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: V3Api, useValue: { envelope: () => NEVER } },
        { provide: AssistantApi, useValue: { ask: () => NEVER } },
        { provide: RegulationRetrievalApi, useValue: { retrieve } },
      ],
    });
    const fixture = TestBed.createComponent(RegulationsPage);
    fixture.componentRef.setInput('id', 'p1');
    fixture.detectChanges();
    const cmp = fixture.componentInstance as unknown as Record<string, (...a: unknown[]) => void>;
    const query = (fixture.componentInstance as unknown as { query: { set(v: string): void } })
      .query;
    query.set('rear setback');
    cmp['search']!();
    fixture.detectChanges();
    expect(retrieve).toHaveBeenCalledWith('rear setback', null);
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('colombo_eng.pdf · page 358');
    expect(text).toContain('Legal status not verified');
    expect(text).not.toContain('no approved regulation corpus');
  });
});
