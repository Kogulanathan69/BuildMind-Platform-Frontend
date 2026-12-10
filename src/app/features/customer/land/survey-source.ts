import type { SurveySummary } from '../customer-api';

export interface UsableSurvey {
  readonly surveyId: string;
  readonly fileName: string;
  readonly uploadedAtUtc: string;
}
export interface SurveyChoices {
  readonly kind: 'NONE' | 'ONE' | 'SEVERAL';
  /** Finished surveys, newest first. */
  readonly surveys: readonly UsableSurvey[];
  /** The survey the current land came from; shown as a hint only. Never chosen on the customer's behalf. */
  readonly suggested?: string;
}

/**
 * Which surveys the boundary can be drawn on. Only finished readings qualify. A document uploaded twice counts once (the
 * newest copy). With more than one different document the customer chooses: an older or conflicting survey is never
 * picked silently.
 */
export function surveyChoices(
  items: readonly SurveySummary[],
  currentLandSurveyId: string | null,
): SurveyChoices {
  const seen = new Set<string>();
  const surveys: UsableSurvey[] = [];
  const finished = items
    .filter((s) => !!s.surveyId && (s.status ?? '').toLowerCase() === 'completed')
    .sort((a, b) => (b.uploadedAtUtc ?? '').localeCompare(a.uploadedAtUtc ?? ''));
  for (const s of finished) {
    const key = s.sha256Hash ? `h:${s.sha256Hash}` : `id:${s.surveyId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    surveys.push({
      surveyId: s.surveyId as string,
      fileName: s.originalFileName ?? 'Survey document',
      uploadedAtUtc: s.uploadedAtUtc ?? '',
    });
  }
  if (surveys.length === 0) return { kind: 'NONE', surveys: [] };
  if (surveys.length === 1) return { kind: 'ONE', surveys };
  const suggested =
    currentLandSurveyId && surveys.some((s) => s.surveyId === currentLandSurveyId)
      ? currentLandSurveyId
      : undefined;
  return suggested ? { kind: 'SEVERAL', surveys, suggested } : { kind: 'SEVERAL', surveys };
}
