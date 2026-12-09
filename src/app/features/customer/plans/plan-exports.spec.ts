import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { CustomerApi, ProjectPlan } from '../customer-api';
import { samplePlan } from '../../../shared/plan/plan-sample';
import { PlanExports } from './plan-exports';
import { V3Api } from './v3/v3-api';

describe('PlanExports', () => {
  const blobs: { name: string; blob: Blob }[] = [];
  beforeEach(() => {
    blobs.length = 0;
    let current: Blob | null = null;
    URL.createObjectURL = (b: Blob) => ((current = b), 'blob:test');
    URL.revokeObjectURL = () => undefined;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      blobs.push({ name: this.download, blob: current! });
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: CustomerApi, useValue: { getLand: () => of(null) } },
        { provide: V3Api, useValue: null },
      ],
    });
  });

  function render() {
    const fixture = TestBed.createComponent(PlanExports);
    fixture.componentRef.setInput('plan', samplePlan() as unknown as ProjectPlan);
    fixture.detectChanges();
    const button = (label: RegExp) =>
      [...fixture.nativeElement.querySelectorAll('button')].find((b: HTMLButtonElement) =>
        label.test(b.textContent ?? ''),
      ) as HTMLButtonElement;
    return { fixture, button };
  }

  it('downloads PDF sheets built from the saved plan geometry', async () => {
    const { fixture, button } = render();
    button(/PDF/).click();
    await fixture.whenStable();
    expect(blobs).toHaveLength(1);
    expect(blobs[0]!.name).toMatch(/-drawings\.pdf$/);
    const head = await blobs[0]!.blob.slice(0, 8).text();
    expect(head).toBe('%PDF-1.4');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Drawing sheets downloaded.');
  });

  it('downloads a DXF and one SVG per floor', async () => {
    const { button } = render();
    button(/DXF/).click();
    await new Promise((resolve) => setTimeout(resolve));
    button(/SVG/).click();
    await new Promise((resolve) => setTimeout(resolve));
    expect(blobs.map((b) => b.name.split('.').pop())).toEqual(['dxf', 'svg']);
    expect(await blobs[0]!.blob.text()).toContain('A-WALL-EXTR');
  });
});
