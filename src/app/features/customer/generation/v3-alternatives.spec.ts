import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AppError } from '../../../core/api/app-error';
import { V3Alternative, V3Api, V3Comparison } from '../plans/v3/v3-api';
import { V3Alternatives } from './v3-alternatives';

const square = (x0: number, y0: number, x1: number, y1: number) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

const alt = (id: string, over: Partial<V3Alternative> = {}): V3Alternative =>
  ({
    alternativeId: id,
    planId: 'plan-' + id,
    strategy: 'l-shaped-wings',
    footprint: 'L_SHAPED',
    floors: 1,
    grossFloorAreaM2: 100,
    netUsableM2: 80,
    roomCount: 4,
    parkingBays: 1,
    circulationShare: 0.12,
    qualityScore: 0.7,
    requirementsStatus: 'MET',
    evidenceStatus: 'REVIEW_REQUIRED',
    warnings: [],
    detail: {
      geometryV3: {
        floors: [{ spaces: [{ category: 'ROOM', polygon: square(0, 0, 4, 3) }] }],
      },
    },
    ...over,
  }) as V3Alternative;

const comparison = (ids: string[]): V3Comparison =>
  ({
    schemaVersion: 'bm-alternative-comparison/1',
    alternatives: ids.map((id) => ({
      alternativeId: id,
      strategy: 's',
      footprint: 'L_SHAPED',
      floors: 1,
      requirementsStatus: 'MET',
      evidenceStatus: 'REVIEW_REQUIRED',
      warnings: [],
    })),
    rows: [
      {
        label: 'Gross floor area',
        unit: 'm²',
        higherIsBetter: true,
        cells: ids.map((id, index) => ({ alternativeId: id, value: 100 + index * 20 })),
      },
    ],
    qualityIsNotCompliance: true,
    note: 'Architectural quality is a design score.',
  }) as V3Comparison;

function render(
  alternatives: V3Alternative[],
  table = comparison(alternatives.map((a) => a.alternativeId)),
) {
  TestBed.configureTestingModule({
    providers: [
      {
        provide: V3Api,
        useValue: { alternatives: () => of(alternatives), comparison: () => of(table) },
      },
    ],
  });
  const fixture = TestBed.createComponent(V3Alternatives);
  fixture.componentRef.setInput('projectId', 'p');
  fixture.componentRef.setInput('jobId', 'j');
  fixture.detectChanges();
  return fixture;
}

describe('V3Alternatives', () => {
  it('shows each alternative with its own figures and keeps quality apart from regulation evidence', () => {
    const fixture = render([alt('a'), alt('b', { footprint: 'COURTYARD', qualityScore: 0.81 })]);
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('L SHAPED');
    expect(text).toContain('COURTYARD');
    expect(text).toContain('Architectural quality score: 0.70');
    expect(text).toContain('Regulation evidence: REVIEW REQUIRED');
    expect(text).toContain('Compare alternatives');
  });

  it('names the layout arrangement in plain words', () => {
    const fixture = render([
      alt('a', { strategy: 'compact' }),
      alt('b', { strategy: 'spacious' }),
      alt('c', { strategy: 'l-shaped-wings' }),
    ]);
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Compact layout');
    expect(text).toContain('Spacious layout');
    expect(text).toContain('L shaped wings layout');
    expect(text).not.toContain('l-shaped-wings');
  });

  it('shows what was generated and nothing more when only one alternative was feasible', () => {
    const fixture = render([alt('only')]);
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('.alts__card').length).toBe(1);
    expect(element.querySelector('table')).toBeNull(); // nothing to compare against
  });

  it.each([
    [['a'], 'Only 1 distinct layout fits'],
    [['a', 'b'], 'Only 2 distinct layouts fit'],
  ])('says how many distinct layouts fit when there are fewer than three (%s)', (ids, line) => {
    const fixture = render(ids.map((id) => alt(id)));
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain(line);
    expect(element.querySelectorAll('.alts__card')).toHaveLength(ids.length);
  });

  it('adds no such line when three layouts were produced', () => {
    const fixture = render([alt('a'), alt('b'), alt('c')]);
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('distinct layout');
  });

  it('says plainly when the engine produced no alternative', () => {
    const fixture = render([], comparison([]));
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'No alternative was feasible',
    );
  });

  it('marks the better figure in a row without calling any design approved', () => {
    const fixture = render([alt('a'), alt('b')]);
    const element = fixture.nativeElement as HTMLElement;
    const toggle = element.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    toggle.click();
    fixture.detectChanges();
    expect(element.textContent).toContain('Architectural quality is a design score');
    expect(element.querySelector('.alts__card')).toBeNull();
    const best = element.querySelectorAll('.alts__best');
    expect(best.length).toBe(1);
    expect(best[0]?.textContent?.trim()).toBe('120');
    expect(element.textContent).not.toContain('approved');
    toggle.click();
    fixture.detectChanges();
    expect(element.querySelector('table')).toBeNull();
    expect(element.querySelectorAll('.alts__card')).toHaveLength(2);
  });

  it('reports a failure instead of showing an empty comparison', () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: V3Api,
          useValue: {
            alternatives: () =>
              throwError(
                () => new AppError({ kind: 'server', status: 503, message: 'Engine busy' }),
              ),
            comparison: () => of(comparison([])),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(V3Alternatives);
    fixture.componentRef.setInput('projectId', 'p');
    fixture.componentRef.setInput('jobId', 'j');
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Engine busy');
  });
});
