import { AppError } from '../../../core/api/app-error';

export interface ManualPlanFailure {
  readonly heading: string;
  readonly message: string;
  /** Exact server error code/detail for expandable diagnostics. */
  readonly detail?: string;
  /** The inputs moved on: offer Reload, never retry by itself. */
  readonly reload: boolean;
}

/** Plain wording for the manual plan codes on develop (PlanSaveService.CreateManualPlanAsync). */
const KNOWN: Readonly<Record<string, ManualPlanFailure>> = {
  MANUAL_PLAN_VALIDATION_FAILED: {
    heading: 'The planner could not accept this layout',
    message:
      'It must sit inside your land boundary and include exactly the rooms in your requirements. Change the widths or depth and try again.',
    reload: false,
  },
  MANUAL_PLAN_GEOMETRY_REQUIRED: {
    heading: 'There is nothing to save',
    message: 'Add at least one room first.',
    reload: false,
  },
  FLOOR_SCOPE_UNSUPPORTED: {
    heading: 'One floor at a time',
    message: 'A manual plan covers the ground floor only.',
    reload: false,
  },
  CHANGE_SUMMARY_TOO_LONG: {
    heading: 'The note is too long',
    message: 'Keep the note under 500 characters.',
    reload: false,
  },
  LAND_REVISION_MISSING: {
    heading: 'Confirm your land first',
    message: 'A manual plan needs a confirmed land boundary.',
    reload: false,
  },
  REQUIREMENTS_REVISION_MISSING: {
    heading: 'Save your requirements first',
    message: 'A manual plan needs a saved requirements revision.',
    reload: false,
  },
  STALE_INPUT_REVISIONS: {
    heading: 'This changed since you opened it',
    message: 'Your land or requirements changed. Reload to start from the latest.',
    reload: true,
  },
  PLAN_ALREADY_SAVED: {
    heading: 'This plan was already saved',
    message: 'Open your plans from the project page.',
    reload: false,
  },
};

export function manualPlanFailure(error: AppError): ManualPlanFailure {
  const detail = error.message && error.message !== error.code ? error.message : undefined;
  const known = error.code ? KNOWN[error.code] : undefined;
  if (known) return { ...known, detail };
  if (error.kind === 'conflict')
    return {
      heading: 'This changed since you opened it',
      message: 'Reload to start from the latest land and requirements.',
      detail,
      reload: true,
    };
  return { heading: 'The plan was not saved', message: error.message, detail, reload: false };
}
