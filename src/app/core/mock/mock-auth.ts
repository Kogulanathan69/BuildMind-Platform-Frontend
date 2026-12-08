import {
  MockHandler,
  noContent,
  ok,
  problem,
  registerMockHandlers,
  registerMockReset,
} from './mock-backend';

/** Demo accounts, one per landing area plus one with a temporary password. All demo data. */
export interface MockUser {
  readonly id: string;
  readonly email: string;
  fullName: string | null;
  password: string;
  roles: string[];
  modules: string[];
  mustChangePassword: boolean;
  isActive: boolean;
  /** Bumped on every change to the staff modules (optimistic concurrency). */
  scopeVersion: number;
  readonly createdAtUtc: string;
}

export const DEMO_PASSWORD = 'DemoPassword-12345';

export const ALL_MODULES = [
  'ARCHITECT_DIRECTORY',
  'ARCHITECT_REQUESTS',
  'CUSTOMERS',
  'PROJECTS',
  'REGULATORY_CONSTRAINTS',
  'REPORTS',
  'REQUIREMENT_CATALOGUE',
  'SURVEYS',
  'SYSTEM_POLICIES',
];

export const seedUsers = (): MockUser[] => [
  {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'customer@demo.test',
    password: DEMO_PASSWORD,
    roles: [],
    modules: [],
    mustChangePassword: false,
    fullName: null,
    isActive: true,
    scopeVersion: 1,
    createdAtUtc: '2026-11-01T09:00:00Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    email: 'admin@demo.test',
    password: DEMO_PASSWORD,
    roles: ['ADMIN'],
    modules: [...ALL_MODULES],
    mustChangePassword: false,
    fullName: null,
    isActive: true,
    scopeVersion: 1,
    createdAtUtc: '2026-11-01T09:00:00Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000003',
    email: 'staff@demo.test',
    password: DEMO_PASSWORD,
    roles: ['STAFF'],
    modules: ['PROJECTS', 'REGULATORY_CONSTRAINTS', 'REQUIREMENT_CATALOGUE', 'SYSTEM_POLICIES'],
    mustChangePassword: false,
    fullName: null,
    isActive: true,
    scopeVersion: 1,
    createdAtUtc: '2026-11-01T09:00:00Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000004',
    email: 'architect@demo.test',
    password: DEMO_PASSWORD,
    roles: ['ARCHITECT'],
    modules: [],
    mustChangePassword: false,
    fullName: null,
    isActive: true,
    scopeVersion: 1,
    createdAtUtc: '2026-11-01T09:00:00Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000005',
    email: 'staff-temp@demo.test',
    password: 'Temporary-Pass-12345',
    roles: ['STAFF'],
    modules: ['PROJECTS'],
    mustChangePassword: true,
    fullName: null,
    isActive: true,
    scopeVersion: 1,
    createdAtUtc: '2026-11-01T09:00:00Z',
  },
];

export const MOCK_USERS: MockUser[] = seedUsers();

const sessions = new Map<string, string>();

/** Ends every session of a user (suspension, password change). */
export function endSessions(userId: string): void {
  for (const [t, id] of sessions) if (id === userId) sessions.delete(t);
}
let counter = 0;

const homeArea = (u: MockUser): string =>
  u.roles.includes('ADMIN')
    ? 'ADMIN'
    : u.roles.includes('STAFF')
      ? 'STAFF'
      : u.roles.includes('ARCHITECT')
        ? 'ARCHITECT'
        : 'CUSTOMER';

/** The signed-in demo user for a bearer token, or null. */
export function mockUserFor(token: string | null): MockUser | null {
  const id = token ? sessions.get(token) : undefined;
  return MOCK_USERS.find((u) => u.id === id) ?? null;
}

const text = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Paths a user with a temporary password may still call (matches MustChangePasswordMiddleware). */
const ROTATION_ALLOWED = new Set([
  'users/me',
  'users/me/password',
  'users/me/access',
  'auth/logout',
]);

/** Passwords chosen on the demo registration form, so the email-code step can verify them. */
export const REGISTERED_PASSWORDS = new Map<string, string>();

export const authHandler: MockHandler = ({ path, method, body, token }) => {
  if (method === 'POST' && path === 'auth/login') {
    const b = (body ?? {}) as Record<string, unknown>;
    const user = MOCK_USERS.find((u) => u.email === text(b['email']).trim().toLowerCase());
    if (!user || user.password !== text(b['password'])) return problem(401, 'INVALID_CREDENTIALS');
    if (!user.isActive) return problem(403, 'ACCOUNT_SUSPENDED');
    const accessToken = `mock-access-${++counter}`;
    sessions.set(accessToken, user.id);
    const later = new Date(Date.now() + 3_600_000).toISOString();
    return ok({
      accessToken,
      expiresAtUtc: later,
      refreshToken: `mock-refresh-${counter}`,
      refreshTokenExpiresAtUtc: later,
      tokenType: 'Bearer',
      user: { id: user.id, email: user.email, isActive: true, createdAtUtc: later },
    });
  }
  if (method === 'POST' && path === 'auth/logout') {
    if (token) sessions.delete(token);
    return noContent();
  }
  if (method === 'POST' && path === 'auth/register') {
    const b = (body ?? {}) as Record<string, unknown>;
    REGISTERED_PASSWORDS.set(text(b['email']).trim().toLowerCase(), text(b['password']));
    return ok(
      {
        id: `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`,
        email: text(b['email']),
        isActive: true,
        createdAtUtc: new Date().toISOString(),
      },
      201,
    );
  }

  if (!path.startsWith('users/me')) return null;
  const user = mockUserFor(token);
  if (!user) return problem(401, 'UNAUTHENTICATED');
  if (user.mustChangePassword && !ROTATION_ALLOWED.has(path))
    return problem(403, 'PASSWORD_CHANGE_REQUIRED', 'Password change required.');

  if (method === 'GET' && path === 'users/me') {
    return ok({
      id: user.id,
      email: user.email,
      fullName: null,
      phoneNumber: null,
      isActive: true,
      createdAtUtc: new Date().toISOString(),
    });
  }
  if (method === 'GET' && path === 'users/me/access') {
    return ok({
      userId: user.id,
      roles: [...user.roles].sort(),
      modules: [...user.modules].sort(),
      mustChangePassword: user.mustChangePassword,
      homeArea: homeArea(user),
    });
  }
  if (method === 'POST' && path === 'users/me/password') {
    const b = (body ?? {}) as Record<string, unknown>;
    const next = text(b['newPassword']);
    if (user.password !== text(b['currentPassword']))
      return problem(422, 'CURRENT_PASSWORD_INCORRECT');
    if (next.length < 8 || next.length > 15 || next !== text(b['confirmPassword']))
      return problem(400, 'VALIDATION_FAILED');
    user.password = next;
    user.mustChangePassword = false;
    endSessions(user.id);
    return noContent();
  }
  return null;
};

registerMockHandlers(authHandler);

registerMockReset(() => {
  MOCK_USERS.splice(0, MOCK_USERS.length, ...seedUsers());
  sessions.clear();
  REGISTERED_PASSWORDS.clear();
  counter = 0;
});
