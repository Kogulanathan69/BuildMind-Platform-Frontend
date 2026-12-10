import { readableExcerpt } from './assistant-api';

describe('readable regulation excerpt', () => {
  it('drops Sinhala runs, broken characters and dot leaders from extracted text', () => {
    expect(readableExcerpt('ශ්‍රී ලංකා  12.4 Rear space .......... shall be\n\n2.3 m � min.')).toBe(
      '12.4 Rear space … shall be 2.3 m min.',
    );
  });

  it('keeps nothing when too little can be read', () => {
    expect(readableExcerpt('ශ්‍රී ලංකා 12.')).toBe('');
  });

  it('cuts a long passage at a word', () => {
    const text = readableExcerpt('setback '.repeat(100));
    expect(text.length).toBeLessThanOrEqual(281);
    expect(text.endsWith('setback…')).toBe(true);
  });
});
