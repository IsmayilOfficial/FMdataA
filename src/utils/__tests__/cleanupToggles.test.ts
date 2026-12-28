import { describe, expect, it } from 'vitest';
import { filterZeroValueItems } from '../visualFormatting.ts';

describe('filterZeroValueItems', () => {
  const sample = [
    { label: 'A', value: 100 },
    { label: 'Zero', value: 0 },
    { label: 'Neg', value: -25 },
    { label: 'Tiny', value: 1e-15 },
    { label: 'NaN', value: Number.NaN },
  ];

  it('returns the original array untouched when hideZeros is false', () => {
    expect(filterZeroValueItems(sample, false)).toBe(sample);
  });

  it('removes zero, near-zero, and non-finite entries while keeping positives and negatives', () => {
    expect(filterZeroValueItems(sample, true).map((d) => d.label)).toEqual(['A', 'Neg']);
  });
});
