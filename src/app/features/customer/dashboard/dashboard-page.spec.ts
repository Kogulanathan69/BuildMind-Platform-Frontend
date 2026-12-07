import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { CustomerApi, ProjectLifecycle, ProjectSummary } from '../customer-api';
import { DashboardPage } from './dashboard-page';

const project = (id: string, status: string, updated: string): ProjectSummary => ({
  id,
  name: `Home ${id}`,
  projectType: 'NewBuild',
  locationReference: 'Nallur, Jaffna',
  status,
  revision: 1,
  createdAtUtc: '2026-11-01T00:00:00Z',
  updatedAtUtc: updated,
});
const lifecycle: ProjectLifecycle = {
  projectId: 'x',
  stage: 'DRAFT',
  milestones: [{ code: 'LAND_CONFIRMED', required: true, satisfied: false }],
  nextActions: ['CONFIRM_LAND'],
  stale: { staleGenerationJobs: 0, stalePlans: 0, staleReports: 0, supersededConfirmations: 0 },
};

async function render(list: () => Observable<ProjectSummary[]>) {
  const getProjectLifecycle = vi.fn((id: string) => of({ ...lifecycle, projectId: id }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: CustomerApi, useValue: { listProjects: list, getProjectLifecycle } },
    ],
  });
  const f = TestBed.createComponent(DashboardPage);
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  return { el: f.nativeElement as HTMLElement, getProjectLifecycle };
}

describe('DashboardPage', () => {
  it('counts projects from the real list and follows up only the three latest active ones', async () => {
    const list = [
      project('a', 'Active', '2026-11-05T00:00:00Z'),
      project('b', 'Archived', '2026-11-30T00:00:00Z'),
      project('c', 'Created', '2026-11-20T00:00:00Z'),
      project('d', 'Active', '2026-11-10T00:00:00Z'),
      project('e', 'Active', '2026-11-01T00:00:00Z'),
    ];
    const { el, getProjectLifecycle } = await render(() => of(list));
    const stats = el
      .querySelector('[aria-label="Project summary"]')!
      .textContent!.replace(/\s+/g, ' ');
    expect(stats.replace(/ /g, '')).toContain('Totalprojects05');
    expect(stats.replace(/ /g, '')).toContain('Activeinprogress04');
    expect(stats.replace(/ /g, '')).toContain('Archived01');
    expect(getProjectLifecycle.mock.calls.map((c) => c[0])).toEqual(['c', 'd', 'a']);
    const names = Array.from(el.querySelectorAll('h3')).map((h) => h.textContent?.trim());
    expect(names).toEqual(['Home c', 'Home d', 'Home a']);
    expect(el.textContent).toContain('Open land workspace');
    expect(el.textContent).not.toMatch(/Designs|Reports \d/);
  });

  it('resumes each project at its saved next step', async () => {
    const { el } = await render(() => of([project('a', 'Active', '2026-11-05T00:00:00Z')]));
    const link = Array.from(el.querySelectorAll('a')).find((a) =>
      a.textContent?.includes('Continue planning'),
    );
    expect(link?.getAttribute('href')).toBe('/app/projects/a/land');
  });

  it('welcomes a new customer with a create action', async () => {
    const { el } = await render(() => of([]));
    expect(el.textContent).toContain('Your first home starts here');
    expect(el.querySelector('a[href="/app/start"]')).not.toBeNull();
  });

  it('shows the error with a retry when the list fails', async () => {
    const { el } = await render(() =>
      throwError(() => new AppError({ kind: 'network', message: 'Offline' })),
    );
    expect(el.querySelector('bm-error-state')).not.toBeNull();
  });
});
