import { AppError } from '../../../core/api/app-error';
import { editFailure } from './plan-edit-messages';

const refused = (codes: string[]) =>
  new AppError({
    kind: 'validation',
    message: 'Unprocessable Entity',
    code: 'VALIDATION_EVIDENCE_INVALID',
    reasons: codes.map((code) => ({ code })),
  });

describe('editFailure', () => {
  it('explains a refused edit from the validation codes', () => {
    const failure = editFailure(refused(['ROOM_OUTSIDE_PARCEL', 'ROOMS_OVERLAP']));

    expect(failure.message).toContain('outside your land boundary');
    expect(failure.message).toContain('overlap another room');
    expect(failure.message).not.toContain('Unprocessable');
    expect(failure.technical).toBe('ROOM_OUTSIDE_PARCEL, ROOMS_OVERLAP');
  });

  it('never shows the bare status text when the server gives no codes', () => {
    expect(editFailure(refused([])).message).not.toContain('Unprocessable');
  });
});
