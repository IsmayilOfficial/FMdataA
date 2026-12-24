import { describe, expect, it } from 'vitest';
import type { ColumnSchema, DataRow } from '../../types/bi';
import {
  computeColumnDistributionProfile,
  filterDataGridRows,
} from '../dataProfiler';

const columns: ColumnSchema[] = [
  { id: 'c1', name: 'OrderDate', type: 'date' },
  { id: 'c2', name: 'Region', type: 'text' },
  { id: 'c3', name: 'Revenue', type: 'currency' },
];

const rows: DataRow[] = [
  { OrderDate: '2025-01-05', Region: 'North', Revenue: 100 },
  { OrderDate: '2025-02-12', Region: 'North', Revenue: 250 },
  { OrderDate: '2025-03-18', Region: 'South', Revenue: 400 },
  { OrderDate: '2025-04-22', Region: 'East', Revenue: 500 },
  { OrderDate: '2025-05-09', Region: 'North', Revenue: null },
];

describe('dataProfiler', () => {
  it('computes numeric histogram bins, missing count, and min/max labels', () => {
    const profile = computeColumnDistributionProfile(columns[2], rows);
    expect(profile.kind).toBe('numeric');
    expect(profile.nonNullCount).toBe(4);
    expect(profile.missingCount).toBe(1);
    expect(profile.bins).toHaveLength(8);
    expect(profile.leftLabel).toBe('100');
    expect(profile.rightLabel).toBe('500');
    const totalCount = profile.bins.reduce((acc, b) => acc + b.count, 0);
    expect(totalCount).toBe(4);
  });

  it('computes date distribution bins and date bounds', () => {
    const profile = computeColumnDistributionProfile(columns[0], rows);
    expect(profile.kind).toBe('date');
    expect(profile.nonNullCount).toBe(5);
    expect(profile.leftLabel).toBe('2025-01');
    expect(profile.rightLabel).toBe('2025-05');
  });

  it('computes top categorical frequency distribution and unique count', () => {
    const profile = computeColumnDistributionProfile(columns[1], rows);
    expect(profile.kind).toBe('categorical');
    expect(profile.uniqueCount).toBe(3);
    expect(profile.bins[0]).toEqual({ label: 'North', count: 3, ratio: 1 });
    expect(profile.rightLabel).toBe('3 uniq');
  });

  it('filters rows globally or scoped to a single column', () => {
    expect(filterDataGridRows(rows, columns, 'north', '__all__')).toHaveLength(3);
    expect(filterDataGridRows(rows, columns, '400', 'Revenue')).toHaveLength(1);
    expect(filterDataGridRows(rows, columns, '400', 'Region')).toHaveLength(0);
    expect(filterDataGridRows(rows, columns, '   ', '__all__')).toHaveLength(5);
  });
});
