import { Injectable, inject } from '@angular/core';
import { Observable, throwError } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client';
import { AppError } from '../../../core/api/app-error';
import { CUSTOMER_CONTRACTS } from '../customer.contracts';
import { EditCandidate, editCandidateSchema } from '../customer-api';
import { PlanEditRequest, validateEditRequest } from '../../../shared/plan/plan-command.schema';

/**
 * Creates plan edit candidates. A candidate is a server-side preview: the backend applies the command
 * to a copy of the plan, validates it and returns it. Nothing changes until the candidate is applied
 * by an explicit action (`CustomerApi.applyEditCandidate`) or discarded (`rejectEditCandidate`).
 */
@Injectable({ providedIn: 'root' })
export class PlanEditApi {
  private readonly api = inject(ApiClient);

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
