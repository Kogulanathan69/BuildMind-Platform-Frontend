import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import * as z from 'zod/mini';
import { ApiClient } from '../../core/api/api-client';
import { REGULATION_CONTRACTS } from './admin.contracts';

const documentSchema = z.object({
  documentId: z.string(),
  documentName: z.string(),
  documentSha256: z.nullish(z.string()),
  jurisdiction: z.nullish(z.string()),
  authority: z.nullish(z.string()),
  synthetic: z.boolean(),
  chunkCount: z.number(),
});
const documentsSchema = z.object({ synthetic: z.boolean(), documents: z.array(documentSchema) });

const jobSchema = z.object({
  id: z.string(),
  externalJobId: z.string(),
  documentId: z.string(),
  documentName: z.string(),
  synthetic: z.boolean(),
  candidateCount: z.number(),
  quarantinedCount: z.number(),
  conflictCount: z.number(),
  duplicateCount: z.number(),
  requestedBy: z.string(),
  createdAtUtc: z.string(),
});
const jobsSchema = z.object({ jobs: z.array(jobSchema) });

export const candidateSchema = z.object({
  id: z.string(),
  jobId: z.string(),
  ruleKey: z.string(),
  category: z.string(),
  ruleType: z.string(),
  description: z.string(),
  comparator: z.string(),
  normalizedValue: z.number(),
  normalizedUnit: z.string(),
  originalValue: z.number(),
  originalUnit: z.string(),
  jurisdictionId: z.nullish(z.string()),
  jurisdictionStatus: z.string(),
  zone: z.nullish(z.string()),
  conditionsJson: z.string(),
  exceptionsJson: z.string(),
  conflictIdsJson: z.string(),
  sourceDocumentId: z.string(),
  sourceDocumentName: z.string(),
  sourcePdfPage: z.nullish(z.number()),
  sourceClause: z.nullish(z.string()),
  sourceStartChar: z.nullish(z.number()),
  sourceEndChar: z.nullish(z.number()),
  sourceExcerpt: z.string(),
  extractionMethod: z.string(),
  reviewStatus: z.string(),
  legalStatusVerified: z.boolean(),
  active: z.boolean(),
  version: z.number(),
  rowVersion: z.number(),
  reviewedBy: z.nullish(z.string()),
  reviewedAtUtc: z.nullish(z.string()),
  reviewReference: z.nullish(z.string()),
  reviewNote: z.nullish(z.string()),
  updatedAtUtc: z.string(),
});
const candidatesSchema = z.object({ candidates: z.array(candidateSchema) });
const startSchema = z.object({ job: jobSchema, candidates: z.array(candidateSchema) });

const reviewPackageSchema = z.object({
  contractVersion: z.string(),
  job: jobSchema,
  legalStatusVerified: z.boolean(),
  notice: z.string(),
  summary: z.object({
    total: z.number(),
    pending: z.number(),
    needsCorrection: z.number(),
    expertVerified: z.number(),
    rejected: z.number(),
    unresolvedJurisdiction: z.number(),
    withConflicts: z.number(),
  }),
  candidates: z.array(candidateSchema),
});

const publishSchema = z.object({ proposalId: z.string() });

export type RegulationDocuments = z.infer<typeof documentsSchema>;
export type RegulationDocument = z.infer<typeof documentSchema>;
export type ExtractionJob = z.infer<typeof jobSchema>;
export type RuleCandidate = z.infer<typeof candidateSchema>;
export type ReviewPackage = z.infer<typeof reviewPackageSchema>;
export type ExtractionStart = z.infer<typeof startSchema>;

export interface CandidateQuery {
  readonly status?: string;
  readonly jurisdiction?: string;
  readonly category?: string;
  readonly page?: number;
  readonly pageSize?: number;
}

const enc = encodeURIComponent;

/**
 * Regulation extraction review (M7 admin flow). Extracted candidates are unverified drafts; nothing
 * becomes a regulation until a qualified review verifies it and an admin approves the publication
 * proposal. Synthetic data only until STEP 8B is approved.
 */
@Injectable({ providedIn: 'root' })
export class RegulationApi {
  private readonly api = inject(ApiClient);

  documents(): Observable<RegulationDocuments> {
    return this.api.get('api/v1/admin/regulations/documents', documentsSchema, {
      contractId: REGULATION_CONTRACTS.documents.id,
    });
  }

  extractions(): Observable<readonly ExtractionJob[]> {
    return this.api
      .get('api/v1/admin/regulations/extractions', jobsSchema, {
        contractId: REGULATION_CONTRACTS.extractionsList.id,
      })
      .pipe(map((r) => r.jobs));
  }

  startExtraction(documentId: string): Observable<ExtractionStart> {
    return this.api.post('api/v1/admin/regulations/extractions', { documentId }, startSchema, {
      contractId: REGULATION_CONTRACTS.extractionStart.id,
    });
  }

  extraction(jobId: string): Observable<ExtractionJob> {
    return this.api.get(`api/v1/admin/regulations/extractions/${enc(jobId)}`, jobSchema, {
      contractId: REGULATION_CONTRACTS.extractionDetail.id,
    });
  }

  retryExtraction(jobId: string): Observable<ExtractionStart> {
    return this.api.post(
      `api/v1/admin/regulations/extractions/${enc(jobId)}/retry`,
      {},
      startSchema,
      { contractId: REGULATION_CONTRACTS.extractionRetry.id },
    );
  }

  reviewPackage(jobId: string): Observable<ReviewPackage> {
    return this.api.get(
      `api/v1/admin/regulations/extractions/${enc(jobId)}/review-package`,
      reviewPackageSchema,
      { contractId: REGULATION_CONTRACTS.reviewPackage.id },
    );
  }

  candidates(query: CandidateQuery): Observable<readonly RuleCandidate[]> {
    const params: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== '') params[k] = v;
    return this.api
      .get('api/v1/admin/regulations/rule-candidates', candidatesSchema, {
        contractId: REGULATION_CONTRACTS.candidatesList.id,
        params,
      })
      .pipe(map((r) => r.candidates));
  }

  candidate(candidateId: string): Observable<RuleCandidate> {
    return this.api.get(
      `api/v1/admin/regulations/rule-candidates/${enc(candidateId)}`,
      candidateSchema,
      { contractId: REGULATION_CONTRACTS.candidateDetail.id },
    );
  }

  verify(
    candidateId: string,
    expectedRowVersion: number,
    reviewReference: string,
    note?: string,
  ): Observable<RuleCandidate> {
    return this.api.post(
      `api/v1/admin/regulations/rule-candidates/${enc(candidateId)}/verify`,
      { expectedRowVersion, reviewReference, ...(note ? { note } : {}) },
      candidateSchema,
      { contractId: REGULATION_CONTRACTS.candidateVerify.id },
    );
  }

  reject(
    candidateId: string,
    expectedRowVersion: number,
    reason: string,
  ): Observable<RuleCandidate> {
    return this.api.post(
      `api/v1/admin/regulations/rule-candidates/${enc(candidateId)}/reject`,
      { expectedRowVersion, reason },
      candidateSchema,
      { contractId: REGULATION_CONTRACTS.candidateReject.id },
    );
  }

  /** Creates an ordinary admin proposal; it is approved on the Proposals page like any other. */
  proposePublication(
    candidateId: string,
    constraintKey: string,
    ruleSetVersion: string,
    note?: string,
  ): Observable<string> {
    return this.api
      .post(
        `api/v1/admin/regulations/rule-candidates/${enc(candidateId)}/publish-proposal`,
        { constraintKey, ruleSetVersion, ...(note ? { note } : {}) },
        publishSchema,
        { contractId: REGULATION_CONTRACTS.candidatePublish.id },
      )
      .pipe(map((r) => r.proposalId));
  }
}
