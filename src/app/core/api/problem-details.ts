import * as z from 'zod/mini';

/**
 * RFC 9457 ProblemDetails, as produced by ASP.NET Core (`ValidationProblemDetails` adds `errors`).
 * ASSUMPTION — pending verification with the backend team (see docs/contract-register.md).
 * Parsing is lenient: unknown or missing fields never break error handling.
 */
export const problemDetailsSchema = z.looseObject({
  type: z.optional(z.string()),
  title: z.optional(z.string()),
  status: z.optional(z.number()),
  detail: z.optional(z.string()),
  instance: z.optional(z.string()),
  traceId: z.optional(z.string()),
  /** Stable machine code from the backend (`code` extension), e.g. PERMISSION_DENIED. */
  code: z.optional(z.string()),
  /** The specific domain reason behind a generic `code` (e.g. GENERATION_UNSUCCESSFUL -> INSUFFICIENT_DIVERSITY). */
  reasonCode: z.optional(z.string()),
  /** Plain-language reasons the backend gives for a refusal (e.g. the planner's or the instruction parser's). */
  reasons: z.optional(
    z.array(z.looseObject({ code: z.string(), message: z.optional(z.string()) })),
  ),
  /** A plain-language explanation of a refusal, written from the plan's real data (never contains secrets). */
  explanation: z.optional(z.string()),
  /** The single command a proposal was turned into, when the refusal came after parsing (numbers are server-computed). */
  proposedCommand: z.optional(
    z.looseObject({
      commandType: z.string(),
      targetId: z.nullish(z.string()),
      payload: z.optional(z.record(z.string(), z.unknown())),
    }),
  ),
  errors: z.optional(z.record(z.string(), z.array(z.string()))),
});

export type ProblemDetails = z.infer<typeof problemDetailsSchema>;

export function parseProblemDetails(body: unknown): ProblemDetails | null {
  const result = problemDetailsSchema.safeParse(body);
  return result.success ? result.data : null;
}

/** ASP.NET uses PascalCase keys ("Email"); forms use camelCase ("email"). */
export function toControlName(key: string): string {
  const last = key.split('.').pop() ?? key;
  return last.length ? last.charAt(0).toLowerCase() + last.slice(1) : last;
}
