import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import * as z from 'zod/mini';
import { ApiClient } from '../../core/api/api-client';
import { ADMIN_CONTRACTS } from './admin.contracts';

export const page = <T extends z.ZodMiniType>(item: T) =>
  z.object({
    items: z.array(item),
    page: z.number(),
    pageSize: z.number(),
    total: z.number(),
  });

const counts = z.record(z.string(), z.number());

const dashboardSchema = z.object({
  customers: z.number(),
  staff: z.number(),
  admins: z.number(),
  projects: z.number(),
  surveysByStatus: counts,
  generationJobsByStatus: counts,
  reportsByStatus: counts,
  architectRequestsByStatus: counts,
  pendingProposals: z.number(),
  openTasks: z.number(),
});

const modulesSchema = z.object({ roles: z.array(z.string()), modules: z.array(z.string()) });

const accountSchema = z.object({
  userId: z.string(),
  email: z.string(),
  fullName: z.nullish(z.string()),
  isActive: z.boolean(),
  createdAtUtc: z.string(),
  roles: z.array(z.string()),
  projectCount: z.number(),
});

const accountDetailSchema = z.object({
  account: accountSchema,
  staffModules: z.array(z.string()),
  surveyCount: z.number(),
  reportCount: z.number(),
  architectRequestCount: z.number(),
  tokenVersion: z.number(),
});

const staffSchema = z.object({
  userId: z.string(),
  email: z.string(),
  fullName: z.nullish(z.string()),
  isActive: z.boolean(),
  modules: z.array(z.string()),
  scopeVersion: z.number(),
  createdAtUtc: z.string(),
});

const roleResultSchema = z.object({
  role: z.string(),
  granted: z.boolean(),
  changed: z.boolean(),
});

const inviteSchema = z.object({
  userId: z.string(),
  invitationSent: z.boolean(),
  invitationExpiresAtUtc: z.nullish(z.string()),
});

const resendSchema = z.object({
  invitationSent: z.boolean(),
  invitationExpiresAtUtc: z.nullish(z.string()),
});

const temporaryPasswordSchema = z.object({
  userId: z.string(),
  temporaryPassword: z.string(),
  mustChangePassword: z.boolean(),
});

export const taskSchema = z.object({
  taskId: z.string(),
  title: z.string(),
  description: z.nullish(z.string()),
  module: z.string(),
  projectId: z.nullish(z.string()),
  assignedTo: z.string(),
  createdBy: z.string(),
  status: z.string(),
  version: z.number(),
  createdAtUtc: z.string(),
  updatedAtUtc: z.string(),
});

export const proposalSchema = z.object({
  proposalId: z.string(),
  module: z.string(),
  targetType: z.string(),
  targetKey: z.string(),
  changeType: z.string(),
  baseVersion: z.nullish(z.number()),
  payloadJson: z.string(),
  status: z.string(),
  proposedBy: z.string(),
  proposedAtUtc: z.string(),
  reviewedBy: z.nullish(z.string()),
  reviewedAtUtc: z.nullish(z.string()),
  reviewNote: z.nullish(z.string()),
  rowVersion: z.number(),
});

export const taskNoteSchema = z.object({
  noteId: z.string(),
  taskId: z.string(),
  authorId: z.string(),
  kind: z.string(),
  body: z.string(),
  createdAtUtc: z.string(),
});

export const policySchema = z.object({
  key: z.string(),
  valueJson: z.string(),
  version: z.number(),
  updatedBy: z.nullish(z.string()),
  updatedAtUtc: z.string(),
});

const auditEventSchema = z.object({
  sequence: z.number(),
  actorId: z.nullish(z.string()),
  action: z.string(),
  targetType: z.string(),
  targetId: z.nullish(z.string()),
  purpose: z.nullish(z.string()),
  detailsJson: z.string(),
  occurredAtUtc: z.string(),
  hash: z.string(),
});

const integritySchema = z.object({
  intact: z.boolean(),
  eventsChecked: z.number(),
  firstBrokenSequence: z.nullish(z.number()),
});

export const monitorRowSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  status: z.string(),
  detail: z.nullish(z.string()),
  atUtc: z.string(),
});

const catalogueVersionSchema = z.object({
  version: z.string(),
  status: z.string(),
  provenance: z.string(),
  effectiveFromUtc: z.nullish(z.string()),
  rowVersion: z.number(),
  createdBy: z.string(),
  createdAtUtc: z.string(),
  publishedBy: z.nullish(z.string()),
  publishedAtUtc: z.nullish(z.string()),
  retiredAtUtc: z.nullish(z.string()),
});
const cataloguesSchema = z.object({ versions: z.array(catalogueVersionSchema) });
const catalogueDetailSchema = z.object({
  version: catalogueVersionSchema,
  document: z.unknown(),
});

const architectSchema = z.object({
  recipientId: z.string(),
  userId: z.string(),
  displayName: z.string(),
  registrationNumber: z.nullish(z.string()),
  verificationStatus: z.string(),
  verificationReference: z.nullish(z.string()),
  isListed: z.boolean(),
  acceptingRequests: z.boolean(),
  rowVersion: z.number(),
});
const architectsSchema = z.object({ architects: z.array(architectSchema) });

const planSchema = z.object({
  code: z.string(),
  name: z.string(),
  currency: z.string(),
  priceLkr: z.number(),
  reportCredits: z.nullish(z.number()),
  durationDays: z.nullish(z.number()),
  description: z.string(),
});
const plansSchema = z.object({ plans: z.array(planSchema) });

const entitlementSchema = z.object({
  entitlementId: z.nullish(z.string()),
  userId: z.string(),
  planCode: z.string(),
  status: z.string(),
  remainingReportCredits: z.nullish(z.number()),
  unlimited: z.boolean(),
  validFromUtc: z.nullish(z.string()),
  expiresAtUtc: z.nullish(z.string()),
  paymentReference: z.nullish(z.string()),
  enforcingReportDownloadGate: z.boolean(),
});

const taskDetailSchema = z.object({ task: taskSchema, notes: z.array(taskNoteSchema) });
const policiesSchema = z.object({ policies: z.array(policySchema) });

export type CatalogueVersion = z.infer<typeof catalogueVersionSchema>;
export type CatalogueDetail = z.infer<typeof catalogueDetailSchema>;
export type AdminArchitect = z.infer<typeof architectSchema>;
export type SubscriptionPlan = z.infer<typeof planSchema>;
export type AdminEntitlement = z.infer<typeof entitlementSchema>;

export type AdminDashboard = z.infer<typeof dashboardSchema>;
export type AdminProposal = z.infer<typeof proposalSchema>;
export type AdminTaskDetail = z.infer<typeof taskDetailSchema>;
export type AdminTaskNote = z.infer<typeof taskNoteSchema>;
export type AdminPolicy = z.infer<typeof policySchema>;
export type AdminModules = z.infer<typeof modulesSchema>;
export type AdminAccount = z.infer<typeof accountSchema>;
export type AdminAccountDetail = z.infer<typeof accountDetailSchema>;
export type AdminStaff = z.infer<typeof staffSchema>;
export type AdminTask = z.infer<typeof taskSchema>;
export type AuditEvent = z.infer<typeof auditEventSchema>;
export type Integrity = z.infer<typeof integritySchema>;
export type MonitorRow = z.infer<typeof monitorRowSchema>;
export interface Paged<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}
export type RoleResult = z.infer<typeof roleResultSchema>;
export type InviteResult = z.infer<typeof inviteSchema>;
export type ResendResult = z.infer<typeof resendSchema>;
export type TemporaryPassword = z.infer<typeof temporaryPasswordSchema>;

/** Roles an admin may grant or revoke through the accounts API. */
export type GrantableRole = 'ADMIN' | 'ARCHITECT';

export const dependencyCheckSchema = z.object({
  name: z.string(),
  status: z.string(),
  description: z.nullish(z.string()),
  durationMs: z.number(),
});
export type DependencyCheck = z.infer<typeof dependencyCheckSchema>;

export const systemDependenciesSchema = z.object({
  status: z.string(),
  totalDurationMs: z.number(),
  checks: z.array(dependencyCheckSchema),
});
export type SystemDependencies = z.infer<typeof systemDependenciesSchema>;

export const workerHealthSchema = z.object({
  worker: z.string(),
  lastSuccessUtc: z.nullish(z.string()),
  lastFailureUtc: z.nullish(z.string()),
  lastFailureType: z.nullish(z.string()),
  successes: z.number(),
  failures: z.number(),
  healthy: z.boolean(),
  lastHeartbeatUtc: z.nullish(z.string()),
});
export type WorkerHealth = z.infer<typeof workerHealthSchema>;

export const systemWorkersSchema = z.object({
  observedAtUtc: z.string(),
  items: z.array(workerHealthSchema),
});
export type SystemWorkers = z.infer<typeof systemWorkersSchema>;

const aiProviderSchema = z.object({
  name: z.string(),
  enabled: z.boolean(),
  reachable: z.nullish(z.boolean()),
  status: z.string(),
  model: z.nullish(z.string()),
});
export const aiProvidersSchema = z.object({
  assistant: aiProviderSchema,
  voice: aiProviderSchema,
  fallback: z.string(),
});
export type AiProviders = z.infer<typeof aiProvidersSchema>;

export interface ListQuery {
  readonly page?: number;
  readonly pageSize?: number;
  readonly search?: string;
  readonly status?: string;
  readonly sort?: string;
}

/** Drops empty values so the server only sees filters the user actually set. */
function toParams(query: ListQuery): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') out[key] = value;
  }
  return out;
}

const enc = encodeURIComponent;

@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly api = inject(ApiClient);

  dashboard(): Observable<AdminDashboard> {
    return this.api.get('api/v1/admin/dashboard', dashboardSchema, {
      contractId: ADMIN_CONTRACTS.dashboard.id,
    });
  }

  modules(): Observable<AdminModules> {
    return this.api.get('api/v1/admin/modules', modulesSchema, {
      contractId: ADMIN_CONTRACTS.modules.id,
    });
  }

  accounts(query: ListQuery, customersOnly = false): Observable<Paged<AdminAccount>> {
    const contract = customersOnly ? ADMIN_CONTRACTS.customersList : ADMIN_CONTRACTS.accountsList;
    return this.api.get(
      customersOnly ? 'api/v1/admin/customers' : 'api/v1/admin/accounts',
      page(accountSchema),
      { contractId: contract.id, params: toParams(query) },
    ) as Observable<Paged<AdminAccount>>;
  }

  account(userId: string): Observable<AdminAccountDetail> {
    return this.api.get(`api/v1/admin/accounts/${enc(userId)}`, accountDetailSchema, {
      contractId: ADMIN_CONTRACTS.accountDetail.id,
    });
  }

  setAccountActive(userId: string, active: boolean, reason: string): Observable<AdminAccount> {
    const contract = active ? ADMIN_CONTRACTS.accountActivate : ADMIN_CONTRACTS.accountSuspend;
    return this.api.post(
      `api/v1/admin/accounts/${enc(userId)}/${active ? 'activate' : 'suspend'}`,
      { reason },
      accountSchema,
      { contractId: contract.id },
    );
  }

  setRole(userId: string, role: GrantableRole, granted: boolean): Observable<RoleResult> {
    return this.api.post(
      `api/v1/admin/accounts/${enc(userId)}/roles`,
      { role, granted },
      roleResultSchema,
      { contractId: ADMIN_CONTRACTS.accountRole.id },
    );
  }

  resendInvitation(userId: string): Observable<ResendResult> {
    return this.api.post(`api/v1/admin/accounts/${enc(userId)}/invitation`, {}, resendSchema, {
      contractId: ADMIN_CONTRACTS.accountInvitation.id,
    });
  }

  staff(query: ListQuery): Observable<Paged<AdminStaff>> {
    return this.api.get('api/v1/admin/staff', page(staffSchema), {
      contractId: ADMIN_CONTRACTS.staffList.id,
      params: toParams(query),
    }) as Observable<Paged<AdminStaff>>;
  }

  createStaff(input: {
    email: string;
    fullName?: string;
    modules: readonly string[];
  }): Observable<InviteResult> {
    return this.api.post('api/v1/admin/staff', input, inviteSchema, {
      contractId: ADMIN_CONTRACTS.staffCreate.id,
    });
  }

  setStaffModules(
    userId: string,
    modules: readonly string[],
    expectedScopeVersion: number,
  ): Observable<AdminStaff> {
    return this.api.put(
      `api/v1/admin/staff/${enc(userId)}/modules`,
      { modules, expectedScopeVersion },
      staffSchema,
      { contractId: ADMIN_CONTRACTS.staffModules.id },
    );
  }

  issueTemporaryPassword(userId: string): Observable<TemporaryPassword> {
    return this.api.post(
      `api/v1/admin/staff/${enc(userId)}/temporary-password`,
      {},
      temporaryPasswordSchema,
      { contractId: ADMIN_CONTRACTS.staffTemporaryPassword.id },
    );
  }

  proposals(query: ListQuery): Observable<Paged<AdminProposal>> {
    return this.api.get('api/v1/admin/proposals', page(proposalSchema), {
      contractId: ADMIN_CONTRACTS.proposalsList.id,
      params: toParams(query),
    }) as Observable<Paged<AdminProposal>>;
  }

  /** Approve or reject. `expectedRowVersion` comes from the row the admin is looking at. */
  reviewProposal(
    proposalId: string,
    approve: boolean,
    expectedRowVersion: number,
    note?: string,
  ): Observable<AdminProposal> {
    const contract = approve ? ADMIN_CONTRACTS.proposalApprove : ADMIN_CONTRACTS.proposalReject;
    return this.api.post(
      `api/v1/admin/proposals/${enc(proposalId)}/${approve ? 'approve' : 'reject'}`,
      { expectedRowVersion, ...(note ? { note } : {}) },
      proposalSchema,
      { contractId: contract.id },
    );
  }

  createTask(input: {
    assigneeId: string;
    title: string;
    description?: string;
    module: string;
    projectId?: string;
  }): Observable<AdminTask> {
    return this.api.post('api/v1/admin/tasks', input, taskSchema, {
      contractId: ADMIN_CONTRACTS.tasksCreate.id,
    });
  }

  task(taskId: string): Observable<AdminTaskDetail> {
    return this.api.get(`api/v1/admin/tasks/${enc(taskId)}`, taskDetailSchema, {
      contractId: ADMIN_CONTRACTS.tasksDetail.id,
    });
  }

  moveTask(
    taskId: string,
    status: string,
    expectedVersion: number,
    note?: string,
  ): Observable<AdminTask> {
    return this.api.post(
      `api/v1/admin/tasks/${enc(taskId)}/status`,
      { status, expectedVersion, ...(note ? { note } : {}) },
      taskSchema,
      { contractId: ADMIN_CONTRACTS.tasksStatus.id },
    );
  }

  policies(): Observable<readonly AdminPolicy[]> {
    return this.api
      .get('api/v1/admin/policies', policiesSchema, { contractId: ADMIN_CONTRACTS.policiesList.id })
      .pipe(map((r) => r.policies));
  }

  /** Creates a policy (no expectedVersion) or updates one (expectedVersion = the row's version). */
  setPolicy(key: string, value: unknown, expectedVersion?: number): Observable<AdminPolicy> {
    return this.api.put(
      `api/v1/admin/policies/${enc(key)}`,
      { value, ...(expectedVersion === undefined ? {} : { expectedVersion }) },
      policySchema,
      { contractId: ADMIN_CONTRACTS.policiesSet.id },
    );
  }

  catalogues(): Observable<readonly CatalogueVersion[]> {
    return this.api
      .get('api/v1/admin/catalogues', cataloguesSchema, {
        contractId: ADMIN_CONTRACTS.cataloguesList.id,
      })
      .pipe(map((r) => r.versions));
  }

  catalogue(version: string): Observable<CatalogueDetail> {
    return this.api.get(`api/v1/admin/catalogues/${enc(version)}`, catalogueDetailSchema, {
      contractId: ADMIN_CONTRACTS.cataloguesDetail.id,
    });
  }

  createCatalogueDraft(input: {
    version: string;
    provenance: string;
    document: unknown;
  }): Observable<CatalogueVersion> {
    return this.api.post('api/v1/admin/catalogues', input, catalogueVersionSchema, {
      contractId: ADMIN_CONTRACTS.cataloguesCreate.id,
    });
  }

  /** Publish a DRAFT (optionally from a date) or retire a PUBLISHED version. */
  transitionCatalogue(
    version: string,
    target: 'publish' | 'retire',
    expectedRowVersion: number,
    effectiveFromUtc?: string,
  ): Observable<CatalogueVersion> {
    const contract =
      target === 'publish' ? ADMIN_CONTRACTS.cataloguesPublish : ADMIN_CONTRACTS.cataloguesRetire;
    return this.api.post(
      `api/v1/admin/catalogues/${enc(version)}/${target}`,
      { expectedRowVersion, ...(effectiveFromUtc ? { effectiveFromUtc } : {}) },
      catalogueVersionSchema,
      { contractId: contract.id },
    );
  }

  architects(): Observable<readonly AdminArchitect[]> {
    return this.api
      .get('api/v1/admin/architects', architectsSchema, {
        contractId: ADMIN_CONTRACTS.architectsList.id,
      })
      .pipe(map((r) => r.architects));
  }

  createArchitect(input: {
    userId: string;
    displayName: string;
    registrationNumber?: string;
  }): Observable<AdminArchitect> {
    return this.api.post('api/v1/admin/architects', input, architectSchema, {
      contractId: ADMIN_CONTRACTS.architectsCreate.id,
    });
  }

  /** VERIFIED needs a reference; the status is an admin assertion, not a professional certification. */
  setArchitectVerification(
    recipientId: string,
    status: string,
    reference: string | undefined,
    expectedRowVersion: number,
  ): Observable<AdminArchitect> {
    return this.api.post(
      `api/v1/admin/architects/${enc(recipientId)}/verification`,
      { status, ...(reference ? { reference } : {}), expectedRowVersion },
      architectSchema,
      { contractId: ADMIN_CONTRACTS.architectsVerification.id },
    );
  }

  setArchitectListing(
    recipientId: string,
    isListed: boolean,
    acceptingRequests: boolean,
    expectedRowVersion: number,
  ): Observable<AdminArchitect> {
    return this.api.put(
      `api/v1/admin/architects/${enc(recipientId)}/listing`,
      { isListed, acceptingRequests, expectedRowVersion },
      architectSchema,
      { contractId: ADMIN_CONTRACTS.architectsListing.id },
    );
  }

  plans(): Observable<readonly SubscriptionPlan[]> {
    return this.api
      .get('api/v1/subscriptions/plans', plansSchema, {
        contractId: ADMIN_CONTRACTS.entitlementPlans.id,
      })
      .pipe(map((r) => r.plans));
  }

  grantEntitlement(
    userId: string,
    input: {
      planCode: string;
      remainingReportCredits?: number;
      durationDays?: number;
      reason?: string;
    },
  ): Observable<AdminEntitlement> {
    return this.api.post(
      `api/v1/admin/users/${enc(userId)}/entitlements`,
      input,
      entitlementSchema,
      { contractId: ADMIN_CONTRACTS.entitlementGrant.id },
    );
  }

  tasks(query: ListQuery = { page: 1, pageSize: 50 }): Observable<Paged<AdminTask>> {
    return this.api.get('api/v1/admin/tasks', page(taskSchema), {
      contractId: ADMIN_CONTRACTS.tasksList.id,
      params: toParams(query),
    }) as Observable<Paged<AdminTask>>;
  }

  audit(query: ListQuery = { page: 1, pageSize: 50 }): Observable<Paged<AuditEvent>> {
    return this.api.get('api/v1/admin/audit', page(auditEventSchema), {
      contractId: ADMIN_CONTRACTS.auditList.id,
      params: toParams(query),
    }) as Observable<Paged<AuditEvent>>;
  }

  verifyAudit(): Observable<Integrity> {
    return this.api.get('api/v1/admin/audit/verify', integritySchema, {
      contractId: ADMIN_CONTRACTS.auditVerify.id,
    });
  }

  systemDependencies(): Observable<SystemDependencies> {
    return this.api.get('api/v1/admin/system/dependencies', systemDependenciesSchema, {
      contractId: ADMIN_CONTRACTS.systemDependencies.id,
    });
  }

  systemWorkers(): Observable<SystemWorkers> {
    return this.api.get('api/v1/admin/system/workers', systemWorkersSchema, {
      contractId: ADMIN_CONTRACTS.systemWorkers.id,
    });
  }

  aiProviders(): Observable<AiProviders> {
    return this.api.get('api/v1/admin/system/ai-providers', aiProvidersSchema, {
      contractId: ADMIN_CONTRACTS.aiProviders.id,
    });
  }

  monitor(
    kind: string,
    query: ListQuery = { page: 1, pageSize: 50 },
  ): Observable<Paged<MonitorRow>> {
    return this.api.get(`api/v1/admin/monitoring/${enc(kind)}`, page(monitorRowSchema), {
      contractId: ADMIN_CONTRACTS.monitoring.id,
      params: toParams(query),
    }) as Observable<Paged<MonitorRow>>;
  }
}
