import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { CustomerApi } from '../customer-api';
import { LandNorth } from './land-north';

describe('LandNorth', () => {
  it('says north is not established, saves a chosen direction and carries it to a re-confirmed land', async () => {
    let revision = 'r1';
    const set = vi.fn((_p: string, rev: string, bearing: number | null, source: string) =>
      of({ landRevisionId: rev, northBearingDeg: bearing, source }),
    );
    TestBed.configureTestingModule({
      providers: [
        {
          provide: CustomerApi,
          useValue: {
            getLandOrientation: () => of({ landRevisionId: revision, northBearingDeg: null }),
            setLandOrientation: set,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(LandNorth);
    const land = { exterior: [[0, 0]], landRevisionId: 'r1' };
    fixture.componentRef.setInput('projectId', 'p');
    fixture.componentRef.setInput('land', land);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('North not established');

    const select = el.querySelector<HTMLSelectElement>('[data-testid="north-select"]')!;
    select.value = '90';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(set).toHaveBeenCalledWith('p', 'r1', 90, 'CUSTOMER_DECLARED');

    revision = 'r2';
    fixture.componentRef.setInput('land', { ...land, landRevisionId: 'r2' });
    await fixture.whenStable();
    expect(set).toHaveBeenLastCalledWith('p', 'r2', 90, 'CUSTOMER_DECLARED');
  });
});
