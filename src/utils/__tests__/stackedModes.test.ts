import { describe, expect, it } from 'vitest';
import { StackedSeriesDatum } from '../../types/bi';
import { normalizeStackedColumnRows } from '../visualFormatting';

describe('normalizeStackedColumnRows', () => {
  const sampleData: StackedSeriesDatum[] = [
    {
      key: 'Q1',
      label: 'Q1',
      sortOrder: 'Q1',
      total: 200,
      count: 4,
      isHighlighted: true,
      values: { Hardware: 150, Software: 50 },
    },
    {
      key: 'Q2',
      label: 'Q2',
      sortOrder: 'Q2',
      total: 0,
      count: 0,
      isHighlighted: true,
      values: { Hardware: 0, Software: 0 },
    },
  ];
  const keys = ['Hardware', 'Software'];

  it('preserves raw values in standard stacked and grouped modes', () => {
    const stacked = normalizeStackedColumnRows(sampleData, keys, 'stacked');
    expect(stacked[0].s_0).toBe(150);
    expect(stacked[0].s_1).toBe(50);
    expect(stacked[0].raw_s_0).toBe(150);
    expect(stacked[0].total).toBe(200);

    const grouped = normalizeStackedColumnRows(sampleData, keys, 'grouped');
    expect(grouped[0].s_0).toBe(150);
    expect(grouped[0].s_1).toBe(50);
  });

  it('normalizes series values to 0-100% while preserving raw tooltip values in percent mode', () => {
    const pct = normalizeStackedColumnRows(sampleData, keys, 'percent');
    expect(pct[0].s_0).toBeCloseTo(75);
    expect(pct[0].s_1).toBeCloseTo(25);
    expect(pct[0].raw_s_0).toBe(150);
    expect(pct[0].raw_s_1).toBe(50);
    expect(pct[0].total).toBe(200);
  });

  it('handles zero-total rows gracefully without producing NaN', () => {
    const pct = normalizeStackedColumnRows(sampleData, keys, 'percent');
    expect(pct[1].s_0).toBe(0);
    expect(pct[1].s_1).toBe(0);
  });

  it('uses absolute magnitude denominator when negative values appear in percent mode', () => {
    const withNeg: StackedSeriesDatum[] = [
      {
        key: 'X',
        label: 'X',
        sortOrder: 'X',
        total: 0,
        count: 2,
        isHighlighted: true,
        values: { Gain: 60, Loss: -40 },
      },
    ];
    const pct = normalizeStackedColumnRows(withNeg, ['Gain', 'Loss'], 'percent');
    expect(pct[0].s_0).toBeCloseTo(60);
    expect(pct[0].s_1).toBeCloseTo(40);
    expect(pct[0].raw_s_1).toBe(-40);
  });
});
