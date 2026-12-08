import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { samplePlan } from '../../../shared/plan/plan-sample';
import { CustomerApi, ProjectReport } from '../customer-api';
import { V3Api } from '../plans/v3/v3-api';
import { ReportsPage, isEntitlementRequired } from './reports-page';

const report = (over: Partial<ProjectReport> = {}): ProjectReport =>
  ({
    reportId: 'r1',
    status: 'Ready',
    planId: 'pl1',
    planRevisionId: 'rev1',
    confirmationId: 'c1',
    requestedAtUtc: '2026-11-25T09:00:00Z',
    completedAtUtc: null,
    failureCode: null,
    ...over,
  }) as ProjectReport;

describe('ReportsPage', () => {
  let fixture: ComponentFixture<ReportsPage>;
  let api: Record<string, ReturnType<typeof vi.fn>>;

  async function render(
    over: Record<string, unknown> = {},
    v3: Record<string, unknown> = { drawingPackages: () => of([]) },
  ) {
    api = {
      listReports: vi.fn(() => of([report(), report({ reportId: 'r2', status: 'Pending' })])),
      downloadReport: vi.fn(() => of(new Blob(['%PDF'], { type: 'application/pdf' }))),
      ...over,
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ReportsPage],
      providers: [
        provideRouter([]),
        { provide: CustomerApi, useValue: api },
        { provide: V3Api, useValue: v3 },
      ],
    });
    fixture = TestBed.createComponent(ReportsPage);
    fixture.componentRef.setInput('id', 'p1');
    await settle();
  }
  async function settle() {
    fixture.detectChanges();
    // The saved plan, its parcel and the drawings load one after another.
    for (let i = 0; i < 5; i++) await new Promise((done) => setTimeout(done));
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const root = () => fixture.nativeElement as HTMLElement;
  const text = () => root().textContent?.replace(/\s+/g, ' ') ?? '';
  const downloads = () =>
    [...root().querySelectorAll('button')].filter((b) => /Download PDF/.test(b.textContent ?? ''));

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
  });

  it('exports one format from the verified drawing package and offers nothing it does not hold', async () => {
    const file = (id: string, kind: string, over: Record<string, unknown> = {}) => ({
      id,
      kind,
      fileName: `${id}.${kind === 'SVG' ? 'svg' : 'pdf'}`,
      revision: 1,
      geometryHash: 'h1',
      expiresAtUtc: '2999-01-01T00:00:00Z',
      ...over,
    });
    const download = vi.fn(() => of(new Blob(['x'])));
    await render(
      {},
      {
        drawingPackages: () =>
          of([
            {
              projectId: 'p1',
              planId: 'pl1',
              revision: 1,
              geometryHash: 'h1',
              state: 'SUCCEEDED',
              artifacts: [
                file('a3', 'PDF_A3'),
                file('old', 'DXF', { expiresAtUtc: '2000-01-01T00:00:00Z' }),
                file('other', 'PDF_A1', { geometryHash: 'h0' }),
              ],
            },
          ]),
        revision: () => of({ revision: 1, integrityHash: 'h1' }),
        download,
      },
    );
    await settle();
    const button = (label: string) =>
      [...root().querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;
    expect(button('PDF (A1)').disabled).toBe(true);
    expect(button('CAD (DXF)').disabled).toBe(true);
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    button('PDF (A3)').click();
    await settle();
    expect(download).toHaveBeenCalledWith('a3');
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });

  const savedPlan = {
    listProjectPlans: () => of({ plans: [{ planId: 'pl1', headRevisionId: 'rev2' }] }),
    getPlan: () => of(samplePlan()),
    getLand: () => of(null),
  };
  const button = (label: string) =>
    [...root().querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;

  it('draws the saved revision and exports it when there is no server package', async () => {
    await render(savedPlan);
    await settle();
    const revision = samplePlan().versionNumber;
    expect(text()).toContain(`saved revision ${revision}`);
    expect(root().querySelectorAll('figure img')).toHaveLength(4);
    expect(button('PDF (A1)').disabled).toBe(true);
    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    for (const label of ['PDF (A3)', 'CAD (DXF)', 'Vector (SVG)']) {
      button(label).click();
      await settle();
      await settle();
    }
    expect(names.map((n) => n.split('.').pop())).toEqual(['pdf', 'dxf', 'zip']);
    click.mockRestore();
  });

  it('never offers a package of an older revision as the current drawings', async () => {
    const download = vi.fn(() => of(new Blob(['x'])));
    await render(savedPlan, {
      drawingPackages: () =>
        of([
          {
            projectId: 'p1',
            planId: 'pl1',
            revision: samplePlan().versionNumber - 1,
            geometryHash: 'h1',
            state: 'SUCCEEDED',
            artifacts: [],
          },
        ]),
      download,
    });
    await settle();
    expect(text()).toContain(`saved revision ${samplePlan().versionNumber}`);
    expect(button('CAD (DXF)').disabled).toBe(false);
  });

  it('lists reports and only lets a ready one be downloaded', async () => {
    await render();
    expect(downloads()).toHaveLength(2);
    expect(downloads().map((b) => b.disabled)).toEqual([false, true]);
    expect(text()).toContain('Ready · requested');
    expect(text()).toContain('not certified architectural documents');
  });

  it('downloads the PDF for the chosen report', async () => {
    await render();
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    downloads()[0]!.click();
    await settle();
    expect(api['downloadReport']).toHaveBeenCalledWith('p1', 'r1');
    expect(click).toHaveBeenCalledTimes(1);
    expect(text()).not.toContain('A plan with report credits is needed');
    click.mockRestore();
  });

  it('a 402 explains that a plan with credits is needed and links to the plans page, without charging', async () => {
    await render({
      downloadReport: vi.fn(() =>
        throwError(
          () =>
            new AppError({
              kind: 'unknown',
              message: 'raw',
              code: 'ENTITLEMENT_REQUIRED',
              status: 402,
            }),
        ),
      ),
    });
    downloads()[0]!.click();
    await settle();
    expect(text()).toContain('A plan with report credits is needed');
    expect(text()).toContain('Nothing was charged');
    const link = root().querySelector<HTMLAnchorElement>('a[href="/app/plans"]');
    expect(link?.textContent).toContain('See plans and credits');
    expect(api['downloadReport']).toHaveBeenCalledTimes(1);
  });

  it('any other download failure is shown, not swallowed', async () => {
    await render({
      downloadReport: vi.fn(() =>
        throwError(
          () => new AppError({ kind: 'server', message: 'The file is not ready', status: 500 }),
        ),
      ),
    });
    downloads()[0]!.click();
    await settle();
    expect(text()).toContain('The report could not be downloaded');
    expect(text()).toContain('The file is not ready');
    expect(root().querySelector('a[href="/app/plans"]')).toBeNull();
  });

  it('says so when there are no reports, and shows a load failure with Retry', async () => {
    await render({ listReports: vi.fn(() => of([])) });
    expect(text()).toContain('No reports have been requested');
    await render({
      listReports: vi.fn(() =>
        throwError(() => new AppError({ kind: 'server', message: 'Down', status: 500 })),
      ),
    });
    expect(text()).toContain('Down');
  });
});

describe('isEntitlementRequired', () => {
  it('recognises the 402 and its code, and nothing else', () => {
    expect(
      isEntitlementRequired(new AppError({ kind: 'unknown', message: 'x', status: 402 })),
    ).toBe(true);
    expect(
      isEntitlementRequired(
        new AppError({ kind: 'unknown', message: 'x', code: 'ENTITLEMENT_REQUIRED' }),
      ),
    ).toBe(true);
    expect(
      isEntitlementRequired(new AppError({ kind: 'forbidden', message: 'x', status: 403 })),
    ).toBe(false);
  });
});
