import { describe, expect, it } from 'vitest';
import type { ActiveFilter, ColumnSchema, DataRow } from '../../types/bi';
import { computeNumericColumnRange, filterRows } from '../aggregator';
import { computeKpiPeriodComparison } from '../analyticsMath';
import { findDateBoundsIso } from '../relativeDates';

const columns: ColumnSchema[] = [
  { id: 'c1', name: 'OrderDate', type: 'date' },
  { id: 'c2', name: 'Amount', type: 'currency' },
  { id: 'c3', name: 'Region', type: 'text' },
];

const rows: DataRow[] = [
  { OrderDate: '2025-01-10', Amount: 100, Region: 'North' },
  { OrderDate: '2025-02-15', Amount: 250, Region: 'South' },
  { OrderDate: '2025-03-20', Amount: 500, Region: 'East' },
  { OrderDate: '2025-04-05', Amount: 900, Region: 'West' },
  { OrderDate: '2025-05-01', Amount: '', Region: 'North' },
];

describe('numeric range, custom date range filtering, and KPI period comparison', () => {
  it('computes numeric min/max/step and filters rows inclusively by numericRange', () => {
    const range = computeNumericColumnRange(rows, 'Amount');
    expect(range).not.toBeNull();
    expect(range?.min).toBe(100);
    expect(range?.max).toBe(900);
    expect(range?.count).toBe(4);

    const filter: ActiveFilter = {
      id: 'f_num',
      sourceVisualId: 'filterbar_num:Amount',
      field: 'Amount',
      granularity: 'full',
      values: [],
      numericRange: { min: 200, max: 600 },
    };
    const filtered = filterRows(rows, columns, [filter]);
    expect(filtered.map((r) => r.Region)).toEqual(['South', 'East']);
  });

  it('finds min/max ISO date bounds and filters rows by custom dateRange', () => {
    expect(findDateBoundsIso(rows, 'OrderDate')).toEqual({
      minIso: '2025-01-10',
      maxIso: '2025-05-01',
    });

    const filter: ActiveFilter = {
      id: 'f_dt',
      sourceVisualId: 'filterbar_daterange:OrderDate',
      field: 'OrderDate',
      granularity: 'full',
      values: [],
      dateRange: { start: '2025-02-01', end: '2025-04-10' },
    };
    const filtered = filterRows(rows, columns, [filter]);
    expect(filtered.map((r) => r.Region)).toEqual(['South', 'East', 'West']);
  });

  it('computes KPI period-over-period comparison while ignoring Blank buckets', () => {
    const comparison = computeKpiPeriodComparison([
      { label: 'Jan 2025', sortOrder: '2025-01', value: 200 },
      { label: 'Feb 2025', sortOrder: '2025-02', value: 250 },
      { label: '(Blank)', sortOrder: 'zzz_(Blank)', value: 999 },
    ]);
    expect(comparison).toEqual({
      currentLabel: 'Feb 2025',
      previousLabel: 'Jan 2025',
      currentValue: 250,
      previousValue: 200,
      deltaValue: 50,
      deltaPercent: 25,
      direction: 'up',
    });

    expect(
      computeKpiPeriodComparison([{ label: 'Jan 2025', sortOrder: '2025-01', value: 100 }])
    ).toBeNull();
  });
});
