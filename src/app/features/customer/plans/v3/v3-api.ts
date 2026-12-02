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
}
