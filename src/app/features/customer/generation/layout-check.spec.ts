import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { CustomerApi } from '../customer-api';
import { LayoutCheck } from './layout-check';

const selection = {
  floorCount: 1,
  catalogueVersion: 'v1',
  rooms: [{ roomType: 'bedroom', count: 3 }],
  additionalSpaces: [],
};
const fewer = {
  kind: 'ROOM',
  summary: 'bedroom: 3 → 2',
  floorCount: 1,
  rooms: [{ roomType: 'bedroom', count: 2 }],
  additionalSpaces: [],
  requiredAreaM2: null,
};

async function render(layoutCheck: () => unknown) {
  const api = { layoutCheck: vi.fn(layoutCheck) };
  TestBed.configureTestingModule({
    imports: [LayoutCheck],
    providers: [{ provide: CustomerApi, useValue: api }],
  });
  const fixture = TestBed.createComponent(LayoutCheck);
  fixture.componentRef.setInput('projectId', 'p');
  fixture.componentRef.setInput('selection', selection);
  fixture.componentRef.setInput('delayMs', 0);
  fixture.detectChanges();
  await new Promise((resolve) => setTimeout(resolve, 5));
  fixture.detectChanges();
  return { fixture, api, text: () => fixture.nativeElement.textContent as string };
}

describe('LayoutCheck', () => {
  it('says verified only when the engine drew a layout', async () => {
    const { text } = await render(() =>
      of({ geometry: 'VERIFIED', layouts: 2, reasonCode: null, alternatives: [] }),
    );
    expect(text()).toContain('Layout verified');
    expect(text()).toContain('2 layouts');
  });

  it('reports a programme that cannot be drawn and offers the verified change', async () => {
    const { fixture, text } = await render(() =>
      of({ geometry: 'INFEASIBLE', layouts: 0, reasonCode: 'X', alternatives: [fewer] }),
    );
    expect(text()).toContain('No layout can be drawn');
    const applied: unknown[] = [];
    fixture.componentInstance.apply.subscribe((a) => applied.push(a));
    (
      fixture.nativeElement.querySelector('[data-testid="layout-alternative"]') as HTMLElement
    ).click();
    expect(applied).toEqual([fewer]);
  });

  it('never reads a failed check as feasible', async () => {
    const { text } = await render(() =>
      throwError(() => new AppError({ kind: 'server', message: 'x' })),
    );
    expect(text()).toContain('Layout not checked');
    expect(text()).not.toContain('Layout verified');
  });
});
