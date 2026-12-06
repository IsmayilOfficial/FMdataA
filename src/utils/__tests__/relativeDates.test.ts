import { describe, expect, it } from 'vitest';
import { ActiveFilter, ColumnSchema, DataRow, VisualConfig } from '../../types/bi';
import { computeVisualAggregation, filterRows } from '../aggregator';
import {
  findLatestDatasetDateIso,
  isDateValueWithinRange,
  resolveRelativeDateRange,
} from '../relativeDates';

describe('relativeDates utilities & filtering', () => {
  const columns: ColumnSchema[] = [
    { id: 'c1', name: 'OrderDate', type: 'date' },
    { id: 'c2', name: 'Region', type: 'text' },
    { id: 'c3', name: 'Revenue', type: 'currency' },
  ];

  const rows: DataRow[] = [
    { OrderDate: '2025-12-20', Region: 'North', Revenue: 100 },
    { OrderDate: '2026-01-05', Region: 'North', Revenue: 200 },
    { OrderDate: '2026-02-14', Region: 'South', Revenue: 300 },
    { OrderDate: '2026-03-01', Region: 'West', Revenue: 400 },
    { OrderDate: '2026-03-20', Region: 'West', Revenue: 500 },
    { OrderDate: '2026-04-02', Region: 'East', Revenue: 600 },
    { OrderDate: '2026-04-07', Region: 'East', Revenue: 700 },
    { OrderDate: '2026-04-08', Region: 'East', Revenue: 800 },
  ];

  it('computes rolling last 7 days & last 30 days windows anchored to a date', () => {
    const r7 = resolveRelativeDateRange('last_7_days', '2026-04-08');
    expect(r7.startIso).toBe('2026-04-02');
    expect(r7.endIso).toBe('2026-04-08');

    expect(isDateValueWithinRange('2026-04-02', r7.start, r7.end)).toBe(true);
    expect(isDateValueWithinRange('2026-04-08', r7.start, r7.end)).toBe(true);
    expect(isDateValueWithinRange('2026-04-01', r7.start, r7.end)).toBe(false);

    const r30 = resolveRelativeDateRange('last_30_days', '2026-04-08');
    expect(r30.startIso).toBe('2026-03-10');
    expect(r30.endIso).toBe('2026-04-08');
  });

  it('computes this_month, this_quarter, and ytd ranges correctly', () => {
    const month = resolveRelativeDateRange('this_month', '2026-05-19');
    expect(month.startIso).toBe('2026-05-01');
    expect(month.endIso).toBe('2026-05-19');

    const quarter = resolveRelativeDateRange('this_quarter', '2026-05-19');
    expect(quarter.startIso).toBe('2026-04-01');
    expect(quarter.endIso).toBe('2026-05-19');

    const ytd = resolveRelativeDateRange('ytd', '2026-05-19');
    expect(ytd.startIso).toBe('2026-01-01');
    expect(ytd.endIso).toBe('2026-05-19');
  });

  it('finds latest valid ISO date in dataset', () => {
    expect(findLatestDatasetDateIso(rows, 'OrderDate')).toBe('2026-04-08');
    expect(findLatestDatasetDateIso([], 'OrderDate')).toBeNull();
  });

  it('filters rows using relativePreset and respects computeVisualAggregation', () => {
    const filters: ActiveFilter[] = [
      {
        id: 'flt_rel',
        sourceVisualId: 'filterbar_rel:OrderDate',
        field: 'OrderDate',
        granularity: 'full',
        values: ['this_month'],
        relativePreset: 'this_month',
        anchorDate: '2026-04-08',
      },
    ];

    const filtered = filterRows(rows, columns, filters);
    expect(filtered.map((r) => r.OrderDate)).toEqual([
      '2026-04-02',
      '2026-04-07',
      '2026-04-08',
    ]);

    const ytdFilters: ActiveFilter[] = [
      {
        id: 'flt_ytd',
        sourceVisualId: 'filterbar_rel:OrderDate',
        field: 'OrderDate',
        granularity: 'full',
        values: ['ytd'],
        relativePreset: 'ytd',
        anchorDate: '2026-04-08',
      },
    ];
    const ytdRows = filterRows(rows, columns, ytdFilters);
    expect(ytdRows).toHaveLength(7);

    const visual: VisualConfig = {
      id: 'vis_1',
      type: 'column',
      title: 'Revenue by Region',
      categoryField: 'Region',
      valueField: 'Revenue',
      aggregation: 'sum',
      dateGranularity: 'month',
      colorPalette: 'theme',
      colSpan: 6,
      height: 300,
    };

    const agg = computeVisualAggregation(
      rows,
      columns,
      visual,
      filters,
      ['filterbar_rel:OrderDate']
    );
    expect(agg.filteredRowCount).toBe(3);
    expect(agg.kpiResult.value).toBe(2100);
  });
});
