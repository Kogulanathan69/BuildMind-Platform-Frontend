import { displayMeasure } from './area.pipe';

describe('displayMeasure', () => {
  it('removes floating-point noise without changing the meaning', () => {
    expect(displayMeasure(399.999984)).toBe('400');
    expect(displayMeasure(239.99999039999997)).toBe('240');
    expect(displayMeasure(270.0)).toBe('270');
    expect(displayMeasure(44.25000000000001)).toBe('44.25');
    expect(displayMeasure(12.345, 1)).toBe('12.3');
  });

  it('shows a dash for missing values', () => {
    expect(displayMeasure(null)).toBe('—');
    expect(displayMeasure(undefined)).toBe('—');
    expect(displayMeasure(Number.NaN)).toBe('—');
  });
});
