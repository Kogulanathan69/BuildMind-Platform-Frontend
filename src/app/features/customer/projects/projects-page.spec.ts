import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { CustomerApi, ProjectSummary } from '../customer-api';
import { ProjectsPage } from './projects-page';

const project = (id: string, name: string, status: string): ProjectSummary => ({
  id,
  name,
  projectType: 'NewBuild',
  locationReference: id === 'a' ? 'Kandy' : 'Galle',
  status,
  revision: 3,
  createdAtUtc: '2026-11-01T00:00:00Z',
  updatedAtUtc: null,
});

async function render() {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: CustomerApi,
        useValue: {
          listProjects: () =>
            of([project('a', 'Hill house', 'Active'), project('b', 'Beach house', 'Archived')]),
          getProjectLifecycle: () =>
            of({
              projectId: 'a',
              stage: 'DRAFT',
              milestones: [],
              nextActions: ['SAVE_REQUIREMENTS'],
              stale: {
                staleGenerationJobs: 0,
                stalePlans: 0,
                staleReports: 0,
                supersededConfirmations: 0,
              },
            }),
        },
      },
    ],
  });
  const f = TestBed.createComponent(ProjectsPage);
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  const names = () => Array.from(el.querySelectorAll('li h2')).map((h) => h.textContent?.trim());
  const tab = (label: string) =>
    Array.from(el.querySelectorAll('[role="tab"]')).find((t) =>
      t.textContent?.includes(label),
    ) as HTMLButtonElement;
  return { f, el, names, tab };
}

describe('ProjectsPage', () => {
  it('shows every project as a card with its next step and a create card', async () => {
    const { el, names } = await render();
    expect(names()).toEqual(['Hill house', 'Beach house', 'A new beginning']);
    expect(el.textContent).toContain('Open requirements workspace');
    expect(el.textContent).toContain('Illustrative photo');
  });

  it('filters by tab and search', async () => {
    const { f, el, names, tab } = await render();
    tab('Archived').click();
    f.detectChanges();
    expect(names()).toEqual(['Beach house']);
    tab('In progress').click();
    f.detectChanges();
    expect(names()).toEqual(['Hill house', 'A new beginning']);
    tab('All projects').click();
    const search = el.querySelector('#project-search') as HTMLInputElement;
    search.value = 'galle';
    search.dispatchEvent(new Event('input'));
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    expect(names()).toEqual(['Beach house', 'A new beginning']);
  });

  it('keeps archive and transfer in a secondary menu, labelled for the project state', async () => {
    const { f, el } = await render();
    expect(el.textContent).not.toContain('Archive or transfer');
    const more = el.querySelector('button[aria-controls="project-menu-b"]') as HTMLButtonElement;
    more.click();
    f.detectChanges();
    const menu = el.querySelector('#project-menu-b')!;
    expect(menu.textContent).toContain('Restore or transfer');
    expect(menu.querySelector('a')?.getAttribute('href')).toBe('/app/projects/b/edit');
  });
});
