import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { AppError } from '../../core/api/app-error';
import { Button } from '../../shared/ui/button/button';
import { FormAlert } from '../../shared/ui/form-alert/form-alert';

export interface FailureView {
  readonly heading: string;
  readonly message: string;
  /** The record moved on since it was loaded: offer Reload and never retry automatically. */
  readonly reloadable: boolean;
}

/** Plain-language wording for the backend's machine codes (develop AdministrationStore). */
const KNOWN: Readonly<Record<string, Omit<FailureView, 'reloadable'> & { reloadable?: boolean }>> =
  {
    STALE_PROPOSAL: {
      heading: 'The live record changed',
      message:
        'This proposal is now marked Stale and nothing was applied. Ask the staff member to submit it again.',
      reloadable: true,
    },
    STALE_PROPOSAL_VERSION: { heading: 'This changed since you opened it', message: '' },
    PROPOSAL_NOT_PENDING: {
      heading: 'Already reviewed',
      message: 'This proposal was already approved, rejected or withdrawn.',
      reloadable: true,
    },
    CANNOT_REVIEW_OWN_PROPOSAL: {
      heading: 'Not allowed',
      message: 'You cannot review a proposal that you submitted.',
    },
    STALE_TASK_VERSION: { heading: 'This changed since you opened it', message: '' },
    TASK_TRANSITION_NOT_ALLOWED: {
      heading: 'That status change is not allowed',
      message: 'The task cannot move to that status from where it is now.',
      reloadable: true,
    },
    ESCALATION_REASON_REQUIRED: {
      heading: 'A reason is required',
      message: 'Add a note that explains why the task is escalated.',
    },
    ASSIGNEE_NOT_IN_MODULE: {
      heading: 'Assignee cannot take this task',
      message: 'The assignee does not have view access to that module.',
    },
    PROJECT_NOT_FOUND: { heading: 'Project not found', message: 'No project has that id.' },
    TASK_INVALID: {
      heading: 'Check the task',
      message: 'The title, assignee and module are required.',
    },
    STALE_POLICY_VERSION: { heading: 'This changed since you opened it', message: '' },
    STALE_CATALOGUE_VERSION: { heading: 'This changed since you opened it', message: '' },
    STALE_PROFILE_VERSION: { heading: 'This changed since you opened it', message: '' },
    ROW_VERSION_CONFLICT: { heading: 'This changed since you opened it', message: '' },
    CATALOGUE_VERSION_EXISTS: {
      heading: 'Version already exists',
      message: 'Choose a different version name.',
    },
    CATALOGUE_VERSION_INVALID: {
      heading: 'Invalid version name',
      message: 'The version name is not in the accepted format.',
    },
    CATALOGUE_INVALID: {
      heading: 'Invalid catalogue document',
      message: 'The document must be a catalogue with at least one room.',
    },
    CATALOGUE_VERSION_MISMATCH: {
      heading: 'Version mismatch',
      message: 'The version inside the document must match the version name.',
    },
    CATALOGUE_TOO_LARGE: { heading: 'Document too large', message: 'Shorten the document.' },
    PROVENANCE_REQUIRED: {
      heading: 'Provenance is required',
      message: 'Say where this catalogue comes from (64 characters at most).',
    },
    CATALOGUE_TRANSITION_NOT_ALLOWED: {
      heading: 'That change is not allowed',
      message: 'Only a draft can be published and only a published version can be retired.',
      reloadable: true,
    },
    PROFILE_INVALID: {
      heading: 'Check the profile',
      message: 'A display name (100 characters at most) is required.',
    },
    PROFILE_EXISTS: {
      heading: 'Profile already exists',
      message: 'This user already has an architect directory entry.',
    },
    USER_NOT_ARCHITECT: {
      heading: 'Not an architect',
      message: 'Grant the Architect role to this account first (Accounts, then the account).',
    },
    VERIFICATION_STATUS_INVALID: {
      heading: 'Invalid status',
      message: 'Choose Unverified, Verified or Rejected.',
    },
    VERIFICATION_REFERENCE_REQUIRED: {
      heading: 'A reference is required',
      message: 'Verifying needs a reference to the evidence you checked (200 characters at most).',
    },
    ARCHITECT_NOT_VERIFIED: {
      heading: 'Not verified',
      message: 'Only a verified architect can be listed in the directory.',
    },
    USER_NOT_FOUND: { heading: 'User not found', message: 'No account has that id.' },
    ENTITLEMENT_REQUEST_INVALID: {
      heading: 'Check the entitlement',
      message: 'Choose a plan. Credits cannot be negative and the duration is 1 to 3650 days.',
    },
    REGULATION_PROVIDER_UNAVAILABLE: {
      heading: 'Regulation service unavailable',
      message: 'The regulation service is not reachable. Try again later.',
    },
    REGULATION_SOURCE_UNVERIFIED: {
      heading: 'Source not verified',
      message: 'The document could not be confirmed as a known source.',
    },
    CANDIDATE_ALREADY_PUBLISHED: {
      heading: 'Already published',
      message: 'This candidate was already published and cannot change.',
      reloadable: true,
    },
    INVALID_CANDIDATE_STATE: {
      heading: 'That is not possible now',
      message: 'A rejected or published candidate cannot be verified.',
      reloadable: true,
    },
    REGULATION_JURISDICTION_UNRESOLVED: {
      heading: 'Jurisdiction is not resolved',
      message: 'The document does not support a jurisdiction for this rule yet.',
    },
    REGULATION_CONFLICT_UNRESOLVED: {
      heading: 'Conflicts remain',
      message: 'Resolve the conflicting rules before verifying this one.',
    },
    REGULATION_REVIEW_REQUIRED: {
      heading: 'Verify it first',
      message: 'Only an expert-verified candidate can be proposed for publication.',
    },
    REVIEW_REFERENCE_REQUIRED: {
      heading: 'A reference is required',
      message: 'Cite the qualified review that verified this rule.',
    },
    REASON_REQUIRED: { heading: 'A reason is required', message: 'Explain the decision.' },
    TARGET_TYPE_UNSUPPORTED: {
      heading: 'Not available for your modules',
      message: 'You cannot propose changes to that kind of record with your assigned modules.',
    },
    CHANGE_TYPE_INVALID: {
      heading: 'That kind of change is not supported',
      message: 'Choose create, update or delete. Catalogue drafts can only be created.',
    },
    TARGET_KEY_INVALID: {
      heading: 'Invalid key',
      message: 'The key is required and must be 128 characters or fewer.',
    },
    BASE_VERSION_REQUIRED: {
      heading: 'The version is required',
      message: 'An update or a delete must say which version it is based on.',
    },
    PAYLOAD_INVALID: {
      heading: 'Invalid proposed value',
      message: 'The proposed value must be valid JSON within the size limit.',
    },
    POLICY_VALUE_TOO_LARGE: { heading: 'Value too large', message: 'Shorten the proposed value.' },
    CONSTRAINT_KEY_INVALID: {
      heading: 'Invalid constraint key',
      message:
        'Use 3 to 128 lowercase letters, digits, dots, dashes or underscores, starting with a letter or digit.',
    },
    CONSTRAINT_DOCUMENT_INVALID: {
      heading: 'Invalid constraint document',
      message: 'The document does not match the constraint set format.',
    },
    CONSTRAINT_PAYLOAD_TOO_LARGE: {
      heading: 'Document too large',
      message: 'Shorten the document.',
    },
    TASK_NOT_ACTIVE: {
      heading: 'The task is finished',
      message: 'Only open, in-progress or escalated tasks allow a project review.',
      reloadable: true,
    },
    TASK_HAS_NO_PROJECT: {
      heading: 'No project on this task',
      message: 'This task is not linked to a project.',
    },
    PURPOSE_REQUIRED: {
      heading: 'A purpose is required',
      message: 'Say why you are reviewing this project. It is recorded in the audit log.',
    },
    NOTE_INVALID: {
      heading: 'Check the note',
      message: 'A note is required and must be 2000 characters or fewer.',
    },
    NOTE_TOO_LONG: { heading: 'Note too long', message: 'Shorten the note.' },
    POLICY_KEY_INVALID: {
      heading: 'Invalid policy key',
      message:
        'Use 3 to 64 lowercase letters, digits, dots, dashes or underscores, starting with a letter or digit.',
    },
    POLICY_VALUE_INVALID: {
      heading: 'Invalid policy value',
      message: 'The value must be valid JSON within the size limit.',
    },
  };

/** Turns an AppError from an admin write into a heading, a message and whether Reload applies. */
export function failureView(error: AppError, fallbackHeading: string): FailureView {
  const known = error.code ? KNOWN[error.code] : undefined;
  if (known) {
    const stale = known.message === '';
    return {
      heading: known.heading,
      message: stale ? 'Reload to see the latest state, then try again.' : known.message,
      reloadable: stale || known.reloadable === true,
    };
  }
  if (error.kind === 'conflict') {
    return {
      heading: 'This changed since you opened it',
      message: 'Reload to see the latest state, then try again.',
      reloadable: true,
    };
  }
  return { heading: fallbackHeading, message: error.message, reloadable: false };
}

/** Failure alert for an admin write, with Reload when the record is stale. */
@Component({
  selector: 'bm-admin-failure',
  imports: [Button, FormAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-failure.html',
  styleUrl: './admin-failure.css',
})
export class AdminFailure {
  readonly error = input<AppError | null>(null);
  readonly heading = input('The change was not saved');
  readonly reload = output<void>();

  protected readonly view = computed(() => {
    const e = this.error();
    return e ? failureView(e, this.heading()) : null;
  });
}
