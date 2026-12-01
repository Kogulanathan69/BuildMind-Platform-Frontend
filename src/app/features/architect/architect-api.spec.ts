import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import { vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import { ArchitectApi } from './architect-api';
describe('ArchitectApi', () => {
  it('responds with the backend decision vocabulary', async () => {
    const client = {
      post: vi.fn(() =>
        of({
          requestId: 'r1',
          projectId: 'p1',
          requestStatus: 'Pending',
          reportId: 'x',
          requestedAtUtc: '2026-11-28T00:00:00Z',
          decision: 'ACCEPTED',
          decisionNote: null,
          respondedAtUtc: '2026-11-28T00:01:00Z',
        }),
      ),
    };
    TestBed.configureTestingModule({ providers: [{ provide: ApiClient, useValue: client }] });
    await firstValueFrom(TestBed.inject(ArchitectApi).respond('r1', 'ACCEPTED', null));
    expect(client.post).toHaveBeenCalledWith(
      'api/v1/architect/requests/r1/respond',
      { decision: 'ACCEPTED', note: null },
      expect.anything(),
      expect.objectContaining({ contractId: 'architect.requests.respond' }),
    );
  });
});
