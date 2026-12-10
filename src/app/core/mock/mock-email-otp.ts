import { MockHandler, ok, problem, registerMockHandlers, registerMockReset } from './mock-backend';
import { DEMO_PASSWORD, REGISTERED_PASSWORDS } from './mock-auth';

/**
 * Demo email verification with a six-digit code, for the mock build only. It follows the develop
 * contract: the send reply is the same for every account, the verify failure is generic, and a
 * challenge allows five tries. The demo account is unverified@demo.test and the demo code is 123456.
 */
export const DEMO_OTP_EMAIL = 'unverified@demo.test';
export const DEMO_OTP_CODE = '123456';
const MAX_ATTEMPTS = 5;
const GENERIC = 'If an eligible account exists, a verification code will be sent.';

interface Challenge {
  readonly email: string;
  attempts: number;
}

let challenges = new Map<string, Challenge>();
let verified = new Set<string>();
let serial = 0;

registerMockReset(() => {
  challenges = new Map();
  verified = new Set();
  serial = 0;
});

const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const newId = (): string => `00000000-0000-4000-8000-${String(80000 + ++serial).padStart(12, '0')}`;

const handler: MockHandler = ({ path, method, body }) => {
  if (method !== 'POST') return null;
  const b = (body ?? {}) as Record<string, unknown>;
  const email = text(b['email']).trim().toLowerCase();
  const password = text(b['password']);
  const known = password === DEMO_PASSWORD || password === REGISTERED_PASSWORDS.get(email);

  if (path === 'auth/send-otp' || path === 'auth/resend-otp') {
    const challengeId = newId();
    if (email === DEMO_OTP_EMAIL && known && !verified.has(email))
      challenges.set(challengeId, { email, attempts: 0 });
    return ok({ challengeId, message: GENERIC }, 202);
  }
  if (path === 'auth/verify-otp') {
    const challenge = challenges.get(text(b['challengeId']));
    const fail = problem(400, 'BAD_REQUEST', 'Verification could not be completed.');
    if (!challenge || challenge.email !== email || !known) return fail;
    if (challenge.attempts >= MAX_ATTEMPTS) return fail;
    challenge.attempts += 1;
    if (text(b['code']) !== DEMO_OTP_CODE) return fail;
    verified.add(email);
    challenges.delete(text(b['challengeId']));
    return ok({ verified: true });
  }
  return null;
};

registerMockHandlers(handler);
