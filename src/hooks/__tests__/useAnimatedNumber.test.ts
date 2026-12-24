import { describe, expect, it } from 'vitest';
import { easeOutCubic, interpolateNumber } from '../useAnimatedNumber';

describe('useAnimatedNumber math helpers', () => {
  it('computes bounded easeOutCubic progression', () => {
    expect(easeOutCubic(-0.2)).toBe(0);
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 6);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(1.5)).toBe(1);
  });

  it('interpolates between positive, negative, and non-finite bounds safely', () => {
    expect(interpolateNumber(0, 1000, 0.5)).toBe(500);
    expect(interpolateNumber(1200, 400, 0.25)).toBe(1000);
    expect(interpolateNumber(-50, 50, 0.5)).toBe(0);
    expect(interpolateNumber(Number.NaN, 200, 0.5)).toBe(100);
    expect(Number.isNaN(interpolateNumber(0, Number.NaN, 0.5))).toBe(true);
  });
});
