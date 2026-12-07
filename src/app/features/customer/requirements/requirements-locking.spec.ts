import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { V3Api } from '../plans/v3/v3-api';
import { Capacity, CustomerApi } from '../customer-api';
import { RequirementsPage } from './requirements-page';

const catalogue = {
  version: 'cat-1',
  schemaVersion: '1',
  floorCountBounds: { minimum: 1, maximum: 3 },
  rooms: [
    { roomType: 'bedroom', required: true, bounds: { minimum: 1, maximum: 6 } },
    { roomType: 'balcony', required: false, bounds: { minimum: 0, maximum: 3 } },
  ],
  additionalSpaces: [{ option: 'garage', allowsOtherText: false, otherTextMaximumLength: null }],
  relationships: [],
  designMethods: [],
  designMethodPolicyAvailable: false,
  designMethodRequired: false,
};

const capacity = (over: Partial<Capacity>): Capacity => ({
  status: 'FEASIBLE',
  floorCount: 1,
  landAreaM2: 80,
  buildableAreaM2: 48,
  requiredAreaM2: 30,
  requiredTotalM2: 30,
  availableTotalM2: 48,
  remainingAreaM2: 18,
  limitingFloor: 0,
  regulatoryEvidenceStatus: 'UNVERIFIED',
  ruleSetVersion: null,
  syntheticConstraints: true,
  policyLabel: 'DEVELOPMENT ONLY',
  landMeasurementBasis: null,
  landMeasurementEstimated: false,
  rooms: [
    {
      roomType: 'bedroom',
      count: 1,
      minimum: 1,
      maximum: 6,
      maxFeasible: 2,
      canAdd: true,
      supported: true,
      reasonCode: null,
    },
    {
      roomType: 'balcony',
      count: 0,
      minimum: 0,
      maximum: 3,
      maxFeasible: 0,
      canAdd: false,
      supported: true,
      reasonCode: 'REQUIRES_UPPER_FLOOR',
    },
  ],
  spaces: [
    {
      option: 'garage',
      selected: false,
      canAdd: false,
      areaEstimated: true,
      reasonCode: 'NO_SPACE_LEFT',
    },
  ],
  floors: [
    { floorCount: 1, feasible: true, reasonCode: null },
    { floorCount: 2, feasible: true, reasonCode: null },
    { floorCount: 3, feasible: false, reasonCode: 'NO_SPACE_LEFT' },
  ],
  dependencies: [],
  unsupportedRoomTypes: [],
  alternatives: [],
  persisted: false,
  notice: 'n',
  ...over,
});

async function mount(answer: (body: { floorCount: number }) => Capacity) {
  vi.useFakeTimers();
  const api = {
    getRequirementsCatalogue: () => of(catalogue),
    getRequirements: () => of(null),
    saveRequirements: vi.fn(() =>
      of({
        revisionId: 'r1',
        floorCount: 1,
        groundFloorRooms: [],
        additionalSpaces: [],
        relationships: [],
        catalogueVersion: 'cat-1',
        designMethod: null,
      }),
    ),
    capacity: vi.fn((_: string, body: { floorCount: number }) => of(answer(body))),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: CustomerApi, useValue: api },
      { provide: V3Api, useValue: { listRequirements: () => of([]) } },
    ],
  });
  const fixture = TestBed.createComponent(RequirementsPage);
  fixture.componentRef.setInput('id', 'p1');
  fixture.detectChanges();
  await vi.advanceTimersByTimeAsync(400);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const plus = (name: string) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes(`More ${name}`),
    )!;
  return { fixture, el, api, plus, text: () => (el.textContent ?? '').replace(/\s+/g, ' ') };
}

describe('Home Requirements selection locking', () => {
  afterEach(() => vi.useRealTimers());

  it('disables a room that no longer fits and says why, while rooms that fit stay available', async () => {
    const { el, plus, text, api } = await mount(() => capacity({}));
    expect(api.capacity).toHaveBeenCalled();
    expect(plus('Bedroom')!.disabled).toBe(false);
    expect(plus('Balcony')!.disabled).toBe(true);
    expect(el.querySelector('[data-testid="lock-balcony"]')?.textContent).toContain(
      '2 or more floors',
    );
    expect(text()).toContain('Fits the buildable area');
    expect(text()).toContain('Remaining capacity');
  });

  it('holds a typed count to the largest number that still fits', async () => {
    const { fixture, el, plus } = await mount(() => capacity({}));
    const input = el.querySelectorAll<HTMLInputElement>('input[type="number"]')[1]!;
    input.value = '5';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(10);
    fixture.detectChanges();
    expect(plus('Bedroom')).not.toBeNull();
    expect(input.value).toBe('2');
  });

  it('locks a space that does not fit and keeps drafts savable but not layout generation', async () => {
    const { fixture, el, text } = await mount(() =>
      capacity({ status: 'INFEASIBLE', remainingAreaM2: -4 }),
    );
    const checkbox = el.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(checkbox.disabled).toBe(true);
    expect(el.querySelector('[data-testid="lock-space-garage"]')?.textContent).toContain(
      'No space left',
    );
    expect(text()).toContain('Too large for the buildable area');
    const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('aside button'));
    const save = buttons.find((b) => b.textContent?.includes('Save requirements'))!;
    const generate = buttons.find((b) => b.textContent?.includes('Generate Layouts'))!;
    expect(save.disabled).toBe(false);
    expect(generate.disabled).toBe(true);
    expect(el.querySelector('[data-testid="generation-blocked"]')).not.toBeNull();
    fixture.destroy();
  });
});
