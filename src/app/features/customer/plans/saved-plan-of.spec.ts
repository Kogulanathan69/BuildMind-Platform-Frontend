import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { CustomerApi, ProjectPlan } from '../customer-api';
import { savedPlanOf } from './saved-drawings';

describe('savedPlanOf', () => {
  const api = {
    listProjectPlans: () =>
      of({
        plans: [
          { planId: 'old', headRevisionId: 'a', headCreatedAtUtc: '2026-01-01T00:00:00Z' },
          { planId: 'new', headRevisionId: 'b', headCreatedAtUtc: '2026-02-01T00:00:00Z' },
          { planId: 'unsaved', headRevisionId: null, headCreatedAtUtc: null },
        ],
      }),
    getPlan: (_p: string, planId: string) => of({ planId } as ProjectPlan),
  } as unknown as CustomerApi;

  it('takes the most recently saved plan unless another saved one is asked for', async () => {
    expect((await savedPlanOf(api, 'p'))?.planId).toBe('new');
    expect((await savedPlanOf(api, 'p', 'old'))?.planId).toBe('old');
  });
});
