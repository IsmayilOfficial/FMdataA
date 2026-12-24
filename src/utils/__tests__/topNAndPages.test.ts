import { describe, expect, it } from 'vitest';
import {
  CrossHighlightedDatum,
  applyTopNLimit,
  computeVisualAggregation,
} from '../aggregator';
import { buildChartMotionKey } from '../chartAnimation';
import { duplicateReportPage, moveReportPage } from '../pageOps';
import type { ColumnSchema, DataRow, ReportPage, VisualConfig } from '../../types/bi';

const makeDatum = (
  key: string,
  value: number,
  count: number = 1,
  isHighlighted: boolean = true
): CrossHighlightedDatum => ({
  key,
  label: key,
  value,
  baselineValue: value,
  remainderValue: 0,
  count,
  baselineCount: count,
  filteredCount: isHighlighted ? count : 0,
  sortOrder: key,
  isHighlighted,
});

describe('applyTopNLimit & Top N chart limiting', () => {
  it('keeps top N categories and rolls remaining into synthetic __other__ bucket for sum', () => {
    const items = [
      makeDatum('A', 500),
      makeDatum('B', 400),
      makeDatum('C', 300),
      makeDatum('D', 120),
      makeDatum('E', 80),
      makeDatum('F', 50),
    ];

    const withOther = applyTopNLimit(items, 3, true, 'sum');
    expect(withOther.map((d) => d.key)).toEqual(['A', 'B', 'C', '__other__']);
    expect(withOther[3].label).toBe('Other (3)');
    expect(withOther[3].value).toBe(250);
    expect(withOther[3].baselineValue).toBe(250);
    expect(withOther[3].count).toBe(3);

    const withoutOther = applyTopNLimit(items, 3, false, 'sum');
    expect(withoutOther.map((d) => d.key)).toEqual(['A', 'B', 'C']);
  });

  it('computes weighted average for the __other__ bucket', () => {
    const items = [
      makeDatum('Top', 100, 10),
      makeDatum('Low1', 10, 1),
      makeDatum('Low2', 40, 3),
    ];

    const limited = applyTopNLimit(items, 1, true, 'average');
    expect(limited).toHaveLength(2);
    expect(limited[1].key).toBe('__other__');
    // Weighted avg = (10*1 + 40*3) / (1 + 3) = 130 / 4 = 32.5
    expect(limited[1].value).toBeCloseTo(32.5, 5);
    expect(limited[1].baselineValue).toBeCloseTo(32.5, 5);
  });

  it('returns original array unchanged when item count <= topN', () => {
    const items = [makeDatum('A', 10), makeDatum('B', 20)];
    expect(applyTopNLimit(items, 5, true, 'sum')).toBe(items);
  });

  it('integrates cleanly with computeVisualAggregation on bar/column/pie/table visuals', () => {
    const columns: ColumnSchema[] = [
      { id: 'cat', name: 'Category', type: 'text' },
      { id: 'val', name: 'Sales', type: 'number' },
    ];
    const rows: DataRow[] = Array.from({ length: 8 }, (_, idx) => ({
      Category: `Cat_${idx + 1}`,
      Sales: (8 - idx) * 100,
    }));

    const visual: VisualConfig = {
      id: 'vis_top5',
      type: 'bar',
      title: 'Top 5 Categories',
      categoryField: 'Category',
      valueField: 'Sales',
      aggregation: 'sum',
      dateGranularity: 'month',
      colorPalette: 'theme',
      topNLimit: 5,
      groupOtherBucket: true,
      colSpan: 6,
      height: 300,
    };

    const result = computeVisualAggregation(rows, columns, visual, [], []);
    expect(result.chartData).toHaveLength(6);
    expect(result.chartData.slice(0, 5).map((d) => d.key)).toEqual([
      'Cat_1',
      'Cat_2',
      'Cat_3',
      'Cat_4',
      'Cat_5',
    ]);
    expect(result.chartData[5].key).toBe('__other__');
    expect(result.chartData[5].value).toBe(300 + 200 + 100);
  });

  it('invalidates chart motion key when topNLimit or groupOtherBucket changes', () => {
    const base = buildChartMotionKey({
      datasetKey: 'ds1',
      externalFilters: [],
      categoryField: 'Category',
      valueField: 'Sales',
      aggregation: 'sum',
      granularity: 'month',
      topNLimit: 5,
      groupOtherBucket: true,
    });
    const top10 = buildChartMotionKey({
      datasetKey: 'ds1',
      externalFilters: [],
      categoryField: 'Category',
      valueField: 'Sales',
      aggregation: 'sum',
      granularity: 'month',
      topNLimit: 10,
      groupOtherBucket: true,
    });
    const noOther = buildChartMotionKey({
      datasetKey: 'ds1',
      externalFilters: [],
      categoryField: 'Category',
      valueField: 'Sales',
      aggregation: 'sum',
      granularity: 'month',
      topNLimit: 5,
      groupOtherBucket: false,
    });

    expect(base).not.toBe(top10);
    expect(base).not.toBe(noOther);
  });
});

describe('multi-page duplicate and reorder helpers', () => {
  const sampleVisual: VisualConfig = {
    id: 'vis_1',
    type: 'column',
    title: 'Revenue',
    categoryField: 'Region',
    valueField: 'Sales',
    aggregation: 'sum',
    dateGranularity: 'month',
    colorPalette: 'theme',
    note: 'North leads Q4',
    noteCollapsed: false,
    topNLimit: 5,
    colSpan: 6,
    height: 300,
  };

  const pages: ReportPage[] = [
    { id: 'p1', name: 'Overview', visuals: [sampleVisual] },
    { id: 'p2', name: 'Details', visuals: [] },
  ];

  it('duplicates a page directly after the source with unique visual IDs and copy name', () => {
    const firstPass = duplicateReportPage(pages, 'p1', 1000);
    expect(firstPass.duplicatedPageId).toBeTruthy();
    expect(firstPass.pages.map((p) => p.name)).toEqual([
      'Overview',
      'Overview (Copy)',
      'Details',
    ]);
    const copiedVisual = firstPass.pages[1].visuals[0];
    expect(copiedVisual.id).not.toBe(sampleVisual.id);
    expect(copiedVisual.note).toBe('North leads Q4');
    expect(copiedVisual.topNLimit).toBe(5);

    const secondPass = duplicateReportPage(firstPass.pages, 'p1', 2000);
    expect(secondPass.pages.map((p) => p.name)).toEqual([
      'Overview',
      'Overview (Copy 2)',
      'Overview (Copy)',
      'Details',
    ]);
  });

  it('moves pages left and right safely within bounds', () => {
    const movedRight = moveReportPage(pages, 'p1', 1);
    expect(movedRight.map((p) => p.id)).toEqual(['p2', 'p1']);

    const movedLeft = moveReportPage(movedRight, 'p1', -1);
    expect(movedLeft.map((p) => p.id)).toEqual(['p1', 'p2']);

    // Out of bounds should be a no-op
    expect(moveReportPage(pages, 'p1', -1).map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(moveReportPage(pages, 'p2', 1).map((p) => p.id)).toEqual(['p1', 'p2']);
  });
});
