import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { CustomerApi } from '../customer-api';
import { ProjectDetailPage } from './project-detail-page';

describe('ProjectDetailPage', () => {
  it('turns lifecycle action codes into human-readable project links', async () => {
    const project = {
      id: 'project-1',
      name: 'Courtyard home',
      projectType: 'NewBuild',
      locationReference: null,
      status: 'Draft',
      revision: 1,
      createdAtUtc: '2026-11-29T00:00:00Z',
      updatedAtUtc: null,
    };
    const lifecycle = {
      projectId: 'project-1',
      stage: 'Planning',
      milestones: [],
      nextActions: [
        'CONFIRM_LAND',
        'SAVE_REQUIREMENTS',
        'GENERATE_LAYOUTS',
        'UNKNOWN_FUTURE_ACTION',
      ],
      stale: { staleGenerationJobs: 0, stalePlans: 0, staleReports: 0, supersededConfirmations: 0 },
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: CustomerApi,
          useValue: {
            getProject: () => of(project),
            getProjectLifecycle: () => of(lifecycle),
            getRequirements: () => of(null),
            listProjectPlans: () => of({ plans: [] }),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(ProjectDetailPage);
    fixture.componentRef.setInput('id', 'project-1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const links = Array.from(
      fixture.nativeElement.querySelectorAll(
        '[data-lifecycle-action]',
      ) as NodeListOf<HTMLAnchorElement>,
    ).map((link) => ({ text: link.textContent?.trim(), href: link.getAttribute('href') }));
    expect(links).toContainEqual({
      text: 'Open land workspace',
      href: '/app/projects/project-1/land',
    });
    expect(links).toContainEqual({
      text: 'Open requirements workspace',
      href: '/app/projects/project-1/requirements',
    });
    expect(links).toContainEqual({
      text: 'Open layout generation',
      href: '/app/projects/project-1/generation',
    });
    expect(fixture.nativeElement.textContent).toContain('UNKNOWN_FUTURE_ACTION');
  });
});
