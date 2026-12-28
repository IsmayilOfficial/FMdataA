import { describe, expect, it } from 'vitest';
import { ColumnSchema, DataRow, ReportPage } from '../../types/bi';
import {
  CrossHighlightedDatum,
  aggregateData,
  aggregateHeatmapData,
  applyTopNLimit,
  computeKpiValue,
  formatMetricValue,
} from '../aggregator';
import { ALLOWED_AGGREGATIONS } from '../askDataSchema';
import { duplicateReportPage } from '../pageOps';
import { computeTableSummaryTotal } from '../visualFormatting';

describe('median and distinct_count aggregations', () => {
  const columns: ColumnSchema[] = [
    { id: 'c_reg', name: 'Region', type: 'text' },
    { id: 'c_seg', name: 'Segment', type: 'text' },
    { id: 'c_cust', name: 'Customer', type: 'text' },
    { id: 'c_val', name: 'Amount', type: 'currency' },
  ];

  const rows: DataRow[] = [
    { Region: 'North', Segment: 'SMB', Customer: 'Alice', Amount: 10 },
    { Region: 'North', Segment: 'SMB', Customer: 'Alice ', Amount: 20 },
    { Region: 'North', Segment: 'Enterprise', Customer: 'Bob', Amount: 1000 },
    { Region: 'South', Segment: 'SMB', Customer: 'Carol', Amount: 30 },
    { Region: 'South', Segment: 'SMB', Customer: 'Dave', Amount: 50 },
    { Region: 'South', Segment: 'Enterprise', Customer: '', Amount: null },
  ];

  it('computes median KPI accurately for odd and even numeric sets while ignoring blanks', () => {
    expect(computeKpiValue(rows, 'Amount', 'median')).toEqual({ value: 30, count: 5 });
    expect(
      computeKpiValue(
        [{ Amount: 10 }, { Amount: 20 }, { Amount: 30 }, { Amount: 100 }],
        'Amount',
        'median'
      )
    ).toEqual({ value: 25, count: 4 });
  });

  it('computes distinct_count KPI trimming whitespace and skipping blanks', () => {
    expect(computeKpiValue(rows, 'Customer', 'distinct_count')).toEqual({
      value: 4,
      count: 5,
    });
    expect(computeKpiValue([], 'Customer', 'distinct_count')).toEqual({
      value: 0,
      count: 0,
    });
  });

  it('computes median and distinct_count in grouped aggregateData', () => {
    const medianByRegion = aggregateData(rows, columns, 'Region', 'Amount', 'median', 'full', 'label-asc');
    expect(medianByRegion.map((d) => [d.key, d.value])).toEqual([
      ['North', 20],
      ['South', 40],
    ]);

    const distinctByRegion = aggregateData(
      rows,
      columns,
      'Region',
      'Customer',
      'distinct_count',
      'full',
      'label-asc'
    );
    expect(distinctByRegion.map((d) => [d.key, d.value])).toEqual([
      ['North', 2],
      ['South', 2],
    ]);
  });

  it('computes median and distinct_count inside aggregateHeatmapData', () => {
    const hmMedian = aggregateHeatmapData(
      rows,
      rows,
      columns,
      'Region',
      'Segment',
      'Amount',
      'median',
      'full',
      'label-asc',
      false,
      false,
      new Set()
    );
    const northSmb = hmMedian.cells.find((c) => c.rowKey === 'North' && c.colKey === 'SMB');
    expect(northSmb?.value).toBe(15);

    const hmDistinct = aggregateHeatmapData(
      rows,
      rows,
      columns,
      'Region',
      'Segment',
      'Customer',
      'distinct_count',
      'full',
      'label-asc',
      false,
      false,
      new Set()
    );
    const northSmbDistinct = hmDistinct.cells.find((c) => c.rowKey === 'North' && c.colKey === 'SMB');
    expect(northSmbDistinct?.value).toBe(1);
  });

  it('aggregates Other bucket in applyTopNLimit using median when aggregation is median', () => {
    const sample: CrossHighlightedDatum[] = [
      { key: 'A', label: 'A', sortOrder: 'a', value: 100, count: 1, baselineValue: 100, baselineCount: 1, remainderValue: 0, filteredCount: 1, isHighlighted: true },
      { key: 'B', label: 'B', sortOrder: 'b', value: 10, count: 1, baselineValue: 10, baselineCount: 1, remainderValue: 0, filteredCount: 1, isHighlighted: true },
      { key: 'C', label: 'C', sortOrder: 'c', value: 20, count: 1, baselineValue: 20, baselineCount: 1, remainderValue: 0, filteredCount: 1, isHighlighted: true },
      { key: 'D', label: 'D', sortOrder: 'd', value: 90, count: 1, baselineValue: 90, baselineCount: 1, remainderValue: 0, filteredCount: 1, isHighlighted: true },
    ];
    const limited = applyTopNLimit(sample, 1, true, 'median');
    const other = limited.find((d) => d.key === '__other__');
    expect(other?.value).toBe(20);
    expect(other?.baselineValue).toBe(20);
  });

  it('formats median decimals and summarizes table footers cleanly', () => {
    expect(formatMetricValue(12.5, 'median')).toBe('12.5');
    expect(formatMetricValue(12, 'distinct_count')).toBe('12');

    expect(computeTableSummaryTotal([{ value: 10 }, { value: 20 }], 'median', 15)).toEqual({
      label: 'Overall Median',
      value: 15,
      showTotalShare: false,
    });
    expect(computeTableSummaryTotal([{ value: 3 }, { value: 5 }], 'distinct_count', 7)).toEqual({
      label: 'Overall Distinct',
      value: 7,
      showTotalShare: false,
    });
  });

  it('includes median and distinct_count in Ask Data allowed aggregations', () => {
    expect(ALLOWED_AGGREGATIONS).toContain('median');
    expect(ALLOWED_AGGREGATIONS).toContain('distinct_count');
  });
});

describe('page speaker notes preservation', () => {
  it('preserves speakerNotes when duplicating a report page', () => {
    const pages: ReportPage[] = [
      {
        id: 'p1',
        name: 'Executive Summary',
        visuals: [],
        speakerNotes: 'Open with Q4 growth acceleration and highlight margin expansion.',
      },
    ];
    const { pages: nextPages, duplicatedPageId } = duplicateReportPage(pages, 'p1', 1700000000000);
    const copy = nextPages.find((p) => p.id === duplicatedPageId);
    expect(copy?.speakerNotes).toBe('Open with Q4 growth acceleration and highlight margin expansion.');
  });
});
