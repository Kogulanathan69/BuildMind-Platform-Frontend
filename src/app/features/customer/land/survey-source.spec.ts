import { describe, expect, it } from 'vitest';
import { surveyChoices } from './survey-source';

const s = (
  surveyId: string,
  status: string,
  uploadedAtUtc: string,
  sha256Hash: string | null = null,
) => ({
  surveyId,
  status,
  uploadedAtUtc,
  sha256Hash,
  originalFileName: `${surveyId}.pdf`,
});

describe('surveyChoices', () => {
  it('offers nothing when no survey has finished processing', () => {
    expect(
      surveyChoices(
        [s('a', 'Processing', '2026-12-01T00:00:00Z'), s('b', 'Failed', '2026-12-02T00:00:00Z')],
        null,
      ),
    ).toEqual({
      kind: 'NONE',
      surveys: [],
    });
    expect(surveyChoices([], null).kind).toBe('NONE');
  });

  it('offers one finished survey directly', () => {
    const r = surveyChoices(
      [s('a', 'Completed', '2026-12-01T00:00:00Z'), s('b', 'Failed', '2026-12-02T00:00:00Z')],
      null,
    );
    expect(r.kind).toBe('ONE');
    expect(r.surveys.map((x) => x.surveyId)).toEqual(['a']);
  });

  it('asks the customer to choose when several finished surveys exist and never picks one silently', () => {
    const r = surveyChoices(
      [
        s('old', 'Completed', '2026-12-01T00:00:00Z'),
        s('new', 'Completed', '2026-12-03T00:00:00Z'),
      ],
      null,
    );
    expect(r.kind).toBe('SEVERAL');
    expect(r.surveys.map((x) => x.surveyId)).toEqual(['new', 'old']);
    expect(r.suggested).toBeUndefined();
  });

  it('treats re-uploads of the same document as one survey, keeping the newest', () => {
    const r = surveyChoices(
      [
        s('a', 'Completed', '2026-12-01T00:00:00Z', 'h1'),
        s('b', 'Completed', '2026-12-02T00:00:00Z', 'h1'),
      ],
      null,
    );
    expect(r.kind).toBe('ONE');
    expect(r.surveys.map((x) => x.surveyId)).toEqual(['b']);
  });

  it('marks the survey the current land came from, but still lets the customer choose', () => {
    const r = surveyChoices(
      [
        s('old', 'Completed', '2026-12-01T00:00:00Z', 'h1'),
        s('new', 'Completed', '2026-12-03T00:00:00Z', 'h2'),
      ],
      'old',
    );
    expect(r.kind).toBe('SEVERAL');
    expect(r.suggested).toBe('old');
  });
});
