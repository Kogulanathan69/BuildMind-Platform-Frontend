import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import * as z from 'zod/mini';
import { ApiClient } from '../../../core/api/api-client';
import { CUSTOMER_CONTRACTS } from '../customer.contracts';

const passageSchema = z.object({
  passageId: z.string(),
  documentId: z.string(),
  sourceTitle: z.string(),
  jurisdiction: z.nullish(z.string()),
  page: z.number(),
  excerpt: z.string(),
  evidenceStatus: z.string(),
});

/** Retrieve response. Unknown members are ignored; retrieval never states legal verification. */
export const retrievalSchema = z.object({
  status: z.string(),
  passages: z.array(passageSchema),
  warnings: z.array(z.string()),
  legalStatusVerified: z.boolean(),
});
export type RetrievalResult = z.infer<typeof retrievalSchema>;
export type RetrievedPassage = z.infer<typeof passageSchema>;

/** Cited source passages only: only the question and an optional jurisdiction label are sent. */
@Injectable({ providedIn: 'root' })
export class RegulationRetrievalApi {
  private readonly api = inject(ApiClient);

  retrieve(query: string, jurisdiction: string | null): Observable<RetrievalResult> {
    return this.api.post(
      'api/v1/regulations/retrieve',
      { query, ...(jurisdiction ? { jurisdiction } : {}), maxResults: 5 },
      retrievalSchema,
      { contractId: CUSTOMER_CONTRACTS.regulationRetrieve.id },
    );
  }
}
