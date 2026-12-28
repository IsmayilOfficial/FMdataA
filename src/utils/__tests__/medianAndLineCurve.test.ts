import { describe, expect, it } from 'vitest';
import { computeSeriesMedian, resolveLineCurveType } from '../visualFormatting.ts';

describe('computeSeriesMedian', () => {
  it('returns null when no finite values exist', () => {
    expect(computeSeriesMedian([])).toBeNull();
    expect(computeSeriesMedian([{ value: Number.NaN }, { value: Infinity }])).toBeNull();
  });

  it('computes the middle value for odd-length series', () => {
    expect(computeSeriesMedian([{ value: 50 }, { value: 10 }, { value: 30 }])).toBe(30);
  });

  it('averages the two middle values for even-length series and ignores non-finite values', () => {
    expect(
      computeSeriesMedian([
        { value: 100 },
        { value: 10 },
        { value: Number.NaN },
        { value: 40 },
        { value: 20 },
      ])
    ).toBe(30);
  });
});

describe('resolveLineCurveType', () => {
  it('honors explicit curve type overrides', () => {
    expect(resolveLineCurveType('monotone', false)).toBe('monotone');
    expect(resolveLineCurveType('linear', true)).toBe('linear');
    expect(resolveLineCurveType('stepAfter', false)).toBe('stepAfter');
  });

  it('falls back to monotone when trend line is enabled and linear otherwise', () => {
    expect(resolveLineCurveType(undefined, true)).toBe('monotone');
    expect(resolveLineCurveType(undefined, false)).toBe('linear');
  });
});
