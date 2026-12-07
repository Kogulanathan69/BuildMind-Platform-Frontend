import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RuntimeConfigService } from '../../../core/config/runtime-config.service';
import { SurveyLocationCheck } from '../customer-api';
import { SurveyLocationPanel } from './survey-location-panel';

const check = (street: string | null, village: string | null): SurveyLocationCheck =>
  ({
    comparison: {
      outcome: 'INSUFFICIENT_INFORMATION',
      exactParcel: 'NOT_VERIFIED',
      reasons: [],
      evidence: [
        ...(street ? [{ source: 'SURVEY', field: 'street', value: street }] : []),
        ...(village ? [{ source: 'SURVEY', field: 'village', value: village }] : []),
      ],
      requiresAcknowledgement: false,
      uncertainty: [],
    },
  }) as unknown as SurveyLocationCheck;

function setup(token: string, data: SurveyLocationCheck, provider = 'google') {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: RuntimeConfigService,
        useValue: { config: () => ({ map: { publicToken: token, provider } }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(SurveyLocationPanel);
  fixture.componentRef.setInput('projectId', 'p1');
  fixture.componentRef.setInput('surveyId', 's1');
  fixture.componentRef.setInput('check', data);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const button = () =>
    Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Suggest a place'),
    );
  return { fixture, el, button, text: () => (el.textContent ?? '').replace(/\s+/g, ' ') };
}

describe('SurveyLocationPanel map suggestion', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('offers nothing without a map token or without a street and village from the survey', () => {
    expect(setup('', check('Temple Road', 'Nallur')).button()).toBeUndefined();
    TestBed.resetTestingModule();
    expect(setup('pk.test', check('Temple Road', null)).button()).toBeUndefined();
  });

  it('asks the map search only when the customer clicks, and only suggests a place', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        features: [
          {
            geometry: { coordinates: [80.03, 9.67] },
            properties: { name: 'Nallur', full_address: 'Nallur, Jaffna' },
          },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { fixture, button, text } = setup('pk.test', check('Temple Road', 'Nallur'));
    expect(fetchMock).not.toHaveBeenCalled();
    button()!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = new URL((fetchMock.mock.calls[0] as unknown as [string])[0]);
    expect(url.hostname).toBe('api.mapbox.com');
    expect(url.searchParams.get('q')).toBe('Temple Road, Nallur');
    expect(text()).toContain('approximate address matches');
    expect(text()).toContain('No saved pin to compare with');
    expect(text()).toContain('kept to Mapbox maps');
    expect(text()).toContain('9.67');
  });

  it('says so when the map search finds nothing or fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ features: [] })),
    );
    const first = setup('pk.test', check('Temple Road', 'Nallur'));
    first.button()!.click();
    await first.fixture.whenStable();
    first.fixture.detectChanges();
    expect(first.text()).toContain('found nothing');
    TestBed.resetTestingModule();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline');
      }),
    );
    const second = setup('pk.test', check('Temple Road', 'Nallur'));
    second.button()!.click();
    await vi.waitFor(
      () => {
        second.fixture.detectChanges();
        expect(second.text()).toContain('not available right now');
      },
      { timeout: 8000 },
    );
  });

  it('shows both matches, warns when they disagree and compares with the saved pin', async () => {
    let n = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          features: [
            {
              geometry: { coordinates: n++ === 0 ? [80.0, 9.66] : [80.045, 9.815] },
              properties: { name: n === 1 ? 'Samplegama' : 'Sampleturei' },
            },
          ],
        }),
      ),
    );
    const data = check('Sampleturai Road', 'Samplegama');
    (data.comparison.evidence as { source: string; field: string; value: string }[]).push({
      source: 'SURVEY',
      field: 'district',
      value: 'Jaffna',
    });
    (data as unknown as { selected: unknown }).selected = {
      localityName: 'Jaffna',
      latitude: 9.661,
      longitude: 80.001,
      origin: 'CUSTOMER_PIN',
    };
    const { fixture, button, text, el } = setup('pk.test', data, 'mapbox');
    button()!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(text()).toContain('Sampleturei');
    });
    expect(text()).toContain('Area match');
    expect(text()).toContain('Road match');
    expect(text()).toContain('apart, so please check which one is right');
    expect(text()).toContain('from your saved pin (close)');
    expect(text()).toContain('far away');
    expect(el.querySelectorAll('a').length).toBeGreaterThanOrEqual(2);
    expect(text()).toContain('Use this as my pin starting point');
    expect(el.querySelector('img')?.getAttribute('src')).toContain('api.mapbox.com/styles/v1');
  });
});
