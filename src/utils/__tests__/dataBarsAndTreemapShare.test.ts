import { describe, expect, it } from 'vitest';
import { computeDataBarWidthPercent, formatTreemapShareLabel } from '../visualFormatting.ts';

describe('computeDataBarWidthPercent', () => {
  it('returns 0 when maxAbs is zero or non-finite', () => {
    expect(computeDataBarWidthPercent(50, 0)).toBe(0);
    expect(computeDataBarWidthPercent(50, Number.NaN)).toBe(0);
    expect(computeDataBarWidthPercent(Number.NaN, 100)).toBe(0);
  });

  it('computes proportional percentage based on absolute magnitude clamped to 100%', () => {
    expect(computeDataBarWidthPercent(50, 200)).toBe(25);
    expect(computeDataBarWidthPercent(-100, 200)).toBe(50);
    expect(computeDataBarWidthPercent(300, 200)).toBe(100);
  });
});

describe('formatTreemapShareLabel', () => {
  it('returns empty string for zero, negative, or non-finite values or totals', () => {
    expect(formatTreemapShareLabel(0, 100)).toBe('');
    expect(formatTreemapShareLabel(-10, 100)).toBe('');
    expect(formatTreemapShareLabel(25, 0)).toBe('');
    expect(formatTreemapShareLabel(Number.NaN, 100)).toBe('');
  });

  it('formats share percentages to one decimal place', () => {
    expect(formatTreemapShareLabel(25, 100)).toBe('25.0%');
    expect(formatTreemapShareLabel(1, 3)).toBe('33.3%');
  });
});
