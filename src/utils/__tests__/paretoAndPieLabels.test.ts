import { describe, expect, it } from 'vitest';
import { computeParetoSeries, formatPieSliceLabel } from '../visualFormatting.ts';

describe('computeParetoSeries', () => {
  it('returns an empty array for empty input', () => {
    expect(computeParetoSeries([])).toEqual([]);
  });

  it('returns 0% for every item when all values are zero', () => {
    const result = computeParetoSeries([
      { label: 'A', value: 0 },
      { label: 'B', value: 0 },
    ]);
    expect(result.map((d) => d.paretoPct)).toEqual([0, 0]);
  });

  it('computes cumulative percentages reaching 100% on the final item', () => {
    const result = computeParetoSeries([
      { label: 'A', value: 50 },
      { label: 'B', value: 30 },
      { label: 'C', value: 20 },
    ]);
    expect(result.map((d) => d.paretoPct)).toEqual([50, 80, 100]);
  });

  it('ignores negative and non-finite values when computing positive cumulative share', () => {
    const result = computeParetoSeries([
      { label: 'A', value: 80 },
      { label: 'B', value: -25 },
      { label: 'C', value: Number.NaN },
      { label: 'D', value: 20 },
    ]);
    expect(result.map((d) => d.paretoPct)).toEqual([80, 80, 80, 100]);
  });

  it('returns 0% when all values are negative', () => {
    const result = computeParetoSeries([
      { label: 'A', value: -10 },
      { label: 'B', value: -5 },
    ]);
    expect(result.map((d) => d.paretoPct)).toEqual([0, 0]);
  });

  it('clamps floating-point totals cleanly to 100% on the final item', () => {
    const result = computeParetoSeries([
      { label: 'A', value: 1 / 3 },
      { label: 'B', value: 1 / 3 },
      { label: 'C', value: 1 / 3 },
    ]);
    expect(result[2].paretoPct).toBe(100);
  });
});

describe('formatPieSliceLabel', () => {
  it('returns empty string when both toggles are off', () => {
    expect(formatPieSliceLabel('$1.2K', 0.35, false, false)).toBe('');
  });

  it('shows percent only when showPercent is enabled', () => {
    expect(formatPieSliceLabel('$1.2K', 0.356, false, true)).toBe('36%');
  });

  it('shows value only when showValue is enabled', () => {
    expect(formatPieSliceLabel('$1.2K', 0.356, true, false)).toBe('$1.2K');
  });

  it('combines value and rounded percent when both are enabled', () => {
    expect(formatPieSliceLabel('$1.2K', 0.356, true, true)).toBe('$1.2K (36%)');
  });

  it('suppresses tiny slices below the 4% threshold', () => {
    expect(formatPieSliceLabel('$100', 0.039, true, true)).toBe('');
    expect(formatPieSliceLabel('$100', 0.02, false, true)).toBe('');
    expect(formatPieSliceLabel('$100', undefined, false, true)).toBe('');
  });

  it('renders slices at or above the 4% threshold', () => {
    expect(formatPieSliceLabel('$400', 0.04, false, true)).toBe('4%');
  });
});
