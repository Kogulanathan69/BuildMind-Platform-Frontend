import { HttpClient, HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, firstValueFrom } from 'rxjs';
import { TEST_ENV, runtimeConfigStub } from '../../../testing/core-test-providers';
import { AppError } from '../../core/api/app-error';
import { IS_API_REQUEST } from '../../core/api/http-context';
import { AuthTokenStore } from '../../core/auth/auth-token.store';
import { BUILD_ENV } from '../../core/config/build-env.token';
import { RuntimeConfigService } from '../../core/config/runtime-config.service';
import { buildApiInterceptors } from '../../core/http';
import { resetMockState } from '../../core/mock/mock-backend';
import { DEMO_PASSWORD } from '../../core/mock/mock-auth';
import { DEMO_OTP_CODE, DEMO_OTP_EMAIL } from '../../core/mock/mock-email-otp';
import { SAMPLE } from '../../shared/plan/plan-sample';
import { EmailOtpApi } from '../auth/email-otp-api';
import { CustomerApi } from './customer-api';

/**
 * The demo extras (plans and checkout, project lifecycle, feasibility, survey upload, email code) are read
 * through the real API classes, so their replies are checked against the live response schemas.
 */
describe('customer extras on the mock backend (demo data)', () => {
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
  const run = <T>(o: Observable<T>) => firstValueFrom(o);

  /** Entitlement belongs to the signed-in customer. */
  async function signIn(): Promise<void> {
    const reply = (await firstValueFrom(
      TestBed.inject(HttpClient).post(
        'api/v1/auth/login',
        { email: 'customer@demo.test', password: DEMO_PASSWORD },
        { context: new HttpContext().set(IS_API_REQUEST, true) },
      ),
    )) as { accessToken: string };
    TestBed.inject(AuthTokenStore).set(reply.accessToken, null);
  }

  describe('plans and checkout', () => {
    beforeEach(() => signIn());

    it('lists the plans and starts on the free plan with no credits', async () => {
      const plans = await run(api().listSubscriptionPlans());
      expect(plans.map((p) => p.code)).toEqual(['FREE', 'SINGLE_REPORT', 'PRO_MONTHLY']);
      const e = await run(api().getEntitlement());
      expect(e).toMatchObject({ planCode: 'FREE', remainingReportCredits: 0, unlimited: false });
    });

    it('activates a paid plan with a test reference', async () => {
      const single = await run(api().checkout('SINGLE_REPORT', 'test-ref-0001'));
      expect(single).toMatchObject({
        planCode: 'SINGLE_REPORT',
        remainingReportCredits: 1,
        unlimited: false,
        paymentReference: 'test-ref-0001',
      });
      const pro = await run(api().checkout('PRO_MONTHLY', 'test-ref-0002'));
      expect(pro.unlimited).toBe(true);
      expect((await run(api().getEntitlement())).planCode).toBe('PRO_MONTHLY');
    });

    it('refuses what the server refuses, with its codes', async () => {
      expect((await fail(run(api().checkout('FREE', 'test-ref-0001')))).code).toBe(
        'SUBSCRIPTION_PLAN_INVALID',
      );
      expect((await fail(run(api().checkout('PRO_MONTHLY', 'short')))).code).toBe(
        'PAYMENT_REFERENCE_INVALID',
      );
      await run(api().checkout('PRO_MONTHLY', 'test-ref-0003'));
      expect((await fail(run(api().checkout('SINGLE_REPORT', 'test-ref-0003')))).status).toBe(409);
      const unavailable = await fail(run(api().checkout('PRO_MONTHLY', 'no-provider-demo')));
      expect(unavailable.code).toBe('PAYMENT_PROVIDER_NOT_CONFIGURED');
      expect((await run(api().getEntitlement())).planCode).toBe('PRO_MONTHLY');
    });
  });

  describe('project lifecycle', () => {
    it('archives and restores against the revision on screen', async () => {
      const before = await run(api().getProject(P));
      const archived = await run(api().archiveProject(P, before.revision));
      expect(archived.status).toBe('Archived');
      expect(archived.revision).toBe(before.revision + 1);
      const restored = await run(api().restoreProject(P, archived.revision));
      expect(restored.status).toBe('Created');
    });

    it('refuses a stale revision with 409 and changes nothing', async () => {
      const before = await run(api().getProject(P));
      const error = await fail(run(api().archiveProject(P, before.revision - 1)));
      expect(error.kind).toBe('conflict');
      expect((await run(api().getProject(P))).status).toBe(before.status);
    });

    it('transfers ownership only to a valid account id, after which the project is gone for this user', async () => {
      const before = await run(api().getProject(P));
      expect((await fail(run(api().transferProject(P, 'someone', before.revision)))).status).toBe(
        422,
      );
      expect(
        (
          await fail(
            run(api().transferProject(P, '00000000-0000-0000-0000-000000000000', before.revision)),
          )
        ).status,
      ).toBe(422);
      await run(api().transferProject(P, '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e', before.revision));
      expect((await fail(run(api().getProject(P)))).kind).toBe('not-found');
      expect(await run(api().listProjects())).toEqual([]);
    });
  });

  describe('feasibility', () => {
    it('estimates areas for the current revisions and says nothing was saved', async () => {
      const land = (await run(api().getLand(P)))!;
      const requirements = (await run(api().getRequirements(P)))!;
      const r = await run(
        api().assessFeasibility(P, {
          landRevisionId: land.landRevisionId,
          requirementsRevisionId: requirements.revisionId,
        }),
      );
      expect(r.status).toBe('FEASIBLE');
      expect(r.persisted).toBe(false);
      expect(r.buildableAreaM2).toBeLessThan(r.landAreaM2!);
      expect(r.notice).toContain('not an architectural plan or legal approval');
    });

    it('answers 409 when the revisions changed', async () => {
      const land = (await run(api().getLand(P)))!;
      const error = await fail(
        run(
          api().assessFeasibility(P, {
            landRevisionId: land.landRevisionId,
            requirementsRevisionId: 'old',
          }),
        ),
      );
      expect(error.code).toBe('STALE_INPUT_REVISIONS');
    });

    it('also works with no expected revisions', async () => {
      expect((await run(api().assessFeasibility(P, null))).status).toBe('FEASIBLE');
    });
  });

  describe('survey upload', () => {
    const file = (name: string, type: string) => new File([new Uint8Array(8)], name, { type });
    it.each([
      ['plan.pdf', 'application/pdf'],
      ['plan.tif', 'image/tiff'],
      ['plan.webp', 'image/webp'],
      ['plan.tiff', ''],
      ['plan.webp', ''],
    ])('accepts %s (%s), giving a typeless one the type from its extension', async (name, type) => {
      const result = await run(api().uploadSurvey(P, file(name, type)));
      expect(result.status).toBe('Uploaded');
    });

    it('refuses a type the server does not accept', async () => {
      expect((await fail(run(api().uploadSurvey(P, file('plan.gif', 'image/gif'))))).status).toBe(
        415,
      );
    });
  });

  describe('email verification code', () => {
    const otp = () => TestBed.inject(EmailOtpApi);
    const send = (email = DEMO_OTP_EMAIL, password = DEMO_PASSWORD) =>
      run(otp().send(email, password, false));

    it('gives the same reply whether or not an account exists', async () => {
      const real = await send();
      const unknown = await send('nobody@example.test', 'a-long-enough-password');
      expect(real.message).toBe(unknown.message);
      expect(real.challengeId).not.toBe(unknown.challengeId);
    });

    it('verifies with the right code', async () => {
      const { challengeId } = await send();
      expect(
        await run(otp().verify(DEMO_OTP_EMAIL, DEMO_PASSWORD, challengeId, DEMO_OTP_CODE)),
      ).toBe(true);
    });

    it('fails every wrong attempt the same way, and stops after five tries', async () => {
      const { challengeId } = await send();
      for (let i = 0; i < 5; i++) {
        const error = await fail(
          run(otp().verify(DEMO_OTP_EMAIL, DEMO_PASSWORD, challengeId, '000000')),
        );
        expect(error.status).toBe(400);
      }
      expect(
        (await fail(run(otp().verify(DEMO_OTP_EMAIL, DEMO_PASSWORD, challengeId, DEMO_OTP_CODE))))
          .status,
      ).toBe(400);
      const fresh = await run(otp().send(DEMO_OTP_EMAIL, DEMO_PASSWORD, true));
      expect(
        await run(otp().verify(DEMO_OTP_EMAIL, DEMO_PASSWORD, fresh.challengeId, DEMO_OTP_CODE)),
      ).toBe(true);
    });

    it('does not verify with the wrong password or for another email', async () => {
      const { challengeId } = await send();
      expect(
        (
          await fail(
            run(
              otp().verify(
                DEMO_OTP_EMAIL,
                'wrong-password-long-enough',
                challengeId,
                DEMO_OTP_CODE,
              ),
            ),
          )
        ).status,
      ).toBe(400);
      expect(
        (
          await fail(
            run(otp().verify('other@example.test', DEMO_PASSWORD, challengeId, DEMO_OTP_CODE)),
          )
        ).status,
      ).toBe(400);
    });
  });
});
