import {
  AdminArchitect,
  AdminEntitlement,
  AdminAccount,
  AdminAccountDetail,
  AdminDashboard,
  AdminPolicy,
  AdminProposal,
  AdminStaff,
  AdminTask,
  AdminTaskDetail,
  CatalogueVersion,
  SubscriptionPlan,
} from './admin-api';
import { ExtractionJob, RegulationDocument, ReviewPackage, RuleCandidate } from './regulation-api';

/** Test fixtures for the admin pages. Fake data only. */
export const account = (over: Partial<AdminAccount> = {}): AdminAccount => ({
  userId: '00000000-0000-4000-8000-0000000000a1',
  email: 'ann@example.invalid',
  fullName: null,
  isActive: true,
  createdAtUtc: '2026-11-01T09:00:00Z',
  roles: [],
  projectCount: 2,
  ...over,
});

export const detail = (over: Partial<AdminAccountDetail> = {}): AdminAccountDetail => ({
  account: account(),
  staffModules: [],
  surveyCount: 1,
  reportCount: 0,
  architectRequestCount: 0,
  tokenVersion: 1,
  ...over,
});

export const staff = (over: Partial<AdminStaff> = {}): AdminStaff => ({
  userId: '00000000-0000-4000-8000-0000000000b1',
  email: 'sam@example.invalid',
  fullName: 'Sam Staff',
  isActive: true,
  modules: ['PROJECTS'],
  scopeVersion: 4,
  createdAtUtc: '2026-11-01T09:00:00Z',
  ...over,
});

export const dashboard: AdminDashboard = {
  customers: 12,
  staff: 3,
  admins: 1,
  projects: 30,
  surveysByStatus: { ACCEPTED: 20, PENDING: 2 },
  generationJobsByStatus: { SUCCEEDED: 9 },
  reportsByStatus: {},
  architectRequestsByStatus: {},
  pendingProposals: 4,
  openTasks: 5,
};

export const proposal = (over: Partial<AdminProposal> = {}): AdminProposal => ({
  proposalId: '00000000-0000-4000-8000-0000000000c1',
  module: 'SYSTEM_POLICIES',
  targetType: 'SYSTEM_POLICY',
  targetKey: 'support.contact',
  changeType: 'UPDATE',
  baseVersion: 1,
  payloadJson: '{"email":"help@example.invalid"}',
  status: 'PENDING',
  proposedBy: '00000000-0000-4000-8000-0000000000b1',
  proposedAtUtc: '2026-11-20T09:00:00Z',
  reviewedBy: null,
  reviewedAtUtc: null,
  reviewNote: null,
  rowVersion: 5,
  ...over,
});

export const adminTask = (over: Partial<AdminTask> = {}): AdminTask => ({
  taskId: '00000000-0000-4000-8000-0000000000d1',
  title: 'Review survey batch',
  description: 'Check scale bars.',
  module: 'PROJECTS',
  projectId: null,
  assignedTo: staff().userId,
  createdBy: '00000000-0000-4000-8000-000000000002',
  status: 'OPEN',
  version: 7,
  createdAtUtc: '2026-11-20T09:00:00Z',
  updatedAtUtc: '2026-11-21T09:00:00Z',
  ...over,
});

export const taskDetail = (over: Partial<AdminTask> = {}): AdminTaskDetail => ({
  task: adminTask(over),
  notes: [
    {
      noteId: '00000000-0000-4000-8000-0000000000e1',
      taskId: adminTask().taskId,
      authorId: staff().userId,
      kind: 'STATUS',
      body: 'Started the review.',
      createdAtUtc: '2026-11-21T09:00:00Z',
    },
  ],
});

export const policy = (over: Partial<AdminPolicy> = {}): AdminPolicy => ({
  key: 'support.contact',
  valueJson: '{"email":"support@example.invalid"}',
  version: 3,
  updatedBy: null,
  updatedAtUtc: '2026-11-20T09:00:00Z',
  ...over,
});

export const catalogueVersion = (over: Partial<CatalogueVersion> = {}): CatalogueVersion => ({
  version: 'cat-2026.2',
  status: 'DRAFT',
  provenance: 'DEMO_SEED',
  effectiveFromUtc: null,
  rowVersion: 4,
  createdBy: '00000000-0000-4000-8000-000000000002',
  createdAtUtc: '2026-11-20T09:00:00Z',
  publishedBy: null,
  publishedAtUtc: null,
  retiredAtUtc: null,
  ...over,
});

export const architect = (over: Partial<AdminArchitect> = {}): AdminArchitect => ({
  recipientId: '00000000-0000-4000-8000-0000000000f1',
  userId: '00000000-0000-4000-8000-000000000004',
  displayName: 'Demo Architect',
  registrationNumber: null,
  verificationStatus: 'UNVERIFIED',
  verificationReference: null,
  isListed: false,
  acceptingRequests: false,
  rowVersion: 6,
  ...over,
});

export const plans: SubscriptionPlan[] = [
  {
    code: 'FREE',
    name: 'Free Preview',
    currency: 'LKR',
    priceLkr: 0,
    reportCredits: 0,
    durationDays: null,
    description: 'Preview only.',
  },
  {
    code: 'PRO_MONTHLY',
    name: 'Pro Monthly Unlimited',
    currency: 'LKR',
    priceLkr: 7500,
    reportCredits: null,
    durationDays: 30,
    description: 'Unlimited downloads.',
  },
];

export const entitlement = (over: Partial<AdminEntitlement> = {}): AdminEntitlement => ({
  entitlementId: '00000000-0000-4000-8000-0000000000aa',
  userId: account().userId,
  planCode: 'PRO_MONTHLY',
  status: 'ACTIVE',
  remainingReportCredits: null,
  unlimited: true,
  validFromUtc: '2026-11-25T00:00:00Z',
  expiresAtUtc: '2026-12-25T00:00:00Z',
  paymentReference: null,
  enforcingReportDownloadGate: true,
  ...over,
});

export const regDocument = (over: Partial<RegulationDocument> = {}): RegulationDocument => ({
  documentId: 'doc-synthetic-1',
  documentName: 'Synthetic planning rules',
  documentSha256: null,
  jurisdiction: 'DEMO-MC',
  authority: 'Demo Council',
  synthetic: true,
  chunkCount: 12,
  ...over,
});

export const extractionJob = (over: Partial<ExtractionJob> = {}): ExtractionJob => ({
  id: '00000000-0000-4000-8000-0000000000b8',
  externalJobId: 'ext-1',
  documentId: 'doc-synthetic-1',
  documentName: 'Synthetic planning rules',
  synthetic: true,
  candidateCount: 2,
  quarantinedCount: 0,
  conflictCount: 1,
  duplicateCount: 0,
  requestedBy: '00000000-0000-4000-8000-000000000002',
  createdAtUtc: '2026-11-20T09:00:00Z',
  ...over,
});

export const ruleCandidate = (over: Partial<RuleCandidate> = {}): RuleCandidate => ({
  id: '00000000-0000-4000-8000-0000000000c7',
  jobId: extractionJob().id,
  ruleKey: 'rule.front-setback',
  category: 'SETBACK',
  ruleType: 'FRONT_SETBACK',
  description: 'The front setback is at least 3 metres.',
  comparator: 'GTE',
  normalizedValue: 3,
  normalizedUnit: 'm',
  originalValue: 3,
  originalUnit: 'm',
  jurisdictionId: 'DEMO-MC',
  jurisdictionStatus: 'DOCUMENT_SUPPORTED',
  zone: null,
  conditionsJson: '[]',
  exceptionsJson: '[]',
  conflictIdsJson: '[]',
  sourceDocumentId: 'doc-synthetic-1',
  sourceDocumentName: 'Synthetic planning rules',
  sourcePdfPage: 4,
  sourceClause: '4.2',
  sourceStartChar: 10,
  sourceEndChar: 90,
  sourceExcerpt: 'The front setback shall be not less than 3.0 m.',
  extractionMethod: 'RULE_PATTERN',
  reviewStatus: 'PENDING_REVIEW',
  legalStatusVerified: false,
  active: false,
  version: 1,
  rowVersion: 9,
  reviewedBy: null,
  reviewedAtUtc: null,
  reviewReference: null,
  reviewNote: null,
  updatedAtUtc: '2026-11-20T09:00:00Z',
  ...over,
});

export const reviewPackage = (candidates: RuleCandidate[] = [ruleCandidate()]): ReviewPackage => ({
  contractVersion: '1',
  job: extractionJob(),
  legalStatusVerified: false,
  notice: 'Extracted candidate export requires qualified legal verification before publication.',
  summary: {
    total: candidates.length,
    pending: candidates.length,
    needsCorrection: 0,
    expertVerified: 0,
    rejected: 0,
    unresolvedJurisdiction: 0,
    withConflicts: 0,
  },
  candidates,
});
