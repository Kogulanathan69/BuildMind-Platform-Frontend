import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import * as z from 'zod/mini';
import { ApiClient } from '../../core/api/api-client';
import { RULE_V3_CONTRACTS } from './admin.contracts';

export const ruleVersionSchema = z.object({
  id: z.string(),
  ruleId: z.string(),
  version: z.number(),
  category: z.string(),
  payloadSha256: z.string(),
  synthetic: z.boolean(),
  publication: z.enum(['PUBLISHED', 'UNPUBLISHED']),
  effectiveFrom: z.string(),
  effectiveTo: z.nullish(z.string()),
  declaredReviewerId: z.string(),
  declaredReviewedOn: z.string(),
  createdBy: z.string(),
  createdAtUtc: z.string(),
  events: z.array(
    z.object({
      action: z.string(),
      actor: z.string(),
      atUtc: z.string(),
      note: z.nullish(z.string()),
    }),
  ),
});
export type RuleVersion = z.infer<typeof ruleVersionSchema>;

const enc = encodeURIComponent;

/** Admin client for stored bm-rule/3.0 versions: list, register (structural check first), publish, unpublish. */
@Injectable({ providedIn: 'root' })
export class RuleV3Api {
  private readonly api = inject(ApiClient);

  list(): Observable<RuleVersion[]> {
    return this.api.get('api/v1/admin/v3/rules', z.array(ruleVersionSchema), {
      contractId: RULE_V3_CONTRACTS.list.id,
    });
  }

  register(payload: unknown): Observable<{ id: string; publication: string }> {
    return this.api.post(
      'api/v1/admin/v3/rules',
      payload,
      z.object({ id: z.string(), publication: z.string() }),
      { contractId: RULE_V3_CONTRACTS.register.id },
    );
  }

  setPublication(id: string, publish: boolean, note: string): Observable<unknown> {
    return this.api.post(
      `api/v1/admin/v3/rules/${enc(id)}/${publish ? 'publish' : 'unpublish'}`,
      { note: note || null },
      z.unknown(),
      { contractId: (publish ? RULE_V3_CONTRACTS.publish : RULE_V3_CONTRACTS.unpublish).id },
    );
  }
}
