import { TestBed } from '@angular/core/testing';
import { EnvelopeView } from '../plans/v3/v3-api';
import { EnvelopeViewer } from './envelope-viewer';

const band = (x0: number, y0: number, x1: number, y1: number) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

function view(overrides: Partial<EnvelopeView['envelope']> = {}): EnvelopeView {
  return {
    projectId: 'p',
    landRevisionId: 'land-7',
    ruleSetVersion: 'ruleset:abc',
    computedAtUtc: '2026-12-03T00:00:00Z',
    envelope: {
      status: 'REVIEW_REQUIRED',
      landAreaM2: 375,
      buildableAreaM2: 260,
      maxFootprintM2: 225,
      maxGrossFloorAreaM2: 562.5,
      maxFloors: null,
      syntheticEvidence: true,
      diagnostics: ['HEIGHT_DATUM_REVIEW'],
      layers: {
        parcel: band(0, 0, 15, 25),
        edges: [
          { index: 0, role: 'FRONT', start: { x: 0, y: 0 }, end: { x: 15, y: 0 }, lengthM: 15 },
          { index: 1, role: 'SIDE', start: { x: 15, y: 0 }, end: { x: 15, y: 25 }, lengthM: 25 },
        ],
        setbacks: [
          {
            category: 'SETBACK_FRONT',
            edgeIndex: 0,
            distanceM: 3,
            unit: 'm',
            ruleId: 'SYN-SETBACK_FRONT',
            ruleVersion: 1,
            synthetic: true,
            polygon: band(0, 0, 15, 3),
          },
        ],
        restrictedAreas: [],
        envelope: [band(1, 3, 14, 23)],
        missing: ['BUILDING_HEIGHT_MAX'],
      },
      ...overrides,
    },
  } as EnvelopeView;
}

function render(v: EnvelopeView) {
  const fixture = TestBed.createComponent(EnvelopeViewer);
  fixture.componentRef.setInput('view', v);
  fixture.detectChanges();
  return fixture;
}

describe('EnvelopeViewer', () => {
  it('draws the parcel, the applied setback and the envelope, and names what is not established', () => {
    const fixture = render(view());
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.layer--parcel')?.getAttribute('points')).toContain('15,25');
    expect(element.querySelectorAll('.layer--setback').length).toBe(1);
    expect(element.querySelectorAll('.layer--envelope').length).toBe(1);
    const text = element.textContent ?? '';
    expect(text).toContain('BUILDING HEIGHT MAX');
    expect(text).toContain('Not established');
    expect(text).toContain('SYN-SETBACK_FRONT v1');
    expect(text).toContain('land-7');
  });

  it('draws nothing for a constraint that was never established, instead of a representative band', () => {
    const empty = view();
    const fixture = render({
      ...empty,
      envelope: {
        ...empty.envelope,
        buildableAreaM2: null,
        layers: {
          ...empty.envelope.layers,
          setbacks: [],
          envelope: [],
          missing: ['SETBACK_FRONT'],
        },
      },
    } as EnvelopeView);
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('.layer--setback').length).toBe(0);
    expect(element.querySelectorAll('.layer--envelope').length).toBe(0);
    expect(element.textContent).toContain('No setback rule was applied');
    expect(element.textContent).toContain('not established');
  });

  it('says synthetic rules are not a compliance result, and hides a layer on request', () => {
    const fixture = render(view());
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('SYNTHETIC test rules');
    const toggle = [...element.querySelectorAll('input[type=checkbox]')][2] as HTMLInputElement;
    toggle.click();
    fixture.detectChanges();
    expect(element.querySelectorAll('.layer--setback').length).toBe(0);
  });

  it('keeps the viewBox fixed while zooming so the drawing scale stays honest', () => {
    const fixture = render(view());
    const element = fixture.nativeElement as HTMLElement;
    const svg = element.querySelector('svg')!;
    const before = svg.getAttribute('viewBox');
    [...element.querySelectorAll('button')]
      .find((b) => b.getAttribute('aria-label') === 'Zoom in')!
      .click();
    fixture.detectChanges();
    expect(svg.getAttribute('viewBox')).toBe(before);
    expect(element.querySelector('g')?.getAttribute('transform')).toContain('scale(1.25');
  });

  it('renders structured backend diagnostics and envelopeAreaM2 fallback cleanly', () => {
    const fixture = render(
      view({
        buildableAreaM2: null,
        envelopeAreaM2: 143.97,
        diagnostics: [
          {
            code: 'PRELIMINARY_NOT_APPROVAL',
            message: 'Preliminary planning calculation only; not a building approval.',
          },
        ],
      }),
    );
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('144.0 m²');
    expect(text).toContain('PRELIMINARY NOT APPROVAL');
    expect(text).toContain('Preliminary planning calculation only');
  });
});
