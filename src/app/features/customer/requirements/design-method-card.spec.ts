import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { CustomerApi, RequirementsCatalogue, RequirementsSnapshot } from '../customer-api';
import { isManualMethod, methodWording } from './design-method';
import { DesignMethodCard } from './design-method-card';

const catalogue = (over: Partial<RequirementsCatalogue> = {}): RequirementsCatalogue => ({
  version: 'cat-1',
  schemaVersion: '1',
  floorCountBounds: { minimum: 1, maximum: 1 },
  rooms: [],
  additionalSpaces: [],
  relationships: [],
  designMethods: ['AI_GENERATED', 'MANUAL'],
  designMethodPolicyAvailable: true,
  designMethodRequired: true,
  ...over,
});
const snapshot = (designMethod: string | null): RequirementsSnapshot => ({
  revisionId: 'rev-1',
  projectId: 'p1',
  revisionNumber: 1,
  schemaVersion: '1',
  catalogueVersion: 'cat-1',
  floorCount: 1,
  groundFloorRooms: [],
  additionalSpaces: [],
  relationships: [],
  designMethod,
  createdAtUtc: 'x',
});

describe('DesignMethodCard', () => {
  let fixture: ComponentFixture<DesignMethodCard>;
  let api: { saveDesignMethod: ReturnType<typeof vi.fn> };
  const emitted = {
    value: [] as (string | null)[],
    saved: [] as RequirementsSnapshot[],
    reload: 0,
  };

  async function render(
    inputs: {
      catalogue?: RequirementsCatalogue;
      snapshot?: RequirementsSnapshot | null;
      value?: string | null;
    },
    save?: () => unknown,
  ) {
    api = { saveDesignMethod: vi.fn(save ?? (() => of(snapshot('MANUAL')))) };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DesignMethodCard],
      providers: [{ provide: CustomerApi, useValue: api }],
    });
    fixture = TestBed.createComponent(DesignMethodCard);
    fixture.componentRef.setInput('projectId', 'p1');
    fixture.componentRef.setInput('catalogue', inputs.catalogue ?? catalogue());
    fixture.componentRef.setInput('snapshot', inputs.snapshot ?? null);
    fixture.componentRef.setInput('value', inputs.value ?? null);
    emitted.value = [];
    emitted.saved = [];
    emitted.reload = 0;
    fixture.componentInstance.valueChange.subscribe((v) => emitted.value.push(v));
    fixture.componentInstance.saved.subscribe((s) => emitted.saved.push(s));
    fixture.componentInstance.reload.subscribe(() => emitted.reload++);
    await settle();
  }
  async function settle() {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const root = () => fixture.nativeElement as HTMLElement;
  const text = () => root().textContent?.replace(/\s+/g, ' ') ?? '';
  const save = () =>
    [...root().querySelectorAll('button')].find((b) =>
      /Save design method/.test(b.textContent ?? ''),
    ) as HTMLButtonElement | undefined;
  const radio = (n: number) => root().querySelectorAll<HTMLInputElement>('input[type="radio"]')[n]!;

  it('offers exactly the methods the catalogue offers, in plain words', async () => {
    await render({});
    expect(root().querySelectorAll('input[type="radio"]')).toHaveLength(2);
    expect(text()).toContain('AI-assisted layouts');
    expect(text()).toContain('I will draw it myself');
    expect(text()).toContain('Required');
    await render({
      catalogue: catalogue({ designMethods: ['AI_GENERATED'], designMethodRequired: false }),
    });
    expect(root().querySelectorAll('input[type="radio"]')).toHaveLength(1);
    expect(text()).not.toContain('draw it myself');
    expect(text()).not.toContain('Required');
  });

  it('shows nothing when the server has no design method policy', async () => {
    await render({ catalogue: catalogue({ designMethodPolicyAvailable: false }) });
    expect(root().querySelector('fieldset')).toBeNull();
    await render({ catalogue: catalogue({ designMethods: [] }) });
    expect(root().querySelector('fieldset')).toBeNull();
  });

  it('before the first revision it only reports the choice and says it is saved with the requirements', async () => {
    await render({ snapshot: null });
    radio(1).click();
    await settle();
    expect(emitted.value).toEqual(['MANUAL']);
    expect(save()).toBeUndefined();
    expect(text()).toContain('saved together with your requirements');
    expect(api.saveDesignMethod).not.toHaveBeenCalled();
  });

  it('saves on its own once a revision exists, bound to that revision and catalogue', async () => {
    await render({ snapshot: snapshot('AI_GENERATED'), value: 'AI_GENERATED' });
    expect(save()!.disabled).toBe(true);
    fixture.componentRef.setInput('value', 'MANUAL');
    await settle();
    expect(save()!.disabled).toBe(false);
    save()!.click();
    await settle();
    expect(api.saveDesignMethod).toHaveBeenCalledWith('p1', {
      expectedRevisionId: 'rev-1',
      catalogueVersion: 'cat-1',
      designMethod: 'MANUAL',
    });
    expect(emitted.saved).toHaveLength(1);
    expect(text()).toContain('Design method saved.');
  });

  it('a required method cannot be cleared', async () => {
    await render({ snapshot: snapshot('MANUAL'), value: null });
    expect(save()!.disabled).toBe(true);
  });

  it('409 says this changed since you opened it, offers Reload and never retries', async () => {
    await render({ snapshot: snapshot('AI_GENERATED'), value: 'MANUAL' }, () =>
      throwError(
        () =>
          new AppError({ kind: 'conflict', message: 'x', code: 'REVISION_CONFLICT', status: 409 }),
      ),
    );
    save()!.click();
    await settle();
    expect(text()).toContain('This changed since you opened it');
    expect(api.saveDesignMethod).toHaveBeenCalledTimes(1);
    expect(emitted.saved).toHaveLength(0);
    [...root().querySelectorAll('button')]
      .find((b) => /Reload the latest requirements/.test(b.textContent ?? ''))!
      .click();
    expect(emitted.reload).toBe(1);
    expect(api.saveDesignMethod).toHaveBeenCalledTimes(1);
  });

  it('shows other failures with the server message', async () => {
    await render({ snapshot: snapshot('AI_GENERATED'), value: 'MANUAL' }, () =>
      throwError(
        () => new AppError({ kind: 'validation', message: 'Not allowed here', status: 400 }),
      ),
    );
    save()!.click();
    await settle();
    expect(text()).toContain('The design method was not saved');
    expect(text()).toContain('Not allowed here');
    expect(text()).not.toContain('Reload the latest');
  });
});

describe('design method wording', () => {
  it('knows the catalogue values and humanises unknown ones without inventing meaning', () => {
    expect(methodWording('AI_GENERATED').label).toBe('AI-assisted layouts');
    expect(methodWording('HYBRID_REVIEW').label).toBe('Hybrid review');
    expect(methodWording('HYBRID_REVIEW').help).toBe(
      'Offered by the current requirement catalogue.',
    );
    expect(isManualMethod('MANUAL')).toBe(true);
    expect(isManualMethod('manual_draw')).toBe(true);
    expect(isManualMethod('AI_GENERATED')).toBe(false);
    expect(isManualMethod(null)).toBe(false);
  });
});
