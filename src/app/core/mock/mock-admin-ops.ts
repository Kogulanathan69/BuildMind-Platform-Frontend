import { paged, requireAdmin } from './mock-admin';
import { MockHandler, ok, problem, registerMockHandlers, registerMockReset } from './mock-backend';
import { ALL_MODULES, MOCK_USERS } from './mock-auth';

/** Demo admin operations: dashboard counts, change proposals, tasks and system policies. */

const STAFF_ID = '00000000-0000-4000-8000-000000000003';
const NOW = '2026-11-25T08:00:00Z';
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const POLICY_KEY = /^[a-z0-9][a-z0-9_.-]{2,63}$/;

export interface Proposal {
  proposalId: string;
  module: string;
  targetType: string;
  targetKey: string;
  changeType: string;
  baseVersion: number | null;
  payloadJson: string;
  status: string;
  proposedBy: string;
  proposedAtUtc: string;
  reviewedBy: string | null;
  reviewedAtUtc: string | null;
  reviewNote: string | null;
  rowVersion: number;
}

export interface Task {
  taskId: string;
  title: string;
  description: string | null;
  module: string;
  projectId: string | null;
  assignedTo: string;
  createdBy: string;
  status: string;
  version: number;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface Note {
  noteId: string;
  taskId: string;
  authorId: string;
  kind: string;
  body: string;
  createdAtUtc: string;
}

export interface Policy {
  key: string;
  valueJson: string;
  version: number;
  updatedBy: string | null;
  updatedAtUtc: string;
}

const proposal = (n: number, over: Partial<Proposal>): Proposal => ({
  proposalId: `30000000-0000-4000-8000-00000000000${n}`,
  module: 'SYSTEM_POLICIES',
  targetType: 'SYSTEM_POLICY',
  targetKey: 'support.contact',
  changeType: 'UPDATE',
  baseVersion: 1,
  payloadJson: '{"email":"help@example.invalid"}',
  status: 'PENDING',
  proposedBy: STAFF_ID,
  proposedAtUtc: NOW,
  reviewedBy: null,
  reviewedAtUtc: null,
  reviewNote: null,
  rowVersion: 1,
  ...over,
});

const seedProposals = (): Proposal[] => [
  proposal(1, {}),
  // Approving this one finds the live record changed: STALE_PROPOSAL, nothing applied.
  proposal(2, { targetKey: 'ui.stale.demo', payloadJson: '{"enabled":true}' }),
  proposal(3, {
    targetKey: 'review.cadence',
    status: 'APPLIED',
    rowVersion: 2,
    reviewNote: 'Looks right.',
  }),
];

export const proposals: Proposal[] = seedProposals();

const task = (n: number, over: Partial<Task>): Task => ({
  taskId: `40000000-0000-4000-8000-00000000000${n}`,
  title: `Review survey batch ${n}`,
  description: 'Check the accepted surveys for readable scale bars.',
  module: 'PROJECTS',
  projectId: null,
  assignedTo: STAFF_ID,
  createdBy: '00000000-0000-4000-8000-000000000002',
  status: 'OPEN',
  version: 1,
  createdAtUtc: NOW,
  updatedAtUtc: NOW,
  ...over,
});

const seedTasks = (): Task[] => [
  task(1, {}),
  task(2, {
    status: 'IN_PROGRESS',
    version: 2,
    projectId: '20000000-0000-4000-8000-000000000001',
  }),
];
const seedNotes = (): Note[] => [
  {
    noteId: '50000000-0000-4000-8000-000000000001',
    taskId: task(2, {}).taskId,
    authorId: STAFF_ID,
    kind: 'STATUS',
    body: 'Started the review.',
    createdAtUtc: NOW,
  },
];

export const notes: Note[] = seedNotes();

export const tasks: Task[] = seedTasks();

const seedPolicies = (): Policy[] => [
  {
    key: 'support.contact',
    valueJson: '{"email":"support@example.invalid"}',
    version: 1,
    updatedBy: null,
    updatedAtUtc: NOW,
  },
  { key: 'review.cadence', valueJson: '"weekly"', version: 3, updatedBy: null, updatedAtUtc: NOW },
];

export const policies: Policy[] = seedPolicies();

/** Allowed task moves (develop `TaskStatuses.CanMove`). */
export const MOVES: Record<string, string[]> = {
  OPEN: ['IN_PROGRESS', 'ESCALATED', 'DONE', 'CANCELLED'],
  IN_PROGRESS: ['ESCALATED', 'DONE', 'CANCELLED'],
  ESCALATED: ['IN_PROGRESS', 'DONE', 'CANCELLED'],
};

let counter = 0;
export const id = (prefix: string): string =>
  `${prefix}0000000-0000-4000-8000-${String(900 + ++counter).padStart(12, '0')}`;

/** Adds a PENDING proposal (used when a verified regulation is proposed for publication). */
export function addProposal(input: {
  module: string;
  targetType: string;
  targetKey: string;
  changeType: string;
  payloadJson: string;
  proposedBy: string;
}): string {
  const created = proposal(0, {
    ...input,
    proposalId: id('3'),
    baseVersion: null,
    proposedAtUtc: new Date().toISOString(),
  });
  proposals.unshift(created);
  return created.proposalId;
}

/** An UPDATE or DELETE is stale when the policy is gone or its version moved; a CREATE when it exists. */
function policyIsStale(p: Proposal): boolean {
  if (p.targetType !== 'SYSTEM_POLICY') return false;
  const current = policies.find((x) => x.key === p.targetKey);
  return p.changeType === 'CREATE' ? !!current : !current || current.version !== p.baseVersion;
}

function applyPolicyProposal(p: Proposal, actor: string): void {
  const index = policies.findIndex((x) => x.key === p.targetKey);
  if (p.changeType === 'DELETE') {
    if (index >= 0) policies.splice(index, 1);
  } else if (p.changeType === 'CREATE') {
    policies.push({
      key: p.targetKey,
      valueJson: p.payloadJson,
      version: 1,
      updatedBy: actor,
      updatedAtUtc: new Date().toISOString(),
    });
  } else if (index >= 0) {
    const current = policies[index]!;
    current.valueJson = p.payloadJson;
    current.version += 1;
    current.updatedBy = actor;
    current.updatedAtUtc = new Date().toISOString();
  }
}

export const adminOpsHandler: MockHandler = ({ path, method, body, query, token }) => {
  if (!path.startsWith('admin/')) return null;
  const caller = requireAdmin(token);
  if ('status' in caller) return caller;
  const b = (body ?? {}) as Record<string, unknown>;
  const rest = path.slice('admin/'.length).split('/');

  if (method === 'GET' && path === 'admin/dashboard') {
    return ok({
      customers: MOCK_USERS.filter((u) => u.roles.length === 0).length,
      staff: MOCK_USERS.filter((u) => u.roles.includes('STAFF')).length,
      admins: MOCK_USERS.filter((u) => u.roles.includes('ADMIN')).length,
      projects: 6,
      surveysByStatus: { ACCEPTED: 3, PENDING: 1 },
      generationJobsByStatus: { SUCCEEDED: 2 },
      reportsByStatus: { READY: 1 },
      architectRequestsByStatus: {},
      pendingProposals: proposals.filter((p) => p.status === 'PENDING').length,
      openTasks: tasks.filter((t) => !['DONE', 'CANCELLED'].includes(t.status)).length,
    });
  }

  // ---- proposals
  if (rest[0] === 'proposals') {
    if (method === 'GET' && rest.length === 1) {
      const status = query.get('status');
      return paged(
        proposals.filter((p) => !status || p.status === status),
        query,
      );
    }
    const found = proposals.find((p) => p.proposalId === rest[1]);
    if (method === 'POST' && (rest[2] === 'approve' || rest[2] === 'reject')) {
      if (!found) return problem(404, 'NOT_FOUND');
      if (typeof b['expectedRowVersion'] !== 'number') return problem(422, 'VALIDATION_FAILED');
      if (text(b['note']).length > 1000) return problem(422, 'NOTE_TOO_LONG');
      if (found.status !== 'PENDING') return problem(409, 'PROPOSAL_NOT_PENDING');
      if (found.rowVersion !== b['expectedRowVersion'])
        return problem(409, 'STALE_PROPOSAL_VERSION');
      if (found.proposedBy === caller.id) return problem(403, 'CANNOT_REVIEW_OWN_PROPOSAL');
      const approve = rest[2] === 'approve';
      if (approve && (found.targetKey === 'ui.stale.demo' || policyIsStale(found))) {
        found.status = 'STALE';
        found.rowVersion += 1;
        return problem(409, 'STALE_PROPOSAL');
      }
      found.status = approve ? 'APPLIED' : 'REJECTED';
      found.rowVersion += 1;
      found.reviewedBy = caller.id;
      found.reviewedAtUtc = new Date().toISOString();
      found.reviewNote = text(b['note']) || null;
      if (approve && found.targetType === 'SYSTEM_POLICY') applyPolicyProposal(found, caller.id);
      return ok(found);
    }
  }

  // ---- tasks
  if (rest[0] === 'tasks') {
    if (method === 'GET' && rest.length === 1) {
      const status = query.get('status');
      return paged(
        tasks.filter((t) => !status || t.status === status),
        query,
      );
    }
    if (method === 'POST' && rest.length === 1) {
      const assignee = MOCK_USERS.find(
        (u) => u.id === text(b['assigneeId']) && u.roles.includes('STAFF'),
      );
      const title = text(b['title']).trim();
      const module = text(b['module']);
      if (!assignee || !title || !ALL_MODULES.includes(module)) return problem(422, 'TASK_INVALID');
      if (!assignee.modules.includes(module)) return problem(422, 'ASSIGNEE_NOT_IN_MODULE');
      const projectId = text(b['projectId']);
      if (projectId && !uuid.test(projectId)) return problem(422, 'PROJECT_NOT_FOUND');
      const created = task(0, {
        taskId: id('4'),
        title,
        description: text(b['description']).trim() || null,
        module,
        projectId: projectId || null,
        assignedTo: assignee.id,
        createdBy: caller.id,
      });
      tasks.unshift(created);
      return ok(created, 201);
    }
    const found = tasks.find((t) => t.taskId === rest[1]);
    if (method === 'GET' && rest.length === 2) {
      return found
        ? ok({ task: found, notes: notes.filter((n) => n.taskId === found.taskId) })
        : problem(404, 'NOT_FOUND');
    }
    if (method === 'POST' && rest[2] === 'status') {
      if (!found) return problem(404, 'NOT_FOUND');
      const status = text(b['status']);
      const note = text(b['note']).trim();
      if (!status || typeof b['expectedVersion'] !== 'number')
        return problem(422, 'VALIDATION_FAILED');
      if (note.length > 2000) return problem(422, 'NOTE_TOO_LONG');
      if (status === 'ESCALATED' && !note) return problem(422, 'ESCALATION_REASON_REQUIRED');
      if (found.version !== b['expectedVersion']) return problem(409, 'STALE_TASK_VERSION');
      if (!(MOVES[found.status] ?? []).includes(status))
        return problem(409, 'TASK_TRANSITION_NOT_ALLOWED');
      found.status = status;
      found.version += 1;
      found.updatedAtUtc = new Date().toISOString();
      if (note)
        notes.push({
          noteId: id('5'),
          taskId: found.taskId,
          authorId: caller.id,
          kind: status === 'ESCALATED' ? 'ESCALATION' : 'STATUS',
          body: note,
          createdAtUtc: found.updatedAtUtc,
        });
      return ok(found);
    }
  }

  // ---- policies
  if (rest[0] === 'policies') {
    if (method === 'GET' && rest.length === 1) return ok({ policies });
    if (method === 'PUT' && rest.length === 2) {
      const key = decodeURIComponent(rest[1] ?? '');
      if (!POLICY_KEY.test(key)) return problem(422, 'POLICY_KEY_INVALID');
      if (b['value'] === undefined) return problem(422, 'POLICY_VALUE_INVALID');
      const valueJson = JSON.stringify(b['value']);
      if (valueJson.length > 8192) return problem(422, 'POLICY_VALUE_INVALID');
      const current = policies.find((p) => p.key === key);
      const expected = b['expectedVersion'];
      if (!current) {
        if (expected !== undefined && expected !== null)
          return problem(409, 'STALE_POLICY_VERSION');
        const created: Policy = {
          key,
          valueJson,
          version: 1,
          updatedBy: caller.id,
          updatedAtUtc: new Date().toISOString(),
        };
        policies.push(created);
        return ok(created);
      }
      if (current.version !== expected) return problem(409, 'STALE_POLICY_VERSION');
      current.valueJson = valueJson;
      current.version += 1;
      current.updatedBy = caller.id;
      current.updatedAtUtc = new Date().toISOString();
      return ok(current);
    }
  }
  return null;
};

registerMockHandlers(adminOpsHandler);

registerMockReset(() => {
  proposals.splice(0, proposals.length, ...seedProposals());
  tasks.splice(0, tasks.length, ...seedTasks());
  notes.splice(0, notes.length, ...seedNotes());
  policies.splice(0, policies.length, ...seedPolicies());
  counter = 0;
});
