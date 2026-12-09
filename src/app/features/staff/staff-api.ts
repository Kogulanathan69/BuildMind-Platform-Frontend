import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import * as z from 'zod/mini';
import { ApiClient } from '../../core/api/api-client';
import {
  Paged,
  monitorRowSchema,
  page,
  policySchema,
  proposalSchema,
  taskNoteSchema,
  taskSchema,
} from '../admin/admin-api';
import { candidateSchema } from '../admin/regulation-api';
import { STAFF_CONTRACTS } from './staff.contracts';

const dashboardSchema = z.object({
  modules: z.array(z.string()),
  tasks: z.object({ open: z.number(), inProgress: z.number(), escalated: z.number() }),
  pendingProposals: z.number(),
});

const taskDetailSchema = z.object({ task: taskSchema, notes: z.array(taskNoteSchema) });

const projectReviewSchema = z.object({
  projectId: z.string(),
  name: z.string(),
  status: z.string(),
  createdAtUtc: z.string(),
  surveys: z.array(z.unknown()),
  hasLand: z.boolean(),
  hasRequirements: z.boolean(),
  planCount: z.number(),
  reportCount: z.number(),
});

const constraintSetSchema = z.object({
  id: z.string(),
  constraintKey: z.string(),
  jurisdiction: z.string(),
  ruleSetVersion: z.string(),
  status: z.string(),
  provenance: z.string(),
  version: z.number(),
  approvedBy: z.string(),
  approvedAtUtc: z.string(),
  updatedAtUtc: z.string(),
  document: z.unknown(),
});

const policiesSchema = z.object({ policies: z.array(policySchema) });
const constraintsSchema = z.object({ constraintSets: z.array(constraintSetSchema) });
const candidatesSchema = z.object({ candidates: z.array(candidateSchema) });

export type StaffDashboard = z.infer<typeof dashboardSchema>;
export type StaffTask = z.infer<typeof taskSchema>;
export type StaffTaskDetail = z.infer<typeof taskDetailSchema>;
export type StaffTaskNote = z.infer<typeof taskNoteSchema>;
export type StaffProposal = z.infer<typeof proposalSchema>;
export type StaffPolicy = z.infer<typeof policySchema>;
export type ProjectReview = z.infer<typeof projectReviewSchema>;
export type ConstraintSet = z.infer<typeof constraintSetSchema>;
export type StaffMonitorRow = z.infer<typeof monitorRowSchema>;

export interface StaffListQuery {
  readonly page?: number;
  readonly pageSize?: number;
  readonly status?: string;
  readonly sort?: 'at';
}

/** A proposal a staff member submits. Nothing changes until an admin approves it. */
export interface ProposalInput {
  readonly module: string;
  readonly targetType: string;
  readonly targetKey: string;
  readonly changeType: 'CREATE' | 'UPDATE' | 'DELETE';
  readonly baseVersion?: number;
  /** The proposed value. Omitted for DELETE. */
  readonly payload?: unknown;
}

const enc = encodeURIComponent;

function toParams(query: StaffListQuery): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== '') out[k] = v;
  return out;
}

/** Staff portal API. Staff writes are proposals; this class never saves a change directly. */
@Injectable({ providedIn: 'root' })
export class StaffApi {
  private readonly api = inject(ApiClient);

  dashboard(): Observable<StaffDashboard> {
    return this.api.get('api/v1/staff/dashboard', dashboardSchema, {
      contractId: STAFF_CONTRACTS.dashboard.id,
    });
  }

  tasks(query: StaffListQuery = { page: 1, pageSize: 25 }): Observable<Paged<StaffTask>> {
    return this.api.get('api/v1/staff/tasks', page(taskSchema), {
      contractId: STAFF_CONTRACTS.tasksList.id,
      params: toParams(query),
    }) as Observable<Paged<StaffTask>>;
  }

  task(taskId: string): Observable<StaffTaskDetail> {
    return this.api.get(`api/v1/staff/tasks/${enc(taskId)}`, taskDetailSchema, {
      contractId: STAFF_CONTRACTS.taskDetail.id,
    });
  }

  /** Staff cannot cancel tasks; escalating needs a note. */
  moveTask(
    taskId: string,
    status: string,
    expectedVersion: number,
    note?: string,
  ): Observable<StaffTask> {
    return this.api.post(
      `api/v1/staff/tasks/${enc(taskId)}/status`,
      { status, expectedVersion, ...(note ? { note } : {}) },
      taskSchema,
      { contractId: STAFF_CONTRACTS.taskStatus.id },
    );
  }

  addNote(taskId: string, body: string): Observable<StaffTaskNote> {
    return this.api.post(`api/v1/staff/tasks/${enc(taskId)}/notes`, { body }, taskNoteSchema, {
      contractId: STAFF_CONTRACTS.taskNote.id,
    });
  }

  /** Read-only project summary for a task. The purpose is recorded in the audit log. */
  reviewProject(taskId: string, purpose: string): Observable<ProjectReview> {
    return this.api.post(
      `api/v1/staff/tasks/${enc(taskId)}/project-review`,
      { purpose },
      projectReviewSchema,
      { contractId: STAFF_CONTRACTS.taskProjectReview.id },
    );
  }

  proposals(query: StaffListQuery = { page: 1, pageSize: 25 }): Observable<Paged<StaffProposal>> {
    return this.api.get('api/v1/staff/proposals', page(proposalSchema), {
      contractId: STAFF_CONTRACTS.proposalsList.id,
      params: toParams(query),
    }) as Observable<Paged<StaffProposal>>;
  }

  submitProposal(input: ProposalInput): Observable<StaffProposal> {
    return this.api.post('api/v1/staff/proposals', input, proposalSchema, {
      contractId: STAFF_CONTRACTS.proposalSubmit.id,
    });
  }

  withdrawProposal(proposalId: string, expectedRowVersion: number): Observable<StaffProposal> {
    return this.api.post(
      `api/v1/staff/proposals/${enc(proposalId)}/withdraw`,
      { expectedRowVersion },
      proposalSchema,
      { contractId: STAFF_CONTRACTS.proposalWithdraw.id },
    );
  }

  monitor(kind: string, query: StaffListQuery = { page: 1, pageSize: 50 }) {
    return this.api.get(`api/v1/staff/monitoring/${enc(kind)}`, page(monitorRowSchema), {
      contractId: STAFF_CONTRACTS.monitoring.id,
      params: toParams(query),
    }) as Observable<Paged<StaffMonitorRow>>;
  }

  policies(): Observable<readonly StaffPolicy[]> {
    return this.api
      .get('api/v1/staff/policies', policiesSchema, { contractId: STAFF_CONTRACTS.policies.id })
      .pipe(map((r) => r.policies));
  }

  constraintSets(): Observable<readonly ConstraintSet[]> {
    return this.api
      .get('api/v1/staff/regulatory-constraints', constraintsSchema, {
        contractId: STAFF_CONTRACTS.constraints.id,
      })
      .pipe(map((r) => r.constraintSets));
  }

  ruleCandidates(query: StaffListQuery = { page: 1, pageSize: 25 }) {
    return this.api
      .get('api/v1/staff/regulations/rule-candidates', candidatesSchema, {
        contractId: STAFF_CONTRACTS.candidatesList.id,
        params: toParams(query),
      })
      .pipe(map((r) => r.candidates));
  }
}
