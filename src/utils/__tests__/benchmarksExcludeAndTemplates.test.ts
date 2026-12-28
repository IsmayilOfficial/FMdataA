import { describe, expect, it } from 'vitest';
import { ActiveFilter, ColumnSchema, DataRow } from '../../types/bi';
import { filterRows } from '../aggregator';
import { computeMovingAverage } from '../analyticsMath';
import {
  PAGE_LAYOUT_TEMPLATES,
  buildPageVisualsFromTemplate,
} from '../pageTemplates';

describe('computeMovingAverage', () => {
  it('returns empty array when window is below 2 or input is empty', () => {
    expect(computeMovingAverage([], 3)).toEqual([]);
    expect(computeMovingAverage([10, 20, 30], 1)).toEqual([]);
    expect(computeMovingAverage([10, 20, 30], 0)).toEqual([]);
  });

  it('computes trailing moving average with warm-up window', () => {
    expect(computeMovingAverage([10, 20, 30, 40], 3)).toEqual([10, 15, 20, 30]);
  });

  it('handles non-finite values gracefully without returning NaN', () => {
    const result = computeMovingAverage([Number.NaN, Number.NaN, 30, 50], 2);
    expect(result[0]).toBeNull();
    expect(result[1]).toBeNull();
    expect(result[2]).toBe(30);
    expect(result[3]).toBe(40);
  });
});

describe('filterRows with exclude mode', () => {
  const columns: ColumnSchema[] = [
    { id: 'c_region', name: 'Region', type: 'text' },
    { id: 'c_revenue', name: 'Revenue', type: 'currency' },
    { id: 'c_date', name: 'OrderDate', type: 'date' },
  ];

  const rows: DataRow[] = [
    { Region: 'North', Revenue: 100, OrderDate: '2025-01-10' },
    { Region: 'South', Revenue: 250, OrderDate: '2025-02-15' },
    { Region: 'East', Revenue: 500, OrderDate: '2025-03-20' },
    { Region: 'West', Revenue: 800, OrderDate: '2025-04-05' },
  ];

  it('excludes matching categorical values when exclude is true', () => {
    const filters: ActiveFilter[] = [
      {
        id: 'f1',
        sourceVisualId: 'filterbar:Region',
        field: 'Region',
        granularity: 'full',
        values: ['North', 'East'],
        exclude: true,
      },
    ];
    const result = filterRows(rows, columns, filters);
    expect(result.map((r) => r.Region)).toEqual(['South', 'West']);
  });

  it('excludes numeric range when exclude is true', () => {
    const filters: ActiveFilter[] = [
      {
        id: 'f2',
        sourceVisualId: 'filterbar:Revenue',
        field: 'Revenue',
        granularity: 'full',
        values: [],
        numericRange: { min: 200, max: 600 },
        exclude: true,
      },
    ];
    const result = filterRows(rows, columns, filters);
    expect(result.map((r) => r.Revenue)).toEqual([100, 800]);
  });

  it('excludes date range when exclude is true', () => {
    const filters: ActiveFilter[] = [
      {
        id: 'f3',
        sourceVisualId: 'filterbar:OrderDate',
        field: 'OrderDate',
        granularity: 'full',
        values: [],
        dateRange: { start: '2025-02-01', end: '2025-03-31' },
        exclude: true,
      },
    ];
    const result = filterRows(rows, columns, filters);
    expect(result.map((r) => r.Region)).toEqual(['North', 'West']);
  });

  it('supports combined include and exclude filters', () => {
    const filters: ActiveFilter[] = [
      {
        id: 'f_inc',
        sourceVisualId: 'filterbar:Revenue',
        field: 'Revenue',
        granularity: 'full',
        values: [],
        numericRange: { min: 200, max: 900 },
      },
      {
        id: 'f_exc',
        sourceVisualId: 'filterbar:Region',
        field: 'Region',
        granularity: 'full',
        values: ['East'],
        exclude: true,
      },
    ];
    const result = filterRows(rows, columns, filters);
    expect(result.map((r) => r.Region)).toEqual(['South', 'West']);
  });
});

describe('buildPageVisualsFromTemplate', () => {
  const richColumns: ColumnSchema[] = [
    { id: 'c_date', name: 'OrderDate', type: 'date' },
    { id: 'c_cat', name: 'Category', type: 'text' },
    { id: 'c_reg', name: 'Region', type: 'text' },
    { id: 'c_sales', name: 'Sales', type: 'currency' },
    { id: 'c_profit', name: 'Profit', type: 'currency' },
  ];

  it('returns empty array for blank template', () => {
    expect(buildPageVisualsFromTemplate('blank', richColumns)).toEqual([]);
  });

  it('generates valid non-empty 12-column visuals with unique IDs for all non-blank templates', () => {
    const validColNames = new Set(richColumns.map((c) => c.name));
    for (const tpl of PAGE_LAYOUT_TEMPLATES) {
      if (tpl.id === 'blank') continue;
      const visuals = buildPageVisualsFromTemplate(tpl.id, richColumns, [], 1700000000000);
      expect(visuals.length).toBeGreaterThanOrEqual(4);

      const ids = new Set(visuals.map((v) => v.id));
      expect(ids.size).toBe(visuals.length);

      for (const v of visuals) {
        expect(validColNames.has(v.categoryField)).toBe(true);
        expect(validColNames.has(v.valueField)).toBe(true);
        expect(v.colSpan).toBeGreaterThanOrEqual(1);
        expect(v.colSpan).toBeLessThanOrEqual(12);
      }
    }
  });

  it('includes moving average overlay on trend_compare line chart', () => {
    const visuals = buildPageVisualsFromTemplate('trend_compare', richColumns, [], 1700000000000);
    const lineVisual = visuals.find((v) => v.type === 'line');
    expect(lineVisual).toBeDefined();
    expect(lineVisual?.movingAverageWindow).toBe(3);
  });

  it('gracefully handles datasets without numeric or date columns', () => {
    const textOnlyCols: ColumnSchema[] = [
      { id: 'c_country', name: 'Country', type: 'text' },
      { id: 'c_segment', name: 'Segment', type: 'text' },
    ];
    const visuals = buildPageVisualsFromTemplate('executive', textOnlyCols, [], 1700000000000);
    expect(visuals.length).toBeGreaterThan(0);
    for (const v of visuals) {
      expect(['Country', 'Segment']).toContain(v.categoryField);
      expect(['Country', 'Segment']).toContain(v.valueField);
      expect(v.aggregation).toBe('count');
    }
  });
});
