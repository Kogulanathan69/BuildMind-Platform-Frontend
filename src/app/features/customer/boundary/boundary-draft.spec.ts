import { describe, expect, it } from 'vitest';
import {
  addPoint,
  emptyDraft,
  movePoint,
  parseDraft,
  referencesOf,
  removePoint,
  serializeDraft,
  insertPoint,
  setClosed,
  type BoundaryDraft,
} from './boundary-draft';
import { suggestionsFrom } from './boundary-suggestions';

const base = (): BoundaryDraft => {
  let d = emptyDraft(1);
  d = addPoint(d, { x: 100, y: 100 }, 'CUSTOMER');
  d = addPoint(d, { x: 300, y: 100 }, 'CUSTOMER');
  d = addPoint(d, { x: 300, y: 200 }, 'CUSTOMER');
  d = addPoint(d, { x: 100, y: 200 }, 'CUSTOMER');
  return setClosed(d, true);
};

describe('boundary draft model', () => {
  it('round-trips through serialisation and ignores anything it does not know', () => {
    const d = base();
    const again = parseDraft(JSON.parse(JSON.stringify(serializeDraft(d))));
    expect(again).toEqual(d);
    const hostile = {
      ...serializeDraft(d),
      surprise: '<script>',
      points: [{ x: 1, y: 2, origin: 'CUSTOMER', extra: 1 }],
    };
    const parsed = parseDraft(hostile);
    expect(parsed?.points).toEqual([{ x: 1, y: 2, origin: 'CUSTOMER' }]);
    expect(JSON.stringify(parsed)).not.toContain('script');
  });

  it('refuses malformed stored content instead of guessing', () => {
    expect(parseDraft(null)).toBeNull();
    expect(parseDraft({})).toBeNull();
    expect(parseDraft({ schema: 2, page: 1, points: [] })).toBeNull();
    expect(parseDraft({ schema: 1, page: 1, points: [{ x: 'a', y: 2 }] })).toBeNull();
    expect(parseDraft({ schema: 1, page: 1, points: [{ x: Number.NaN, y: 2 }] })).toBeNull();
  });

  it('marks a moved detected corner as corrected', () => {
    let d = emptyDraft(1);
    d = addPoint(d, { x: 10, y: 10 }, 'DETECTED');
    d = movePoint(d, 0, { x: 12, y: 11 });
    expect(d.points[0]).toEqual({ x: 12, y: 11, origin: 'CORRECTED' });
    d = addPoint(d, { x: 50, y: 50 }, 'CUSTOMER');
    expect(movePoint(d, 1, { x: 51, y: 50 }).points[1]?.origin).toBe('CUSTOMER');
  });

  it('derives calibration references only from confirmed, unit-stated, assigned dimensions', () => {
    let d = base();
    d = {
      ...d,
      dimensions: [
        { index: 0, action: 'CONFIRM', value: 20, unit: 'm', segment: 0 },
        { index: 1, action: 'CONFIRM', value: 10, unit: null, segment: 1 }, // no unit: never guessed
        { index: 2, action: 'REJECT', value: 5, unit: 'm', segment: 2 },
        { index: 3, action: 'CORRECT', value: 10, unit: 'm', segment: 3 },
        { index: 4, action: 'CONFIRM', value: 3, unit: 'm', segment: null }, // not tied to a side
      ],
    };
    const refs = referencesOf(d);
    expect(refs.map((r) => [r.distance, r.unit, r.a, r.b])).toEqual([
      [20, 'm', { x: 100, y: 100 }, { x: 300, y: 100 }],
      [10, 'm', { x: 100, y: 200 }, { x: 100, y: 100 }],
    ]);
  });

  it('keeps side assignments honest when a corner is inserted or removed', () => {
    let d = base();
    d = {
      ...d,
      dimensions: [
        { index: 0, action: 'CONFIRM', value: 20, unit: 'm', segment: 0 },
        { index: 1, action: 'CONFIRM', value: 10, unit: 'm', segment: 1 },
      ],
      frontage: [{ segment: 2, kind: 'MAIN_ROAD' }],
    };
    const inserted = insertPoint(d, 1, { x: 200, y: 100 }); // splits side 0
    expect(inserted.points).toHaveLength(5);
    expect(inserted.dimensions.map((x) => x.segment)).toEqual([null, 2]); // split side unassigned, later sides shift
    expect(inserted.frontage).toEqual([{ segment: 3, kind: 'MAIN_ROAD' }]);
    const removed = removePoint(d, 2); // merges sides 1 and 2
    expect(removed.points).toHaveLength(3);
    expect(removed.dimensions.map((x) => x.segment)).toEqual([0, null]);
    expect(removed.frontage).toEqual([]);
  });

  it('reopening a boundary is allowed and a boundary needs corners before it can close', () => {
    const d = base();
    expect(setClosed(d, false).closed).toBe(false);
    expect(setClosed(emptyDraft(1), true).closed).toBe(false);
    expect(
      setClosed(
        addPoint(addPoint(emptyDraft(1), { x: 0, y: 0 }, 'CUSTOMER'), { x: 1, y: 1 }, 'CUSTOMER'),
        true,
      ).closed,
    ).toBe(false);
  });
});

describe('suggestions from drawing analysis', () => {
  const drawing = (over: object = {}) => ({
    outline: { status: 'UNAVAILABLE', points: [] as number[][], open_segments: [] as number[][] },
    ...over,
  });

  it('offers nothing as a boundary when the lines do not close, but still offers snap targets', () => {
    const s = suggestionsFrom(
      drawing({
        outline: {
          status: 'UNAVAILABLE',
          points: [],
          open_segments: [
            [0.1, 0.1, 0.5, 0.1],
            [0.5, 0.1, 0.5, 0.4],
          ],
        },
      }),
      600,
      800,
    );
    expect(s.outline).toBeNull();
    expect(s.snapTargets).toEqual([
      { x: 60, y: 80 },
      { x: 300, y: 80 },
      { x: 300, y: 320 },
    ]);
    expect(s.openSegments).toHaveLength(2);
  });

  it('turns a closed draft outline into editable document points', () => {
    const s = suggestionsFrom(
      drawing({
        outline: {
          status: 'DRAFT_CLOSED',
          points: [
            [0.1, 0.1],
            [0.5, 0.1],
            [0.5, 0.5],
          ],
          open_segments: [],
        },
      }),
      600,
      800,
    );
    expect(s.outline).toEqual([
      { x: 60, y: 80 },
      { x: 300, y: 80 },
      { x: 300, y: 400 },
    ]);
  });

  it('ignores malformed or out-of-page numbers', () => {
    const s = suggestionsFrom(
      drawing({
        outline: {
          status: 'UNAVAILABLE',
          points: [],
          open_segments: [
            [2, 2, 3, 3],
            [0.1, 'x', 0.2, 0.2],
            [0.1, 0.1],
          ],
        },
      }),
      600,
      800,
    );
    expect(s.snapTargets).toEqual([]);
    expect(s.openSegments).toEqual([]);
  });

  it('works with no drawing at all', () => {
    expect(suggestionsFrom(null, 600, 800)).toEqual({
      outline: null,
      snapTargets: [],
      openSegments: [],
      candidates: [],
      reason: null,
    });
  });
});
