import { AppError } from '../../../../core/api/app-error';

/** What the assistant says when the server or the planner declines a request, in plain words. */
export interface Explanation {
  readonly text: string;
  /**
   * `infeasible`: the request was understood and the planner refused the geometry (alternatives may exist).
   * `clarify`: the request was not specific enough for the parser.
   * `stale`: the plan moved on since the question was asked.
   * `unavailable`: nothing was checked; try again.
   * `unsupported`: outside what can be done here.
   */
  readonly kind: 'infeasible' | 'clarify' | 'stale' | 'unavailable' | 'unsupported' | 'other';
}

/** Planner refusals about the shape of the result, as opposed to problems with how the request was worded. */
export const GEOMETRY_REFUSALS: ReadonlySet<string> = new Set([
  'OPENING_NO_LONGER_FITS_WALL',
  'ROOMS_OVERLAP',
  'GEOMETRY_OVERLAP',
  'OUTSIDE_LAND_BOUNDARY',
  'UNSUPPORTED_TOPOLOGY',
  'NORMALIZE_NON_RECTANGULAR_ROOM',
  'CIRCULATION_ROOM_UNREACHABLE',
  'BATHROOM_PASS_THROUGH',
  'CORRIDOR_TOO_NARROW',
  'NO_ENTRANCE',
  'INVALID_OPENING_POSITION',
  'INVALID_EDIT_PAYLOAD',
  'INVALID_DEPENDENCY_RESPONSE',
  'EDIT_CANDIDATE_REJECTED',
]);

const WHY: Readonly<Record<string, string>> = {
  OPENING_NO_LONGER_FITS_WALL:
    'a door or window on one of the walls that would move no longer fits on its wall',
  ROOMS_OVERLAP: 'the rooms around it would overlap',
  GEOMETRY_OVERLAP: 'the rooms around it would overlap',
  OUTSIDE_LAND_BOUNDARY: 'part of the plan would end up outside your land',
  UNSUPPORTED_TOPOLOGY:
    'it shares walls with its neighbours in a way the planner cannot adjust automatically',
  NORMALIZE_NON_RECTANGULAR_ROOM: 'only rectangular rooms can be resized in this plan',
  CIRCULATION_ROOM_UNREACHABLE: 'a room could no longer be reached through doors',
  BATHROOM_PASS_THROUGH: 'a room could only be reached by walking through a bathroom',
  CORRIDOR_TOO_NARROW: 'the hallway would become too narrow',
  NO_ENTRANCE: 'the plan would be left without an entrance',
  INVALID_OPENING_POSITION: 'a door or window would no longer sit on its wall',
  INVALID_EDIT_PAYLOAD: 'the change produced sizes the planner cannot use',
  INVALID_DEPENDENCY_RESPONSE: 'the planner could not accept the result',
  EDIT_CANDIDATE_REJECTED: 'the planner could not accept the result',
};

export function explainProposalFailure(error: AppError, roomName?: string): Explanation {
  const code = error.reasonCode ?? error.code ?? '';
  const reason = error.reasons[0];
  const who = roomName ?? 'that room';

  if (
    error.kind === 'conflict' ||
    ['STALE_BASE_REVISION', 'REVISION_CONFLICT', 'CANDIDATE_BINDING_MISMATCH'].includes(code)
  ) {
    return {
      kind: 'stale',
      text: 'Your plan has changed since I last looked at it, so I did not check or save anything. Reload the plan and ask me again.',
    };
  }
  if (error.kind === 'rate-limited')
    return {
      kind: 'unavailable',
      text: 'I am being asked to check changes too quickly. Nothing was changed. Wait a moment and try again.',
    };
  if (
    ['timeout', 'network', 'offline', 'server'].includes(error.kind) ||
    code === 'DEPENDENCY_UNAVAILABLE' ||
    code === 'DEPENDENCY_TIMEOUT'
  )
    return {
      kind: 'unavailable',
      text: 'The planner did not answer, so nothing was checked and nothing was changed. Please try again in a moment.',
    };
  if (code === 'AI_PROVIDER_NOT_CONFIGURED' || code === 'AI_PROVIDER_UNAVAILABLE')
    return {
      kind: 'unavailable',
      text: 'The editing assistant is not available right now. Nothing was changed.',
    };
  if (error.kind === 'unauthorized' || error.kind === 'forbidden' || error.kind === 'not-found')
    return {
      kind: 'other',
      text: 'I could not reach this plan with your account. Nothing was changed.',
    };

  switch (code) {
    case 'AMBIGUOUS_TARGET':
    case 'TARGET_NOT_FOUND':
    case 'AMOUNT_REQUIRED':
    case 'DIRECTION_NOT_APPLICABLE':
      return {
        kind: 'clarify',
        text: reason?.message ?? 'I need a little more detail to do that.',
      };
    case 'AMOUNT_OUT_OF_RANGE':
      return {
        kind: 'clarify',
        text: `${reason?.message ?? 'That amount is outside what I can propose.'} Try a smaller change.`,
      };
    case 'INSTRUCTION_NOT_SUPPORTED':
      return {
        kind: 'unsupported',
        text: `I can’t do that yet. ${reason?.message ?? ''}`.trim(),
      };
    default:
  }
  if (GEOMETRY_REFUSALS.has(code)) {
    const why = WHY[code] ?? 'the planner could not accept the result';
    // The server's own explanation (grounded in this plan, in the customer's language) wins when it sent one.
    if (error.explanation) return { kind: 'infeasible', text: error.explanation };
    return {
      kind: 'infeasible',
      text: `I can’t make that change to ${who} as asked: ${why}. Your plan was not changed.`,
    };
  }
  return {
    kind: 'other',
    text: 'The planner could not complete that request. Nothing was changed.',
  };
}
