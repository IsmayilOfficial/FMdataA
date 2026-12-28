import { describe, expect, it } from 'vitest';
import {
  CrossHighlightedDatum,
  applyValueTransform,
  computeVisualAggregation,
} from '../aggregator';
import { buildChartMotionKey } from '../chartAnimation';
import { parseDelimitedText } from '../dataParser';
import { buildVisualAggregatedCsv } from '../exporters';
import type { ColumnSchema, DataRow, VisualConfig } from '../../types/bi';

const makeDatum = (
  key: string,
  value: number,
  baselineValue = value,
  remainderValue = 0
): CrossHighlightedDatum => ({
  key,
  label: key,
  value,
  baselineValue,
  remainderValue,
  count: 1,
  baselineCount: 1,
  filteredCount: value > 0 ? 1 : 0,
  sortOrder: key,
  isHighlighted: value > 0,
});

describe('applyValueTransform (% of total and running total)', () => {
  it('computes % of total against full baseline and preserves Top N + Other summing to 100%', () => {
    const items = [
      makeDatum('North', 50),
      makeDatum('South', 30),
      makeDatum('East', 20),
    ];
    const pct = applyValueTransform(items, 'percent_of_total');
    expect(pct.map((d) => d.value)).toEqual([50, 30, 20]);

    const columns: ColumnSchema[] = [
      { id: 'c1', name: 'Region', type: 'text' },
      { id: 'c2', name: 'Revenue', type: 'currency' },
    ];
    const rows: DataRow[] = [
      { Region: 'North', Revenue: 500 },
      { Region: 'South', Revenue: 250 },
      { Region: 'East', Revenue: 150 },
      { Region: 'West', Revenue: 100 },
    ];
    const visual: VisualConfig = {
      id: 'v_pct_top2',
      type: 'column',
      title: 'Revenue share',
      categoryField: 'Region',
      valueField: 'Revenue',
      aggregation: 'sum',
      dateGranularity: 'month',
      colorPalette: 'theme',
      topNLimit: 2,
      groupOtherBucket: true,
      valueTransform: 'percent_of_total',
      colSpan: 6,
      height: 300,
    };

    const agg = computeVisualAggregation(rows, columns, visual, [], []);
    expect(agg.chartData.map((d) => d.key)).toEqual(['North', 'South', '__other__']);
    expect(agg.chartData.map((d) => d.value)).toEqual([50, 25, 25]);
    const totalPct = agg.chartData.reduce((s, d) => s + d.value, 0);
    expect(totalPct).toBeCloseTo(100, 6);
  });

  it('computes cumulative running total across categories and combo series', () => {
    const items = [makeDatum('Jan', 100), makeDatum('Feb', 250), makeDatum('Mar', 150)];
    const running = applyValueTransform(items, 'running_total');
    expect(running.map((d) => d.value)).toEqual([100, 350, 500]);

    const columns: ColumnSchema[] = [
      { id: 'd', name: 'Month', type: 'text' },
      { id: 'r', name: 'Revenue', type: 'number' },
      { id: 'u', name: 'Units', type: 'number' },
    ];
    const rows: DataRow[] = [
      { Month: '2025-01', Revenue: 100, Units: 10 },
      { Month: '2025-02', Revenue: 200, Units: 15 },
      { Month: '2025-03', Revenue: 300, Units: 25 },
    ];
    const comboVisual: VisualConfig = {
      id: 'v_combo_run',
      type: 'combo',
      title: 'Cumulative Combo',
      categoryField: 'Month',
      valueField: 'Revenue',
      secondaryValueField: 'Units',
      aggregation: 'sum',
      dateGranularity: 'month',
      colorPalette: 'theme',
      sortMode: 'label-asc',
      valueTransform: 'running_total',
      colSpan: 6,
      height: 300,
    };

    const agg = computeVisualAggregation(rows, columns, comboVisual, [], []);
    expect(agg.comboData?.map((d) => d.barValue)).toEqual([100, 300, 600]);
    expect(agg.comboData?.map((d) => d.lineValue)).toEqual([10, 25, 50]);
  });

  it('changes chartMotionKey when valueTransform changes', () => {
    const rawKey = buildChartMotionKey({
      datasetKey: 'ds',
      externalFilters: [],
      categoryField: 'Region',
      valueField: 'Revenue',
      aggregation: 'sum',
      granularity: 'month',
      valueTransform: 'none',
    });
    const pctKey = buildChartMotionKey({
      datasetKey: 'ds',
      externalFilters: [],
      categoryField: 'Region',
      valueField: 'Revenue',
      aggregation: 'sum',
      granularity: 'month',
      valueTransform: 'percent_of_total',
    });
    expect(rawKey).not.toBe(pctKey);
  });
});

describe('buildVisualAggregatedCsv', () => {
  it('formats aggregated visual data with UTF-8 BOM and escaped CSV cells', () => {
    const columns: ColumnSchema[] = [
      { id: 'c1', name: 'Region', type: 'text' },
      { id: 'c2', name: 'Revenue', type: 'number' },
    ];
    const rows: DataRow[] = [
      { Region: 'North, US', Revenue: 400 },
      { Region: 'South', Revenue: 200 },
    ];
    const visual: VisualConfig = {
      id: 'v1',
      type: 'bar',
      title: 'Sales by Region',
      categoryField: 'Region',
      valueField: 'Revenue',
      aggregation: 'sum',
      dateGranularity: 'month',
      colorPalette: 'theme',
      colSpan: 6,
      height: 300,
    };

    const agg = computeVisualAggregation(rows, columns, visual, [], []);
    const csv = buildVisualAggregatedCsv({
      visual,
      aggResult: agg,
      valueLabel: 'Sum of Revenue',
    });

    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe('Category,Sum of Revenue,Row Count');
    expect(lines[1]).toBe('"North, US",400,1');
    expect(lines[2]).toBe('South,200,1');
  });
});

describe('parseDelimitedText for direct CSV/TSV paste', () => {
  it('parses pasted CSV and tab-separated TSV rows with type inference', () => {
    const csvRes = parseDelimitedText(
      'Date,Region,Sales\n2025-01-15,North,$1200\n2025-02-15,South,$800',
      'Q1 Paste'
    );
    expect(csvRes.datasetName).toBe('Q1 Paste');
    expect(csvRes.columns.map((c) => `${c.name}:${c.type}`)).toEqual([
      'Date:date',
      'Region:text',
      'Sales:currency',
    ]);
    expect(csvRes.rows).toHaveLength(2);

    const tsvRes = parseDelimitedText(
      'Product\tMargin\tUnits\nAlpha\t24.5%\t10\nBeta\t31.0%\t25',
      'Sheets Copy'
    );
    expect(tsvRes.columns.map((c) => `${c.name}:${c.type}`)).toEqual([
      'Product:text',
      'Margin:percentage',
      'Units:number',
    ]);
    expect(tsvRes.rows[1].Units).toBe('25');
  });

  it('throws a clear error on empty input', () => {
    expect(() => parseDelimitedText('   \n  ', 'Empty')).toThrow(/empty/i);
  });
});
