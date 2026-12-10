import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import * as z from 'zod/mini';
import { ApiClient } from '../../core/api/api-client';
import { AUTH_CONTRACTS } from '../../core/auth/auth.contracts';

/** The facts develop's `EmailOtpCodec` defines. The page shows them; the server enforces them. */
export const OTP_LENGTH = 6;
export const OTP_EXPIRY_MINUTES = 5;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;

const sendSchema = z.object({ challengeId: z.string(), message: z.string() });
const verifySchema = z.object({ verified: z.boolean() });

/** Six digits and nothing else. */
export const isWellFormedCode = (code: string): boolean => /^[0-9]{6}$/.test(code);

/**
 * Email verification with a six-digit code (`/auth/send-otp`, `/auth/resend-otp`, `/auth/verify-otp`).
 * All three are anonymous and take the account's email and password, because the account is not
 * signed in yet. The server never says whether an account exists.
 */
@Injectable({ providedIn: 'root' })
export class EmailOtpApi {
  private readonly api = inject(ApiClient);

  /** Starts (or restarts) a challenge. The reply is the same whether or not an account exists. */
  send(
    email: string,
    password: string,
    resend: boolean,
  ): Observable<{ challengeId: string; message: string }> {
    const contract = resend ? AUTH_CONTRACTS.emailOtpResend : AUTH_CONTRACTS.emailOtpSend;
    return this.api.post(
      resend ? 'api/v1/auth/resend-otp' : 'api/v1/auth/send-otp',
      { email: email.trim(), password },
      sendSchema,
      { contractId: contract.id, suppressSessionExpiry: true },
    );
  }

  verify(email: string, password: string, challengeId: string, code: string): Observable<boolean> {
    return this.api
      .post(
        'api/v1/auth/verify-otp',
        { email: email.trim(), password, challengeId, code },
        verifySchema,
        { contractId: AUTH_CONTRACTS.emailOtpVerify.id, suppressSessionExpiry: true },
      )
      .pipe(map((r) => r.verified));
  }
}
