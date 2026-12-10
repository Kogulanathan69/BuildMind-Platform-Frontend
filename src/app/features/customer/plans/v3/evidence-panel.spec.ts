import { TestBed } from '@angular/core/testing';
import { Evidence } from './v3-api';
import { EvidencePanel } from './evidence-panel';

const check = (over: Partial<Evidence['checks'][number]> = {}) =>
  ({
    category: 'SETBACK_FRONT',
    scope: 'building',
    outcome: 'PASS',
    measured: 3.4,
    limit: 3,
    operator: '>=',
    unit: 'm',
    basis: 'measured from the confirmed boundary',
    ruleId: 'SYN-SETBACK_FRONT',
    ruleVersion: 1,
    synthetic: true,
    sourceDocument: 'SYNTHETIC-FIXTURE',
    sourcePage: 2,
    ...over,
  }) as Evidence['checks'][number];

const evidence = (checks: Evidence['checks']): Evidence =>
  ({
    overall: 'REVIEW_REQUIRED',
    counts: { PASS: 1, REVIEW_REQUIRED: 1, INSUFFICIENT_EVIDENCE: 1 },
    syntheticEvidence: true,
    notices: ['SYNTHETIC_REGULATORY_EVIDENCE'],
    geometryIntegrityHash: 'sha256:' + 'a'.repeat(64),
    checks,
  }) as Evidence;

function render(e: Evidence) {
  const fixture = TestBed.createComponent(EvidencePanel);
  fixture.componentRef.setInput('evidence', e);
  fixture.componentRef.setInput('revision', 4);
  fixture.detectChanges();
  return fixture;
}

const full = () =>
  evidence([
    check(),
    check({
      category: 'BUILDING_HEIGHT_MAX',
      outcome: 'REVIEW_REQUIRED',
      measured: 7.2,
      limit: 15,
    }),
    check({
      category: 'PARKING_MIN',
      outcome: 'INSUFFICIENT_EVIDENCE',
      measured: null,
      limit: null,
      operator: null,
    }),
  ]);

describe('EvidencePanel', () => {
  it('shows every field of every check, including the outcome, without a scrollable table', () => {
    const element = render(full()).nativeElement as HTMLElement;
    expect(element.querySelectorAll('.ev__row').length).toBe(3);
    const outcomes = [...element.querySelectorAll('.ev__badge')].map((b) => b.textContent?.trim());
    expect(outcomes).toEqual(['✓ Pass', '! Review required', '? Insufficient evidence']);
    expect(element.querySelector('table')).toBeNull();
    expect(element.textContent).toContain('Revision 4');
    expect(element.textContent).toContain('sha256:' + 'a'.repeat(64));
  });

  it('carries each outcome in words and a mark, not colour alone', () => {
    const element = render(full()).nativeElement as HTMLElement;
    for (const badge of element.querySelectorAll('.ev__badge')) {
      expect(badge.textContent?.replace(/[^A-Za-z]/g, '').length).toBeGreaterThan(3);
    }
  });

  it('filters by outcome and by rule category', () => {
    const fixture = render(full());
    const element = fixture.nativeElement as HTMLElement;
    const [outcome, category] = [...element.querySelectorAll('select')] as HTMLSelectElement[];
    outcome!.value = 'REVIEW_REQUIRED';
    outcome!.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(element.querySelectorAll('.ev__row').length).toBe(1);
    expect(element.textContent).toContain('BUILDING HEIGHT MAX');
    outcome!.value = 'ALL';
    outcome!.dispatchEvent(new Event('change'));
    category!.value = 'PARKING_MIN';
    category!.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(element.querySelectorAll('.ev__row').length).toBe(1);
    expect(element.textContent).toContain('not measured');
  });

  it('explains an outcome and names its source when the row is expanded', () => {
    const fixture = render(full());
    const element = fixture.nativeElement as HTMLElement;
    const details = element.querySelector('.ev__cell--more button') as HTMLButtonElement;
    details.click();
    fixture.detectChanges();
    expect(element.textContent).toContain('SYNTHETIC-FIXTURE p.2');
    expect(element.textContent).toContain('synthetic test rule, not a regulation');
    expect(details.getAttribute('aria-expanded')).toBe('true');
  });

  it('says that synthetic rules are not a compliance result', () => {
    const element = render(full()).nativeElement as HTMLElement;
    expect(element.textContent).toContain('SYNTHETIC test rules');
    expect(element.textContent).toContain('not a compliance result');
  });

  it('explains an unestablished limit rather than printing a number', () => {
    const element = render(full()).nativeElement as HTMLElement;
    expect(element.textContent).toContain('not established');
  });
});
