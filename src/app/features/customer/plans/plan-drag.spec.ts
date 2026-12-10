import { validateEditRequest } from '../../../shared/plan/plan-command.schema';
import {
  CLICK_TOLERANCE_M,
  MIN_ROOM_SIDE_M,
  beginMoveRoom,
  beginOpening,
  beginResize,
  beginWallEnd,
  cornerPoint,
  finishDrag,
  ghostOf,
  nudgeIntent,
  updateDrag,
} from './plan-drag';
import { PlanIntent, buildEditRequest } from './plan-intents';
import { SAMPLE, samplePlan, sampleFloor, uid } from '../../../shared/plan/plan-sample';

const f = sampleFloor();
const bedroom = f.rooms[2]!; // (0,5)-(4,9)
const bedBottom = f.walls.find((w) => w.id === SAMPLE.wBedBottom)!;
const doorLiving = f.openings.find((o) => o.id === SAMPLE.doorLiving)!;
const livingBottom = f.walls.find((w) => w.id === SAMPLE.wLivingBottom)!;

const toRequest = (intent: PlanIntent) => {
  let n = 0;
  return buildEditRequest(samplePlan(), SAMPLE.floorId, intent, () => uid(7000 + ++n));
};

describe('dragging a room produces a moveRoom intent', () => {
  it('moves by the snapped distance and picks the policy', () => {
    const s = updateDrag(beginMoveRoom(bedroom, { x: 2, y: 7 }), { x: 2.52, y: 6.48 });
    expect(finishDrag(s, 'reject')).toEqual({
      type: 'moveRoom',
      roomId: bedroom.id,
      deltaX: 0.5,
      deltaY: -0.5,
      neighborPolicy: 'reject',
    });
    expect(finishDrag(s, 'adjustAdjacent')).toMatchObject({ neighborPolicy: 'adjustAdjacent' });
  });

  it('treats a tiny movement as a click, not an edit', () => {
    const s = updateDrag(beginMoveRoom(bedroom, { x: 2, y: 7 }), { x: 2.02, y: 7.01 });
    expect(finishDrag(s, 'reject')).toBeNull();
    expect(CLICK_TOLERANCE_M).toBeGreaterThan(0.02);
  });

  it('draws a ghost outline moved by the same amount, without touching the room', () => {
    const before = JSON.stringify(bedroom);
    const ghost = ghostOf(updateDrag(beginMoveRoom(bedroom, { x: 0, y: 0 }), { x: 1, y: 2 }));
    expect(ghost.kind).toBe('polygon');
    expect(ghost.kind === 'polygon' && ghost.points[0]).toEqual({ x: 1, y: 7 });
    expect(JSON.stringify(bedroom)).toBe(before);
  });
});

describe('dragging a corner handle produces a resizeRoom intent', () => {
  it('keeps the opposite corner fixed and sends it as the absolute anchor', () => {
    const s = updateDrag(beginResize(bedroom, 'ne'), { x: 5, y: 10 });
    const intent = finishDrag(s, 'reject')!;
    expect(intent).toEqual({
      type: 'resizeRoom',
      roomId: bedroom.id,
      scaleX: 1.25,
      scaleY: 1.25,
      anchorX: 0,
      anchorY: 5,
      neighborPolicy: 'reject',
    });
  });

  it('works from every corner, anchoring the opposite one', () => {
    expect(cornerPoint(bedroom, 'sw')).toEqual({ x: 0, y: 5 });
    expect(cornerPoint(bedroom, 'ne')).toEqual({ x: 4, y: 9 });
    const sw = finishDrag(updateDrag(beginResize(bedroom, 'sw'), { x: -1, y: 4 }), 'reject')!;
    expect(sw).toMatchObject({ anchorX: 4, anchorY: 9, scaleX: 1.25, scaleY: 1.25 });
    const nw = finishDrag(updateDrag(beginResize(bedroom, 'nw'), { x: 0, y: 8 }), 'reject')!;
    expect(nw).toMatchObject({ anchorX: 4, anchorY: 5, scaleX: 1, scaleY: 0.75 });
    const se = finishDrag(updateDrag(beginResize(bedroom, 'se'), { x: 6, y: 5 }), 'reject')!;
    expect(se).toMatchObject({ anchorX: 0, anchorY: 9, scaleX: 1.5, scaleY: 1 });
  });

  it('never asks for a room smaller than the minimum side', () => {
    const intent = finishDrag(
      updateDrag(beginResize(bedroom, 'ne'), { x: 0.1, y: 5.1 }),
      'reject',
    )!;
    expect(intent).toMatchObject({
      type: 'resizeRoom',
      scaleX: MIN_ROOM_SIDE_M / 4,
      scaleY: MIN_ROOM_SIDE_M / 4,
    });
  });

  it('ignores a handle that did not really move', () => {
    expect(
      finishDrag(updateDrag(beginResize(bedroom, 'ne'), { x: 4.01, y: 9.01 }), 'reject'),
    ).toBeNull();
  });

  it('shows a ghost rectangle while dragging', () => {
    const ghost = ghostOf(updateDrag(beginResize(bedroom, 'ne'), { x: 6, y: 11 }));
    expect(ghost.kind === 'polygon' && ghost.points).toEqual([
      { x: 0, y: 5 },
      { x: 6, y: 5 },
      { x: 6, y: 11 },
      { x: 0, y: 11 },
    ]);
  });
});

describe('dragging a wall end produces an updateWall intent', () => {
  it('moves only the dragged end', () => {
    const start = finishDrag(
      updateDrag(beginWallEnd(bedBottom, 'start'), { x: -0.5, y: 5 }),
      'reject',
    );
    expect(start).toEqual({ type: 'updateWall', wallId: bedBottom.id, startX: -0.5, startY: 5 });
    const end = finishDrag(
      updateDrag(beginWallEnd(bedBottom, 'end'), { x: 4.5, y: 5.2 }),
      'reject',
    );
    expect(end).toEqual({ type: 'updateWall', wallId: bedBottom.id, endX: 4.5, endY: 5.2 });
  });

  it('is a click when the end barely moved, and draws a ghost line from the fixed end', () => {
    expect(
      finishDrag(updateDrag(beginWallEnd(bedBottom, 'end'), { x: 4.01, y: 5 }), 'reject'),
    ).toBeNull();
    const ghost = ghostOf(updateDrag(beginWallEnd(bedBottom, 'start'), { x: 1, y: 5 }));
    expect(ghost).toEqual({ kind: 'line', from: { x: 1, y: 5 }, to: bedBottom.end });
  });
});

describe('dragging an opening produces a moveOpening intent', () => {
  it('slides along the wall, centred on the pointer and snapped', () => {
    const s = updateDrag(beginOpening(livingBottom, doorLiving, { x: 2.45, y: 0 }), {
      x: 3.52,
      y: 0.3,
    });
    expect(finishDrag(s, 'reject')).toEqual({
      type: 'moveOpening',
      openingId: doorLiving.id,
      offset: 3.05,
    });
  });

  it('stays on the wall at both ends', () => {
    const start = finishDrag(
      updateDrag(beginOpening(livingBottom, doorLiving, { x: 2, y: 0 }), { x: -3, y: 0 }),
      'reject',
    );
    expect(start).toMatchObject({ offset: 0 });
    const end = finishDrag(
      updateDrag(beginOpening(livingBottom, doorLiving, { x: 2, y: 0 }), { x: 99, y: 0 }),
      'reject',
    );
    expect(end).toMatchObject({ offset: 4.1 });
  });

  it('is a click when it did not move, and ghosts a segment on the wall', () => {
    expect(
      finishDrag(
        updateDrag(beginOpening(livingBottom, doorLiving, { x: 2.45, y: 0 }), { x: 2.46, y: 0 }),
        'reject',
      ),
    ).toBeNull();
    const ghost = ghostOf(
      updateDrag(beginOpening(livingBottom, doorLiving, { x: 2, y: 0 }), { x: 4, y: 0 }),
    );
    expect(ghost).toEqual({ kind: 'segment', from: { x: 3.55, y: 0 }, to: { x: 4.45, y: 0 } });
  });
});

describe('keyboard nudges', () => {
  it('maps arrows to 10 cm moves and Shift to 1 m, with up being plan up', () => {
    expect(nudgeIntent(bedroom.id, 'ArrowRight', false, 'reject')).toMatchObject({
      deltaX: 0.1,
      deltaY: 0,
    });
    expect(nudgeIntent(bedroom.id, 'ArrowLeft', true, 'reject')).toMatchObject({
      deltaX: -1,
      deltaY: 0,
    });
    expect(nudgeIntent(bedroom.id, 'ArrowUp', false, 'reject')).toMatchObject({
      deltaX: 0,
      deltaY: 0.1,
    });
    expect(nudgeIntent(bedroom.id, 'ArrowDown', true, 'adjustAdjacent')).toMatchObject({
      deltaY: -1,
      neighborPolicy: 'adjustAdjacent',
    });
    expect(nudgeIntent(bedroom.id, 'a', false, 'reject')).toBeNull();
  });
});

describe('everything a drag can produce is a valid backend command', () => {
  const sessions = [
    updateDrag(beginMoveRoom(bedroom, { x: 2, y: 7 }), { x: 3, y: 7.5 }),
    updateDrag(beginResize(bedroom, 'ne'), { x: 5, y: 10 }),
    updateDrag(beginResize(bedroom, 'sw'), { x: -1, y: 3 }),
    updateDrag(beginWallEnd(bedBottom, 'end'), { x: 4.5, y: 5 }),
    updateDrag(beginOpening(livingBottom, doorLiving, { x: 2, y: 0 }), { x: 3, y: 0 }),
  ];
  it.each(sessions.map((s, i) => [`${s.kind} #${i}`, s] as const))('%s', (_name, s) => {
    const intent = finishDrag(s, 'reject')!;
    expect(intent).not.toBeNull();
    expect(validateEditRequest(toRequest(intent))).toEqual({ valid: true });
  });

  it('never changes the room, wall or opening it was dragged from', () => {
    const before = JSON.stringify([bedroom, bedBottom, doorLiving, livingBottom]);
    for (const s of sessions) {
      ghostOf(s);
      finishDrag(s, 'reject');
    }
    expect(JSON.stringify([bedroom, bedBottom, doorLiving, livingBottom])).toBe(before);
  });
});
