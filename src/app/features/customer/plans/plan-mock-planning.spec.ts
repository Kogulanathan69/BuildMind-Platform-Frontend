import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TEST_ENV, runtimeConfigStub } from '../../../../testing/core-test-providers';
import { AppError } from '../../../core/api/app-error';
import { BUILD_ENV } from '../../../core/config/build-env.token';
import { RuntimeConfigService } from '../../../core/config/runtime-config.service';
import { buildApiInterceptors } from '../../../core/http';
import { resetMockState } from '../../../core/mock/mock-backend';
import { SAMPLE } from '../../../shared/plan/plan-sample';
import { CustomerApi } from '../customer-api';
import { buildManualGeometry, draftsFromRequirements } from './manual-plan';

/**
 * The demo land, requirements, generation, comparison and manual plan replies are read through the real
 * CustomerApi, so they are checked against the same response schemas as the live backend's.
 */
describe('mock planning flow (demo data) through the real CustomerApi', () => {
  beforeEach(() => resetMockState());
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: BUILD_ENV, useValue: { ...TEST_ENV, useMocks: true } },
        { provide: RuntimeConfigService, useValue: runtimeConfigStub() },
        provideHttpClient(withInterceptors(buildApiInterceptors(true))),
      ],
    }),
  );
  const api = () => TestBed.inject(CustomerApi);
  const P = SAMPLE.projectId;
  const fail = (p: Promise<unknown>) => p.catch((e: unknown) => e as AppError) as Promise<AppError>;

  it('serves land, the catalogue and requirements', async () => {
    expect((await firstValueFrom(api().getLand(P)))?.areaM2).toBe(300);
    const catalogue = await firstValueFrom(api().getRequirementsCatalogue(P));
    expect(catalogue.designMethods).toEqual(['AI_GENERATED', 'MANUAL']);
    const requirements = await firstValueFrom(api().getRequirements(P));
    expect(requirements?.designMethod).toBeNull();
  });

  it('replaces land with a customer-placed location as a new, unverified revision', async () => {
    const before = (await firstValueFrom(api().getLand(P)))!;
    const saved = await firstValueFrom(
      api().replaceLand(P, before.exterior, before.landRevisionId, {
        surveyId: null,
        location: {
          localityName: 'Maharagama',
          latitude: 6.8481,
          longitude: 79.9265,
          source: 'UserSelected',
        },
      }),
    );
    expect(saved.landRevisionId).not.toBe(before.landRevisionId);
    expect(saved.revisionNumber).toBe(before.revisionNumber + 1);
    expect(saved.location).toMatchObject({
      localityName: 'Maharagama',
      source: 'UserSelected',
      verificationStatus: 'NotVerified',
    });
    expect((await firstValueFrom(api().getLand(P)))!.location?.latitude).toBe(6.8481);
    const stale = await fail(
      firstValueFrom(api().replaceLand(P, before.exterior, before.landRevisionId)),
    );
    expect(stale.kind).toBe('conflict');
  });

  it('refuses geocoder sources, verification claims and bad locations like develop', async () => {
    const land = (await firstValueFrom(api().getLand(P)))!;
    const put = (location: object) =>
      fail(
        firstValueFrom(
          api().replaceLand(P, land.exterior, land.landRevisionId, { location } as never),
        ),
      );
    expect(
      (await put({ localityName: 'A', latitude: 7, longitude: 80, source: 'GeocodingProvider' }))
        .code,
    ).toBe('LAND_LOCATION_SOURCE_FORBIDDEN');
    expect(
      (
        await put({
          localityName: 'A',
          latitude: 7,
          longitude: 80,
          source: 'UserSelected',
          verificationStatus: 'Verified',
        })
      ).code,
    ).toBe('LAND_LOCATION_VERIFICATION_FORBIDDEN');
    expect(
      (await put({ localityName: '', latitude: 7, longitude: 80, source: 'UserSelected' })).code,
    ).toBe('LAND_LOCATION_INVALID');
    expect((await put({ localityName: 'A', latitude: 7, source: 'UserSelected' })).code).toBe(
      'LAND_LOCATION_INVALID',
    );
    expect(
      (await put({ localityName: 'A', latitude: 7, longitude: 80, source: 'SurveyDocument' })).code,
    ).toBe('SURVEY_NOT_FOUND');
  });

  it('saves the design method against the revision on screen and moves to a new revision', async () => {
    const before = (await firstValueFrom(api().getRequirements(P)))!;
    const saved = await firstValueFrom(
      api().saveDesignMethod(P, {
        expectedRevisionId: before.revisionId,
        catalogueVersion: before.catalogueVersion,
        designMethod: 'MANUAL',
      }),
    );
    expect(saved.designMethod).toBe('MANUAL');
    expect(saved.revisionId).not.toBe(before.revisionId);
    expect((await firstValueFrom(api().getRequirements(P)))!.designMethod).toBe('MANUAL');
  });

  it('refuses a stale revision, an unknown method and an old catalogue', async () => {
    const r = (await firstValueFrom(api().getRequirements(P)))!;
    const save = (over: object) =>
      firstValueFrom(
        api().saveDesignMethod(P, {
          expectedRevisionId: r.revisionId,
          catalogueVersion: r.catalogueVersion,
          designMethod: 'MANUAL',
          ...over,
        }),
      );
    const stale = await fail(save({ expectedRevisionId: 'old' }));
    expect(stale.kind).toBe('conflict');
    expect((await fail(save({ designMethod: 'TELEPATHY' }))).status).toBe(400);
    expect((await fail(save({ catalogueVersion: 'older' }))).status).toBe(409);
  });

  it('generates, compares and selects an alternative into the plan editor', async () => {
    const land = (await firstValueFrom(api().getLand(P)))!;
    const requirements = (await firstValueFrom(api().getRequirements(P)))!;
    const job = await firstValueFrom(
      api().startGeneration(P, land.landRevisionId, requirements.revisionId, 7, 'key-1'),
    );
    expect(job.candidates).toHaveLength(3);
    const compared = await firstValueFrom(api().compareAlternatives(P, job.jobId));
    expect(compared.alternatives.map((a) => a.alternativeId)).toEqual(
      job.candidates.map((c) => c.candidateId),
    );
    expect(compared.alternatives.every((a) => a.roomCount === 3 && a.totalFloorAreaM2 > 0)).toBe(
      true,
    );
    expect(compared.notice).toContain('not a regulatory approval');
    const plan = await firstValueFrom(
      api().selectLayout(P, job.jobId, job.candidates[1]!.candidateId),
    );
    const opened = await firstValueFrom(api().getPlan(P, plan.planId));
    expect(opened.versionNumber).toBe(1);
    expect(opened.geometry.floors[0]!.rooms[0]!.polygon[0]).toEqual(
      job.candidates[1]!.geometry.floors[0]!.rooms[0]!.polygon[0],
    );
  });

  it('cannot compare or select before there is a job', async () => {
    expect((await fail(firstValueFrom(api().compareAlternatives(P, SAMPLE.planId)))).kind).toBe(
      'not-found',
    );
  });

  describe('manual plan', () => {
    const geometry = async (width = 3) => {
      const land = (await firstValueFrom(api().getLand(P)))!;
      const requirements = (await firstValueFrom(api().getRequirements(P)))!;
      const rooms = draftsFromRequirements(requirements.groundFloorRooms).map((r) => ({
        ...r,
        width,
      }));
      return buildManualGeometry({
        projectId: P,
        landRevisionId: land.landRevisionId,
        requirementsRevisionId: requirements.revisionId,
        coordinateSystem: land.coordinateSystem,
        exterior: land.exterior,
        rooms,
        settings: { depth: 3.5, wallThickness: 0.2 },
      });
    };

    it('accepts a layout that matches the requirements and fits the land, and opens it as version 1', async () => {
      const plan = await firstValueFrom(
        api().createManualPlan(P, await geometry(), 'Manual 2D draft floor plan'),
      );
      expect(plan.versionNumber).toBe(1);
      expect(plan.changeSummary).toBe('Manual 2D draft floor plan');
      const opened = await firstValueFrom(api().getPlan(P, plan.planId));
      expect(opened.geometry.floors[0]!.rooms.map((r) => r.type)).toEqual([
        'living',
        'kitchen',
        'bedroom',
      ]);
    });

    it('refuses a layout that does not fit the land with the planner code', async () => {
      const error = await fail(firstValueFrom(api().createManualPlan(P, await geometry(9), null)));
      expect(error.code).toBe('MANUAL_PLAN_VALIDATION_FAILED');
    });

    it('refuses a layout built on revisions that have since changed', async () => {
      const g = await geometry();
      const r = (await firstValueFrom(api().getRequirements(P)))!;
      await firstValueFrom(
        api().saveDesignMethod(P, {
          expectedRevisionId: r.revisionId,
          catalogueVersion: r.catalogueVersion,
          designMethod: 'MANUAL',
        }),
      );
      const error = await fail(firstValueFrom(api().createManualPlan(P, g, null)));
      expect(error.status).toBe(409);
      expect(error.code).toBe('STALE_INPUT_REVISIONS');
    });
  });
});
