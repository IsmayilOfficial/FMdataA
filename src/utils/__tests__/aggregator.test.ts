import { describe, expect, it } from 'vitest';
import {
  aggregateData,
  areVisualsCompatibleForHighlight,
  computeKpiValue,
  computeVisualAggregation,
  extractCategoricalValueCounts,
  filterCompatibleVisualFilters,
  filterRows,
  formatMetricValue,
  isVisualHighlightSource,
} from '../aggregator';
import { ActiveFilter, ColumnSchema, DataRow, VisualConfig } from '../../types/bi';

const columns: ColumnSchema[] = [
  { id: 'c1', name: 'Date', type: 'date' },
  { id: 'c2', name: 'Region', type: 'text' },
  { id: 'c3', name: 'Revenue', type: 'currency' },
  { id: 'c4', name: 'IsVIP', type: 'boolean' },
];

const rows: DataRow[] = [
  { Date: '25/01/2025', Region: 'North', Revenue: '$1,000.00', IsVIP: 'True' },
  { Date: '04/02/2025', Region: 'North', Revenue: '$500.00', IsVIP: 'False' },
  { Date: '18/02/2025', Region: 'South', Revenue: '$750.00', IsVIP: 'True' },
];

describe('aggregator engine', () => {
  it('computes streaming KPI metrics for currency values without overflow', () => {
    expect(computeKpiValue(rows, 'Revenue', 'sum')).toEqual({ value: 2250, count: 3 });
    expect(computeKpiValue(rows, 'Revenue', 'average')).toEqual({ value: 750, count: 3 });
    expect(computeKpiValue(rows, 'Revenue', 'min')).toEqual({ value: 500, count: 3 });
    expect(computeKpiValue(rows, 'Revenue', 'max')).toEqual({ value: 1000, count: 3 });
    expect(computeKpiValue(rows, 'Region', 'count')).toEqual({ value: 3, count: 3 });
  });

  it('infers day-first mixed dates when bucketing and filtering', () => {
    const byMonth = aggregateData(rows, columns, 'Date', 'Revenue', 'sum', 'month', 'label-asc');
    expect(byMonth.map((d) => d.key)).toEqual(['2025-01', '2025-02']);
    expect(byMonth[0].value).toBe(1000);
    expect(byMonth[1].value).toBe(1250);
  });

  it('cross-filters and computes stacked highlight remainders accurately', () => {
    const regionVisual: VisualConfig = {
      id: 'vis_region',
      type: 'column',
      title: 'Revenue by Region',
      categoryField: 'Region',
      valueField: 'Revenue',
      aggregation: 'sum',
      dateGranularity: 'month',
      colorPalette: 'blue',
      colSpan: 6,
      height: 300,
    };

    const filters: ActiveFilter[] = [
      {
        id: 'flt_vip',
        sourceVisualId: 'vis_vip_slicer',
        field: 'IsVIP',
        granularity: 'month',
        values: ['True'],
      },
      {
        id: 'flt_date',
        sourceVisualId: 'vis_date',
        field: 'Date',
        granularity: 'month',
        values: ['2025-02'],
      },
    ];

    const filtered = filterRows(rows, columns, filters);
    expect(filtered).toHaveLength(1);
    expect(filtered[0]['Region']).toBe('South');

    const visAgg = computeVisualAggregation(
      rows,
      columns,
      regionVisual,
      filters,
      ['vis_vip_slicer']
    );

    // Baseline respects slicer (IsVIP = True -> North 1000, South 750)
    expect(visAgg.baselineKpiResult.value).toBe(1750);
    // Highlighted respects slicer + date filter (2025-02 & True -> South 750)
    expect(visAgg.kpiResult.value).toBe(750);

    const north = visAgg.chartData.find((d) => d.key === 'North');
    const south = visAgg.chartData.find((d) => d.key === 'South');
    expect(north?.baselineValue).toBe(1000);
    expect(north?.value).toBe(0);
    expect(north?.remainderValue).toBe(1000);
    expect(north?.isHighlighted).toBe(false);
    expect(south?.value).toBe(750);
    expect(south?.isHighlighted).toBe(true);
  });

  it('aggregates 2D heatmap matrix values, missing intersections, and cross-highlights', () => {
    const heatmapVisual: VisualConfig = {
      id: 'vis_heatmap',
      type: 'heatmap',
      title: 'Revenue by Region × Date',
      categoryField: 'Region',
      secondaryCategoryField: 'Date',
      valueField: 'Revenue',
      aggregation: 'sum',
      dateGranularity: 'month',
      colorPalette: 'blue',
      colSpan: 8,
      height: 340,
    };

    const baseAgg = computeVisualAggregation(rows, columns, heatmapVisual, [], []);
    expect(baseAgg.heatmapData).toBeDefined();
    const matrix = baseAgg.heatmapData!;

    expect(matrix.rowField).toBe('Region');
    expect(matrix.colField).toBe('Date');
    expect(matrix.rowItems.map((r) => r.key)).toEqual(['North', 'South']);
    expect(matrix.colItems.map((c) => c.key)).toEqual(['2025-01', '2025-02']);
    expect(matrix.minValue).toBe(500);
    expect(matrix.maxValue).toBe(1000);

    const northJan = matrix.cells.find((c) => c.rowKey === 'North' && c.colKey === '2025-01');
    const northFeb = matrix.cells.find((c) => c.rowKey === 'North' && c.colKey === '2025-02');
    const southJan = matrix.cells.find((c) => c.rowKey === 'South' && c.colKey === '2025-01');
    const southFeb = matrix.cells.find((c) => c.rowKey === 'South' && c.colKey === '2025-02');

    expect(northJan?.value).toBe(1000);
    expect(northJan?.hasData).toBe(true);
    expect(northFeb?.value).toBe(500);
    expect(northFeb?.hasData).toBe(true);
    expect(southJan?.hasData).toBe(false);
    expect(southJan?.count).toBe(0);
    expect(southFeb?.value).toBe(750);
    expect(southFeb?.hasData).toBe(true);

    // Cross-filter from another visual (IsVIP = True) should keep North Jan (1000) & South Feb (750) highlighted
    const crossFilters: ActiveFilter[] = [
      {
        id: 'flt_other',
        sourceVisualId: 'vis_other',
        field: 'IsVIP',
        granularity: 'month',
        values: ['True'],
      },
    ];
    const crossAgg = computeVisualAggregation(rows, columns, heatmapVisual, crossFilters, []);
    const crossMatrix = crossAgg.heatmapData!;
    expect(crossMatrix.minValue).toBe(750);
    expect(crossMatrix.maxValue).toBe(1000);

    const cfNorthFeb = crossMatrix.cells.find(
      (c) => c.rowKey === 'North' && c.colKey === '2025-02'
    );
    expect(cfNorthFeb?.hasData).toBe(false);
    expect(cfNorthFeb?.isHighlighted).toBe(false);
    expect(cfNorthFeb?.baselineValue).toBe(500);
  });

  it('extracts sorted categorical value counts for FilterBar search', () => {
    const counts = extractCategoricalValueCounts(rows, columns, 'Region');
    expect(counts).toEqual([
      { key: 'North', label: 'North', count: 2 },
      { key: 'South', label: 'South', count: 1 },
    ]);

    const dateCounts = extractCategoricalValueCounts(rows, columns, 'Date', 'month');
    expect(dateCounts.map((d) => d.key)).toEqual(['2025-02', '2025-01']);
  });

  it('computes chronological sparkline points for KPI visuals over chosen date granularity', () => {
    const kpiVisual: VisualConfig = {
      id: 'vis_kpi',
      type: 'kpi',
      title: 'Total Revenue',
      categoryField: 'Region',
      valueField: 'Revenue',
      aggregation: 'sum',
      dateGranularity: 'month',
      colorPalette: 'theme',
      colSpan: 3,
      height: 180,
    };

    const agg = computeVisualAggregation(rows, columns, kpiVisual, [], []);
    expect(agg.kpiResult).toEqual({ value: 2250, count: 3 });
    expect(agg.sparklineField).toBe('Date');
    expect(agg.chartData.map((d) => ({ key: d.key, value: d.value }))).toEqual([
      { key: '2025-01', value: 1000 },
      { key: '2025-02', value: 1250 },
    ]);

    const filteredAgg = computeVisualAggregation(
      rows,
      columns,
      kpiVisual,
      [
        {
          id: 'flt_vip',
          sourceVisualId: 'vis_slicer',
          field: 'IsVIP',
          granularity: 'month',
          values: ['True'],
        },
      ],
      ['vis_slicer']
    );
    expect(filteredAgg.kpiResult).toEqual({ value: 1750, count: 2 });
    expect(filteredAgg.chartData.map((d) => ({ key: d.key, value: d.value }))).toEqual([
      { key: '2025-01', value: 1000 },
      { key: '2025-02', value: 750 },
    ]);
  });

  it('formats metrics using global ColumnNumberFormat rules', () => {
    expect(
      formatMetricValue(1234.5, 'sum', false, { prefix: '$', decimals: 2 })
    ).toBe('$1,234.50');
    expect(
      formatMetricValue(-1234.5, 'sum', false, { prefix: '$', decimals: 2 })
    ).toBe('-$1,234.50');
    expect(
      formatMetricValue(42.34, 'average', false, { suffix: '%', decimals: 1 })
    ).toBe('42.3%');
    expect(
      formatMetricValue(12500, 'sum', false, { prefix: '€', compact: true, decimals: 1 })
    ).toBe('€12.5K');
    expect(
      formatMetricValue(2500000, 'sum', true, { prefix: '$', decimals: 1 })
    ).toBe('$2.5M');
    expect(
      formatMetricValue(-0.001, 'sum', false, { prefix: '$', decimals: 0 })
    ).toBe('$0');
  });

  it('aggregates stacked_column, combo, scatter, waterfall, correlation heatmap, and Year>Quarter>Month drill-down', () => {
    const extendedCols: ColumnSchema[] = [
      { id: 'c1', name: 'Date', type: 'date' },
      { id: 'c2', name: 'Region', type: 'text' },
      { id: 'c3', name: 'Segment', type: 'text' },
      { id: 'c4', name: 'Revenue', type: 'currency' },
      { id: 'c5', name: 'Profit', type: 'currency' },
    ];
    const extendedRows: DataRow[] = [
      { Date: '2024-11-10', Region: 'North', Segment: 'Enterprise', Revenue: 400, Profit: 80 },
      { Date: '2025-01-12', Region: 'North', Segment: 'Enterprise', Revenue: 1000, Profit: 250 },
      { Date: '2025-01-25', Region: 'North', Segment: 'SMB', Revenue: 200, Profit: 30 },
      { Date: '2025-04-05', Region: 'South', Segment: 'Enterprise', Revenue: 600, Profit: 150 },
      { Date: '2025-05-14', Region: 'South', Segment: 'SMB', Revenue: 300, Profit: 45 },
    ];

    // Stacked column
    const stackedAgg = computeVisualAggregation(
      extendedRows,
      extendedCols,
      {
        id: 'vis_stack',
        type: 'stacked_column',
        title: 'Revenue by Region & Segment',
        categoryField: 'Region',
        secondaryCategoryField: 'Segment',
        valueField: 'Revenue',
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        colSpan: 6,
        height: 320,
      },
      [],
      []
    );
    expect(stackedAgg.stackedSeriesKeys).toEqual(['Enterprise', 'SMB']);
    const northStack = stackedAgg.stackedData?.find((d) => d.key === 'North');
    expect(northStack?.values['Enterprise']).toBe(1400);
    expect(northStack?.values['SMB']).toBe(200);

    // Combo (bar + line)
    const comboAgg = computeVisualAggregation(
      extendedRows,
      extendedCols,
      {
        id: 'vis_combo',
        type: 'combo',
        title: 'Revenue & Profit',
        categoryField: 'Region',
        valueField: 'Revenue',
        secondaryValueField: 'Profit',
        aggregation: 'sum',
        secondaryAggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        colSpan: 8,
        height: 340,
      },
      [],
      []
    );
    const northCombo = comboAgg.comboData?.find((d) => d.key === 'North');
    expect(northCombo?.barValue).toBe(1600);
    expect(northCombo?.lineValue).toBe(360);

    // Scatter
    const scatterAgg = computeVisualAggregation(
      extendedRows,
      extendedCols,
      {
        id: 'vis_scatter',
        type: 'scatter',
        title: 'Revenue vs Profit by Region',
        categoryField: 'Region',
        valueField: 'Revenue',
        secondaryValueField: 'Profit',
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        colSpan: 6,
        height: 320,
      },
      [],
      []
    );
    expect(scatterAgg.scatterData).toHaveLength(2);
    expect(scatterAgg.scatterData?.find((p) => p.key === 'South')).toMatchObject({
      x: 900,
      y: 195,
    });

    // Waterfall
    const wfAgg = computeVisualAggregation(
      extendedRows,
      extendedCols,
      {
        id: 'vis_wf',
        type: 'waterfall',
        title: 'Bridge',
        categoryField: 'Region',
        valueField: 'Revenue',
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        sortMode: 'value-desc',
        colSpan: 6,
        height: 320,
      },
      [],
      []
    );
    expect(wfAgg.waterfallData).toHaveLength(3);
    expect(wfAgg.waterfallData?.[0]).toMatchObject({ key: 'North', base: 0, runningTotal: 1600 });
    expect(wfAgg.waterfallData?.[1]).toMatchObject({ key: 'South', base: 1600, runningTotal: 2500 });
    expect(wfAgg.waterfallData?.[2]).toMatchObject({ isTotal: true, runningTotal: 2500 });

    // Correlation heatmap
    const corrAgg = computeVisualAggregation(
      extendedRows,
      extendedCols,
      {
        id: 'vis_corr',
        type: 'heatmap',
        heatmapMode: 'correlation',
        title: 'Metric Correlations',
        categoryField: 'Region',
        valueField: 'Revenue',
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        colSpan: 8,
        height: 340,
      },
      [],
      []
    );
    expect(corrAgg.correlationData?.fields).toEqual(['Revenue', 'Profit']);
    const revProf = corrAgg.correlationData?.cells.find(
      (c) => c.rowField === 'Revenue' && c.colField === 'Profit'
    );
    expect(revProf?.r).toBeGreaterThan(0.95);

    // Drill-down: Year -> Quarter -> Month
    const drillYear = computeVisualAggregation(
      extendedRows,
      extendedCols,
      {
        id: 'vis_drill',
        type: 'column',
        title: 'Revenue Drill',
        categoryField: 'Date',
        valueField: 'Revenue',
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        enableDrillDown: true,
        drillPath: { year: '2025' },
        sortMode: 'label-asc',
        colSpan: 6,
        height: 320,
      },
      [],
      []
    );
    expect(drillYear.effectiveDateGranularity).toBe('quarter');
    expect(drillYear.chartData.map((d) => d.key)).toEqual(['2025-Q1', '2025-Q2']);
  });

  it('ignores incompatible filters for missing columns and cross-page non-global scopes', () => {
    const missingFieldFilter: ActiveFilter = {
      id: 'flt_missing',
      sourceVisualId: 'vis_other_page',
      pageId: 'page_2',
      isGlobal: false,
      field: 'Department',
      granularity: 'full',
      values: ['Sales'],
    };
    const samePageValidFilter: ActiveFilter = {
      id: 'flt_region',
      sourceVisualId: 'vis_region',
      pageId: 'page_1',
      isGlobal: false,
      field: 'Region',
      granularity: 'full',
      values: ['North'],
    };

    // filterRows must ignore filters whose field is not in columns rather than returning 0 rows
    expect(filterRows(rows, columns, [missingFieldFilter])).toHaveLength(3);

    const compatible = filterCompatibleVisualFilters(
      [missingFieldFilter, samePageValidFilter],
      columns,
      'page_1'
    );
    expect(compatible).toEqual([samePageValidFilter]);
  });

  it('determines highlight-on-click source eligibility and visual compatibility accurately', () => {
    const sourceBar: VisualConfig = {
      id: 'vis_bar',
      type: 'bar',
      title: 'Revenue by Region',
      categoryField: 'Region',
      valueField: 'Revenue',
      aggregation: 'sum',
      dateGranularity: 'month',
      colorPalette: 'theme',
      colSpan: 6,
      height: 300,
    };
    const targetKpi: VisualConfig = {
      id: 'vis_kpi',
      type: 'kpi',
      title: 'Total Revenue',
      categoryField: 'Region',
      valueField: 'Revenue',
      aggregation: 'sum',
      dateGranularity: 'month',
      colorPalette: 'theme',
      colSpan: 4,
      height: 180,
    };
    const targetPie: VisualConfig = {
      id: 'vis_pie',
      type: 'pie',
      title: 'Revenue by VIP',
      categoryField: 'IsVIP',
      valueField: 'Revenue',
      aggregation: 'sum',
      dateGranularity: 'month',
      colorPalette: 'theme',
      colSpan: 6,
      height: 300,
    };
    const corrHeatmap: VisualConfig = {
      id: 'vis_corr',
      type: 'heatmap',
      heatmapMode: 'correlation',
      title: 'Correlations',
      categoryField: 'Region',
      valueField: 'Revenue',
      aggregation: 'sum',
      dateGranularity: 'month',
      colorPalette: 'theme',
      colSpan: 6,
      height: 300,
    };
    const disabledSource: VisualConfig = {
      ...sourceBar,
      id: 'vis_disabled',
      highlightOnClick: false,
    };

    expect(isVisualHighlightSource(sourceBar, columns)).toBe(true);
    expect(isVisualHighlightSource(targetKpi, columns)).toBe(false);
    expect(isVisualHighlightSource(corrHeatmap, columns)).toBe(false);
    expect(isVisualHighlightSource(disabledSource, columns)).toBe(false);

    // Same page with shared Region column -> compatible
    expect(
      areVisualsCompatibleForHighlight(sourceBar, targetKpi, columns, columns, 'p1', 'p1')
    ).toBe(true);
    expect(
      areVisualsCompatibleForHighlight(sourceBar, targetPie, columns, columns, 'p1', 'p1')
    ).toBe(true);

    // Different page -> not compatible
    expect(
      areVisualsCompatibleForHighlight(sourceBar, targetKpi, columns, columns, 'p1', 'p2')
    ).toBe(false);

    // Target dataset missing source categoryField ('Region') -> not compatible
    const otherCols: ColumnSchema[] = [
      { id: 'oc1', name: 'Category', type: 'text' },
      { id: 'oc2', name: 'Cost', type: 'currency' },
    ];
    expect(
      areVisualsCompatibleForHighlight(sourceBar, targetPie, columns, otherCols, 'p1', 'p1')
    ).toBe(false);
  });

  it('highlights clicked source visual and filters compatible sibling visuals to the related subset', () => {
    const clickFilter: ActiveFilter[] = [
      {
        id: 'flt_vis_region',
        sourceVisualId: 'vis_region',
        pageId: 'page_1',
        isGlobal: false,
        field: 'Region',
        granularity: 'full',
        values: ['North'],
      },
    ];

    const sourceVisual: VisualConfig = {
      id: 'vis_region',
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

    const siblingPie: VisualConfig = {
      id: 'vis_vip_pie',
      type: 'pie',
      title: 'Revenue by VIP',
      categoryField: 'IsVIP',
      valueField: 'Revenue',
      aggregation: 'sum',
      dateGranularity: 'month',
      colorPalette: 'theme',
      colSpan: 6,
      height: 300,
    };

    const siblingTable: VisualConfig = {
      id: 'vis_date_table',
      type: 'table',
      title: 'Revenue by Date',
      categoryField: 'Date',
      valueField: 'Revenue',
      aggregation: 'sum',
      dateGranularity: 'month',
      colorPalette: 'theme',
      colSpan: 6,
      height: 300,
    };

    // Source visual retains all sibling categories with isHighlighted toggled
    const sourceAgg = computeVisualAggregation(rows, columns, sourceVisual, clickFilter, []);
    expect(sourceAgg.chartData.find((d) => d.key === 'North')?.isHighlighted).toBe(true);
    expect(sourceAgg.chartData.find((d) => d.key === 'South')?.isHighlighted).toBe(false);
    expect(sourceAgg.chartData.find((d) => d.key === 'South')?.baselineValue).toBe(750);

    // Compatible sibling pie shows North subset ($1,000 True + $500 False = $1,500 vs $2,250 baseline)
    const pieAgg = computeVisualAggregation(rows, columns, siblingPie, clickFilter, []);
    expect(pieAgg.baselineRowCount).toBe(3);
    expect(pieAgg.filteredRowCount).toBe(2);
    expect(pieAgg.baselineKpiResult.value).toBe(2250);
    expect(pieAgg.kpiResult.value).toBe(1500);
    expect(pieAgg.chartData.find((d) => d.key === 'True')?.value).toBe(1000);
    expect(pieAgg.chartData.find((d) => d.key === 'False')?.value).toBe(500);

    // Compatible sibling table shows North-only subset per month (Feb drops South $750 -> $500)
    const tableAgg = computeVisualAggregation(rows, columns, siblingTable, clickFilter, []);
    expect(tableAgg.baselineRowCount).toBe(3);
    expect(tableAgg.filteredRowCount).toBe(2);
    expect(tableAgg.chartData.find((d) => d.key === '2025-01')?.value).toBe(1000);
    expect(tableAgg.chartData.find((d) => d.key === '2025-02')?.value).toBe(500);
    expect(tableAgg.chartData.find((d) => d.key === '2025-02')?.baselineValue).toBe(1250);
  });
});

