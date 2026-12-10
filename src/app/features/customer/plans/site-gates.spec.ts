import { describe, expect, it } from 'vitest';
import { gateSideIndexes } from './site-gates';

describe('gateSideIndexes', () => {
  it('lists only the sides whose survey evidence includes a gate', () => {
    expect(gateSideIndexes([['ROAD'], ['GATE', 'WALL'], [], ['GATE']], 4)).toEqual([1, 3]);
  });

  it('reads nothing into a missing survey', () => {
    expect(gateSideIndexes(null, 4)).toEqual([]);
    expect(gateSideIndexes(undefined, 4)).toEqual([]);
  });

  it('ignores evidence for sides that do not exist', () => {
    expect(gateSideIndexes([['GATE'], ['GATE'], ['GATE']], 2)).toEqual([0, 1]);
  });
});
