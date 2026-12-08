import { AppError } from '../../../core/api/app-error';

export interface EditFailure {
  readonly heading: string;
  readonly message: string;
  /** The plan moved on or the preview is gone: offer Reload, never retry automatically. */
  readonly reloadable: boolean;
}

/** Plain-language wording for the plan editor's backend codes (develop PlanEditorErrorCodes). */
const KNOWN: Readonly<Record<string, Omit<EditFailure, 'reloadable'> & { reloadable?: boolean }>> =
  {
    INVALID_EDIT_COMMAND: {
      heading: 'That edit is not valid',
      message: 'The edit does not match what the planner accepts. Check the numbers and try again.',
    },
    INVALID_EDIT_PAYLOAD: {
      heading: 'That edit is not valid',
      message: 'The edit produced numbers the planner cannot use. Try a smaller change.',
    },
    UNSUPPORTED_EDIT_OPERATION: {
      heading: 'Not supported yet',
      message: 'The planner cannot do that kind of edit.',
    },
    GEOMETRY_OVERLAP: {
      heading: 'Rooms would overlap',
      message: 'This edit would make rooms overlap. Move or resize by a smaller amount.',
    },
    OUTSIDE_LAND_BOUNDARY: {
      heading: 'Outside your land',
      message: 'This edit would put part of the plan outside the land boundary.',
    },
    INVALID_OPENING_POSITION: {
      heading: 'The opening does not fit',
      message: 'A door or window must stay on its wall. Move it or make it narrower.',
    },
    UNSUPPORTED_TOPOLOGY: {
      heading: 'This shape cannot be changed that way',
      message:
        'Rooms that share a wall with a neighbour can only be changed in simple cases. Try a smaller change, or edit the neighbour instead.',
    },
    INVALID_GEOMETRY_REFERENCE: {
      heading: 'The edit refers to something that is not there',
      message: 'A wall or room in the edit does not match the plan. Reload the plan and try again.',
      reloadable: true,
    },
    DUPLICATE_ENTITY_ID: {
      heading: 'Something with that id already exists',
      message: 'Please try the edit again.',
    },
    ROOM_NOT_FOUND: {
      heading: 'Room not found',
      message: 'That room is not in this plan any more.',
      reloadable: true,
    },
    WALL_NOT_FOUND: {
      heading: 'Wall not found',
      message: 'That wall is not in this plan any more.',
      reloadable: true,
    },
    OPENING_NOT_FOUND: {
      heading: 'Door or window not found',
      message: 'That opening is not in this plan any more.',
      reloadable: true,
    },
    FLOOR_NOT_FOUND: {
      heading: 'Floor not found',
      message: 'That floor is not in this plan.',
      reloadable: true,
    },
    REVISION_CONFLICT: {
      heading: 'This changed since you opened it',
      message: '',
      reloadable: true,
    },
    CANDIDATE_BINDING_MISMATCH: {
      heading: 'This changed since you opened it',
      message: 'The land or requirements changed while you were editing.',
      reloadable: true,
    },
    LAND_REVISION_CHANGED: {
      heading: 'The land changed',
      message: 'Your land details changed after this preview was made.',
      reloadable: true,
    },
    REQUIREMENT_REVISION_CHANGED: {
      heading: 'Your requirements changed',
      message: 'Your requirements changed after this preview was made.',
      reloadable: true,
    },
    CANDIDATE_EXPIRED: {
      heading: 'The preview expired',
      message: 'Previews only last a short time. Make the edit again to get a fresh one.',
    },
    CANDIDATE_ALREADY_APPLIED: {
      heading: 'Already applied',
      message: 'This preview was already applied.',
      reloadable: true,
    },
    CANDIDATE_ALREADY_REJECTED: {
      heading: 'Already rejected',
      message: 'This preview was already rejected.',
    },
    CANDIDATE_NOT_FOUND: {
      heading: 'The preview is gone',
      message: 'Make the edit again to get a fresh preview.',
    },
    CANDIDATE_TAMPERED: {
      heading: 'The preview could not be trusted',
      message: 'The preview did not match what the planner produced. It was not applied.',
    },
    BLOCKING_VALIDATION_ISSUES: {
      heading: 'The edit has blocking problems',
      message: 'The planner found problems that must be fixed. This edit cannot be applied.',
    },
    INVALID_DEPENDENCY_RESPONSE: {
      heading: 'The planner returned an invalid response',
      message: 'The preview could not be verified. Your saved plan has not changed.',
    },
    EDIT_CANDIDATE_REJECTED: {
      heading: 'The planner rejected this edit',
      message:
        'Check the selected geometry and try a different edit. Your saved plan has not changed.',
    },
    WARNING_ACKNOWLEDGEMENT_REQUIRED: {
      heading: 'Please acknowledge the warnings',
      message: 'Tick the box to confirm you understand this remains a preliminary layout.',
    },
    VALIDATION_UNAVAILABLE: {
      heading: 'The planner could not check this edit',
      message: 'The validation service is busy. Try again in a moment.',
    },
    DEPENDENCY_UNAVAILABLE: {
      heading: 'The planner is not available',
      message: 'Try again in a moment.',
    },
    DEPENDENCY_TIMEOUT: {
      heading: 'The planner took too long',
      message: 'Try again in a moment.',
    },
    UNAUTHORIZED_PROJECT_ACCESS: {
      heading: 'Not allowed',
      message: 'You cannot edit this plan.',
    },
  };

/** Turns an edit failure into a heading, a message and whether Reload applies. */
export function editFailure(
  error: AppError,
  fallbackHeading = 'The edit could not be previewed',
): EditFailure {
  const known = error.code ? KNOWN[error.code] : undefined;
  if (known) {
    const stale = known.message === '';
    return {
      heading: known.heading,
      message: stale ? 'Reload to see the latest plan, then edit again.' : known.message,
      reloadable: stale || known.reloadable === true,
    };
  }
  if (error.kind === 'conflict')
    return {
      heading: 'This changed since you opened it',
      message: 'Reload to see the latest plan, then edit again.',
      reloadable: true,
    };
  return { heading: fallbackHeading, message: error.message, reloadable: false };
}
