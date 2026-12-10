import { describe, expect, it } from 'vitest';
import { gateEdgeIdsOf } from './gate-sides';

const byEdge = new Map([
  ['e1', { features: [{ kind: 'ROAD' }] }],
  ['e2', { features: [{ kind: 'WALL' }, { kind: 'GATE' }] }],
  ['e4', { features: [{ kind: 'GATE' }] }],
]);

describe('gateEdgeIdsOf', () => {
  it('lists the edges whose survey features include a gate, in edge order', () => {
    const edges = [{ edgeId: 'e1' }, { edgeId: 'e2' }, { edgeId: 'e3' }, { edgeId: 'e4' }];
    expect(gateEdgeIdsOf(edges, byEdge)).toEqual(['e2', 'e4']);
  });

  it('reports no gate when no edge carries one', () => {
    expect(gateEdgeIdsOf([{ edgeId: 'e1' }, { edgeId: 'e3' }], byEdge)).toEqual([]);
  });
});
