import { declareContract } from '../../core/api/contract-status';

const EVIDENCE =
  'BuildMind-Platform develop cd99aef: AdministrationEndpointModule.cs, AdministrationContracts.cs, ADMIN-FRONTEND-INTEGRATION.md';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH';
const verified = (id: string, method: Method, path: string) =>
  declareContract({ id, owner: 'F', status: 'VERIFIED', method, path, evidence: EVIDENCE });

/** Admin portal operations. Every route needs an active ADMIN role, read fresh per request. */
export const ADMIN_CONTRACTS = {
  modules: verified('admin.modules', 'GET', '/api/v1/admin/modules'),
  dashboard: verified('admin.dashboard', 'GET', '/api/v1/admin/dashboard'),
  customersList: verified('admin.customers.list', 'GET', '/api/v1/admin/customers'),
  accountsList: verified('admin.accounts.list', 'GET', '/api/v1/admin/accounts'),
  accountDetail: verified('admin.accounts.detail', 'GET', '/api/v1/admin/accounts/{userId}'),
  accountSuspend: verified(
    'admin.accounts.suspend',
    'POST',
    '/api/v1/admin/accounts/{userId}/suspend',
  ),
  accountActivate: verified(
    'admin.accounts.activate',
    'POST',
    '/api/v1/admin/accounts/{userId}/activate',
  ),
  accountRole: verified('admin.accounts.roles', 'POST', '/api/v1/admin/accounts/{userId}/roles'),
  accountInvitation: verified(
    'admin.accounts.invitation',
    'POST',
    '/api/v1/admin/accounts/{userId}/invitation',
  ),
  staffList: verified('admin.staff.list', 'GET', '/api/v1/admin/staff'),
  staffCreate: verified('admin.staff.create', 'POST', '/api/v1/admin/staff'),
  staffModules: verified('admin.staff.modules', 'PUT', '/api/v1/admin/staff/{userId}/modules'),
  staffTemporaryPassword: verified(
    'admin.staff.temporaryPassword',
    'POST',
    '/api/v1/admin/staff/{userId}/temporary-password',
  ),
  proposalsList: verified('admin.proposals.list', 'GET', '/api/v1/admin/proposals'),
  proposalApprove: verified(
    'admin.proposals.approve',
    'POST',
    '/api/v1/admin/proposals/{proposalId}/approve',
  ),
  proposalReject: verified(
    'admin.proposals.reject',
    'POST',
    '/api/v1/admin/proposals/{proposalId}/reject',
  ),
  tasksList: verified('admin.tasks.list', 'GET', '/api/v1/admin/tasks'),
  tasksCreate: verified('admin.tasks.create', 'POST', '/api/v1/admin/tasks'),
  tasksDetail: verified('admin.tasks.detail', 'GET', '/api/v1/admin/tasks/{taskId}'),
  tasksStatus: verified('admin.tasks.status', 'POST', '/api/v1/admin/tasks/{taskId}/status'),
  policiesList: verified('admin.policies.list', 'GET', '/api/v1/admin/policies'),
  policiesSet: verified('admin.policies.set', 'PUT', '/api/v1/admin/policies/{key}'),
  cataloguesList: verified('admin.catalogues.list', 'GET', '/api/v1/admin/catalogues'),
  cataloguesDetail: verified(
    'admin.catalogues.detail',
    'GET',
    '/api/v1/admin/catalogues/{version}',
  ),
  cataloguesCreate: verified('admin.catalogues.create', 'POST', '/api/v1/admin/catalogues'),
  cataloguesPublish: verified(
    'admin.catalogues.publish',
    'POST',
    '/api/v1/admin/catalogues/{version}/publish',
  ),
  cataloguesRetire: verified(
    'admin.catalogues.retire',
    'POST',
    '/api/v1/admin/catalogues/{version}/retire',
  ),
  architectsList: verified('admin.architects.list', 'GET', '/api/v1/admin/architects'),
  architectsCreate: verified('admin.architects.create', 'POST', '/api/v1/admin/architects'),
  architectsVerification: verified(
    'admin.architects.verification',
    'POST',
    '/api/v1/admin/architects/{recipientId}/verification',
  ),
  architectsListing: verified(
    'admin.architects.listing',
    'PUT',
    '/api/v1/admin/architects/{recipientId}/listing',
  ),
  entitlementPlans: verified('admin.entitlements.plans', 'GET', '/api/v1/subscriptions/plans'),
  entitlementGrant: verified(
    'admin.entitlements.grant',
    'POST',
    '/api/v1/admin/users/{userId}/entitlements',
  ),
  auditList: verified('admin.audit.list', 'GET', '/api/v1/admin/audit'),
  auditVerify: verified('admin.audit.verify', 'GET', '/api/v1/admin/audit/verify'),
  systemDependencies: verified(
    'admin.system.dependencies',
    'GET',
    '/api/v1/admin/system/dependencies',
  ),
  systemWorkers: verified('admin.system.workers', 'GET', '/api/v1/admin/system/workers'),
  aiProviders: verified('admin.system.aiProviders', 'GET', '/api/v1/admin/system/ai-providers'),
  monitoring: verified('admin.monitoring', 'GET', '/api/v1/admin/monitoring/{kind}'),
} as const;

/** Monitoring kinds that exist on the backend. Anything else is not a real operation. */
export const MONITORING_KINDS = [
  { kind: 'projects', label: 'Projects' },
  { kind: 'surveys', label: 'Survey uploads' },
  { kind: 'generation-jobs', label: 'Generation jobs' },
  { kind: 'reports', label: 'Reports' },
  { kind: 'architect-requests', label: 'Architect requests' },
] as const;

/** Regulation extraction review (M7). Synthetic data only until STEP 8B is approved. */
export const REGULATION_CONTRACTS = {
  documents: verified('admin.regulations.documents', 'GET', '/api/v1/admin/regulations/documents'),
  extractionsList: verified(
    'admin.regulations.extractions.list',
    'GET',
    '/api/v1/admin/regulations/extractions',
  ),
  extractionStart: verified(
    'admin.regulations.extractions.start',
    'POST',
    '/api/v1/admin/regulations/extractions',
  ),
  extractionDetail: verified(
    'admin.regulations.extractions.detail',
    'GET',
    '/api/v1/admin/regulations/extractions/{jobId}',
  ),
  extractionRetry: verified(
    'admin.regulations.extractions.retry',
    'POST',
    '/api/v1/admin/regulations/extractions/{jobId}/retry',
  ),
  reviewPackage: verified(
    'admin.regulations.extractions.reviewPackage',
    'GET',
    '/api/v1/admin/regulations/extractions/{jobId}/review-package',
  ),
  candidatesList: verified(
    'admin.regulations.candidates.list',
    'GET',
    '/api/v1/admin/regulations/rule-candidates',
  ),
  candidateDetail: verified(
    'admin.regulations.candidates.detail',
    'GET',
    '/api/v1/admin/regulations/rule-candidates/{candidateId}',
  ),
  candidateVerify: verified(
    'admin.regulations.candidates.verify',
    'POST',
    '/api/v1/admin/regulations/rule-candidates/{candidateId}/verify',
  ),
  candidateReject: verified(
    'admin.regulations.candidates.reject',
    'POST',
    '/api/v1/admin/regulations/rule-candidates/{candidateId}/reject',
  ),
  candidatePublish: verified(
    'admin.regulations.candidates.publishProposal',
    'POST',
    '/api/v1/admin/regulations/rule-candidates/{candidateId}/publish-proposal',
  ),
} as const;

/**
 * V3 rule versions (bm-rule/3.0). Verified against live isolated V3 backend (bm-v3-int, :5382)
 * Swagger and Phase B/D integration evidence. Synthetic rules only (STEP 8B / G06 on hold).
 */
const V3_ADMIN_EVIDENCE =
  'Verified live on bm-v3-int (http://127.0.0.1:5382/swagger/v1/swagger.json) and Phase B/D 2026-12-03';
export const RULE_V3_CONTRACTS = {
  list: declareContract({
    id: 'admin.v3.rules.list',
    owner: 'C',
    status: 'VERIFIED',
    method: 'GET',
    path: '/api/v1/admin/v3/rules',
    evidence: V3_ADMIN_EVIDENCE,
  }),
  register: declareContract({
    id: 'admin.v3.rules.register',
    owner: 'C',
    status: 'VERIFIED',
    method: 'POST',
    path: '/api/v1/admin/v3/rules',
    evidence: V3_ADMIN_EVIDENCE,
  }),
  publish: declareContract({
    id: 'admin.v3.rules.publish',
    owner: 'C',
    status: 'VERIFIED',
    method: 'POST',
    path: '/api/v1/admin/v3/rules/{id}/publish',
    evidence: V3_ADMIN_EVIDENCE,
  }),
  unpublish: declareContract({
    id: 'admin.v3.rules.unpublish',
    owner: 'C',
    status: 'VERIFIED',
    method: 'POST',
    path: '/api/v1/admin/v3/rules/{id}/unpublish',
    evidence: V3_ADMIN_EVIDENCE,
  }),
} as const;
