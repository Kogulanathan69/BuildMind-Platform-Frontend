import { describe, expect, it } from 'vitest';
import { generatedSeed, newestCurrentRun, planRoomRows } from './manual-plan-seed';

const summary = (over: Record<string, unknown>) =>
  ({
    jobId: 'j',
    landRevisionId: 'L1',
    requirementsRevisionId: 'R1',
    outcome: 'Success',
    ...over,
  }) as never;

const candidate = (over: Record<string, unknown>) =>
  ({
    id: 'c',
    rank: 1,
    ordinal: 1,
    validation: { geometryValid: true, hasBlockingIssues: false },
    ...over,
  }) as never;

describe('newestCurrentRun', () => {
  it('uses the first successful run made from the current revisions', () => {
    const jobs = [
      summary({ jobId: 'stale', landRevisionId: 'L0' }),
      summary({ jobId: 'failed', outcome: 'Failed' }),
      summary({ jobId: 'ok' }),
      summary({ jobId: 'older' }),
    ];
    expect(newestCurrentRun(jobs, 'L1', 'R1')?.jobId).toBe('ok');
  });

  it('never falls back to a stale run', () => {
    expect(newestCurrentRun([summary({ requirementsRevisionId: 'R0' })], 'L1', 'R1')).toBeNull();
  });
});

describe('generatedSeed', () => {
  it('picks the best-ranked candidate that is valid and not blocked', () => {
    const job = {
      candidates: [
        candidate({
          id: 'blocked',
          rank: 1,
          validation: { geometryValid: true, hasBlockingIssues: true },
        }),
        candidate({
          id: 'invalid',
          rank: 1,
          validation: { geometryValid: false, hasBlockingIssues: false },
        }),
        candidate({ id: 'second', rank: 3, ordinal: 2 }),
        candidate({ id: 'best', rank: 2, ordinal: 3 }),
      ],
    } as never;
    expect(generatedSeed(job)?.candidate).toMatchObject({ id: 'best' });
  });

  it('returns null when nothing is usable', () => {
    const job = {
      candidates: [candidate({ validation: { geometryValid: false, hasBlockingIssues: false } })],
    } as never;
    expect(generatedSeed(job)).toBeNull();
  });
});

describe('planRoomRows', () => {
  it('measures an L-shaped room by its polygon, not its bounding box', () => {
    const [row] = planRoomRows([
      {
        id: 'r',
        name: 'Hall',
        type: 'hallway',
        polygon: [
          { x: 0, y: 0 },
          { x: 4, y: 0 },
          { x: 4, y: 2 },
          { x: 2, y: 2 },
          { x: 2, y: 4 },
          { x: 0, y: 4 },
        ],
      },
    ]);
    expect(row).toMatchObject({ widthM: 4, depthM: 4, areaM2: 12 });
  });
});
