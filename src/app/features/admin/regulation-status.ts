import { BadgeTone } from '../../shared/ui/badge/badge';

/** Review statuses a rule candidate can have (develop RegulationRuleCandidateStore). */
export const REVIEW_STATUSES = [
  'PENDING_REVIEW',
  'NEEDS_CORRECTION',
  'EXPERT_VERIFIED',
  'REJECTED',
  'PUBLISHED',
] as const;

const TONES: Readonly<Record<string, BadgeTone>> = {
  PENDING_REVIEW: 'info',
  NEEDS_CORRECTION: 'warning',
  EXPERT_VERIFIED: 'success',
  REJECTED: 'danger',
  PUBLISHED: 'accent',
};

export const reviewTone = (status: string): BadgeTone => TONES[status] ?? 'neutral';

/** Verifying and rejecting are possible until a candidate is rejected or published. */
export const canReview = (status: string): boolean =>
  status === 'PENDING_REVIEW' || status === 'NEEDS_CORRECTION' || status === 'EXPERT_VERIFIED';

/** Only an expert-verified candidate can be proposed for publication. */
export const canPropose = (status: string): boolean => status === 'EXPERT_VERIFIED';
