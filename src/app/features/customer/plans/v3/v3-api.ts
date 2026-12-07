import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import * as z from 'zod/mini';
import { ApiClient } from '../../../../core/api/api-client';
import { CUSTOMER_CONTRACTS } from '../../customer.contracts';

/**
 * V3 plan client: authoritative bm-geometry/3.x revisions, validated edits, refinement proposals, requirements
 * revisions and server-side drawing artifacts. Every response is validated before use; the browser never writes
 * geometry and never decides validity: the backend accepts or rejects each edit against an exact revision.
 */
const finding = z.object({
  code: z.string(),
  detail: z.nullish(z.string()),
  ref: z.nullish(z.string()),
});
const pt = z.object({ x: z.number(), y: z.number() });

export const geometryV3Schema = z.looseObject({
  schemaVersion: z.string(),
  planId: z.string(),
  revision: z.number(),
  integrityHash: z.string(),
  footprint: z.optional(z.string()),
  levels: z.array(
    z.looseObject({ level: z.number(), name: z.string(), finishedFloorLevelM: z.number() }),
  ),
  floors: z.array(
    z.looseObject({
      level: z.number(),
      spaces: z.array(
        z.looseObject({
          id: z.string(),
          code: z.string(),
          name: z.string(),
          type: z.string(),
          category: z.string(),
          polygon: z.array(pt),
          polygonAreaM2: z.number(),
        }),
      ),
      openings: z.array(
        z.looseObject({
          id: z.string(),
          kind: z.string(),
          typeMark: z.string(),
          widthM: z.number(),
        }),
      ),
    }),
  ),
  areas: z.looseObject({ grossFloorAreaM2: z.number(), netUsableM2: z.number() }),
});
export type GeometryV3 = z.infer<typeof geometryV3Schema>;

export const revisionSummarySchema = z.object({
  revision: z.number(),
  integrityHash: z.string(),
  parentIntegrityHash: z.nullish(z.string()),
  source: z.string(),
  changeSummary: z.nullish(z.string()),
  createdAtUtc: z.string(),
});
export type RevisionSummary = z.infer<typeof revisionSummarySchema>;

export const revisionSchema = z.looseObject({
  revision: z.number(),
  integrityHash: z.string(),
  source: z.string(),
  geometry: geometryV3Schema,
});
export type RevisionV3 = z.infer<typeof revisionSchema>;

export const editResultSchema = z.object({
  status: z.enum(['ACCEPTED', 'REJECTED']),
  revision: z.nullable(revisionSchema),
  rejections: z.array(finding),
  warnings: z.array(finding),
  changes: z.array(z.string()),
  diff: z.nullish(z.unknown()),
});
export type EditResult = z.infer<typeof editResultSchema>;

const proposalSchema = z.looseObject({
  proposalId: z.string(),
  kind: z.enum(['GEOMETRY_EDIT', 'REQUIREMENTS_CHANGE']),
  title: z.string(),
  explanation: z.string(),
  feasible: z.boolean(),
  resultIntegrityHash: z.optional(z.string()),
  changes: z.optional(z.array(z.string())),
  affectedRequirements: z.optional(z.array(finding)),
  regulatoryConflicts: z.optional(z.array(finding)),
  requirementsPatch: z.optional(z.unknown()),
});
export type Proposal = z.infer<typeof proposalSchema>;

export const refinementSchema = z.looseObject({
  status: z.enum(['PROPOSED', 'INFEASIBLE', 'UNSUPPORTED']),
  interpreter: z.string(),
  languageModelUsed: z.boolean(),
  interpretation: z.looseObject({ intent: z.string() }),
  proposals: z.array(proposalSchema),
  alternatives: z.array(proposalSchema),
  infeasibleReasons: z.array(z.string()),
  supportedRequests: z.array(z.string()),
});
export type Refinement = z.infer<typeof refinementSchema>;

export const ARTIFACT_KINDS = ['PDF_A3', 'PDF_A1', 'DXF', 'SVG'] as const;
export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];

const artifactSchema = z.object({
  id: z.string(),
  kind: z.enum(ARTIFACT_KINDS),
  fileName: z.string(),
  mediaType: z.string(),
  sizeBytes: z.number(),
  sha256: z.string(),
  geometryHash: z.string(),
  revision: z.number(),
  drawingsVersion: z.string(),
  expiresAtUtc: z.string(),
  downloadUrl: z.string(),
});
export type ArtifactFile = z.infer<typeof artifactSchema>;

export const artifactJobSchema = z.object({
  id: z.string(),
  projectId: z.optional(z.string()),
  planId: z.optional(z.string()),
  revision: z.number(),
  geometryHash: z.string(),
  kinds: z.array(z.string()),
  state: z.enum(['QUEUED', 'RUNNING', 'RETRY_WAIT', 'SUCCEEDED', 'FAILED', 'CANCELLED']),
  attempts: z.number(),
  failureCode: z.nullish(z.string()),
  progress: z.object({ done: z.number(), total: z.number() }),
  artifacts: z.array(artifactSchema),
});
export type ArtifactJob = z.infer<typeof artifactJobSchema>;

export const requirementsSaveSchema = z.object({
  revision: z.number(),
  payloadSha256: z.string(),
  valid: z.boolean(),
  conflicts: z.array(
    z.object({
      code: z.string(),
      severity: z.string(),
      message: z.string(),
      refs: z.array(z.string()),
    }),
  ),
  createdAtUtc: z.string(),
});
export type RequirementsSave = z.infer<typeof requirementsSaveSchema>;

/** A persisted bm-requirements/3.0 revision; its latest value drives V3 generation. */
export const requirementsRevisionSchema = z.object({
  revision: z.number(),
  payloadSha256: z.string(),
  valid: z.boolean(),
  conflicts: z.array(
    z.object({
      code: z.string(),
      severity: z.string(),
      message: z.string(),
      refs: z.array(z.string()),
    }),
  ),
  createdAtUtc: z.string(),
  requirements: z.looseObject({ schemaVersion: z.string() }),
});
export type RequirementsRevision = z.infer<typeof requirementsRevisionSchema>;

/** captain-regulation-validation/3: one row per rule check, bound to the revision's integrity hash. */
export const evidenceSchema = z.looseObject({
  overall: z.string(),
  counts: z.record(z.string(), z.number()),
  syntheticEvidence: z.boolean(),
  notices: z.array(z.unknown()),
  geometryIntegrityHash: z.string(),
  checks: z.array(
    z.looseObject({
      category: z.string(),
      scope: z.string(),
      outcome: z.string(),
      measured: z.nullish(z.number()),
      limit: z.nullish(z.number()),
      operator: z.nullish(z.string()),
      unit: z.nullish(z.string()),
      basis: z.string(),
      ruleId: z.nullish(z.string()),
      ruleVersion: z.nullish(z.number()),
      synthetic: z.nullish(z.boolean()),
      sourceDocument: z.nullish(z.string()),
      sourcePage: z.nullish(z.number()),
      note: z.optional(z.string()),
    }),
  ),
});
export type Evidence = z.infer<typeof evidenceSchema>;

// ---------------------------------------------------------------- WP06: buildable envelope for the customer viewer
const ring = z.array(pt);
export const envelopeLayersSchema = z.looseObject({
  parcel: ring,
  edges: z.array(
    z.looseObject({ index: z.number(), role: z.string(), start: pt, end: pt, lengthM: z.number() }),
  ),
  setbacks: z.array(
    z.looseObject({
      category: z.string(),
      edgeIndex: z.number(),
      distanceM: z.number(),
      unit: z.nullish(z.string()),
      ruleId: z.nullish(z.string()),
      ruleVersion: z.nullish(z.number()),
      synthetic: z.nullish(z.boolean()),
      polygon: ring,
    }),
  ),
  restrictedAreas: z.array(
    z.looseObject({
      kind: z.string(),
      label: z.nullish(z.string()),
      provenance: z.string(),
      polygon: ring,
    }),
  ),
  envelope: z.array(ring),
  missing: z.array(z.string()),
});
export type EnvelopeLayers = z.infer<typeof envelopeLayersSchema>;

export const envelopeViewSchema = z.object({
  projectId: z.string(),
  landRevisionId: z.string(),
  ruleSetVersion: z.string(),
  computedAtUtc: z.string(),
  envelope: z.looseObject({
    status: z.string(),
    landAreaM2: z.nullish(z.number()),
    buildableAreaM2: z.nullish(z.number()),
    envelopeAreaM2: z.nullish(z.number()),
    maxFootprintM2: z.nullish(z.number()),
    maxGrossFloorAreaM2: z.nullish(z.number()),
    maxFloors: z.nullish(z.number()),
    syntheticEvidence: z.nullish(z.boolean()),
    diagnostics: z.optional(
      z.array(
        z.union([z.string(), z.looseObject({ code: z.string(), message: z.optional(z.string()) })]),
      ),
    ),
    evidence: z.optional(z.array(z.looseObject({ category: z.string(), status: z.string() }))),
    layers: envelopeLayersSchema,
  }),
});
export type EnvelopeView = z.infer<typeof envelopeViewSchema>;

// ---------------------------------------------------------------- WP07: generated alternatives and their comparison
export const alternativeSchema = z.looseObject({
  alternativeId: z.string(),
  planId: z.string(),
  strategy: z.string(),
  footprint: z.string(),
  floors: z.number(),
  grossFloorAreaM2: z.number(),
  netUsableM2: z.number(),
  roomCount: z.number(),
  parkingBays: z.number(),
  circulationShare: z.number(),
  qualityScore: z.number(),
  requirementsStatus: z.string(),
  evidenceStatus: z.string(),
  warnings: z.array(z.string()),
  detail: z.optional(z.unknown()),
});
export type V3Alternative = z.infer<typeof alternativeSchema>;

export const comparisonSchema = z.looseObject({
  schemaVersion: z.string(),
  alternatives: z.array(
    z.looseObject({
      alternativeId: z.string(),
      strategy: z.string(),
      footprint: z.string(),
      floors: z.number(),
      requirementsStatus: z.string(),
      evidenceStatus: z.string(),
      warnings: z.array(z.string()),
    }),
  ),
  rows: z.array(
    z.looseObject({
      label: z.string(),
      unit: z.string(),
      higherIsBetter: z.boolean(),
      cells: z.array(z.object({ alternativeId: z.string(), value: z.number() })),
    }),
  ),
  qualityIsNotCompliance: z.boolean(),
  note: z.string(),
});
export type V3Comparison = z.infer<typeof comparisonSchema>;

/** bm-generation-result/3 as the customer sees it: what happened, why, and what is safe to show. */
export const generationOutcomeSchema = z.looseObject({
  contractVersion: z.string(),
  engineVersion: z.string(),
  status: z.string(),
  reasonCode: z.nullish(z.string()),
  reasonCategory: z.string(),
  customerMessage: z.string(),
  feasibleDistinctConcepts: z.number(),
  evidenceStatus: z.nullish(z.string()),
  correlationId: z.nullish(z.string()),
  detail: z.optional(z.unknown()),
});
export type V3GenerationOutcome = z.infer<typeof generationOutcomeSchema>;

/** Review states. There is deliberately no approval state (see the backend V3ArchitectReviewService). */
export const REVIEW_STATES = [
  'SUBMITTED',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
  'NO_FURTHER_COMMENTS',
  'WITHDRAWN',
] as const;
/** The sharing policy text version a customer acknowledges for an exact-revision architect review. */
export const V3_REVIEW_POLICY = 'architect-share-v3-2026-12';

export const reviewSchema = z.looseObject({
  id: z.string(),
  projectId: z.string(),
  planId: z.string(),
  revision: z.number(),
  integrityHash: z.string(),
  artifactJobId: z.string(),
  architectId: z.string(),
  state: z.enum(REVIEW_STATES),
  policyVersion: z.string(),
  entries: z.array(
    z.object({
      id: z.string(),
      authorId: z.string(),
      role: z.enum(['CUSTOMER', 'ARCHITECT']),
      kind: z.string(),
      text: z.string(),
      atUtc: z.string(),
    }),
  ),
  createdAtUtc: z.string(),
  updatedAtUtc: z.string(),
  version: z.number(),
  disclaimer: z.string(),
});
export type Review = z.infer<typeof reviewSchema>;
export const reviewViewSchema = z.object({
  review: reviewSchema,
  superseded: z.boolean(),
  latestRevision: z.number(),
  files: z.array(
    z.object({
      id: z.string(),
      kind: z.string(),
      fileName: z.string(),
      mediaType: z.string(),
      sizeBytes: z.number(),
      sha256: z.string(),
      revision: z.number(),
      downloadUrl: z.string(),
    }),
  ),
});
export type ReviewView = z.infer<typeof reviewViewSchema>;

export type EditOperation =
  | {
      op: 'RESIZE_ROOM';
      level: number;
      spaceId: string;
      side: 'N' | 'S' | 'E' | 'W';
      deltaM: number;
    }
  | { op: 'MOVE_OPENING'; level: number; openingId: string; offsetM: number }
  | { op: 'RENAME_ROOM'; level: number; spaceId: string; name: string }
  | { op: 'SWAP_ROOMS'; level: number; spaceIdA: string; spaceIdB: string }
  | { op: 'SET_STAIR_TYPE'; stairId: string; type: 'STRAIGHT' | 'U_SHAPED' | 'L_SHAPED' };

/** The operation that reverses `op` (for undo/redo), or null when it has no exact inverse. */
export function inverseOf(op: EditOperation, before?: { name?: string }): EditOperation | null {
  if (op.op === 'RESIZE_ROOM') return { ...op, deltaM: -op.deltaM };
  if (op.op === 'SWAP_ROOMS') return { ...op };
  if (op.op === 'RENAME_ROOM' && before?.name) return { ...op, name: before.name };
  return null;
}

const enc = encodeURIComponent;

@Injectable({ providedIn: 'root' })
export class V3Api {
  private readonly api = inject(ApiClient);

  private base(projectId: string, planId: string): string {
    return `api/v1/v3/projects/${enc(projectId)}/plans/${enc(planId)}`;
  }

  revisions(projectId: string, planId: string): Observable<RevisionSummary[]> {
    return this.api.get(
      `${this.base(projectId, planId)}/revisions`,
      z.array(revisionSummarySchema),
      {
        contractId: CUSTOMER_CONTRACTS.v3Revisions.id,
      },
    );
  }

  revision(projectId: string, planId: string, revision: number): Observable<RevisionV3> {
    return this.api.get(`${this.base(projectId, planId)}/revisions/${revision}`, revisionSchema, {
      contractId: CUSTOMER_CONTRACTS.v3Revision.id,
    });
  }

  edit(
    projectId: string,
    planId: string,
    expectedRevision: number,
    operations: EditOperation[],
  ): Observable<EditResult> {
    return this.api.post(
      `${this.base(projectId, planId)}/edits`,
      { expectedRevision, operations },
      editResultSchema,
      {
        contractId: CUSTOMER_CONTRACTS.v3Edit.id,
      },
    );
  }

  refine(
    projectId: string,
    planId: string,
    expectedRevision: number,
    request: string,
  ): Observable<Refinement> {
    return this.api.post(
      `${this.base(projectId, planId)}/refinements`,
      { expectedRevision, request },
      refinementSchema,
      {
        contractId: CUSTOMER_CONTRACTS.v3Refine.id,
      },
    );
  }

  confirm(projectId: string, planId: string, proposalId: string): Observable<EditResult> {
    return this.api.post(
      `${this.base(projectId, planId)}/refinements/${enc(proposalId)}/confirm`,
      {},
      editResultSchema,
      {
        contractId: CUSTOMER_CONTRACTS.v3Confirm.id,
      },
    );
  }

  decline(projectId: string, planId: string, proposalId: string): Observable<unknown> {
    return this.api.post(
      `${this.base(projectId, planId)}/refinements/${enc(proposalId)}/decline`,
      {},
      z.unknown(),
      {
        contractId: CUSTOMER_CONTRACTS.v3Decline.id,
      },
    );
  }

  createArtifacts(
    projectId: string,
    planId: string,
    revision: number,
    kinds: ArtifactKind[],
    idempotencyKey: string,
  ): Observable<ArtifactJob> {
    return this.api.post(
      `${this.base(projectId, planId)}/artifact-jobs`,
      { revision, kinds, idempotencyKey },
      artifactJobSchema,
      {
        contractId: CUSTOMER_CONTRACTS.v3ArtifactCreate.id,
      },
    );
  }

  job(jobId: string): Observable<ArtifactJob> {
    return this.api.get(`api/v1/v3/artifact-jobs/${enc(jobId)}`, artifactJobSchema, {
      contractId: CUSTOMER_CONTRACTS.v3ArtifactJob.id,
    });
  }

  drawingPackages(projectId: string): Observable<ArtifactJob[]> {
    return this.api.get(
      `api/v1/v3/projects/${enc(projectId)}/drawing-packages`,
      z.array(artifactJobSchema),
      { contractId: CUSTOMER_CONTRACTS.v3DrawingPackages.id },
    );
  }

  cancel(jobId: string): Observable<ArtifactJob> {
    return this.api.post(`api/v1/v3/artifact-jobs/${enc(jobId)}/cancel`, {}, artifactJobSchema, {
      contractId: CUSTOMER_CONTRACTS.v3ArtifactCancel.id,
    });
  }

  download(artifactId: string): Observable<Blob> {
    return this.api.getBlob(`api/v1/v3/artifacts/${enc(artifactId)}/download`, {
      contractId: CUSTOMER_CONTRACTS.v3ArtifactDownload.id,
    });
  }

  /** The buildable envelope of a project, with the geometry the viewer draws and what is not established. */
  envelope(projectId: string): Observable<EnvelopeView> {
    return this.api.get(`api/v1/v3/projects/${enc(projectId)}/envelope`, envelopeViewSchema, {
      contractId: CUSTOMER_CONTRACTS.v3Envelope.id,
    });
  }

  /** What the V3 engine reported for a run: success, partial or refusal with its reason. */
  generationOutcome(projectId: string, jobId: string): Observable<V3GenerationOutcome> {
    return this.api.get(
      `api/v1/v3/projects/${enc(projectId)}/generation-jobs/${enc(jobId)}/outcome`,
      generationOutcomeSchema,
      { contractId: CUSTOMER_CONTRACTS.v3GenerationOutcome.id },
    );
  }

  /** The alternatives a generation job produced — only what the engine found feasible. */
  alternatives(projectId: string, jobId: string): Observable<V3Alternative[]> {
    return this.api.get(
      `api/v1/v3/projects/${enc(projectId)}/generation-jobs/${enc(jobId)}/alternatives`,
      z.array(alternativeSchema),
      { contractId: CUSTOMER_CONTRACTS.v3Alternatives.id },
    );
  }

  comparison(projectId: string, jobId: string): Observable<V3Comparison> {
    return this.api.get(
      `api/v1/v3/projects/${enc(projectId)}/generation-jobs/${enc(jobId)}/alternatives/comparison`,
      comparisonSchema,
      { contractId: CUSTOMER_CONTRACTS.v3Comparison.id },
    );
  }

  evidence(projectId: string, planId: string, revision: number): Observable<Evidence> {
    return this.api.get(
      `${this.base(projectId, planId)}/revisions/${revision}/evidence`,
      evidenceSchema,
      { contractId: CUSTOMER_CONTRACTS.v3Evidence.id },
    );
  }

  submitReview(
    projectId: string,
    planId: string,
    body: {
      revision: number;
      artifactJobId: string;
      architectId: string;
      explicitConsent: boolean;
      policyVersion: string;
      note?: string;
    },
  ): Observable<Review> {
    return this.api.post(`${this.base(projectId, planId)}/reviews`, body, reviewSchema, {
      contractId: CUSTOMER_CONTRACTS.v3ReviewSubmit.id,
    });
  }

  projectReviews(projectId: string): Observable<Review[]> {
    return this.api.get(`api/v1/v3/projects/${enc(projectId)}/reviews`, z.array(reviewSchema), {
      contractId: CUSTOMER_CONTRACTS.v3ReviewsList.id,
    });
  }

  assignedReviews(): Observable<Review[]> {
    return this.api.get('api/v1/v3/reviews/assigned', z.array(reviewSchema), {
      contractId: CUSTOMER_CONTRACTS.v3ReviewsAssigned.id,
    });
  }

  review(reviewId: string): Observable<ReviewView> {
    return this.api.get(`api/v1/v3/reviews/${enc(reviewId)}`, reviewViewSchema, {
      contractId: CUSTOMER_CONTRACTS.v3ReviewGet.id,
    });
  }

  addReviewEntry(reviewId: string, kind: string, text: string): Observable<Review> {
    return this.api.post(
      `api/v1/v3/reviews/${enc(reviewId)}/entries`,
      { kind, text },
      reviewSchema,
      {
        contractId: CUSTOMER_CONTRACTS.v3ReviewEntry.id,
      },
    );
  }

  closeReview(
    reviewId: string,
    outcome: 'CHANGES_REQUESTED' | 'NO_FURTHER_COMMENTS',
  ): Observable<Review> {
    return this.api.post(`api/v1/v3/reviews/${enc(reviewId)}/close`, { outcome }, reviewSchema, {
      contractId: CUSTOMER_CONTRACTS.v3ReviewClose.id,
    });
  }

  withdrawReview(reviewId: string): Observable<Review> {
    return this.api.post(`api/v1/v3/reviews/${enc(reviewId)}/withdraw`, {}, reviewSchema, {
      contractId: CUSTOMER_CONTRACTS.v3ReviewWithdraw.id,
    });
  }

  downloadReviewArtifact(reviewId: string, artifactId: string): Observable<Blob> {
    return this.api.getBlob(
      `api/v1/v3/reviews/${enc(reviewId)}/artifacts/${enc(artifactId)}/download`,
      { contractId: CUSTOMER_CONTRACTS.v3ReviewDownload.id },
    );
  }

  saveRequirements(
    projectId: string,
    expectedRevision: number,
    requirements: unknown,
    rooms: unknown[],
    floorCount: number,
  ) {
    return this.api.put(
      `api/v1/v3/projects/${enc(projectId)}/requirements`,
      { expectedRevision, requirements, rooms, floorCount },
      requirementsSaveSchema,
      { contractId: CUSTOMER_CONTRACTS.v3RequirementsSave.id },
    );
  }

  listRequirements(projectId: string): Observable<RequirementsRevision[]> {
    return this.api.get(
      `api/v1/v3/projects/${enc(projectId)}/requirements`,
      z.array(requirementsRevisionSchema),
      { contractId: CUSTOMER_CONTRACTS.v3RequirementsList.id },
    );
  }
}
