import { describe, expect, it } from 'vitest';
import {
  classifyScatterQuadrant,
  computeFunnelConversions,
  computeScatterQuadrantMeans,
} from '../visualFormatting.ts';

describe('computeScatterQuadrantMeans', () => {
  it('returns null when fewer than 2 valid finite points exist', () => {
    expect(computeScatterQuadrantMeans([])).toBeNull();
    expect(computeScatterQuadrantMeans([{ x: 10, y: 20 }])).toBeNull();
    expect(
      computeScatterQuadrantMeans([
        { x: 10, y: 20 },
        { x: Number.NaN, y: 30 },
      ])
    ).toBeNull();
  });

  it('computes mean X and mean Y ignoring non-finite points', () => {
    const result = computeScatterQuadrantMeans([
      { x: 10, y: 100 },
      { x: 20, y: 200 },
      { x: 30, y: 300 },
      { x: Number.POSITIVE_INFINITY, y: 999 },
    ]);
    expect(result).toEqual({ meanX: 20, meanY: 200 });
  });
});

describe('classifyScatterQuadrant', () => {
  it('classifies coordinates into the four quadrants relative to the means', () => {
    expect(classifyScatterQuadrant(25, 250, 20, 200)).toBe('High / High');
    expect(classifyScatterQuadrant(25, 150, 20, 200)).toBe('High / Low');
    expect(classifyScatterQuadrant(15, 250, 20, 200)).toBe('Low / High');
    expect(classifyScatterQuadrant(15, 150, 20, 200)).toBe('Low / Low');
    expect(classifyScatterQuadrant(20, 200, 20, 200)).toBe('High / High');
  });
});

describe('computeFunnelConversions', () => {
  it('returns an empty array for empty input', () => {
    expect(computeFunnelConversions([])).toEqual([]);
  });

  it('computes step-to-step and cumulative conversion percentages', () => {
    const result = computeFunnelConversions([
      { label: 'Visits', value: 1000 },
      { label: 'Signups', value: 250 },
      { label: 'Paid', value: 50 },
    ]);
    expect(result.map((r) => [r.stepConversionPct, r.totalConversionPct])).toEqual([
      [100, 100],
      [25, 25],
      [20, 5],
    ]);
  });

  it('handles zero stages safely without NaN or Infinity', () => {
    const result = computeFunnelConversions([
      { label: 'Top', value: 0 },
      { label: 'Mid', value: 10 },
      { label: 'Bottom', value: 0 },
    ]);
    expect(result.map((r) => [r.stepConversionPct, r.totalConversionPct])).toEqual([
      [100, 0],
      [0, 0],
      [0, 0],
    ]);
  });
});
