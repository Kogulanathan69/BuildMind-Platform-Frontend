import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { Capacity } from '../customer-api';
import { CapacityAlternative, RequirementFit, capacityReason } from './requirement-fit';

const capacity = (over: Partial<Capacity> = {}): Capacity => ({
  status: 'FEASIBLE',
  floorCount: 1,
  landAreaM2: 600,
  buildableAreaM2: 100,
  requiredAreaM2: 60,
  requiredTotalM2: 60,
  availableTotalM2: 100,
  remainingAreaM2: 40,
  limitingFloor: 0,
  regulatoryEvidenceStatus: 'UNVERIFIED',
  ruleSetVersion: null,
  syntheticConstraints: true,
  policyLabel: 'DEVELOPMENT ONLY',
  landMeasurementBasis: 'VERIFIED_DISTANCES',
  landMeasurementEstimated: false,
  rooms: [],
  spaces: [],
  floors: [],
  dependencies: [],
  unsupportedRoomTypes: [],
  alternatives: [],
  persisted: false,
  notice: 'n',
  ...over,
});

function mount(c: Capacity | null, state: 'ready' | 'unavailable' | 'checking' = 'ready') {
  TestBed.configureTestingModule({});
  const fixture = TestBed.createComponent(RequirementFit);
  fixture.componentRef.setInput('capacity', c);
  fixture.componentRef.setInput('state', state);
  fixture.componentRef.setInput('message', 'Confirm your land first.');
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, text: () => (el.textContent ?? '').replace(/\s+/g, ' ') };
}

describe('RequirementFit', () => {
  it('shows required, buildable and remaining area for a selection that fits', () => {
    const { el, text } = mount(capacity());
    expect(text()).toContain('Fits the buildable area');
    expect(el.querySelector('[data-testid="fit-required"]')?.textContent).toContain('60');
    expect(el.querySelector('[data-testid="fit-buildable"]')?.textContent).toContain('100');
    expect(el.querySelector('[data-testid="fit-remaining"]')?.textContent).toContain('40');
    expect(text()).not.toContain('layouts cannot be generated');
  });

  it('labels synthetic constraints and an estimated land scale, never as official rules', () => {
    const { text } = mount(capacity({ landMeasurementEstimated: true }));
    expect(text()).toContain('Preliminary planning estimate');
    expect(text()).toContain('synthetic development data, not official UDA regulations');
    expect(text()).toContain('pending human approval');
    expect(text()).toContain('land boundary scale is estimated');
  });

  it('explains a selection that is too large and offers the complete alternatives the server found', () => {
    const alt: CapacityAlternative = {
      kind: 'ROOM',
      summary: 'Bedroom: 4 → 3',
      floorCount: 1,
      rooms: [{ roomType: 'bedroom', count: 3 }],
      additionalSpaces: [],
      requiredAreaM2: 80,
    };
    const { fixture, el, text } = mount(
      capacity({
        status: 'INFEASIBLE',
        requiredAreaM2: 130,
        remainingAreaM2: -30,
        alternatives: [alt],
      }),
    );
    expect(text()).toContain('Too large for the buildable area');
    expect(text()).toContain('save this as a draft');
    expect(text()).toContain('Bedroom: 4 → 3');
    let applied: CapacityAlternative | null = null;
    fixture.componentInstance.apply.subscribe((a) => (applied = a));
    Array.from(el.querySelectorAll('button'))
      .find((b) => b.textContent?.includes('Use this'))!
      .click();
    expect(applied).toEqual(alt);
  });

  it('asks for more floors when a staircase or balcony has none to stand on', () => {
    const { text } = mount(
      capacity({
        status: 'INFEASIBLE',
        floorCount: 1,
        dependencies: [{ roomType: 'balcony', code: 'REQUIRES_UPPER_FLOOR', minimumFloors: 2 }],
      }),
    );
    expect(text()).toContain('Needs more floors');
    expect(text()).toContain('Balcony needs at least 2 floors');
  });

  it('says a room type without a verified size rule cannot be checked, instead of inventing one', () => {
    const { text } = mount(capacity({ status: 'UNSUPPORTED', unsupportedRoomTypes: ['garage'] }));
    expect(text()).toContain('No verified size rule yet for Garage');
    expect(text()).toContain('layouts cannot be generated');
  });

  it('shows why the check is unavailable when the land is not confirmed', () => {
    const { text } = mount(null, 'unavailable');
    expect(text()).toContain('Confirm your land first.');
  });

  it('maps reason codes to short customer wording', () => {
    expect(capacityReason('NO_SPACE_LEFT')).toContain('No space left');
    expect(capacityReason('REQUIRES_MULTIPLE_FLOORS')).toContain('2 or more floors');
    expect(capacityReason('UNSUPPORTED_ROOM_TYPE')).toContain('No verified size rule');
    expect(capacityReason(null)).toBeNull();
  });
});
