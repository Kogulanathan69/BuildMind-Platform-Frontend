import { describe, expect, it } from 'vitest';
import { AppError } from '../../../../core/api/app-error';
import { voiceFailure } from './voice-session';

const limited = (code: string) =>
  new AppError({ kind: 'rate-limited', status: 429, message: 'x', code });

describe('voiceFailure', () => {
  it('says the speech service is busy when the provider throttles, not that a limit was used up', () => {
    const text = voiceFailure(limited('VOICE_PROVIDER_RATE_LIMITED'));
    expect(text).toContain('busy');
    expect(text).not.toContain('usage limit');
  });

  it('does not claim to know which one when the refusal has no code', () => {
    const text = voiceFailure(new AppError({ kind: 'rate-limited', status: 429, message: 'x' }));
    expect(text).toContain('busy or');
  });

  it('keeps the usage limit message for the hourly allowance', () => {
    expect(voiceFailure(limited('VOICE_QUOTA_EXCEEDED'))).toContain('usage limit');
  });
});
