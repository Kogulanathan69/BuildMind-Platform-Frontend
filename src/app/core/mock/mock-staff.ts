import { MOVES, Proposal, id, notes, policies, proposals, tasks } from './mock-admin-ops';
import { candidates } from './mock-admin-reference';
import { paged } from './mock-admin';
import { MockHandler, MockReply, ok, problem, registerMockHandlers } from './mock-backend';
import { MockUser, mockUserFor } from './mock-auth';

/**
 * Demo staff API. Staff see only their assigned tasks and the modules they hold, and every staff
 * write is a proposal, as on develop. Nothing here changes a record directly.
 */

const text = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Monitoring kinds and the module that unlocks them (develop `MonitoringModules`). */
const MONITORING: Record<string, string> = {
  projects: 'PROJECTS',
  'generation-jobs': 'PROJECTS',
  surveys: 'SURVEYS',
  reports: 'REPORTS',
  'architect-requests': 'ARCHITECT_REQUESTS',
};

/** What can be proposed: the module that owns each target type (develop proposal appliers). */
const TARGETS: Record<string, { module: string; key: RegExp; keyCode: string }> = {
  SYSTEM_POLICY: {
    module: 'SYSTEM_POLICIES',
    key: /^[a-z0-9][a-z0-9_.-]{2,63}$/,
    keyCode: 'POLICY_KEY_INVALID',
  },
  REQUIREMENT_CATALOGUE_DRAFT: {
    module: 'REQUIREMENT_CATALOGUE',
    key: /^.+$/,
    keyCode: 'TARGET_KEY_INVALID',
  },
  REGULATORY_CONSTRAINTS: {
    module: 'REGULATORY_CONSTRAINTS',
    key: /^[a-z0-9][a-z0-9._-]{2,127}$/,
    keyCode: 'CONSTRAINT_KEY_INVALID',
  },
};

const CONSTRAINT_SETS = [
  {
    id: '90000000-0000-4000-8000-000000000001',
    constraintKey: 'demo.setbacks',
    jurisdiction: 'DEMO-MC',
    ruleSetVersion: 'demo-1',
    status: 'ACTIVE',
    provenance: 'SYNTHETIC_DEMO',
    version: 2,
    approvedBy: '00000000-0000-4000-8000-000000000002',
    approvedAtUtc: '2026-11-20T09:00:00Z',
    updatedAtUtc: '2026-11-20T09:00:00Z',
    document: {
      frontSetbackM: 3,
      rearSetbackM: 2,
      sideSetbackM: 1.5,
      note: 'Synthetic demo values',
    },
  },
];

const ACTIVE = ['OPEN', 'IN_PROGRESS', 'ESCALATED'];

function requireStaff(token: string | null): MockUser | MockReply {
  const caller = mockUserFor(token);
  if (!caller) return problem(401, 'UNAUTHENTICATED');
  if (caller.mustChangePassword) return problem(403, 'PASSWORD_CHANGE_REQUIRED');
  if (!caller.isActive || !caller.roles.includes('STAFF')) return problem(403, 'PERMISSION_DENIED');
  return caller;
}

export const staffHandler: MockHandler = ({ path, method, body, query, token }) => {
  if (!path.startsWith('staff/')) return null;
  const caller = requireStaff(token);
  if ('status' in caller) return caller;
  const b = (body ?? {}) as Record<string, unknown>;
  const rest = path.slice('staff/'.length).split('/');
  const held = (m: string) => caller.modules.includes(m);
  const mine = () => tasks.filter((t) => t.assignedTo === caller.id);

  if (method === 'GET' && path === 'staff/dashboard') {
    const count = (s: string) => mine().filter((t) => t.status === s).length;
    return ok({
      modules: [...caller.modules].sort(),
      tasks: {
        open: count('OPEN'),
        inProgress: count('IN_PROGRESS'),
        escalated: count('ESCALATED'),
      },
      pendingProposals: proposals.filter(
        (p) => p.proposedBy === caller.id && p.status === 'PENDING',
      ).length,
    });
  }

  // ---- tasks
  if (rest[0] === 'tasks') {
    if (method === 'GET' && rest.length === 1) {
      const status = query.get('status');
      return paged(
        mine().filter((t) => !status || t.status === status),
        query,
      );
    }
    const task = tasks.find((t) => t.taskId === rest[1]);
    if (!task || task.assignedTo !== caller.id) return problem(404, 'NOT_FOUND');
    if (!held(task.module)) return problem(403, 'PERMISSION_DENIED');
    if (method === 'GET' && rest.length === 2)
      return ok({ task, notes: notes.filter((n) => n.taskId === task.taskId) });
    if (method === 'POST' && rest[2] === 'status') {
      const status = text(b['status']);
      const note = text(b['note']).trim();
      if (!status || typeof b['expectedVersion'] !== 'number')
        return problem(422, 'VALIDATION_FAILED');
      if (status === 'CANCELLED') return problem(403, 'PERMISSION_DENIED');
      if (note.length > 2000) return problem(422, 'NOTE_TOO_LONG');
      if (status === 'ESCALATED' && !note) return problem(422, 'ESCALATION_REASON_REQUIRED');
      if (task.version !== b['expectedVersion']) return problem(409, 'STALE_TASK_VERSION');
      if (!(MOVES[task.status] ?? []).includes(status))
        return problem(409, 'TASK_TRANSITION_NOT_ALLOWED');
      task.status = status;
      task.version += 1;
      task.updatedAtUtc = new Date().toISOString();
      if (note)
        notes.push({
          noteId: id('5'),
          taskId: task.taskId,
          authorId: caller.id,
          kind: status === 'ESCALATED' ? 'ESCALATION' : 'STATUS',
          body: note,
          createdAtUtc: task.updatedAtUtc,
        });
      return ok(task);
    }
    if (method === 'POST' && rest[2] === 'notes') {
      const bodyText = text(b['body']).trim();
      if (!bodyText || bodyText.length > 2000) return problem(422, 'NOTE_INVALID');
      const created = {
        noteId: id('5'),
        taskId: task.taskId,
        authorId: caller.id,
        kind: 'NOTE',
        body: bodyText,
        createdAtUtc: new Date().toISOString(),
      };
      notes.push(created);
      return ok(created, 201);
    }
    if (method === 'POST' && rest[2] === 'project-review') {
      if (!text(b['purpose']).trim()) return problem(422, 'PURPOSE_REQUIRED');
      if (!task.projectId) return problem(409, 'TASK_HAS_NO_PROJECT');
      if (!ACTIVE.includes(task.status)) return problem(403, 'TASK_NOT_ACTIVE');
      return ok({
        projectId: task.projectId,
        name: 'Demo residence on a 10 perch plot',
        status: 'LAND_SURVEYED',
        createdAtUtc: '2026-11-10T09:00:00Z',
        surveys: [{ surveyId: 's1' }],
        hasLand: true,
        hasRequirements: false,
        planCount: 0,
        reportCount: 0,
      });
    }
  }

  // ---- proposals (always pending until an admin decides)
  if (rest[0] === 'proposals') {
    if (method === 'GET' && rest.length === 1) {
      const status = query.get('status');
      return paged(
        proposals.filter((p) => p.proposedBy === caller.id && (!status || p.status === status)),
        query,
      );
    }
    if (method === 'POST' && rest.length === 1) {
      const target = TARGETS[text(b['targetType'])];
      const module = text(b['module']);
      if (!module || !held(module)) return problem(403, 'PERMISSION_DENIED');
      if (!target || target.module !== module) return problem(422, 'TARGET_TYPE_UNSUPPORTED');
      const changeType = text(b['changeType']);
      if (!['CREATE', 'UPDATE', 'DELETE'].includes(changeType))
        return problem(422, 'CHANGE_TYPE_INVALID');
      const targetKey = text(b['targetKey']).trim();
      if (!targetKey || targetKey.length > 128) return problem(422, 'TARGET_KEY_INVALID');
      const baseVersion = typeof b['baseVersion'] === 'number' ? b['baseVersion'] : null;
      if (changeType !== 'CREATE' && baseVersion === null)
        return problem(422, 'BASE_VERSION_REQUIRED');
      if (changeType !== 'DELETE' && b['payload'] === undefined)
        return problem(422, 'PAYLOAD_INVALID');
      if (!target.key.test(targetKey)) return problem(422, target.keyCode);
      const created: Proposal = {
        proposalId: id('3'),
        module,
        targetType: text(b['targetType']),
        targetKey,
        changeType,
        baseVersion,
        payloadJson: changeType === 'DELETE' ? 'null' : JSON.stringify(b['payload']),
        status: 'PENDING',
        proposedBy: caller.id,
        proposedAtUtc: new Date().toISOString(),
        reviewedBy: null,
        reviewedAtUtc: null,
        reviewNote: null,
        rowVersion: 1,
      };
      proposals.unshift(created);
      return ok(created, 201);
    }
    if (method === 'POST' && rest[2] === 'withdraw') {
      const found = proposals.find((p) => p.proposalId === rest[1] && p.proposedBy === caller.id);
      if (!found) return problem(404, 'NOT_FOUND');
      if (typeof b['expectedRowVersion'] !== 'number') return problem(422, 'VALIDATION_FAILED');
      if (found.status !== 'PENDING') return problem(409, 'PROPOSAL_NOT_PENDING');
      if (found.rowVersion !== b['expectedRowVersion'])
        return problem(409, 'STALE_PROPOSAL_VERSION');
      found.status = 'WITHDRAWN';
      found.rowVersion += 1;
      return ok(found);
    }
  }

  // ---- module views (read-only)
  if (method === 'GET' && rest[0] === 'monitoring') {
    const module = MONITORING[rest[1] ?? ''];
    if (!module || !held(module)) return problem(403, 'PERMISSION_DENIED');
    return paged(
      [
        {
          id: '10000000-0000-4000-8000-000000000001',
          projectId: '20000000-0000-4000-8000-000000000001',
          status: 'SUCCEEDED',
          detail: null,
          atUtc: '2026-11-25T08:00:00Z',
        },
      ],
      query,
    );
  }
  if (method === 'GET' && path === 'staff/policies')
    return held('SYSTEM_POLICIES') ? ok({ policies }) : problem(403, 'PERMISSION_DENIED');
  if (method === 'GET' && path === 'staff/regulatory-constraints')
    return held('REGULATORY_CONSTRAINTS')
      ? ok({ constraintSets: CONSTRAINT_SETS })
      : problem(403, 'PERMISSION_DENIED');
  if (method === 'GET' && path === 'staff/regulations/rule-candidates') {
    if (!held('REGULATORY_CONSTRAINTS')) return problem(403, 'PERMISSION_DENIED');
    const status = query.get('status');
    return ok({ candidates: candidates.filter((c) => !status || c.reviewStatus === status) });
  }
  return null;
};

registerMockHandlers(staffHandler);
