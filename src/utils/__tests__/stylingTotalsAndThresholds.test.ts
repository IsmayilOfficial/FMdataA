import { describe, expect, it } from 'vitest';
import {
  computeTableSummaryTotal,
  evaluateKpiThresholdStatus,
  resolveVisualColumnFormat,
} from '../visualFormatting.ts';

describe('resolveVisualColumnFormat', () => {
  it('returns base format when no override is set', () => {
    const base = { prefix: '$', decimals: 2, compact: true };
    expect(resolveVisualColumnFormat(base, undefined)).toEqual(base);
    expect(resolveVisualColumnFormat(base, {})).toEqual(base);
  });

  it('merges partial per-visual overrides onto the column format', () => {
    const base = { prefix: '$', decimals: 2, compact: false };
    expect(
      resolveVisualColumnFormat(base, { decimals: 0, compact: true })
    ).toEqual({
      prefix: '$',
      suffix: undefined,
      decimals: 0,
      compact: true,
    });
  });

  it('allows explicitly disabling compact notation from base format', () => {
    const base = { prefix: '$', compact: true };
    expect(resolveVisualColumnFormat(base, { compact: false })).toEqual({
      prefix: '$',
      suffix: undefined,
      decimals: undefined,
      compact: false,
    });
  });

  it('forces percentage format when valueTransform is percent_of_total', () => {
    const base = { prefix: '$', decimals: 2 };
    expect(
      resolveVisualColumnFormat(base, { prefix: 'EUR ' }, 'percent_of_total')
    ).toEqual({ decimals: 1, suffix: '%' });
    expect(
      resolveVisualColumnFormat(base, { decimals: 2 }, 'percent_of_total')
    ).toEqual({ decimals: 2, suffix: '%' });
  });
});

describe('evaluateKpiThresholdStatus', () => {
  it('returns null when thresholds are absent or value is non-finite', () => {
    expect(evaluateKpiThresholdStatus(100, undefined)).toBeNull();
    expect(evaluateKpiThresholdStatus(100, {})).toBeNull();
    expect(evaluateKpiThresholdStatus(Number.NaN, { goodAbove: 10 })).toBeNull();
  });

  it('evaluates higher-is-better thresholds accurately', () => {
    const thresholds = { goodAbove: 1000, warnAbove: 600 };
    expect(evaluateKpiThresholdStatus(1000, thresholds)).toEqual({
      status: 'good',
      label: 'On Target',
    });
    expect(evaluateKpiThresholdStatus(850, thresholds)).toEqual({
      status: 'warn',
      label: 'Warning',
    });
    expect(evaluateKpiThresholdStatus(599, thresholds)).toEqual({
      status: 'bad',
      label: 'Below Target',
    });
  });

  it('evaluates inverted lower-is-better thresholds accurately', () => {
    const thresholds = { goodAbove: 5, warnAbove: 12, invertDirection: true };
    expect(evaluateKpiThresholdStatus(4.2, thresholds)).toEqual({
      status: 'good',
      label: 'On Target',
    });
    expect(evaluateKpiThresholdStatus(10, thresholds)).toEqual({
      status: 'warn',
      label: 'Warning',
    });
    expect(evaluateKpiThresholdStatus(18, thresholds)).toEqual({
      status: 'bad',
      label: 'Above Target',
    });
  });

  it('handles single-bound thresholds', () => {
    expect(evaluateKpiThresholdStatus(50, { goodAbove: 100 })).toEqual({
      status: 'bad',
      label: 'Below Target',
    });
    expect(evaluateKpiThresholdStatus(100, { goodAbove: 100 })).toEqual({
      status: 'good',
      label: 'On Target',
    });
  });
});

describe('computeTableSummaryTotal', () => {
  const sampleItems = [{ value: 120 }, { value: 80 }, { value: 50 }];

  it('sums values and enables 100% share for sum and count', () => {
    expect(computeTableSummaryTotal(sampleItems, 'sum', 250)).toEqual({
      label: 'Total',
      value: 250,
      showTotalShare: true,
    });
    expect(computeTableSummaryTotal(sampleItems, 'count', 250)).toEqual({
      label: 'Total',
      value: 250,
      showTotalShare: true,
    });
  });

  it('uses overall KPI value for average and hides share total', () => {
    expect(computeTableSummaryTotal(sampleItems, 'average', 72.5)).toEqual({
      label: 'Overall Avg',
      value: 72.5,
      showTotalShare: false,
    });
  });

  it('computes overall min and max across displayed rows', () => {
    expect(computeTableSummaryTotal(sampleItems, 'min', 0)).toEqual({
      label: 'Overall Min',
      value: 50,
      showTotalShare: false,
    });
    expect(computeTableSummaryTotal(sampleItems, 'max', 0)).toEqual({
      label: 'Overall Max',
      value: 120,
      showTotalShare: false,
    });
  });

  it('handles running_total and percent_of_total transforms', () => {
    const cumulativeItems = [{ value: 100 }, { value: 180 }, { value: 250 }];
    expect(
      computeTableSummaryTotal(cumulativeItems, 'sum', 250, 'running_total')
    ).toEqual({
      label: 'Cumulative',
      value: 250,
      showTotalShare: false,
    });

    const pctItems = [{ value: 50 }, { value: 30 }, { value: 20 }];
    expect(
      computeTableSummaryTotal(pctItems, 'sum', 250, 'percent_of_total')
    ).toEqual({
      label: 'Total',
      value: 100,
      showTotalShare: true,
    });
  });

  it('returns safe zero summary when table has no rows', () => {
    expect(computeTableSummaryTotal([], 'sum', 0)).toEqual({
      label: 'Total',
      value: 0,
      showTotalShare: false,
    });
  });
});
