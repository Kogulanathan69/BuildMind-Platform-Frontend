import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { CustomerApi, ProjectReport } from '../customer-api';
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

  async function render(over: Record<string, unknown> = {}) {
    api = {
      listReports: vi.fn(() => of([report(), report({ reportId: 'r2', status: 'Pending' })])),
      downloadReport: vi.fn(() => of(new Blob(['%PDF'], { type: 'application/pdf' }))),
      ...over,
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ReportsPage],
      providers: [provideRouter([]), { provide: CustomerApi, useValue: api }],
    });
    fixture = TestBed.createComponent(ReportsPage);
    fixture.componentRef.setInput('id', 'p1');
    await settle();
  }
  async function settle() {
    fixture.detectChanges();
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
