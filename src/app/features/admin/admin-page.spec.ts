import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AdminApi } from './admin-api';
import { AdminPage } from './admin-page';

const rows = [
  {
    id: '0f3a9c1e-1111-4222-8333-444455556666',
    projectId: 'aaaaaaaa-1111-4222-8333-444455556666',
    status: 'SUCCEEDED',
    detail: null,
    atUtc: '2026-11-20T10:00:00Z',
  },
  {
    id: '1f3a9c1e-1111-4222-8333-444455556666',
    projectId: 'bbbbbbbb-1111-4222-8333-444455556666',
    status: 'FAILED',
    detail: 'PLANNING_ERROR',
    atUtc: '2026-11-21T10:00:00Z',
  },
];

function render(
  section: 'monitoring' | 'audit',
  monitor = vi.fn(() => of({ items: rows, page: 1, pageSize: 25, total: 40 })),
) {
  TestBed.configureTestingModule({
    providers: [
      {
        provide: AdminApi,
        useValue: {
          monitor,
          audit: () =>
            of({
              items: [
                {
                  sequence: 2,
                  actorId: 'dddddddd-1111-4222-8333-444455556666',
                  action: 'ACCOUNT_SUSPENDED',
                  targetType: 'USER',
                  targetId: 'u1',
                  purpose: null,
                  detailsJson: '{}',
                  occurredAtUtc: '2026-11-20T10:00:00Z',
                  hash: 'h',
                },
              ],
              page: 1,
              pageSize: 25,
              total: 1,
            }),
          verifyAudit: () => of({ intact: true, eventsChecked: 1 }),
        },
      },
    ],
  });
  const f = TestBed.createComponent(AdminPage);
  f.componentRef.setInput('section', section);
  f.componentRef.setInput('kind', 'generation-jobs');
  f.detectChanges();
  return { f, text: () => (f.nativeElement as HTMLElement).textContent ?? '', monitor };
}

describe('AdminPage', () => {
  it('shows monitoring rows as a table with readable status, short references and total vs page counts', async () => {
    const { f, text } = render('monitoring');
    await f.whenStable();
    f.detectChanges();
    expect(text()).toContain('40 records in total · showing 2 on this page');
    expect(text()).toContain('Succeeded');
    expect(text()).toContain('Failed');
    expect(text()).toContain('0f3a9c1e…6666');
    expect(text()).not.toContain('2026-11-20T10:00:00Z');
    expect((f.nativeElement as HTMLElement).querySelector('table')).not.toBeNull();
  });

  it('asks the server for the next page', async () => {
    const { f, monitor } = render('monitoring');
    await f.whenStable();
    (f.componentInstance as unknown as { goTo(n: number): void }).goTo(2);
    expect(monitor).toHaveBeenLastCalledWith(
      'generation-jobs',
      expect.objectContaining({ page: 2, pageSize: 25 }),
    );
  });

  it('shows the audit chain status and readable event names', async () => {
    const { f, text } = render('audit');
    await f.whenStable();
    f.detectChanges();
    expect(text()).toContain('Audit chain intact');
    expect(text()).toContain('Account suspended');
    expect(text()).toContain('ACCOUNT_SUSPENDED'); // the original code stays in the details
  });
});
