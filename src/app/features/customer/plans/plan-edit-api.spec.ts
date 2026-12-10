import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import { vi } from 'vitest';
import { ApiClient } from '../../../core/api/api-client';
import { AppError } from '../../../core/api/app-error';
import { SAMPLE, samplePlan } from '../../../shared/plan/plan-sample';
import { PlanEditApi } from './plan-edit-api';
import { editFailure } from './plan-edit-messages';
import { buildEditRequest } from './plan-intents';

describe('PlanEditApi', () => {
  let post: ReturnType<typeof vi.fn>;
  const make = () => {
    post = vi.fn(() => of({ candidateId: 'c1' }));
    TestBed.configureTestingModule({ providers: [{ provide: ApiClient, useValue: { post } }] });
    return TestBed.inject(PlanEditApi);
  };
  const request = () =>
    buildEditRequest(samplePlan(), SAMPLE.floorId, {
      type: 'removeOpening',
      openingId: SAMPLE.doorLiving,
    });

  it('posts a valid request to the candidates endpoint under the declared contract', async () => {
    const api = make();
    await firstValueFrom(api.createCandidate(SAMPLE.projectId, request()));
    const [url, body, , options] = post.mock.calls[0]!;
    expect(url).toBe(`api/v1/projects/${SAMPLE.projectId}/plans/${SAMPLE.planId}/candidates`);
    expect(body.command.commandType).toBe('removeOpening');
    expect(options.contractId).toBe('customer.plans.candidates.create');
  });

  it('never sends a request that does not match the contract', async () => {
    const api = make();
    const bad = { ...request(), schemaVersion: '9.9' };
    const error = (await firstValueFrom(api.createCandidate(SAMPLE.projectId, bad)).catch(
      (e: unknown) => e,
    )) as AppError;
    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe('INVALID_EDIT_COMMAND');
    expect(error.detail).toContain('schemaVersion');
    expect(post).not.toHaveBeenCalled();
  });

  it('checks an edit without creating a candidate, and reports whether it was accepted', async () => {
    const api = make();
    post.mockReturnValueOnce(of({ editStatus: 'accepted', editDiagnostics: [] }));
    const ok = await firstValueFrom(api.checkEdit(SAMPLE.projectId, request()));
    const [url, , , options] = post.mock.calls[0]!;
    expect(url).toBe(`api/v1/projects/${SAMPLE.projectId}/plans/${SAMPLE.planId}/edits/validate`);
    expect(options.contractId).toBe('customer.plans.edits.validate');
    expect(ok.accepted).toBe(true);
    post.mockReturnValueOnce(
      of({ editStatus: 'rejected', editDiagnostics: [{ code: 'ROOMS_OVERLAP' }] }),
    );
    const no = await firstValueFrom(api.checkEdit(SAMPLE.projectId, request()));
    expect(no.accepted).toBe(false);
  });
});

describe('editFailure wording', () => {
  const e = (code: string, kind: AppError['kind'] = 'validation') =>
    new AppError({ kind, message: 'raw server text', code });

  it('uses plain language for the planner codes and never shows the code', () => {
    for (const code of [
      'GEOMETRY_OVERLAP',
      'OUTSIDE_LAND_BOUNDARY',
      'INVALID_OPENING_POSITION',
      'UNSUPPORTED_TOPOLOGY',
      'CANDIDATE_EXPIRED',
      'CANDIDATE_NOT_FOUND',
      'BLOCKING_VALIDATION_ISSUES',
      'WARNING_ACKNOWLEDGEMENT_REQUIRED',
      'VALIDATION_UNAVAILABLE',
    ]) {
      const f = editFailure(e(code));
      expect(f.heading, code).not.toBe('');
      expect(`${f.heading} ${f.message}`).not.toContain(code);
      expect(f.reloadable, code).toBe(false);
    }
  });

  it('says "This changed since you opened it" and offers Reload for stale plans', () => {
    for (const code of ['REVISION_CONFLICT', 'CANDIDATE_BINDING_MISMATCH']) {
      const f = editFailure(e(code, 'conflict'));
      expect(f.heading).toBe('This changed since you opened it');
      expect(f.reloadable).toBe(true);
    }
    expect(editFailure(e('SOMETHING_ELSE', 'conflict')).reloadable).toBe(true);
  });

  it('falls back to the server message for an unknown code', () => {
    expect(editFailure(e('NEW_CODE'))).toEqual({
      heading: 'The edit could not be previewed',
      message: 'raw server text',
      reloadable: false,
    });
  });
});
