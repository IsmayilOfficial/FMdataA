import { describe, expect, it } from 'vitest';
import {
  computeContributionTotal,
  computeValueContributionPercent,
  formatContributionPercent,
} from '../visualFormatting.ts';

describe('tooltip contribution percentage helpers', () => {
  it('sums only finite positive values for contribution denominators', () => {
    expect(computeContributionTotal([100, 250, 150])).toBe(500);
    expect(computeContributionTotal([100, -40, 0, Number.NaN, Infinity, 50])).toBe(150);
    expect(computeContributionTotal([-10, -20, 0])).toBe(0);
    expect(computeContributionTotal([])).toBe(0);
  });

  it('computes percentage contributions safely for valid non-negative inputs', () => {
    expect(computeValueContributionPercent(25, 100)).toBe(25);
    expect(computeValueContributionPercent(0, 200)).toBe(0);
    expect(computeValueContributionPercent(1, 3)).toBeCloseTo(33.3333, 3);
    expect(computeValueContributionPercent(0.05, 100)).toBeCloseTo(0.05, 5);
  });

  it('returns null when values are negative, totals are non-positive, or inputs are non-finite', () => {
    expect(computeValueContributionPercent(-10, 100)).toBeNull();
    expect(computeValueContributionPercent(50, 0)).toBeNull();
    expect(computeValueContributionPercent(50, -100)).toBeNull();
    expect(computeValueContributionPercent(Number.NaN, 100)).toBeNull();
    expect(computeValueContributionPercent(50, Number.POSITIVE_INFINITY)).toBeNull();
  });

  it('formats contribution percentages cleanly including sub-0.1% boundary', () => {
    expect(formatContributionPercent(0)).toBe('0.0%');
    expect(formatContributionPercent(-2)).toBe('0.0%');
    expect(formatContributionPercent(Number.NaN)).toBe('0.0%');
    expect(formatContributionPercent(0.04)).toBe('<0.1%');
    expect(formatContributionPercent(0.099)).toBe('<0.1%');
    expect(formatContributionPercent(0.1)).toBe('0.1%');
    expect(formatContributionPercent(24.64)).toBe('24.6%');
    expect(formatContributionPercent(100)).toBe('100.0%');
  });
});
