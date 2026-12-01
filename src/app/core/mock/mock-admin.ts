import {
  MockHandler,
  MockReply,
  ok,
  problem,
  registerMockHandlers,
  registerMockReset,
} from './mock-backend';
import { ALL_MODULES, MOCK_USERS, MockUser, endSessions, mockUserFor } from './mock-auth';

/** Demo admin API: accounts, staff, audit and monitoring. Proposals, tasks and policies are in mock-admin-ops. */

const MONITORING_KINDS = [
  'projects',
  'surveys',
  'generation-jobs',
  'reports',
  'architect-requests',
];
let created = 0;

const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const isHome = (u: MockUser): boolean => u.roles.length === 0;
const rolesOf = (u: MockUser): string[] => [...u.roles].sort();

const summary = (u: MockUser) => ({
  userId: u.id,
  email: u.email,
  fullName: u.fullName,
  isActive: u.isActive,
  createdAtUtc: u.createdAtUtc,
  roles: rolesOf(u),
  projectCount: isHome(u) ? 2 : 0,
});

const staffSummary = (u: MockUser) => ({
  userId: u.id,
  email: u.email,
  fullName: u.fullName,
  isActive: u.isActive,
  modules: [...u.modules].sort(),
  scopeVersion: u.scopeVersion,
  createdAtUtc: u.createdAtUtc,
});

export function paged<T>(items: T[], query: URLSearchParams): MockReply {
  const page = Math.max(1, Number(query.get('page')) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query.get('pageSize')) || 25));
  return ok({
    items: items.slice((page - 1) * pageSize, page * pageSize),
    page,
    pageSize,
    total: items.length,
  });
}

function filterAccounts(users: MockUser[], query: URLSearchParams): MockUser[] {
  const search = (query.get('search') ?? '').toLowerCase();
  const status = query.get('status');
  let out = users.filter(
    (u) =>
      (!search || u.email.includes(search) || (u.fullName ?? '').toLowerCase().includes(search)) &&
      (!status || (status === 'ACTIVE') === u.isActive),
  );
  const sort = query.get('sort');
  if (sort === 'email') out = [...out].sort((a, b) => a.email.localeCompare(b.email));
  if (sort === '-email') out = [...out].sort((a, b) => b.email.localeCompare(a.email));
  return out;
}

/** The signed-in ADMIN, or the error reply (401, password change pending, or 403 PERMISSION_DENIED). */
export function requireAdmin(token: string | null): MockUser | MockReply {
  const caller = mockUserFor(token);
  if (!caller) return problem(401, 'UNAUTHENTICATED');
  if (caller.mustChangePassword) return problem(403, 'PASSWORD_CHANGE_REQUIRED');
  if (!caller.roles.includes('ADMIN')) return problem(403, 'PERMISSION_DENIED');
  return caller;
}

export const adminHandler: MockHandler = ({ path, method, body, query, token }) => {
  if (!path.startsWith('admin/')) return null;
  const caller = requireAdmin(token);
  if ('status' in caller) return caller;
  const b = (body ?? {}) as Record<string, unknown>;
  const rest = path.slice('admin/'.length).split('/');
  const target = (id: string | undefined) => MOCK_USERS.find((u) => u.id === id);

  if (method === 'GET' && path === 'admin/modules')
    return ok({ roles: ['ADMIN', 'ARCHITECT', 'STAFF'], modules: [...ALL_MODULES].sort() });

  if (method === 'GET' && (path === 'admin/accounts' || path === 'admin/customers')) {
    const pool = path === 'admin/customers' ? MOCK_USERS.filter(isHome) : MOCK_USERS;
    return paged(filterAccounts(pool, query).map(summary), query);
  }

  if (rest[0] === 'accounts' && rest[1]) {
    const user = target(rest[1]);
    if (!user) return problem(404, 'NOT_FOUND');
    if (method === 'GET' && rest.length === 2) {
      return ok({
        account: summary(user),
        staffModules: [...user.modules].sort(),
        surveyCount: 1,
        reportCount: 0,
        architectRequestCount: 0,
        tokenVersion: 1,
      });
    }
    if (method === 'POST' && (rest[2] === 'suspend' || rest[2] === 'activate')) {
      if (!text(b['reason']).trim()) return problem(422, 'REASON_REQUIRED');
      if (rest[2] === 'suspend' && user.id === caller.id)
        return problem(409, 'CANNOT_CHANGE_OWN_ACCOUNT');
      user.isActive = rest[2] === 'activate';
      if (!user.isActive) endSessions(user.id);
      return ok(summary(user));
    }
    if (method === 'POST' && rest[2] === 'roles') {
      const role = text(b['role']);
      if (!['ADMIN', 'ARCHITECT'].includes(role) || typeof b['granted'] !== 'boolean')
        return problem(422, 'VALIDATION_FAILED');
      const granted = b['granted'];
      if (!granted && role === 'ADMIN' && user.id === caller.id)
        return problem(409, 'CANNOT_CHANGE_OWN_ROLES');
      const has = user.roles.includes(role);
      if (granted && !has) user.roles.push(role);
      if (!granted && has) user.roles = user.roles.filter((r) => r !== role);
      return ok({ role, granted, changed: granted !== has });
    }
    if (method === 'POST' && rest[2] === 'invitation') {
      if (!user.roles.includes('STAFF')) return problem(404, 'NOT_FOUND');
      if (!user.isActive) return problem(409, 'ACCOUNT_SUSPENDED');
      return ok({ invitationSent: true, invitationExpiresAtUtc: '2026-12-31T00:00:00Z' });
    }
  }

  if (rest[0] === 'staff') {
    if (method === 'GET' && rest.length === 1)
      return paged(MOCK_USERS.filter((u) => u.roles.includes('STAFF')).map(staffSummary), query);
    if (method === 'POST' && rest.length === 1) {
      const email = text(b['email']).trim().toLowerCase();
      const modules = Array.isArray(b['modules']) ? (b['modules'] as unknown[]).map(text) : [];
      if (!/^\S+@\S+\.\S+$/.test(email) || modules.some((m) => !ALL_MODULES.includes(m)))
        return problem(422, 'VALIDATION_FAILED');
      if (MOCK_USERS.some((u) => u.email === email))
        return problem(409, 'EMAIL_ALREADY_REGISTERED');
      const id = `00000000-0000-4000-8000-${String(100 + ++created).padStart(12, '0')}`;
      MOCK_USERS.push({
        id,
        email,
        fullName: text(b['fullName']).trim() || null,
        password: `unusable-${id}`,
        roles: ['STAFF'],
        modules: [...new Set(modules)],
        mustChangePassword: false,
        isActive: true,
        scopeVersion: 1,
        createdAtUtc: new Date().toISOString(),
      });
      return ok(
        { userId: id, invitationSent: true, invitationExpiresAtUtc: '2026-12-31T00:00:00Z' },
        201,
      );
    }
    const user = target(rest[1]);
    if (rest[1] && (!user || !user.roles.includes('STAFF'))) return problem(404, 'NOT_FOUND');
    if (user && method === 'PUT' && rest[2] === 'modules') {
      const modules = Array.isArray(b['modules']) ? (b['modules'] as unknown[]).map(text) : [];
      if (
        typeof b['expectedScopeVersion'] !== 'number' ||
        modules.some((m) => !ALL_MODULES.includes(m))
      )
        return problem(422, 'VALIDATION_FAILED');
      if (b['expectedScopeVersion'] !== user.scopeVersion)
        return problem(409, 'SCOPE_VERSION_CONFLICT');
      user.modules = [...new Set(modules)];
      user.scopeVersion += 1;
      return ok(staffSummary(user));
    }
    if (user && method === 'POST' && rest[2] === 'temporary-password') {
      if (!user.isActive) return problem(409, 'ACCOUNT_SUSPENDED');
      const temporaryPassword = `Temp-${++created}-demo-only-password`;
      user.password = temporaryPassword;
      user.mustChangePassword = true;
      endSessions(user.id);
      return ok({ userId: user.id, temporaryPassword, mustChangePassword: true });
    }
  }

  if (method === 'GET' && path === 'admin/audit')
    return paged(
      [
        {
          sequence: 2,
          actorId: caller.id,
          action: 'ACCOUNT_SUSPENDED',
          targetType: 'USER',
          targetId: null,
          purpose: null,
          detailsJson: '{}',
          occurredAtUtc: '2026-11-20T10:00:00Z',
          hash: 'demo-hash-2',
        },
        {
          sequence: 1,
          actorId: null,
          action: 'BOOTSTRAP',
          targetType: 'USER',
          targetId: null,
          purpose: null,
          detailsJson: '{}',
          occurredAtUtc: '2026-11-01T09:00:00Z',
          hash: 'demo-hash-1',
        },
      ],
      query,
    );
  if (method === 'GET' && path === 'admin/audit/verify')
    return ok({ intact: true, eventsChecked: 2, firstBrokenSequence: null });
  if (method === 'GET' && rest[0] === 'monitoring') {
    if (!MONITORING_KINDS.includes(rest[1] ?? '')) return problem(404, 'NOT_FOUND');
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
  return null;
};

registerMockHandlers(adminHandler);

registerMockReset(() => {
  created = 0;
});
