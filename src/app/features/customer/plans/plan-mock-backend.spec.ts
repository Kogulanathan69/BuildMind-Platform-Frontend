import { HttpClient, HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TEST_ENV, runtimeConfigStub } from '../../../../testing/core-test-providers';
import { PlanIntent, buildEditRequest } from './plan-intents';
import { SAMPLE, samplePlan, uid } from '../../../shared/plan/plan-sample';
import { AppError } from '../../../core/api/app-error';
import { IS_API_REQUEST } from '../../../core/api/http-context';
import { BUILD_ENV } from '../../../core/config/build-env.token';
import { RuntimeConfigService } from '../../../core/config/runtime-config.service';
import { buildApiInterceptors } from '../../../core/http';
import { resetMockState } from '../../../core/mock/mock-backend';

// The demo replies are loosely shaped JSON; the assertions below name the fields they check.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj = Record<string, any>;

/** The demo plan editor follows the real create → apply/reject flow. */
describe('mock plan editor (demo data)', () => {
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

  const base = `api/v1/projects/${SAMPLE.projectId}/plans/${SAMPLE.planId}`;
  const call = (method: string, path: string, body?: object) =>
    firstValueFrom(
      TestBed.inject(HttpClient).request(method, path, {
        body,
        context: new HttpContext().set(IS_API_REQUEST, true),
      }),
    ) as Promise<Obj>;
  const fail = (p: Promise<unknown>) => p.catch((e: unknown) => e as AppError) as Promise<AppError>;
  let n = 0;
  const request = (intent: PlanIntent, revisionId = SAMPLE.revisionId) =>
    buildEditRequest({ ...samplePlan(), revisionId }, SAMPLE.floorId, intent, () =>
      uid(8000 + ++n),
    );
  const preview = (intent: PlanIntent) => call('POST', `${base}/candidates`, request(intent));
  const apply = (id: string, ack = true) =>
    call('POST', `${base}/candidates/${id}/apply`, { acknowledgedWarnings: ack });
  const room = (g: Obj, id: string) => g['floors'][0].rooms.find((r: Obj) => r['id'] === id);

  it('serves the plan and its first revision', async () => {
    const plan = await call('GET', base);
    expect(plan['revisionId']).toBe(SAMPLE.revisionId);
    const versions = await call('GET', `${base}/versions`);
    expect(versions['revisions']).toHaveLength(1);
  });

  it('previews a move without changing the saved plan', async () => {
    const c = await preview({
      type: 'moveRoom',
      roomId: SAMPLE.bedroom,
      deltaX: 1,
      deltaY: 0,
      neighborPolicy: 'reject',
    });
    expect(room(c['candidateGeometry'], SAMPLE.bedroom).polygon[0].x).toBe(1);
    expect(c['validation'].regulatoryEvidenceStatus).toBe('UNVERIFIED');
    const saved = await call('GET', base);
    expect(room(saved['geometry'], SAMPLE.bedroom).polygon[0].x).toBe(0);
    expect(saved['revisionId']).toBe(SAMPLE.revisionId);
  });

  it('applies only after an explicit apply with acknowledged warnings', async () => {
    const c = await preview({
      type: 'moveRoom',
      roomId: SAMPLE.bedroom,
      deltaX: 1,
      deltaY: 0,
      neighborPolicy: 'reject',
    });
    expect((await fail(apply(c['candidateId'], false))).code).toBe(
      'WARNING_ACKNOWLEDGEMENT_REQUIRED',
    );
    expect((await call('GET', base))['versionNumber']).toBe(1);
    await apply(c['candidateId']);
    const saved = await call('GET', base);
    expect(saved['versionNumber']).toBe(2);
    expect(saved['revisionId']).not.toBe(SAMPLE.revisionId);
    expect(room(saved['geometry'], SAMPLE.bedroom).polygon[0].x).toBe(1);
    expect((await call('GET', `${base}/versions`))['revisions']).toHaveLength(2);
    expect((await fail(apply(c['candidateId']))).code).toBe('CANDIDATE_ALREADY_APPLIED');
  });

  it('rejecting leaves the plan alone and cannot be applied afterwards', async () => {
    const c = await preview({
      type: 'removeRoom',
      roomId: SAMPLE.bedroom,
      removeOrphanOpenings: true,
    });
    await call('POST', `${base}/candidates/${c['candidateId']}/reject`, {});
    expect(room((await call('GET', base))['geometry'], SAMPLE.bedroom)).toBeDefined();
    expect((await fail(apply(c['candidateId']))).code).toBe('CANDIDATE_ALREADY_REJECTED');
  });

  const COMMANDS: readonly [string, PlanIntent, (g: Obj) => boolean][] = [
    [
      'resizeRoom keeps the anchor corner fixed',
      {
        type: 'resizeRoom',
        roomId: SAMPLE.bedroom,
        scaleX: 1.5,
        scaleY: 1,
        anchorX: 0,
        anchorY: 5,
        neighborPolicy: 'reject',
      },
      (g) =>
        room(g, SAMPLE.bedroom).polygon[1].x === 6 && room(g, SAMPLE.bedroom).polygon[0].x === 0,
    ],
    [
      'removeRoom removes its walls and openings',
      { type: 'removeRoom', roomId: SAMPLE.bedroom, removeOrphanOpenings: true },
      (g) => !room(g, SAMPLE.bedroom) && g['floors'][0].walls.length === 7,
    ],
    [
      'addRoom adds the room, four walls and a door',
      {
        type: 'addRoom',
        name: 'Study',
        roomType: 'bedroom',
        x: 10,
        y: 0,
        width: 3,
        height: 3,
        wallThickness: 0.2,
        door: { offset: 0.5, width: 0.9 },
      },
      (g) =>
        g['floors'][0].rooms.length === 4 &&
        g['floors'][0].walls.length === 15 &&
        g['floors'][0].openings.length === 4,
    ],
    [
      'updateWall changes the thickness',
      { type: 'updateWall', wallId: SAMPLE.wBedBottom, thickness: 0.3 },
      (g) => g['floors'][0].walls.find((w: Obj) => w['id'] === SAMPLE.wBedBottom).thickness === 0.3,
    ],
    [
      'addOpening adds a window',
      { type: 'addOpening', wallId: SAMPLE.wBedTop, openingType: 'window', offset: 1, width: 1.2 },
      (g) => g['floors'][0].openings.length === 4,
    ],
    [
      'moveOpening moves the door along its wall',
      { type: 'moveOpening', openingId: SAMPLE.doorLiving, offset: 3 },
      (g) => g['floors'][0].openings.find((o: Obj) => o['id'] === SAMPLE.doorLiving).offset === 3,
    ],
    [
      'removeOpening removes the window',
      { type: 'removeOpening', openingId: SAMPLE.windowKitchen },
      (g) => g['floors'][0].openings.length === 2,
    ],
  ];
  it.each(COMMANDS)('%s', async (_name, intent, check) => {
    const c = await preview(intent);
    expect(check(c['candidateGeometry'])).toBe(true);
    await apply(c['candidateId']);
    expect(check((await call('GET', base))['geometry'])).toBe(true);
  });

  it('refuses the same things the planner does, with the planner codes', async () => {
    const move = (roomId: string, deltaX: number, neighborPolicy: 'reject' | 'adjustAdjacent') =>
      preview({ type: 'moveRoom', roomId, deltaX, deltaY: 0, neighborPolicy });
    // The bedroom sits above the living room: moving it down 2 m overlaps.
    expect(
      (
        await fail(
          preview({
            type: 'moveRoom',
            roomId: SAMPLE.bedroom,
            deltaX: 0,
            deltaY: -2,
            neighborPolicy: 'reject',
          }),
        )
      ).code,
    ).toBe('GEOMETRY_OVERLAP');
    expect((await fail(move(SAMPLE.living, 1, 'reject'))).code).toBe('UNSUPPORTED_TOPOLOGY');
    expect(
      (await fail(preview({ type: 'moveOpening', openingId: SAMPLE.doorLiving, offset: 4.5 })))
        .code,
    ).toBe('INVALID_OPENING_POSITION');
    expect((await fail(preview({ type: 'removeOpening', openingId: uid(999) }))).code).toBe(
      'OPENING_NOT_FOUND',
    );
  });

  it('rejects an invalid command and a stale revision', async () => {
    const bad = {
      ...request({ type: 'removeOpening', openingId: SAMPLE.doorLiving }),
      extra: true,
    };
    expect((await fail(call('POST', `${base}/candidates`, bad))).code).toBe('INVALID_EDIT_COMMAND');
    const stale = request({ type: 'removeOpening', openingId: SAMPLE.doorLiving }, uid(12345));
    const error = await fail(call('POST', `${base}/candidates`, stale));
    expect(error.status).toBe(409);
    expect(error.code).toBe('REVISION_CONFLICT');
  });

  it('a preview made before another change can no longer be applied', async () => {
    const first = await preview({ type: 'removeOpening', openingId: SAMPLE.doorLiving });
    const second = await preview({ type: 'removeOpening', openingId: SAMPLE.windowKitchen });
    await apply(first['candidateId']);
    expect((await fail(apply(second['candidateId']))).code).toBe('REVISION_CONFLICT');
  });
});
