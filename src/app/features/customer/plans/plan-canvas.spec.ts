import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SAMPLE, sampleFloor } from '../../../shared/plan/plan-sample';
import { PLAN_MARGIN_M, PlanCanvas, PlanSelection } from './plan-canvas';
import { PlanIntent } from './plan-intents';

/**
 * The sample floor spans 0..9 m both ways, so the canvas viewBox is (-1.5, -10.5, 12, 12). The svg is
 * given a 120 px square box, so one metre is 10 px: (x, y) metres is ((x+1.5)*10, (10.5-y)*10) px.
 */
// The sample floor spans 0..9 m; the 120 px test canvas shows it plus PLAN_MARGIN_M on each side.
const M = PLAN_MARGIN_M;
const S = 120 / (9 + 2 * M);
const px = (x: number, y: number) => ({ clientX: (x + M) * S, clientY: (9 + M - y) * S });

function mouse(
  target: Element,
  type: string,
  at?: { clientX: number; clientY: number },
  init: object = {},
): void {
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...at, ...init }));
}

describe('PlanCanvas', () => {
  let fixture: ComponentFixture<PlanCanvas>;
  let intents: PlanIntent[];
  let selections: (PlanSelection | null)[];
  let svg: SVGSVGElement;
  const el = (selector: string) => fixture.nativeElement.querySelector(selector) as Element;
  const all = (selector: string) =>
    [...fixture.nativeElement.querySelectorAll(selector)] as Element[];
  const bedroom = () => all('polygon[role="button"]')[2]!;

  function setup(
    inputs: Partial<Record<'editable' | 'selection' | 'neighborPolicy', unknown>> = {},
  ) {
    fixture = TestBed.createComponent(PlanCanvas);
    fixture.componentRef.setInput('floor', sampleFloor());
    fixture.componentRef.setInput('editable', true);
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    intents = [];
    selections = [];
    fixture.componentInstance.intent.subscribe((i) => intents.push(i));
    fixture.componentInstance.selectionChange.subscribe((s) => selections.push(s));
    fixture.detectChanges();
    svg = el('svg') as SVGSVGElement;
    svg.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 120,
        height: 120,
        right: 120,
        bottom: 120,
        x: 0,
        y: 0,
        height_: 0,
      }) as unknown as DOMRect;
  }

  it('draws every room, wall and opening and names them for assistive technology', () => {
    setup();
    expect(all('polygon[role="button"]')).toHaveLength(3);
    expect(all('line[role="button"]')).toHaveLength(11 + 3);
    expect(bedroom().getAttribute('aria-label')).toBe('Room Bedroom, 4 by 4 metres');
    expect(
      all('line[role="button"]').some(
        (l) => l.getAttribute('aria-label') === 'Door, 0.9 metres wide, in Living room',
      ),
    ).toBe(true);
    expect(
      all('line[role="button"]').some(
        (l) => l.getAttribute('aria-label') === 'Window, 1.2 metres wide, in Kitchen',
      ),
    ).toBe(true);
  });

  it('draws y upward: the bedroom label sits above the living room label', () => {
    setup();
    const ys = all('text').map((t) => Number(t.getAttribute('y')));
    expect(ys[2]!).toBeLessThan(ys[0]!);
  });

  it('a click selects without producing an edit', () => {
    setup();
    mouse(bedroom(), 'pointerdown', px(2, 7));
    mouse(svg, 'pointerup', px(2, 7));
    expect(selections).toEqual([{ kind: 'room', id: SAMPLE.bedroom }]);
    expect(intents).toEqual([]);
  });

  it('dragging a room shows a ghost, then emits a moveRoom intent and leaves the floor untouched', () => {
    setup();
    const before = JSON.stringify(fixture.componentInstance.floor());
    mouse(bedroom(), 'pointerdown', px(2, 7));
    mouse(svg, 'pointermove', px(3, 6.5));
    fixture.detectChanges();
    expect(el('[data-ghost]')).not.toBeNull();
    expect(intents).toEqual([]);
    mouse(svg, 'pointerup', px(3, 6.5));
    fixture.detectChanges();
    expect(intents).toEqual([
      {
        type: 'moveRoom',
        roomId: SAMPLE.bedroom,
        deltaX: 1,
        deltaY: -0.5,
        neighborPolicy: 'reject',
      },
    ]);
    expect(el('[data-ghost]')).toBeNull();
    expect(JSON.stringify(fixture.componentInstance.floor())).toBe(before);
  });

  it('uses the neighbour policy it was given', () => {
    setup({ neighborPolicy: 'adjustAdjacent' });
    mouse(bedroom(), 'pointerdown', px(2, 7));
    mouse(svg, 'pointerup', px(3, 7));
    expect(intents[0]).toMatchObject({ neighborPolicy: 'adjustAdjacent' });
  });

  it('shows corner handles only for a selected rectangular room, and dragging one emits resizeRoom', () => {
    setup();
    expect(all('[data-handle="resize"]')).toHaveLength(0);
    fixture.componentRef.setInput('selection', { kind: 'room', id: SAMPLE.bedroom });
    fixture.detectChanges();
    const handles = all('[data-handle="resize"]');
    expect(handles).toHaveLength(4);
    // The north-east handle sits at (4, 9).
    const ne = handles.find((h) => h.getAttribute('cx') === '4' && h.getAttribute('cy') === '9')!;
    mouse(ne, 'pointerdown', px(4, 9));
    mouse(svg, 'pointermove', px(5, 10));
    mouse(svg, 'pointerup', px(5, 10));
    expect(intents).toEqual([
      {
        type: 'resizeRoom',
        roomId: SAMPLE.bedroom,
        scaleX: 1.25,
        scaleY: 1.25,
        anchorX: 0,
        anchorY: 5,
        neighborPolicy: 'reject',
      },
    ]);
  });

  it('dragging the end of a selected wall emits updateWall for that end only', () => {
    setup({ selection: { kind: 'wall', id: SAMPLE.wBedBottom } });
    const [start, end] = all('[data-handle="wall-end"]');
    expect(start && end).toBeTruthy();
    mouse(end!, 'pointerdown', px(4, 5));
    mouse(svg, 'pointerup', px(4.5, 5));
    expect(intents).toEqual([
      { type: 'updateWall', wallId: SAMPLE.wBedBottom, endX: 4.5, endY: 5 },
    ]);
  });

  it('dragging a door along its wall emits moveOpening', () => {
    setup();
    const door = all('line[role="button"]').find(
      (l) => l.getAttribute('aria-label') === 'Door, 0.9 metres wide, in Living room',
    )!;
    // The living-room door sits at 2.0–2.9 m along the bottom wall; grab its middle and slide right.
    mouse(door, 'pointerdown', px(2.45, 0));
    mouse(svg, 'pointermove', px(3.45, 0));
    mouse(svg, 'pointerup', px(3.45, 0));
    expect(selections[0]).toEqual({ kind: 'opening', id: SAMPLE.doorLiving });
    expect(intents).toEqual([{ type: 'moveOpening', openingId: SAMPLE.doorLiving, offset: 3 }]);
  });

  it('selecting a wall does not start a drag', () => {
    setup();
    const wall = all('line[role="button"]').find((l) =>
      l.getAttribute('aria-label')?.startsWith('Wall'),
    )!;
    mouse(wall, 'pointerdown', px(1, 5));
    mouse(svg, 'pointerup', px(3, 5));
    expect(selections[0]).toMatchObject({ kind: 'wall' });
    expect(intents).toEqual([]);
  });

  it('Escape cancels a drag in progress', () => {
    setup();
    mouse(bedroom(), 'pointerdown', px(2, 7));
    mouse(svg, 'pointermove', px(3, 7));
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    mouse(svg, 'pointerup', px(3, 7));
    fixture.detectChanges();
    expect(intents).toEqual([]);
    expect(el('[data-ghost]')).toBeNull();
  });

  it('arrow keys on a focused room nudge it by 10 cm, or 1 m with Shift', () => {
    setup();
    bedroom().dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
    );
    bedroom().dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(intents).toEqual([
      {
        type: 'moveRoom',
        roomId: SAMPLE.bedroom,
        deltaX: 0.1,
        deltaY: 0,
        neighborPolicy: 'reject',
      },
      { type: 'moveRoom', roomId: SAMPLE.bedroom, deltaX: 0, deltaY: -1, neighborPolicy: 'reject' },
    ]);
  });

  it('Enter selects the focused room', () => {
    setup();
    bedroom().dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    expect(selections).toEqual([{ kind: 'room', id: SAMPLE.bedroom }]);
  });

  it('a read-only canvas (the preview, or while a preview is open) never produces an edit', () => {
    setup({ editable: false, selection: { kind: 'room', id: SAMPLE.bedroom } });
    expect(all('[data-handle]')).toHaveLength(0);
    mouse(bedroom(), 'pointerdown', px(2, 7));
    mouse(svg, 'pointermove', px(4, 7));
    mouse(svg, 'pointerup', px(4, 7));
    bedroom().dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
    );
    expect(intents).toEqual([]);
  });

  it('copes with an empty floor', () => {
    setup();
    fixture.componentRef.setInput('floor', undefined);
    fixture.detectChanges();
    expect(all('polygon')).toHaveLength(0);
  });
});
