import { SAMPLE } from '../../shared/plan/plan-sample';
import { currentMockRevisions } from './mock-customer-planning';
import { surveyIntelligenceReply } from './mock-survey';
import {
  MockHandler,
  MockReply,
  ok,
  problem,
  registerMockHandlers,
  registerMockReset,
} from './mock-backend';

/**
 * Demo project lifecycle, survey upload, plans and checkout, and the feasibility estimate, for the mock
 * build only. The replies follow the develop contracts; amounts and areas are demo values.
 */

const USER_ID = '00000000-0000-4000-8000-000000000001';
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SURVEY_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/tiff',
  'image/webp',
]);

interface Project {
  id: string;
  name: string;
  projectType: string | null;
  locationReference: string | null;
  status: string;
  revision: number;
  createdAtUtc: string;
  updatedAtUtc: string | null;
}

const seedProject = (): Project => ({
  id: SAMPLE.projectId,
  name: 'Demo home, Kandy',
  projectType: 'Residential',
  locationReference: 'Kandy',
  status: 'Active',
  revision: 3,
  createdAtUtc: '2026-11-20T08:00:00Z',
  updatedAtUtc: null,
});

const PLANS = [
  {
    code: 'FREE',
    name: 'Free',
    currency: 'LKR',
    priceLkr: 0,
    reportCredits: 0,
    durationDays: null,
    description: 'Plan and generate layouts. Reports need credits.',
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

interface Entitlement {
  entitlementId: string | null;
  userId: string;
  planCode: string;
  status: string;
  remainingReportCredits: number | null;
  unlimited: boolean;
  validFromUtc: string | null;
  expiresAtUtc: string | null;
  paymentReference: string | null;
  enforcingReportDownloadGate: boolean;
}

const freeEntitlement = (): Entitlement => ({
  entitlementId: null,
  userId: USER_ID,
  planCode: 'FREE',
  status: 'Active',
  remainingReportCredits: 0,
  unlimited: false,
  validFromUtc: null,
  expiresAtUtc: null,
  paymentReference: null,
  enforcingReportDownloadGate: true,
});

let project: Project | null = seedProject();
let entitlement = freeEntitlement();
let usedReferences = new Set<string>();
let surveys: {
  surveyId: string;
  originalFileName: string;
  mediaType: string;
  status: string;
  uploadedAtUtc: string;
}[] = [];

registerMockReset(() => {
  project = seedProject();
  entitlement = freeEntitlement();
  usedReferences = new Set();
  surveys = [];
});

const text = (v: unknown): string => (typeof v === 'string' ? v : '');

function lifecycle(): MockReply {
  const revisions = currentMockRevisions();
  return ok({
    projectId: SAMPLE.projectId,
    // Same codes as develop `ProjectLifecycleReader`: land and requirements done, nothing generated yet.
    stage: revisions.designMethod ? 'GENERATION_READY' : 'REQUIREMENTS_COMPLETED',
    milestones: [
      { code: 'SURVEY_UPLOADED', required: false, satisfied: false },
      { code: 'SURVEY_REVIEWED', required: false, satisfied: false },
      { code: 'LAND_CONFIRMED', required: true, satisfied: true },
      { code: 'REQUIREMENTS_COMPLETED', required: true, satisfied: true },
      { code: 'PLAN_GENERATED', required: true, satisfied: false },
      { code: 'PLAN_SELECTED', required: true, satisfied: false },
      { code: 'PLAN_CONFIRMED', required: true, satisfied: false },
      { code: 'REPORT_READY', required: true, satisfied: false },
      { code: 'ARCHITECT_REVIEW_REQUESTED', required: false, satisfied: false },
    ],
    nextActions: ['START_GENERATION'],
    stale: { staleGenerationJobs: 0, stalePlans: 0, staleReports: 0, supersededConfirmations: 0 },
  });
}

function transition(kind: 'archive' | 'restore' | 'transfer-ownership', body: unknown): MockReply {
  if (!project) return problem(404, 'NOT_FOUND');
  const b = (body ?? {}) as Record<string, unknown>;
  const revision = b['revision'];
  if (typeof revision !== 'number' || revision < 1) return problem(422, 'VALIDATION_FAILED');
  if (revision !== project.revision) return problem(409, 'CONFLICT');
  if (kind === 'transfer-ownership') {
    const owner = text(b['newOwnerId']);
    if (!GUID.test(owner) || /^0+(-0+)*$/.test(owner)) return problem(422, 'VALIDATION_FAILED');
    const moved = { ...project, revision: project.revision + 1 };
    project = null; // The demo customer no longer owns it.
    return ok(moved);
  }
  project = {
    ...project,
    status: kind === 'archive' ? 'Archived' : 'Created',
    revision: project.revision + 1,
    updatedAtUtc: new Date().toISOString(),
  };
  return ok(project);
}

function checkout(body: unknown): MockReply {
  const b = (body ?? {}) as Record<string, unknown>;
  const plan = PLANS.find((p) => p.code === text(b['planCode']).trim());
  const reference = text(b['paymentReference']).trim();
  // A reference starting "no-provider" shows the "payments not available" state.
  if (reference.startsWith('no-provider')) return problem(503, 'PAYMENT_PROVIDER_NOT_CONFIGURED');
  if (!plan || plan.code === 'FREE') return problem(400, 'SUBSCRIPTION_PLAN_INVALID');
  if (reference.length < 8 || reference.length > 128)
    return problem(400, 'PAYMENT_REFERENCE_INVALID');
  if (usedReferences.has(reference)) return problem(409, 'CONFLICT');
  usedReferences.add(reference);
  const now = new Date();
  entitlement = {
    entitlementId: `00000000-0000-4000-8000-0000000${String(90000 + usedReferences.size)}`,
    userId: USER_ID,
    planCode: plan.code,
    status: 'Active',
    remainingReportCredits: plan.reportCredits,
    unlimited: plan.reportCredits === null,
    validFromUtc: now.toISOString(),
    expiresAtUtc: plan.durationDays
      ? new Date(now.getTime() + plan.durationDays * 86_400_000).toISOString()
      : null,
    paymentReference: reference,
    enforcingReportDownloadGate: true,
  };
  return ok(entitlement);
}

function feasibility(body: unknown): MockReply {
  const b = (body ?? {}) as Record<string, unknown>;
  const now = currentMockRevisions();
  const land = text(b['expectedLandRevisionId']);
  const requirements = text(b['expectedRequirementsRevisionId']);
  if (
    (land && land !== now.landRevisionId) ||
    (requirements && requirements !== now.requirementsRevisionId)
  )
    return problem(409, 'STALE_INPUT_REVISIONS');
  return ok({
    schemaVersion: '1',
    projectId: SAMPLE.projectId,
    landRevisionId: now.landRevisionId,
    requirementsRevisionId: now.requirementsRevisionId,
    status: 'FEASIBLE',
    buildableFootprint: null,
    landAreaM2: 300,
    buildableAreaM2: 198,
    requiredAreaM2: 52,
    regulatoryEvidenceStatus: 'UNVERIFIED',
    ruleSetVersion: null,
    feasibilityPolicyVersion: 'demo-policy-1',
    diagnostics: [],
    persisted: false,
    notice:
      'Pre-design area feasibility estimate using current land, requirements, and configured setbacks; not an architectural plan or legal approval.',
  });
}

function upload(body: unknown): MockReply {
  const file = body instanceof FormData ? body.get('file') : null;
  if (!(file instanceof File)) return problem(400, 'VALIDATION_FAILED');
  if (!SURVEY_TYPES.has(file.type)) return problem(415, 'UNSUPPORTED_MEDIA_TYPE');
  if (file.size > 6 * 1024 * 1024) return problem(413, 'FILE_TOO_LARGE');
  const survey = {
    surveyId: `00000000-0000-4000-8000-0000000${String(95000 + surveys.length)}`,
    originalFileName: file.name,
    mediaType: file.type,
    status: 'Uploaded',
    uploadedAtUtc: new Date().toISOString(),
  };
  surveys.push(survey);
  return ok(
    { status: survey.status, surveyId: survey.surveyId, uploadedAtUtc: survey.uploadedAtUtc },
    201,
  );
}

const handler: MockHandler = ({ path, method, body }) => {
  if (path === 'subscriptions/plans' && method === 'GET') return ok({ plans: PLANS });
  if (path === 'users/me/entitlement' && method === 'GET') return ok(entitlement);
  if (path === 'subscriptions/checkout' && method === 'POST') return checkout(body);
  if (path === 'projects' && method === 'GET') return ok(project ? [project] : []);
  // The demo has no AI: it answers like a server where the assistant is not enabled, so the widget
  // shows its guide-only state instead of invented answers.
  if (path === 'regulations/assistant' && method === 'POST') return problem(404, 'NOT_FOUND');

  const m = /^projects\/([^/]+)(?:\/(.*))?$/.exec(path);
  if (!m || m[1] !== SAMPLE.projectId) return null;
  const rest = m[2] ?? '';
  if (!project && rest !== 'feasibility') return problem(404, 'NOT_FOUND');
  if (rest === '' && method === 'GET') return ok(project);
  if (rest === 'lifecycle' && method === 'GET') return lifecycle();
  if (
    (rest === 'archive' || rest === 'restore' || rest === 'transfer-ownership') &&
    method === 'POST'
  )
    return transition(rest, body);
  if (rest === 'feasibility' && method === 'POST') return feasibility(body);
  if (rest === 'reports' && method === 'GET')
    return ok({
      reports: [
        {
          reportId: '00000000-0000-4000-8000-000000096001',
          status: 'Ready',
          planId: SAMPLE.planId,
          planRevisionId: SAMPLE.revisionId,
          confirmationId: '00000000-0000-4000-8000-000000096002',
          requestedAtUtc: '2026-11-25T09:00:00Z',
          completedAtUtc: '2026-11-25T09:00:05Z',
          failureCode: null,
        },
      ],
    });
  if (/^reports\/[^/]+\/download$/.test(rest) && method === 'GET') {
    // The demo gate: a plan with no credits cannot download, as on develop (402 ENTITLEMENT_REQUIRED).
    if (!entitlement.unlimited && !entitlement.remainingReportCredits)
      return problem(402, 'ENTITLEMENT_REQUIRED');
    return ok(new Blob(['%PDF-1.4 demo report'], { type: 'application/pdf' }));
  }
  if (rest === 'surveys' && method === 'GET') {
    const listed = surveys.map((s) => ({ ...s }));
    // Processing finishes between one look and the next, as it does on a server.
    for (const s of surveys) if (s.status === 'Uploaded') s.status = 'Completed';
    return ok({ items: listed });
  }
  if (rest === 'surveys' && method === 'POST') return upload(body);
  return surveyIntelligenceReply(rest, method, body, (id) =>
    surveys.some((s) => s.surveyId === id),
  );
};

registerMockHandlers(handler);
