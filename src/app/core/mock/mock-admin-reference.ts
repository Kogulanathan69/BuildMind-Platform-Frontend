import { addProposal } from './mock-admin-ops';
import { requireAdmin } from './mock-admin';
import { MockHandler, ok, problem, registerMockHandlers, registerMockReset } from './mock-backend';
import { MOCK_USERS } from './mock-auth';

/** Demo admin reference data: requirement catalogue, architect directory, regulation review and entitlements. */

const NOW = '2026-11-25T08:00:00Z';
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const ADMIN_ID = '00000000-0000-4000-8000-000000000002';

// ---- catalogue
interface Catalogue {
  version: string;
  status: string;
  provenance: string;
  effectiveFromUtc: string | null;
  rowVersion: number;
  createdBy: string;
  createdAtUtc: string;
  publishedBy: string | null;
  publishedAtUtc: string | null;
  retiredAtUtc: string | null;
}

const seedCatalogues = (): { view: Catalogue; document: Record<string, unknown> }[] => [
  {
    view: {
      version: 'cat-2026.1',
      status: 'PUBLISHED',
      provenance: 'DEMO_SEED',
      effectiveFromUtc: NOW,
      rowVersion: 3,
      createdBy: ADMIN_ID,
      createdAtUtc: NOW,
      publishedBy: ADMIN_ID,
      publishedAtUtc: NOW,
      retiredAtUtc: null,
    },
    document: { version: 'cat-2026.1', rooms: [{ id: 'living', name: 'Living room' }] },
  },
  {
    view: {
      version: 'cat-2026.2',
      status: 'DRAFT',
      provenance: 'DEMO_SEED',
      effectiveFromUtc: null,
      rowVersion: 1,
      createdBy: ADMIN_ID,
      createdAtUtc: NOW,
      publishedBy: null,
      publishedAtUtc: null,
      retiredAtUtc: null,
    },
    document: {
      version: 'cat-2026.2',
      rooms: [
        { id: 'living', name: 'Living room' },
        { id: 'kitchen', name: 'Kitchen' },
      ],
    },
  },
];

const catalogues: { view: Catalogue; document: Record<string, unknown> }[] = seedCatalogues();

// ---- architects
interface Architect {
  recipientId: string;
  userId: string;
  displayName: string;
  registrationNumber: string | null;
  verificationStatus: string;
  verificationReference: string | null;
  isListed: boolean;
  acceptingRequests: boolean;
  rowVersion: number;
}

const seedArchitects = (): Architect[] => [
  {
    recipientId: '60000000-0000-4000-8000-000000000001',
    userId: '00000000-0000-4000-8000-000000000004',
    displayName: 'Demo Architect',
    registrationNumber: null,
    verificationStatus: 'UNVERIFIED',
    verificationReference: null,
    isListed: false,
    acceptingRequests: false,
    rowVersion: 1,
  },
];

const architects: Architect[] = seedArchitects();

// ---- regulations
export interface Candidate {
  id: string;
  jobId: string;
  ruleKey: string;
  category: string;
  ruleType: string;
  description: string;
  comparator: string;
  normalizedValue: number;
  normalizedUnit: string;
  originalValue: number;
  originalUnit: string;
  jurisdictionId: string | null;
  jurisdictionStatus: string;
  zone: string | null;
  conditionsJson: string;
  exceptionsJson: string;
  conflictIdsJson: string;
  sourceDocumentId: string;
  sourceDocumentName: string;
  sourcePdfPage: number | null;
  sourceClause: string | null;
  sourceStartChar: number | null;
  sourceEndChar: number | null;
  sourceExcerpt: string;
  extractionMethod: string;
  reviewStatus: string;
  legalStatusVerified: boolean;
  active: boolean;
  version: number;
  rowVersion: number;
  reviewedBy: string | null;
  reviewedAtUtc: string | null;
  reviewReference: string | null;
  reviewNote: string | null;
  updatedAtUtc: string;
}

interface Job {
  id: string;
  externalJobId: string;
  documentId: string;
  documentName: string;
  synthetic: boolean;
  candidateCount: number;
  quarantinedCount: number;
  conflictCount: number;
  duplicateCount: number;
  requestedBy: string;
  createdAtUtc: string;
}

const DOC = {
  documentId: 'doc-synthetic-1',
  documentName: 'Synthetic planning rules (test document)',
  documentSha256: 'd4c3b2a1' + '0'.repeat(56),
  jurisdiction: 'DEMO-MC',
  authority: 'Demo Council',
  synthetic: true,
  chunkCount: 12,
};

let seq = 0;
const nextId = (prefix: string): string =>
  `${prefix}0000000-0000-4000-8000-${String(100 + ++seq).padStart(12, '0')}`;

const candidate = (n: number, jobId: string, over: Partial<Candidate>): Candidate => ({
  id: `70000000-0000-4000-8000-00000000000${n}`,
  jobId,
  ruleKey: `rule.${n}`,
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
  sourceDocumentId: DOC.documentId,
  sourceDocumentName: DOC.documentName,
  sourcePdfPage: 4,
  sourceClause: '4.2',
  sourceStartChar: 100,
  sourceEndChar: 180,
  sourceExcerpt: 'The front setback shall be not less than 3.0 m from the street boundary.',
  extractionMethod: 'RULE_PATTERN',
  reviewStatus: 'PENDING_REVIEW',
  legalStatusVerified: false,
  active: false,
  version: 1,
  rowVersion: 1,
  reviewedBy: null,
  reviewedAtUtc: null,
  reviewReference: null,
  reviewNote: null,
  updatedAtUtc: NOW,
  ...over,
});

const JOB1 = '80000000-0000-4000-8000-000000000001';
const seedJobs = (): Job[] => [
  {
    id: JOB1,
    externalJobId: 'ext-demo-1',
    documentId: DOC.documentId,
    documentName: DOC.documentName,
    synthetic: true,
    candidateCount: 3,
    quarantinedCount: 0,
    conflictCount: 1,
    duplicateCount: 0,
    requestedBy: ADMIN_ID,
    createdAtUtc: NOW,
  },
];

const jobs: Job[] = seedJobs();
const seedCandidates = (): Candidate[] => [
  candidate(1, JOB1, {}),
  candidate(2, JOB1, {
    ruleType: 'MAX_BUILDING_HEIGHT',
    description: 'Buildings may not exceed 9 metres.',
    comparator: 'LTE',
    normalizedValue: 9,
    jurisdictionId: null,
    jurisdictionStatus: 'UNRESOLVED',
    sourcePdfPage: 7,
    sourceExcerpt: 'No building shall exceed a height of 9.0 m.',
  }),
  candidate(3, JOB1, {
    ruleType: 'REAR_SETBACK',
    description: 'The rear setback is at least 2 metres.',
    normalizedValue: 2,
    conflictIdsJson: '["70000000-0000-4000-8000-000000000001"]',
    sourcePdfPage: 5,
    sourceExcerpt: 'A rear setback of 2.0 m is required.',
  }),
];

export const candidates: Candidate[] = seedCandidates();

const summaryOf = (jobId: string) => {
  const list = candidates.filter((c) => c.jobId === jobId);
  const count = (s: string) => list.filter((c) => c.reviewStatus === s).length;
  return {
    total: list.length,
    pending: count('PENDING_REVIEW'),
    needsCorrection: count('NEEDS_CORRECTION'),
    expertVerified: count('EXPERT_VERIFIED'),
    rejected: count('REJECTED'),
    unresolvedJurisdiction: list.filter((c) => c.jurisdictionStatus !== 'DOCUMENT_SUPPORTED')
      .length,
    withConflicts: list.filter((c) => c.conflictIdsJson !== '[]').length,
  };
};

function newJob(documentId: string): { job: Job; candidates: Candidate[] } {
  const id = nextId('8');
  const job: Job = {
    id,
    externalJobId: `ext-demo-${jobs.length + 1}`,
    documentId,
    documentName: DOC.documentName,
    synthetic: true,
    candidateCount: 2,
    quarantinedCount: 0,
    conflictCount: 0,
    duplicateCount: 0,
    requestedBy: ADMIN_ID,
    createdAtUtc: new Date().toISOString(),
  };
  const created = [
    candidate(0, id, { id: nextId('7'), ruleKey: `rule.new.${seq}a` }),
    candidate(0, id, {
      id: nextId('7'),
      ruleKey: `rule.new.${seq}b`,
      ruleType: 'SIDE_SETBACK',
      description: 'The side setback is at least 1.5 metres.',
      normalizedValue: 1.5,
      originalValue: 1.5,
    }),
  ];
  jobs.unshift(job);
  candidates.push(...created);
  return { job, candidates: created };
}

// ---- entitlements
const PLANS = [
  {
    code: 'FREE',
    name: 'Free Preview',
    currency: 'LKR',
    priceLkr: 0,
    reportCredits: 0,
    durationDays: null,
    description: 'Preview only, no PDF export credits.',
  },
  {
    code: 'SINGLE_REPORT',
    name: 'Single Preliminary Report Pack',
    currency: 'LKR',
    priceLkr: 2500,
    reportCredits: 1,
    durationDays: 365,
    description: '1 preliminary planning PDF download credit valid for 365 days.',
  },
  {
    code: 'PRO_MONTHLY',
    name: 'Pro Monthly Unlimited',
    currency: 'LKR',
    priceLkr: 7500,
    reportCredits: null,
    durationDays: 30,
    description: 'Unlimited preliminary PDF downloads for 30 days.',
  },
];

export const adminReferenceHandler: MockHandler = ({ path, method, body, query, token }) => {
  if (method === 'GET' && path === 'subscriptions/plans') return ok({ plans: PLANS });
  if (!path.startsWith('admin/')) return null;
  const caller = requireAdmin(token);
  if ('status' in caller) return caller;
  const b = (body ?? {}) as Record<string, unknown>;
  const rest = path.slice('admin/'.length).split('/');

  // ---- catalogue
  if (rest[0] === 'catalogues') {
    if (method === 'GET' && rest.length === 1)
      return ok({ versions: catalogues.map((c) => c.view) });
    if (method === 'GET' && rest.length === 2) {
      const found = catalogues.find((c) => c.view.version === rest[1]);
      return found
        ? ok({ version: found.view, document: found.document })
        : problem(404, 'NOT_FOUND');
    }
    if (method === 'POST' && rest.length === 1) {
      const version = text(b['version']).trim();
      const provenance = text(b['provenance']).trim();
      const doc = b['document'] as Record<string, unknown> | undefined;
      if (!version || /\s/.test(version)) return problem(422, 'CATALOGUE_VERSION_INVALID');
      if (
        !doc ||
        typeof doc !== 'object' ||
        !Array.isArray(doc['rooms']) ||
        doc['rooms'].length === 0
      )
        return problem(422, 'CATALOGUE_INVALID');
      if (doc['version'] !== version) return problem(422, 'CATALOGUE_VERSION_MISMATCH');
      if (!provenance || provenance.length > 64) return problem(422, 'PROVENANCE_REQUIRED');
      if (catalogues.some((c) => c.view.version === version))
        return problem(409, 'CATALOGUE_VERSION_EXISTS');
      const view: Catalogue = {
        version,
        status: 'DRAFT',
        provenance,
        effectiveFromUtc: null,
        rowVersion: 1,
        createdBy: caller.id,
        createdAtUtc: new Date().toISOString(),
        publishedBy: null,
        publishedAtUtc: null,
        retiredAtUtc: null,
      };
      catalogues.push({ view, document: doc });
      return ok(view, 201);
    }
    if (method === 'POST' && (rest[2] === 'publish' || rest[2] === 'retire')) {
      const found = catalogues.find((c) => c.view.version === rest[1]);
      if (!found) return problem(404, 'NOT_FOUND');
      if (typeof b['expectedRowVersion'] !== 'number') return problem(422, 'VALIDATION_FAILED');
      if (found.view.rowVersion !== b['expectedRowVersion'])
        return problem(409, 'STALE_CATALOGUE_VERSION');
      const now = new Date().toISOString();
      if (rest[2] === 'publish' && found.view.status === 'DRAFT') {
        found.view.status = 'PUBLISHED';
        found.view.publishedBy = caller.id;
        found.view.publishedAtUtc = now;
        found.view.effectiveFromUtc = text(b['effectiveFromUtc']) || now;
      } else if (rest[2] === 'retire' && found.view.status === 'PUBLISHED') {
        found.view.status = 'RETIRED';
        found.view.retiredAtUtc = now;
      } else return problem(409, 'CATALOGUE_TRANSITION_NOT_ALLOWED');
      found.view.rowVersion += 1;
      return ok(found.view);
    }
  }

  // ---- architects
  if (rest[0] === 'architects') {
    if (method === 'GET' && rest.length === 1) return ok({ architects });
    if (method === 'POST' && rest.length === 1) {
      const user = MOCK_USERS.find((u) => u.id === text(b['userId']));
      const displayName = text(b['displayName']).trim();
      const registration = text(b['registrationNumber']).trim();
      if (!displayName || displayName.length > 100 || registration.length > 64)
        return problem(422, 'PROFILE_INVALID');
      if (!user || !user.roles.includes('ARCHITECT')) return problem(422, 'USER_NOT_ARCHITECT');
      if (architects.some((a) => a.userId === user.id)) return problem(409, 'PROFILE_EXISTS');
      const created: Architect = {
        recipientId: nextId('6'),
        userId: user.id,
        displayName,
        registrationNumber: registration || null,
        verificationStatus: 'UNVERIFIED',
        verificationReference: null,
        isListed: false,
        acceptingRequests: false,
        rowVersion: 1,
      };
      architects.push(created);
      return ok(created, 201);
    }
    const found = architects.find((a) => a.recipientId === rest[1]);
    if (rest[1] && method !== 'GET') {
      if (!found) return problem(404, 'NOT_FOUND');
      if (typeof b['expectedRowVersion'] !== 'number') return problem(422, 'VALIDATION_FAILED');
      if (found.rowVersion !== b['expectedRowVersion'])
        return problem(409, 'STALE_PROFILE_VERSION');
      if (method === 'POST' && rest[2] === 'verification') {
        const status = text(b['status']);
        const reference = text(b['reference']).trim();
        if (!['UNVERIFIED', 'VERIFIED', 'REJECTED'].includes(status))
          return problem(422, 'VERIFICATION_STATUS_INVALID');
        if (status === 'VERIFIED' && (!reference || reference.length > 200))
          return problem(422, 'VERIFICATION_REFERENCE_REQUIRED');
        found.verificationStatus = status;
        found.verificationReference = reference || null;
        if (status !== 'VERIFIED') found.isListed = false;
        found.rowVersion += 1;
        return ok(found);
      }
      if (method === 'PUT' && rest[2] === 'listing') {
        if (typeof b['isListed'] !== 'boolean' || typeof b['acceptingRequests'] !== 'boolean')
          return problem(422, 'VALIDATION_FAILED');
        if (b['isListed'] && found.verificationStatus !== 'VERIFIED')
          return problem(422, 'ARCHITECT_NOT_VERIFIED');
        found.isListed = b['isListed'];
        found.acceptingRequests = b['acceptingRequests'];
        found.rowVersion += 1;
        return ok(found);
      }
    }
  }

  // ---- regulations
  if (rest[0] === 'regulations') {
    if (method === 'GET' && rest[1] === 'documents')
      return ok({ synthetic: true, documents: [DOC] });
    if (rest[1] === 'extractions') {
      if (method === 'GET' && rest.length === 2) return ok({ jobs });
      if (method === 'POST' && rest.length === 2) {
        if (text(b['documentId']) !== DOC.documentId)
          return problem(422, 'REGULATION_SOURCE_UNVERIFIED');
        return ok(newJob(DOC.documentId), 201);
      }
      const job = jobs.find((j) => j.id === rest[2]);
      if (!job) return problem(404, 'NOT_FOUND');
      if (method === 'GET' && rest.length === 3) return ok(job);
      if (method === 'POST' && rest[3] === 'retry') return ok(newJob(job.documentId), 201);
      if (method === 'GET' && rest[3] === 'review-package') {
        return ok({
          contractVersion: '1',
          job,
          legalStatusVerified: false,
          notice:
            'Extracted candidate export requires qualified legal verification before publication.',
          summary: summaryOf(job.id),
          candidates: candidates.filter((c) => c.jobId === job.id),
        });
      }
    }
    if (rest[1] === 'rule-candidates') {
      if (method === 'GET' && rest.length === 2) {
        const status = query.get('status');
        const page = Math.max(1, Number(query.get('page')) || 1);
        const size = Math.min(100, Math.max(1, Number(query.get('pageSize')) || 50));
        const list = candidates.filter((c) => !status || c.reviewStatus === status);
        return ok({ candidates: list.slice((page - 1) * size, page * size) });
      }
      const found = candidates.find((c) => c.id === rest[2]);
      if (!found) return problem(404, 'NOT_FOUND');
      if (method === 'GET' && rest.length === 3) return ok(found);
      if (method === 'POST' && rest[3] === 'verify') {
        const reference = text(b['reviewReference']).trim();
        if (!reference) return problem(422, 'REVIEW_REFERENCE_REQUIRED');
        if (found.rowVersion !== b['expectedRowVersion'])
          return problem(409, 'ROW_VERSION_CONFLICT');
        if (found.reviewStatus === 'REJECTED' || found.reviewStatus === 'PUBLISHED')
          return problem(409, 'INVALID_CANDIDATE_STATE');
        if (!found.jurisdictionId || found.jurisdictionStatus !== 'DOCUMENT_SUPPORTED')
          return problem(422, 'REGULATION_JURISDICTION_UNRESOLVED');
        if (found.conflictIdsJson !== '[]') return problem(409, 'REGULATION_CONFLICT_UNRESOLVED');
        found.reviewStatus = 'EXPERT_VERIFIED';
        found.reviewReference = reference;
        found.reviewNote = text(b['note']) || null;
        found.reviewedBy = caller.id;
        found.reviewedAtUtc = new Date().toISOString();
        found.rowVersion += 1;
        return ok(found);
      }
      if (method === 'POST' && rest[3] === 'reject') {
        const reason = text(b['reason']).trim();
        if (!reason) return problem(422, 'REASON_REQUIRED');
        if (found.rowVersion !== b['expectedRowVersion'])
          return problem(409, 'ROW_VERSION_CONFLICT');
        found.reviewStatus = 'REJECTED';
        found.reviewNote = reason;
        found.reviewedBy = caller.id;
        found.reviewedAtUtc = new Date().toISOString();
        found.rowVersion += 1;
        return ok(found);
      }
      if (method === 'POST' && rest[3] === 'publish-proposal') {
        if (found.reviewStatus !== 'EXPERT_VERIFIED')
          return problem(422, 'REGULATION_REVIEW_REQUIRED');
        const key = text(b['constraintKey']).trim();
        const version = text(b['ruleSetVersion']).trim();
        if (!key || !version) return problem(422, 'VALIDATION_FAILED');
        const proposalId = addProposal({
          module: 'REGULATORY_CONSTRAINTS',
          targetType: 'REGULATORY_CONSTRAINTS',
          targetKey: key,
          changeType: 'CREATE',
          payloadJson: JSON.stringify({ ruleSetVersion: version, ruleKey: found.ruleKey }),
          proposedBy: caller.id,
        });
        return ok({ proposalId }, 201);
      }
    }
  }

  // ---- entitlements
  if (method === 'POST' && rest[0] === 'users' && rest[2] === 'entitlements') {
    const user = MOCK_USERS.find((u) => u.id === rest[1]);
    if (!user) return problem(404, 'USER_NOT_FOUND');
    const plan = PLANS.find((p) => p.code === text(b['planCode']).trim().toUpperCase());
    const credits = b['remainingReportCredits'];
    const days = b['durationDays'];
    if (
      !plan ||
      (credits !== undefined && (typeof credits !== 'number' || credits < 0)) ||
      (days !== undefined && (typeof days !== 'number' || days < 1 || days > 3650))
    )
      return problem(400, 'ENTITLEMENT_REQUEST_INVALID');
    const duration = (days as number | undefined) ?? plan.durationDays;
    return ok({
      entitlementId: nextId('9'),
      userId: user.id,
      planCode: plan.code,
      status: 'ACTIVE',
      remainingReportCredits: (credits as number | undefined) ?? plan.reportCredits,
      unlimited: plan.reportCredits === null && credits === undefined,
      validFromUtc: new Date().toISOString(),
      expiresAtUtc: duration ? new Date(Date.now() + duration * 86_400_000).toISOString() : null,
      paymentReference: null,
      enforcingReportDownloadGate: true,
    });
  }
  return null;
};

registerMockHandlers(adminReferenceHandler);

registerMockReset(() => {
  catalogues.splice(0, catalogues.length, ...seedCatalogues());
  architects.splice(0, architects.length, ...seedArchitects());
  jobs.splice(0, jobs.length, ...seedJobs());
  candidates.splice(0, candidates.length, ...seedCandidates());
  seq = 0;
});
