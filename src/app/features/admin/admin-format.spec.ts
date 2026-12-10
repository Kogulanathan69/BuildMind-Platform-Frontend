import { formatWhen, parseUtc, readable, shortId, statusTone } from './admin-format';

describe('admin formatting', () => {
  it('turns raw enum and event names into readable text', () => {
    expect(readable('GENERATION_JOB')).toBe('Generation job');
    expect(readable('admin.account.created')).toBe('Admin account created');
    expect(readable('MYSQL')).toBe('MySQL');
    expect(readable(null)).toBe('');
  });

  it('shortens long identifiers but keeps short ones', () => {
    expect(shortId('0f3a9c1e-1111-4222-8333-444455556666')).toBe('0f3a9c1e…6666');
    expect(shortId('abc')).toBe('abc');
    expect(shortId(null)).toBe('—');
  });

  it('maps statuses to tones and leaves unknown words neutral', () => {
    expect(statusTone('SUCCEEDED')).toBe('success');
    expect(statusTone('FAILED')).toBe('danger');
    expect(statusTone('PENDING')).toBe('warning');
    expect(statusTone('SOMETHING_ELSE')).toBe('neutral');
  });

  it('treats timestamps without a zone as UTC and rejects garbage', () => {
    expect(parseUtc('2026-01-02T03:04:05')?.toISOString()).toBe('2026-01-02T03:04:05.000Z');
    expect(parseUtc('not a date')).toBeNull();
    expect(formatWhen('')).toBe('—');
  });
});
