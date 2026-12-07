import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import * as z from 'zod/mini';
import { ApiClient } from '../../../core/api/api-client';
import { CUSTOMER_CONTRACTS } from '../customer.contracts';

const citationSchema = z.object({
  passageId: z.string(),
  documentId: z.string(),
  sourceTitle: z.string(),
  jurisdiction: z.nullish(z.string()),
  page: z.number(),
  excerpt: z.string(),
  evidenceStatus: z.string(),
});

/** develop `AssistantResponseHttpResponse`. Unknown members are ignored. */
export const assistantResponseSchema = z.object({
  contractVersion: z.string(),
  status: z.string(),
  answer: z.string(),
  citations: z.array(citationSchema),
  warnings: z.array(z.string()),
  groundedOnly: z.boolean(),
  legalStatusVerified: z.boolean(),
  answerGenerated: z.boolean(),
  disclaimer: z.string(),
});
export type AssistantResponse = z.infer<typeof assistantResponseSchema>;
export type AssistantCitation = z.infer<typeof citationSchema>;

/** Longest question the endpoint accepts (develop `MaxQueryLength`). */
export const ASSISTANT_MAX_QUESTION = 500;
/** Longest planning-area label the endpoint accepts. */
export const ASSISTANT_MAX_JURISDICTION = 200;

/**
 * The BuildMind assistant endpoint (product help and regulation evidence). Only the question text is
 * sent: no project, land, survey or personal data. Stateless on the server: no conversation is stored.
 */
@Injectable({ providedIn: 'root' })
export class AssistantApi {
  private readonly api = inject(ApiClient);

  ask(question: string, jurisdiction?: string): Observable<AssistantResponse> {
    const body = jurisdiction ? { question, jurisdiction } : { question };
    return this.api.post('api/v1/regulations/assistant', body, assistantResponseSchema, {
      contractId: CUSTOMER_CONTRACTS.assistantAsk.id,
    });
  }
}
