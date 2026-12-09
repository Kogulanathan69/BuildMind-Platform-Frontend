import { V3Api } from './plans/v3/v3-api';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { TEST_ENV } from '../../../testing/core-test-providers';
import { AppError } from '../../core/api/app-error';
import { BUILD_ENV } from '../../core/config/build-env.token';
import { CustomerApi } from './customer-api';
import { GenerationPage } from './generation/generation-page';
import { LandPage } from './land/land-page';
import { RequirementsPage } from './requirements/requirements-page';

const notFound = () =>
  throwError(() => new AppError({ kind: 'not-found', status: 404, message: 'Not found.' }));

describe('customer planning prerequisite states', () => {
  it('explains a missing land interpretation instead of showing a generic load failure', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: BUILD_ENV, useValue: TEST_ENV },
        { provide: CustomerApi, useValue: { getLand: () => of(null) } },
      ],
    });
    const fixture = TestBed.createComponent(LandPage);
    fixture.componentRef.setInput('id', 'project-1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    // A new project starts at locating the land; no generic error is shown.
    expect(fixture.nativeElement.textContent).toContain('Locate your property');
    expect(fixture.nativeElement.querySelector('bm-error-state')).toBeNull();
  });

  it('offers catalogue-backed creation when no requirements revision exists', async () => {
    const catalogue = {
      version: 'cat-1',
      schemaVersion: '1',
      floorCountBounds: { minimum: 1, maximum: 3 },
      rooms: [{ roomType: 'Bedroom', bounds: { minimum: 1, maximum: 6 }, required: true }],
      additionalSpaces: [],
      relationships: [],
      designMethods: [],
      designMethodPolicyAvailable: false,
      designMethodRequired: false,
    };
    const api = {
      getRequirementsCatalogue: () => of(catalogue),
      getRequirements: () => of(null),
      saveRequirements: vi.fn(),
      capacity: () => NEVER,
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CustomerApi, useValue: api },
        {
          provide: V3Api,
          useValue: {
            saveRequirements: () =>
              throwError(() => new AppError({ kind: 'config', message: 'V3 off' })),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(RequirementsPage);
    fixture.componentRef.setInput('id', 'project-1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Create the first requirements revision');
    expect(fixture.nativeElement.textContent).toContain('Bedroom');
    expect(api.saveRequirements).not.toHaveBeenCalled();
  });

  describe('saved layout recovery', () => {
    const summary = (jobId: string, land: string, req: string) => ({
      jobId,
      status: 'Completed',
      outcome: 'Succeeded',
      algorithmVersion: 'buildmind/3',
      landRevisionId: land,
      requirementsRevisionId: req,
      createdAtUtc: '2026-12-06T10:00:00Z',
    });
    async function open(jobs: unknown[]) {
      const api = {
        getLand: () => of({ landRevisionId: 'L2', areaM2: 400, edgeCount: 4 }),
        getRequirements: () => of({ revisionId: 'R2', groundFloorRooms: [], floorCount: 1 }),
        listGenerationJobs: () => of(jobs),
        getGeneration: vi.fn((_p: string, jobId: string) =>
          of({ jobId, algorithmVersion: 'buildmind/3', candidates: [] }),
        ),
        startGeneration: vi.fn(),
      };
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          { provide: BUILD_ENV, useValue: TEST_ENV },
          { provide: CustomerApi, useValue: api },
          {
            provide: V3Api,
            useValue: {
              envelope: () => notFound(),
              generationOutcome: () => notFound(),
              alternatives: () => notFound(),
              comparison: () => notFound(),
            },
          },
        ],
      });
      const fixture = TestBed.createComponent(GenerationPage);
      fixture.componentRef.setInput('id', 'project-1');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return {
        api,
        page: fixture.componentInstance as unknown as { job(): { jobId: string } | null },
      };
    }

    it('shows the newest run made from the current land and requirements again, without regenerating', async () => {
      const { api, page } = await open([
        summary('stale', 'L1', 'R2'),
        summary('current', 'L2', 'R2'),
        summary('older-current', 'L2', 'R2'),
      ]);
      expect(api.getGeneration).toHaveBeenCalledWith('project-1', 'current');
      expect(page.job()?.jobId).toBe('current');
      expect(api.startGeneration).not.toHaveBeenCalled();
    });

    it('does not bring back a run that produced no layouts', async () => {
      const { api, page } = await open([
        { ...summary('failed', 'L2', 'R2'), status: 'Failed', outcome: 'NEEDS_REVIEW' },
      ]);
      expect(api.getGeneration).not.toHaveBeenCalled();
      expect(page.job()).toBeNull();
    });

    it('leaves a run made from outdated land or requirements for a fresh generation', async () => {
      const { api, page } = await open([summary('stale', 'L1', 'R2')]);
      expect(api.getGeneration).not.toHaveBeenCalled();
      expect(page.job()).toBeNull();
    });
  });

  it('identifies each missing generation prerequisite without requesting layout generation', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: BUILD_ENV, useValue: TEST_ENV },
        { provide: CustomerApi, useValue: { getLand: () => of(null), getRequirements: notFound } },
      ],
    });
    const fixture = TestBed.createComponent(GenerationPage);
    fixture.componentRef.setInput('id', 'project-1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Planning prerequisites are incomplete');
    const links = Array.from(
      fixture.nativeElement.querySelectorAll('a') as NodeListOf<HTMLAnchorElement>,
    ).map((link) => ({ text: link.textContent?.trim(), href: link.getAttribute('href') }));
    expect(links).toContainEqual({
      text: 'Complete land boundary',
      href: '/app/projects/project-1/land',
    });
    expect(links).toContainEqual({
      text: 'Create home requirements',
      href: '/app/projects/project-1/requirements',
    });
  });
});
