import { describe, expect, it } from 'vitest';
import { computeGaugeMetrics } from '../visualFormatting.ts';

describe('computeGaugeMetrics', () => {
  it('defaults min to 0 and max to target when overrides are omitted', () => {
    const result = computeGaugeMetrics(50, 100);
    expect(result).toEqual({
      min: 0,
      max: 100,
      target: 100,
      ratio: 0.5,
      pctOfTarget: 50,
      achieved: 50,
      remaining: 50,
    });
  });

  it('respects custom min and max bounds including negative minimums', () => {
    const result = computeGaugeMetrics(0, 50, -100, 100);
    expect(result.min).toBe(-100);
    expect(result.max).toBe(100);
    expect(result.ratio).toBe(0.5);
    expect(result.achieved).toBe(100);
    expect(result.remaining).toBe(100);
    expect(result.pctOfTarget).toBeCloseTo(66.6667, 3);
  });

  it('falls back safely when maxOverride is not greater than minOverride', () => {
    const result = computeGaugeMetrics(60, 100, 50, 40);
    expect(result.min).toBe(50);
    expect(result.max).toBe(100);
    expect(result.ratio).toBeCloseTo(0.2, 5);
  });

  it('clamps fill ratio between 0 and 1 when value is outside bounds', () => {
    expect(computeGaugeMetrics(-20, 100, 0, 100).ratio).toBe(0);
    expect(computeGaugeMetrics(150, 100, 0, 100).ratio).toBe(1);
    expect(computeGaugeMetrics(150, 100, 0, 100).pctOfTarget).toBe(150);
  });
});
