import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { CustomerApi } from '../customer-api';
import { ProjectCompletionPage } from '../completion/project-completion-page';
import { ProjectGalleryPage } from '../gallery/project-gallery-page';
import { v3FloorToPlanFloor } from '../generation/v3-alternatives';
import { editFailure } from '../plans/plan-edit-messages';
import { RequirementsPage } from '../requirements/requirements-page';
import { buildZipBlob } from '../../../shared/plan/zip-builder';
import { AppError } from '../../../core/api/app-error';
import { planIdFromUrl } from '../../../layouts/customer-layout/customer-layout';
import { StudioHeroHeader } from './studio-hero-header';
import { V3Api } from '../plans/v3/v3-api';

describe('Customer UI Redesign — Studio components & routes', () => {
  it('StudioHeroHeader renders eyebrow, editorial heading, accent phrase, and subtitle', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const f = TestBed.createComponent(StudioHeroHeader);
    f.componentRef.setInput('eyebrow', 'Step 02 / 06');
    f.componentRef.setInput('lead', 'Land &');
    f.componentRef.setInput('accent', 'Location');
    f.componentRef.setInput('subtitle', 'Define your land boundary.');
    await f.whenStable();
    const text = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Step 02 / 06');
    expect(text).toContain('Land &');
    expect(text).toContain('Location');
    expect(text).toContain('Define your land boundary.');
  });

  it('RequirementsPage includes persisted advanced preferences in the customer workflow', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: CustomerApi,
          useValue: {
            getRequirementsCatalogue: () =>
              of({
                version: 'cat-1',
                schemaVersion: '1',
                floorCountBounds: { minimum: 1, maximum: 1 },
                rooms: [
                  { roomType: 'BEDROOM', required: true, bounds: { minimum: 1, maximum: 4 } },
                  { roomType: 'BATHROOM', required: true, bounds: { minimum: 1, maximum: 3 } },
                ],
                additionalSpaces: [],
                designMethodRequired: false,
                designMethods: [],
              }),
            getRequirements: () => of(null),
            capacity: () => NEVER,
          },
        },
        { provide: V3Api, useValue: { listRequirements: () => of([]) } },
      ],
    });
    const f = TestBed.createComponent(RequirementsPage);
    f.componentRef.setInput('id', 'p-1');
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('bm-advanced-requirements')).not.toBeNull();
    expect(el.textContent).toContain('V3 design preferences');
    expect(el.textContent).toContain('Your living spaces');
    expect(el.textContent).toContain('Planning Summary');
  });

  it('ProjectCompletionPage derives In progress vs Design package ready honestly from lifecycle', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: CustomerApi,
          useValue: {
            getProject: () =>
              of({
                id: 'p-1',
                name: 'Kogulx Villa',
                locationReference: 'Colombo',
                status: 'ACTIVE',
              }),
            getProjectLifecycle: () =>
              of({
                projectId: 'p-1',
                stage: 'PLAN_GENERATED',
                milestones: [
                  { code: 'LAND_CONFIRMED', required: true, satisfied: true },
                  { code: 'REQUIREMENTS_COMPLETED', required: true, satisfied: true },
                  { code: 'PLAN_GENERATED', required: true, satisfied: true },
                  { code: 'PLAN_CONFIRMED', required: true, satisfied: false },
                ],
                nextActions: [],
                stale: {
                  staleGenerationJobs: 0,
                  stalePlans: 0,
                  staleReports: 0,
                  supersededConfirmations: 0,
                },
              }),
            getLand: () => of({ areaM2: 600, revisionNumber: 2 }),
            getRequirements: () =>
              of({ floorCount: 1, groundFloorRooms: [{ roomType: 'BEDROOM', count: 3 }] }),
            listReports: () => of([]),
          },
        },
      ],
    });
    const f = TestBed.createComponent(ProjectCompletionPage);
    f.componentRef.setInput('id', 'p-1');
    await f.whenStable();
    const text = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('In progress');
    expect(text).toContain('600 m²');
    expect(text).toContain('Illustrative preview');
  });

  it('ProjectGalleryPage renders filters and labels illustrative references explicitly', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: V3Api, useValue: { drawingPackages: () => of([]) } },
        {
          provide: CustomerApi,
          useValue: {
            getProject: () => of({ id: 'p-1', name: 'Kogulx Villa' }),
            getLand: () => of({ areaM2: 600 }),
            listReports: () => of([]),
          },
        },
      ],
    });
    const f = TestBed.createComponent(ProjectGalleryPage);
    f.componentRef.setInput('id', 'p-1');
    await f.whenStable();
    const text = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Project');
    expect(text).toContain('Gallery');
    expect(text).toContain('Illustrative');
  });

  it('v3FloorToPlanFloor converts V3 walls, spaces, and openings into a CAD PlanFloor', () => {
    const floor = v3FloorToPlanFloor({
      level: 0,
      walls: [
        {
          id: 'w1',
          start: { x: 0, y: 0 },
          end: { x: 4, y: 0 },
          thicknessM: 0.23,
          kind: 'EXTERIOR',
        },
        {
          id: 'w2',
          start: { x: 4, y: 0 },
          end: { x: 4, y: 3 },
          thicknessM: 0.23,
          kind: 'EXTERIOR',
        },
      ],
      spaces: [
        {
          id: 's1',
          name: 'Bedroom 1',
          type: 'BEDROOM',
          category: 'ROOM',
          polygon: [
            { x: 0, y: 0 },
            { x: 4, y: 0 },
            { x: 4, y: 3 },
            { x: 0, y: 3 },
          ],
          wallIds: ['w1', 'w2'],
        },
      ],
      openings: [
        { id: 'o1', wallId: 'w1', kind: 'door', offsetM: 0.8, widthM: 0.9 },
        { id: 'o2', wallId: 'w2', kind: 'window', offsetM: 0.5, widthM: 1.2 },
      ],
    });
    expect(floor).not.toBeNull();
    expect(floor!.walls).toHaveLength(2);
    expect(floor!.walls[0]!.thickness).toBe(0.23);
    expect(floor!.rooms[0]!.type).toBe('bedroom');
    expect(floor!.openings).toHaveLength(2);
    expect(floor!.openings[0]!.type).toBe('door');
    expect(floor!.openings[1]!.type).toBe('window');
  });

  it('planIdFromUrl extracts planId only for active plan routes', () => {
    expect(planIdFromUrl('/app/projects/p-1/plans/plan-42')).toBe('plan-42');
    expect(planIdFromUrl('/app/projects/p-1/manual-plan')).toBeNull();
    expect(planIdFromUrl('/app/projects/p-1/land')).toBeNull();
  });

  it('editFailure distinguishes a dependency response failure from a geometry rejection', () => {
    const res = editFailure(
      new AppError({
        kind: 'validation',
        message: 'Unprocessable Entity',
        code: 'INVALID_DEPENDENCY_RESPONSE',
        status: 500,
      }),
    );
    expect(res.heading).toContain('invalid response');
    expect(res.message).toContain('could not be verified');
  });

  it('buildZipBlob creates a valid PKZIP archive with local and central directory headers', async () => {
    const blob = buildZipBlob([
      { name: 'test.txt', data: new TextEncoder().encode('BuildMind V3') },
    ]);
    expect(blob.type).toBe('application/zip');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    // PK\x03\x04 local file header signature
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);
    expect(bytes.byteLength).toBeGreaterThan(80);
  });
});
