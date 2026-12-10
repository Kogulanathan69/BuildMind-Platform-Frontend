import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EMPTY, of } from 'rxjs';
import { vi } from 'vitest';
import { RuntimeConfigService } from '../../../core/config/runtime-config.service';
import { CustomerApi, LandEdge, LandGeometry } from '../customer-api';

const mockRuntimeConfig = {
  provide: RuntimeConfigService,
  useValue: { config: () => ({ map: { provider: 'none', publicToken: '' } }) },
};
import { GenerationPage, friendlyGenerationError } from '../generation/generation-page';
import { V3Api } from '../plans/v3/v3-api';
import { AdvancedRequirements } from '../requirements/advanced-requirements';
import { LandPage, edgeDirection, edgeRoleLabel } from './land-page';

function makeLand(revId = 'rev-1', revNum = 1, edges = 4): LandGeometry {
  const exterior =
    edges === 5
      ? [
          { x: 0, y: 0 },
          { x: 20, y: 0 },
          { x: 24, y: 12 },
          { x: 12, y: 20 },
          { x: 0, y: 15 },
        ]
      : [
          { x: 0, y: 0 },
          { x: 30, y: 0 },
          { x: 30, y: 20 },
          { x: 0, y: 20 },
        ];
  return {
    landRevisionId: revId,
    projectId: 'proj-1',
    revisionNumber: revNum,
    exterior,
    coordinateSystem: {
      type: 'LOCAL_METRIC',
      unit: 'METRE',
      origin: { x: 0, y: 0 },
      xDirection: 'EAST',
      yDirection: 'NORTH',
    },
    areaM2: 600,
    edgeCount: edges,
    surveyId: null,
    createdAtUtc: '2026-12-04T00:00:00Z',
    geometryDigest: 'sha256:abc',
    provenance: 'CUSTOMER_MANUAL',
  };
}

function makeEdges(roles: readonly string[]): LandEdge[] {
  return roles.map((role, i) => ({
    edgeId: `uuid-edge-${i + 1}`,
    start: [i * 10, 0],
    end: [(i + 1) * 10, i % 2 === 0 ? 0 : 10],
    lengthM: i % 2 === 0 ? 30 : 20,
    gridBearingDeg: (i * 90) % 360,
    parentEdgeId: null,
    role,
  }));
}

describe('Customer UAT — Land boundary edge roles, Generation readiness & Requirements UI', () => {
  it('formats compass directions and role labels cleanly', () => {
    expect(edgeDirection(0)).toBe('North');
    expect(edgeDirection(90)).toBe('East');
    expect(edgeDirection(180)).toBe('South');
    expect(edgeDirection(270)).toBe('West');
    expect(edgeRoleLabel('ROAD_FRONTAGE')).toBe('Road frontage (Front)');
    expect(edgeRoleLabel('SIDE')).toBe('Side boundary');
    expect(edgeRoleLabel('REAR')).toBe('Rear boundary');
  });

  it('displays human-readable edge labels (no raw UUIDs) and persists road frontage role', async () => {
    const setLandEdgeRole = vi.fn(() =>
      of(makeEdges(['ROAD_FRONTAGE', 'UNASSIGNED', 'UNASSIGNED', 'UNASSIGNED'])),
    );
    const mockApi = {
      getLand: () => of(makeLand('rev-2', 2, 4)),
      getLandEdges: () => of(makeEdges(['UNASSIGNED', 'UNASSIGNED', 'UNASSIGNED', 'UNASSIGNED'])),
      getProjectLifecycle: () => of({ milestones: [{ code: 'LAND_CONFIRMED', satisfied: true }] }),
      setLandEdgeRole,
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        mockRuntimeConfig,
        { provide: CustomerApi, useValue: mockApi },
        { provide: V3Api, useValue: { envelope: () => EMPTY } },
      ],
    });
    const f = TestBed.createComponent(LandPage);
    f.componentRef.setInput('id', 'proj-1');
    await f.whenStable();

    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Edge 1');
    expect(el.textContent).not.toContain('uuid-edge-1');
    expect(el.textContent).toContain('4 of 4 need roles');
    // Existing confirmed project recovery warning is visible
    expect(el.textContent).toContain('Land confirmed — assign boundary roles above');

    const select = el.querySelector('select#edge-role-0') as HTMLSelectElement;
    expect(select).not.toBeNull();
    select.value = 'ROAD_FRONTAGE';
    select.dispatchEvent(new Event('change'));
    await f.whenStable();

    expect(setLandEdgeRole).toHaveBeenCalledWith('proj-1', 'uuid-edge-1', 'rev-2', 'ROAD_FRONTAGE');
    expect(el.textContent).toContain('3 of 4 need roles');
  });

  it('supports irregular 5-edge polygons without hardcoding 4 edges', async () => {
    const mockApi = {
      getLand: () => of(makeLand('rev-irr', 1, 5)),
      getLandEdges: () => of(makeEdges(['ROAD_FRONTAGE', 'SIDE', 'REAR', 'SIDE', 'SIDE'])),
      getProjectLifecycle: () => of({ milestones: [{ code: 'LAND_CONFIRMED', satisfied: true }] }),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        mockRuntimeConfig,
        { provide: CustomerApi, useValue: mockApi },
        { provide: V3Api, useValue: { envelope: () => EMPTY } },
      ],
    });
    const f = TestBed.createComponent(LandPage);
    f.componentRef.setInput('id', 'proj-1');
    await f.whenStable();

    const el = f.nativeElement as HTMLElement;
    expect(el.querySelectorAll('select[id^="edge-role-"]')).toHaveLength(5);
    expect(el.textContent).toContain('Edge 5');
    expect(el.textContent).toContain('All edges assigned');
  });

  it('carries customer-assigned edge roles forward onto the new confirmed land revision', async () => {
    const rev1Edges = makeEdges(['ROAD_FRONTAGE', 'SIDE', 'REAR', 'SIDE']);
    const rev2FreshEdges = makeEdges(['UNASSIGNED', 'UNASSIGNED', 'UNASSIGNED', 'UNASSIGNED']);
    const rev2RestoredEdges = makeEdges(['ROAD_FRONTAGE', 'SIDE', 'REAR', 'SIDE']);
    let edgesCall = 0;
    const setLandEdgeRole = vi.fn(() => of(rev2RestoredEdges));
    const mockApi = {
      getLand: () => of(makeLand('rev-1', 1, 4)),
      getLandEdges: () => {
        edgesCall++;
        return of(edgesCall === 1 ? rev1Edges : rev2FreshEdges);
      },
      getProjectLifecycle: () => of({ milestones: [{ code: 'LAND_CONFIRMED', satisfied: false }] }),
      validateLand: () =>
        of({ valid: true, areaM2: 600, edgeCount: 4, code: 'OK', persisted: false }),
      confirmLand: () => of(makeLand('rev-2', 2, 4)),
      setLandEdgeRole,
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        mockRuntimeConfig,
        { provide: CustomerApi, useValue: mockApi },
        { provide: V3Api, useValue: { envelope: () => EMPTY } },
      ],
    });
    const f = TestBed.createComponent(LandPage);
    f.componentRef.setInput('id', 'proj-1');
    await f.whenStable();

    const cmp = f.componentInstance as unknown as {
      validate: (l: LandGeometry) => void;
      confirm: (l: LandGeometry) => void;
    };
    cmp.validate(makeLand('rev-1', 1, 4));
    await f.whenStable();
    cmp.confirm(makeLand('rev-1', 1, 4));
    await f.whenStable();

    expect(setLandEdgeRole).toHaveBeenCalledTimes(4);
    expect(setLandEdgeRole).toHaveBeenCalledWith('proj-1', 'uuid-edge-1', 'rev-2', 'ROAD_FRONTAGE');
  });

  it('blocks generation on GenerationPage when boundary edges are UNASSIGNED and links to Land page', async () => {
    const startGeneration = vi.fn();
    const envelope = vi.fn();
    const mockApi = {
      getLand: () => of(makeLand('rev-2', 2, 4)),
      getLandEdges: () => of(makeEdges(['UNASSIGNED', 'UNASSIGNED', 'UNASSIGNED', 'UNASSIGNED'])),
      getProjectLifecycle: () => of({ milestones: [{ code: 'LAND_CONFIRMED', satisfied: true }] }),
      getRequirements: () =>
        of({
          revisionId: 'req-4',
          revisionNumber: 4,
          floorCount: 1,
          groundFloorRooms: [{ roomType: 'bedroom', count: 3 }],
          additionalSpaces: [],
          relationships: [],
        }),
      startGeneration,
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CustomerApi, useValue: mockApi },
        { provide: V3Api, useValue: { envelope } },
      ],
    });
    const f = TestBed.createComponent(GenerationPage);
    f.componentRef.setInput('id', 'proj-1');
    await f.whenStable();

    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Boundary roles unresolved');
    expect(el.textContent).toContain('4 of 4 boundary edges are unassigned');
    const genBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Generate layout alternatives'),
    ) as HTMLButtonElement;
    expect(genBtn.disabled).toBe(true);
    expect(envelope).not.toHaveBeenCalled();
    expect(startGeneration).not.toHaveBeenCalled();
  });

  it('translates domain error codes into actionable customer guidance', () => {
    expect(friendlyGenerationError('EDGE_ROLE_UNRESOLVED')).toContain('Road frontage');
    expect(friendlyGenerationError('PROJECT_CONTEXT_NOT_READY')).toContain(
      'confirmed land boundary',
    );
    expect(friendlyGenerationError('ENVELOPE_EMPTY')).toContain('No buildable area');
    expect(friendlyGenerationError('REQUIREMENTS_INFEASIBLE')).toContain('Your draft is kept');
    expect(friendlyGenerationError('REQUIREMENTS_DEPENDENCY_UNMET')).toContain('needs more floors');
    expect(friendlyGenerationError('INSUFFICIENT_DIVERSITY')).toContain('no valid layout');
    expect(friendlyGenerationError('BUILDABLE_AREA_INSUFFICIENT')).toContain('buildable area');
    expect(friendlyGenerationError('UPPER_FLOOR_LAYOUT_UNSATISFIABLE')).toContain('upper floor');
    expect(friendlyGenerationError('FOOTPRINT_EXCEEDS_CAPACITY')).toContain('plot-coverage limit');
    expect(friendlyGenerationError('GFA_EXCEEDS_CAPACITY')).toContain('floor-area limit');
    expect(friendlyGenerationError('REGULATION_CHECK_FAILED_SETBACK_SIDE')).toContain(
      'setback rule',
    );
  });

  it('renders styled responsive AdvancedRequirements controls including parking and accessibility', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: V3Api, useValue: {} }],
    });
    const f = TestBed.createComponent(AdvancedRequirements);
    f.componentRef.setInput('projectId', 'proj-1');
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('select#adv-style')).not.toBeNull();
    expect(el.querySelector('input#adv-parking')).not.toBeNull();
    expect(el.querySelector('input[name="gfb"]')).not.toBeNull();
    expect(el.querySelector('button[type="submit"]')?.textContent).toContain(
      'Check and save preferences',
    );
  });
});
