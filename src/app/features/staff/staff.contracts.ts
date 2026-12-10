import { declareContract } from '../../core/api/contract-status';

const EVIDENCE =
  'BuildMind-Platform develop cd99aef: AdministrationEndpointModule.cs (staff group), RegulationExtractionEndpointModule.cs';

type Method = 'GET' | 'POST';
const verified = (id: string, method: Method, path: string) =>
  declareContract({ id, owner: 'F', status: 'VERIFIED', method, path, evidence: EVIDENCE });

/**
 * Staff portal operations. Staff see only what their assigned modules allow, and every staff write
 * is a proposal that an admin approves. The server enforces both; the UI only mirrors them.
 */
export const STAFF_CONTRACTS = {
  dashboard: verified('staff.dashboard', 'GET', '/api/v1/staff/dashboard'),
  tasksList: verified('staff.tasks.list', 'GET', '/api/v1/staff/tasks'),
  taskDetail: verified('staff.tasks.detail', 'GET', '/api/v1/staff/tasks/{taskId}'),
  taskStatus: verified('staff.tasks.status', 'POST', '/api/v1/staff/tasks/{taskId}/status'),
  taskNote: verified('staff.tasks.note', 'POST', '/api/v1/staff/tasks/{taskId}/notes'),
  taskProjectReview: verified(
    'staff.tasks.projectReview',
    'POST',
    '/api/v1/staff/tasks/{taskId}/project-review',
  ),
  proposalsList: verified('staff.proposals.list', 'GET', '/api/v1/staff/proposals'),
  proposalSubmit: verified('staff.proposals.submit', 'POST', '/api/v1/staff/proposals'),
  proposalWithdraw: verified(
    'staff.proposals.withdraw',
    'POST',
    '/api/v1/staff/proposals/{proposalId}/withdraw',
  ),
  monitoring: verified('staff.monitoring', 'GET', '/api/v1/staff/monitoring/{kind}'),
  policies: verified('staff.policies', 'GET', '/api/v1/staff/policies'),
  constraints: verified(
    'staff.regulatoryConstraints',
    'GET',
    '/api/v1/staff/regulatory-constraints',
  ),
  candidatesList: verified(
    'staff.regulations.candidates.list',
    'GET',
    '/api/v1/staff/regulations/rule-candidates',
  ),
} as const;

/**
 * What a staff member can propose. Each entry is a backend proposal applier (`targetType`) and the
 * module that owns it. Only CREATE exists for catalogue drafts; UPDATE and DELETE need the version the
 * proposal is based on.
 */
export interface ProposalTarget {
  readonly module: string;
  readonly targetType: string;
  readonly label: string;
  readonly changes: readonly ('CREATE' | 'UPDATE' | 'DELETE')[];
  readonly keyHint: string;
}

export const PROPOSAL_TARGETS: readonly ProposalTarget[] = [
  {
    module: 'SYSTEM_POLICIES',
    targetType: 'SYSTEM_POLICY',
    label: 'System policy',
    changes: ['CREATE', 'UPDATE', 'DELETE'],
    keyHint: '3 to 64 lowercase letters, digits, dots, dashes or underscores.',
  },
  {
    module: 'REQUIREMENT_CATALOGUE',
    targetType: 'REQUIREMENT_CATALOGUE_DRAFT',
    label: 'Requirement catalogue draft',
    changes: ['CREATE'],
    keyHint: 'The catalogue version name.',
  },
  {
    module: 'REGULATORY_CONSTRAINTS',
    targetType: 'REGULATORY_CONSTRAINTS',
    label: 'Regulatory constraint set',
    changes: ['CREATE', 'UPDATE', 'DELETE'],
    keyHint: '3 to 128 lowercase letters, digits, dots, dashes or underscores.',
  },
];

/** Monitoring kinds a module unlocks (develop `MonitoringModules`). */
export const MONITORING_MODULE: Readonly<Record<string, string>> = {
  projects: 'PROJECTS',
  'generation-jobs': 'PROJECTS',
  surveys: 'SURVEYS',
  reports: 'REPORTS',
  'architect-requests': 'ARCHITECT_REQUESTS',
};
