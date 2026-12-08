import { Injectable, inject } from '@angular/core';
import * as z from 'zod/mini';
import { Observable, map, throwError } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client';
import { AppError } from '../../../core/api/app-error';
import { CUSTOMER_CONTRACTS } from '../customer.contracts';
import { EditCandidate, editCandidateSchema } from '../customer-api';
import { PlanEditRequest, validateEditRequest } from '../../../shared/plan/plan-command.schema';

const editCheckSchema = z.looseObject({
  editStatus: z.string(),
  editDiagnostics: z.optional(
    z.array(z.looseObject({ code: z.string(), message: z.optional(z.string()) })),
  ),
});

/** The planner's answer to "would this edit work?", without saving anything. */
export interface EditCheck {
  readonly accepted: boolean;
  readonly reasons: readonly { code: string; message?: string }[];
}

/**
 * Creates plan edit candidates. A candidate is a server-side preview: the backend applies the command
 * to a copy of the plan, validates it and returns it. Nothing changes until the candidate is applied
 * by an explicit action (`CustomerApi.applyEditCandidate`) or discarded (`rejectEditCandidate`).
 */
@Injectable({ providedIn: 'root' })
export class PlanEditApi {
  private readonly api = inject(ApiClient);

  /**
   * Asks the planner whether an edit would be accepted. Validation only: nothing is stored, no candidate is created
   * and the saved plan is untouched. Used to check an alternative before offering it.
   */
  checkEdit(projectId: string, request: PlanEditRequest): Observable<EditCheck> {
    return this.api
      .post(
        `api/v1/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(request.planId)}/edits/validate`,
        request,
        editCheckSchema,
        { contractId: CUSTOMER_CONTRACTS.planEditValidate.id },
      )
      .pipe(
        map((r) => ({
          accepted: r.editStatus.toLowerCase().startsWith('accepted'),
          reasons: r.editDiagnostics ?? [],
        })),
      );
  }

  /**
   * Checks the request against the plan edit contract first. A request that does not match is never
   * sent: it fails here with INVALID_EDIT_COMMAND and the list of what is wrong.
   */
  createCandidate(projectId: string, request: PlanEditRequest): Observable<EditCandidate> {
    const check = validateEditRequest(request);
    if (!check.valid) {
      return throwError(
        () =>
          new AppError({
            kind: 'validation',
            message: 'This edit does not match the plan edit contract, so it was not sent.',
            code: 'INVALID_EDIT_COMMAND',
            detail: check.issues.map((i) => `${i.path}: ${i.message}`).join('; '),
          }),
      );
    }
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(request.planId)}/candidates`,
      request,
      editCandidateSchema,
      { contractId: CUSTOMER_CONTRACTS.editCandidateCreate.id },
    );
  }
}
