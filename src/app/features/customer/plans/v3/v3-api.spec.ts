import * as z from 'zod/mini';
import { artifactJobSchema, editResultSchema, inverseOf, refinementSchema } from './v3-api';
import { listContracts } from '../../../../core/api/contract-status';
import '../../customer.contracts';

describe('V3Api contracts', () => {
  it('verifies every V3 contract with method, path, and live backend evidence', () => {
    const v3 = listContracts().filter((c) => c.id.startsWith('customer.v3.'));
    expect(v3.length).toBeGreaterThanOrEqual(11);
    expect(v3.every((c) => c.status === 'VERIFIED' && !!c.method && !!c.path && !!c.evidence)).toBe(
      true,
    );
  });

  it('accepts a rejected edit without geometry and refuses unknown statuses', () => {
    const rejected = {
      status: 'REJECTED',
      revision: null,
      rejections: [{ code: 'CORRIDOR_TOO_NARROW' }],
      warnings: [],
      changes: [],
    };
    expect(z.safeParse(editResultSchema, rejected).success).toBe(true);
    expect(z.safeParse(editResultSchema, { ...rejected, status: 'MAYBE' }).success).toBe(false);
  });

  it('requires the refinement interpreter to state whether a language model was used', () => {
    const base = {
      status: 'UNSUPPORTED',
      interpreter: 'bm-refine-rules/1',
      interpretation: { intent: 'UNSUPPORTED' },
      proposals: [],
      alternatives: [],
      infeasibleReasons: [],
      supportedRequests: [],
    };
    expect(z.safeParse(refinementSchema, base).success).toBe(false);
    expect(z.safeParse(refinementSchema, { ...base, languageModelUsed: false }).success).toBe(true);
  });

  it('validates artifact jobs including per-file checksums and revision binding', () => {
    const job = {
      id: 'j',
      revision: 2,
      geometryHash: 'sha256:x',
      kinds: ['DXF'],
      state: 'SUCCEEDED',
      attempts: 1,
      failureCode: null,
      progress: { done: 1, total: 1 },
      artifacts: [
        {
          id: 'a',
          kind: 'DXF',
          fileName: 'p.dxf',
          mediaType: 'application/dxf',
          sizeBytes: 3,
          sha256: 'ab',
          geometryHash: 'sha256:x',
          revision: 2,
          drawingsVersion: 'bm-drawings/3',
          expiresAtUtc: 'x',
          downloadUrl: '/d',
        },
      ],
    };
    expect(z.safeParse(artifactJobSchema, job).success).toBe(true);
    expect(
      z.safeParse(artifactJobSchema, { ...job, artifacts: [{ ...job.artifacts[0], kind: 'EXE' }] })
        .success,
    ).toBe(false);
  });

  it('inverts reversible operations for undo and refuses the rest', () => {
    expect(
      inverseOf({ op: 'RESIZE_ROOM', level: 0, spaceId: 's', side: 'E', deltaM: 0.3 }),
    ).toEqual({
      op: 'RESIZE_ROOM',
      level: 0,
      spaceId: 's',
      side: 'E',
      deltaM: -0.3,
    });
    expect(inverseOf({ op: 'MOVE_OPENING', level: 0, openingId: 'o', offsetM: 1 })).toBeNull();
    expect(
      inverseOf({ op: 'RENAME_ROOM', level: 0, spaceId: 's', name: 'New' }, { name: 'Old' }),
    ).toEqual({
      op: 'RENAME_ROOM',
      level: 0,
      spaceId: 's',
      name: 'Old',
    });
  });
});
