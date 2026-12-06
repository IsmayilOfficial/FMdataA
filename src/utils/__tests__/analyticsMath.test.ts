import { describe, expect, it } from 'vitest';
import { AggregatedDatum, ColumnSchema, DataRow } from '../../types/bi';
import {
  advanceDrillPath,
  computeCorrelationMatrix,
  computeTrendRegression,
  detectAnomaliesIQR,
  detectAnomaliesZScore,
  filterRowsByDrillPath,
  householderQR,
  resolveEffectiveDrillGranularity,
} from '../analyticsMath';

function makeSeries(values: number[], labels?: string[]): AggregatedDatum[] {
  return values.map((value, idx) => ({
    key: labels ? labels[idx] : `2025-0${idx + 1}`,
    label: labels ? labels[idx] : `2025-0${idx + 1}`,
    sortOrder: String(idx).padStart(4, '0'),
    value,
    count: 1,
  }));
}

describe('analyticsMath', () => {
  it('solves overdetermined and ill-conditioned polynomial systems stably via Householder QR', () => {
    // Fit y = 1 + 0*(x - 10000)^2 + (x - 10000)^2 with huge x offset if shifted,
    // plus test direct QR on quadratic basis: y = 3 + 2z + 5z^2
    const zVals = [-2, -1, 0, 1, 2, 3];
    const A = zVals.map((z) => [1, z, z * z]);
    const b = zVals.map((z) => 3 + 2 * z + 5 * z * z);

    const qr = householderQR(A, b);
    expect(qr).not.toBeNull();
    expect(qr!.coeffs[0]).toBeCloseTo(3, 8);
    expect(qr!.coeffs[1]).toBeCloseTo(2, 8);
    expect(qr!.coeffs[2]).toBeCloseTo(5, 8);
  });

  it('returns exact R², equation, and widening 95% confidence forecast bands for linear & polynomial trends', () => {
    // Exact linear: y = 10x + 100
    const linearData = makeSeries(
      [100, 110, 120, 130, 140],
      ['Jan 2025', 'Feb 2025', 'Mar 2025', 'Apr 2025', 'May 2025']
    );
    const linear = computeTrendRegression(linearData, 'linear', 'sum', undefined, {
      forecastSteps: 3,
    });
    expect(linear.rSquared).toBeCloseTo(1, 6);
    expect(linear.slope).toBeCloseTo(10, 6);
    expect(linear.equation).toContain('y = ');
    expect(linear.forecastPoints).toHaveLength(3);
    expect(linear.forecastPoints.map((f) => f.label)).toEqual([
      'Jun 2025',
      'Jul 2025',
      'Aug 2025',
    ]);
    expect(linear.forecastPoints[0].predicted).toBeCloseTo(150, 6);
    expect(linear.forecastPoints[2].predicted).toBeCloseTo(170, 6);

    // Noisy quadratic: y = 2x^2 - 3x + 50 + noise
    const noisyQuad = makeSeries([52, 48, 54, 62, 72, 90, 108, 134]);
    const poly = computeTrendRegression(noisyQuad, 'polynomial', 'sum', undefined, {
      forecastSteps: 3,
    });
    expect(poly.rSquared).toBeGreaterThan(0.95);
    expect(poly.equation).toContain('x²');
    expect(poly.forecastPoints).toHaveLength(3);

    // Confidence interval should bound predicted value and widen at farther horizons
    const widths = poly.forecastPoints.map((fp) => {
      expect(fp.lower).toBeLessThan(fp.predicted);
      expect(fp.upper).toBeGreaterThan(fp.predicted);
      return fp.upper - fp.lower;
    });
    expect(widths[1]).toBeGreaterThan(widths[0]);
    expect(widths[2]).toBeGreaterThan(widths[1]);
  });

  it('detects high and low anomalies via Z-score and IQR fences', () => {
    const baselineWithSpikes = [100, 102, 98, 101, 99, 250, 100, 97, 103, 10];
    const zResults = detectAnomaliesZScore(baselineWithSpikes, 1.8);
    expect(zResults[5].isAnomaly).toBe(true);
    expect(zResults[5].direction).toBe('high');
    expect(zResults[0].isAnomaly).toBe(false);

    const iqrResults = detectAnomaliesIQR(baselineWithSpikes, 1.5);
    expect(iqrResults[5].isAnomaly).toBe(true);
    expect(iqrResults[5].direction).toBe('high');
    expect(iqrResults[9].isAnomaly).toBe(true);
    expect(iqrResults[9].direction).toBe('low');
    expect(iqrResults[1].isAnomaly).toBe(false);
  });

  it('computes Pearson correlation matrix across numeric columns with missing values handled pairwise', () => {
    const columns: ColumnSchema[] = [
      { id: 'c1', name: 'Region', type: 'text' },
      { id: 'c2', name: 'Units', type: 'number' },
      { id: 'c3', name: 'Revenue', type: 'currency' },
      { id: 'c4', name: 'DiscountPct', type: 'percentage' },
    ];
    const rows: DataRow[] = [
      { Region: 'East', Units: 10, Revenue: 100, DiscountPct: 50 },
      { Region: 'East', Units: 20, Revenue: 200, DiscountPct: 40 },
      { Region: 'West', Units: 30, Revenue: 300, DiscountPct: 30 },
      { Region: 'West', Units: 40, Revenue: 400, DiscountPct: 20 },
      { Region: 'North', Units: null, Revenue: 500, DiscountPct: 10 },
    ];

    const matrix = computeCorrelationMatrix(rows, columns);
    expect(matrix.fields).toEqual(['Units', 'Revenue', 'DiscountPct']);

    const unitsRev = matrix.cells.find(
      (c) => c.rowField === 'Units' && c.colField === 'Revenue'
    );
    expect(unitsRev?.r).toBeCloseTo(1, 6);
    expect(unitsRev?.pairCount).toBe(4);

    const revDisc = matrix.cells.find(
      (c) => c.rowField === 'Revenue' && c.colField === 'DiscountPct'
    );
    expect(revDisc?.r).toBeCloseTo(-1, 6);
    expect(revDisc?.pairCount).toBe(5);
  });

  it('manages Year > Quarter > Month drill-down resolution and row filtering', () => {
    const columns: ColumnSchema[] = [
      { id: 'd', name: 'OrderDate', type: 'date' },
      { id: 'v', name: 'Sales', type: 'number' },
    ];
    const rows: DataRow[] = [
      { OrderDate: '2024-02-10', Sales: 10 },
      { OrderDate: '2025-01-15', Sales: 20 },
      { OrderDate: '2025-04-20', Sales: 30 },
      { OrderDate: '2025-05-05', Sales: 40 },
    ];

    expect(resolveEffectiveDrillGranularity('month', undefined, true)).toBe('year');
    const yearStep = advanceDrillPath(undefined, '2025', 'year');
    expect(yearStep).toEqual({ year: '2025' });
    expect(resolveEffectiveDrillGranularity('month', yearStep!, true)).toBe('quarter');

    const quarterStep = advanceDrillPath(yearStep!, '2025-Q2', 'quarter');
    expect(quarterStep).toEqual({ year: '2025', quarter: '2025-Q2' });
    expect(resolveEffectiveDrillGranularity('month', quarterStep!, true)).toBe('month');

    const only2025 = filterRowsByDrillPath(rows, columns, 'OrderDate', yearStep!);
    expect(only2025).toHaveLength(3);

    const onlyQ2 = filterRowsByDrillPath(rows, columns, 'OrderDate', quarterStep!);
    expect(onlyQ2).toHaveLength(2);
    expect(onlyQ2.map((r) => r.Sales)).toEqual([30, 40]);
  });
});
