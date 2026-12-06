import { ColumnNumberFormat, VisualConfig } from '../types/bi';
import { VisualAggregationResult, formatMetricValue } from './aggregator';
import { clampColStart } from './gridSnapping';

export const KEYBOARD_SPAN_OPTIONS = [3, 4, 6, 8, 9, 12] as const;
export const MIN_VISUAL_HEIGHT = 180;
export const MAX_VISUAL_HEIGHT = 560;

export type KeyboardGridAction =
  | { kind: 'update'; patch: Partial<VisualConfig> }
  | { kind: 'reorder'; direction: -1 | 1 };

export function computeKeyboardMoveOrResize(
  visual: VisualConfig,
  key: string,
  shiftKey: boolean
): KeyboardGridAction | null {
  const currentSpan = KEYBOARD_SPAN_OPTIONS.includes(
    visual.colSpan as (typeof KEYBOARD_SPAN_OPTIONS)[number]
  )
    ? visual.colSpan
    : 6;
  const currentStart = clampColStart(visual.colStart, currentSpan) ?? 1;

  if (!shiftKey) {
    if (key === 'ArrowLeft') {
      const nextStart = Math.max(1, currentStart - 1);
      if (nextStart === visual.colStart) return null;
      return { kind: 'update', patch: { colStart: nextStart } };
    }
    if (key === 'ArrowRight') {
      const maxStart = Math.max(1, 13 - currentSpan);
      const nextStart = Math.min(maxStart, currentStart + 1);
      if (nextStart === visual.colStart) return null;
      return { kind: 'update', patch: { colStart: nextStart } };
    }
    if (key === 'ArrowUp') {
      return { kind: 'reorder', direction: -1 };
    }
    if (key === 'ArrowDown') {
      return { kind: 'reorder', direction: 1 };
    }
    return null;
  }

  // Shift + Arrow keys resize width (colSpan) or height
  if (key === 'ArrowRight' || key === 'ArrowLeft') {
    const idx = KEYBOARD_SPAN_OPTIONS.indexOf(
      currentSpan as (typeof KEYBOARD_SPAN_OPTIONS)[number]
    );
    const nextIdx =
      key === 'ArrowRight'
        ? Math.min(KEYBOARD_SPAN_OPTIONS.length - 1, idx + 1)
        : Math.max(0, idx - 1);
    const nextSpan = KEYBOARD_SPAN_OPTIONS[nextIdx];
    if (nextSpan === currentSpan) return null;
    const adjustedStart = clampColStart(visual.colStart, nextSpan);
    return {
      kind: 'update',
      patch: {
        colSpan: nextSpan,
        ...(adjustedStart !== undefined ? { colStart: adjustedStart } : {}),
      },
    };
  }

  if (key === 'ArrowDown' || key === 'ArrowUp') {
    const delta = key === 'ArrowDown' ? 20 : -20;
    const nextHeight = Math.max(
      MIN_VISUAL_HEIGHT,
      Math.min(MAX_VISUAL_HEIGHT, visual.height + delta)
    );
    if (nextHeight === visual.height) return null;
    return { kind: 'update', patch: { height: nextHeight } };
  }

  return null;
}

const VISUAL_TYPE_NAMES: Record<VisualConfig['type'], string> = {
  kpi: 'KPI card',
  bar: 'Horizontal bar chart',
  column: 'Column chart',
  stacked_column: 'Stacked column chart',
  line: 'Line chart',
  combo: 'Combo bar and line chart',
  scatter: 'Scatter plot',
  pie: 'Pie chart',
  heatmap: 'Heatmap',
  treemap: 'Treemap',
  waterfall: 'Waterfall chart',
  funnel: 'Funnel chart',
  gauge: 'Gauge chart',
  table: 'Data table',
  slicer: 'Filter slicer',
};

export function buildChartAriaSummary(
  visual: VisualConfig,
  agg: VisualAggregationResult | null,
  valueLabel: string,
  columnFormat?: ColumnNumberFormat
): string {
  const typeName =
    visual.type === 'heatmap' && visual.heatmapMode === 'correlation'
      ? 'Correlation matrix heatmap'
      : VISUAL_TYPE_NAMES[visual.type];

  if (!agg) {
    return `${typeName} titled ${visual.title}.`;
  }

  if (visual.type === 'kpi' || visual.type === 'gauge') {
    const val = formatMetricValue(agg.kpiResult.value, visual.aggregation, false, columnFormat);
    const targetNote =
      visual.type === 'gauge' && visual.gaugeTarget
        ? ` Target is ${formatMetricValue(visual.gaugeTarget, visual.aggregation, false, columnFormat)}.`
        : '';
    return `${typeName} titled ${visual.title}. ${valueLabel}: ${val} across ${agg.kpiResult.count} records.${targetNote}`;
  }

  if (visual.type === 'heatmap' && agg.correlationData) {
    const n = agg.correlationData.fields.length;
    return `${typeName} titled ${visual.title} comparing ${n} numeric fields across ${agg.filteredRowCount} rows.`;
  }

  if (visual.type === 'heatmap' && agg.heatmapData) {
    return `${typeName} titled ${visual.title} crossing ${agg.heatmapData.rowField} and ${agg.heatmapData.colField} (${agg.heatmapData.rowItems.length} rows by ${agg.heatmapData.colItems.length} columns).`;
  }

  if (visual.type === 'scatter' && agg.scatterData) {
    return `${typeName} titled ${visual.title} plotting ${agg.scatterData.length} points for ${visual.valueField} vs ${visual.secondaryValueField ?? visual.valueField}.`;
  }

  if (visual.type === 'stacked_column' && agg.stackedData) {
    return `${typeName} titled ${visual.title} with ${agg.stackedData.length} categories stacked by ${visual.secondaryCategoryField ?? 'series'}.`;
  }

  if (visual.type === 'combo' && agg.comboData) {
    return `${typeName} titled ${visual.title} comparing ${visual.valueField} and ${visual.secondaryValueField ?? 'count'} across ${agg.comboData.length} categories.`;
  }

  if (visual.type === 'waterfall' && agg.waterfallData) {
    return `${typeName} titled ${visual.title} with ${agg.waterfallData.length} steps.`;
  }

  const count = agg.chartData.length;
  const top = agg.chartData[0];
  const topNote = top
    ? ` First item ${top.label}: ${formatMetricValue(top.value, visual.aggregation, false, columnFormat)}.`
    : '';
  return `${typeName} titled ${visual.title} showing ${valueLabel} across ${count} categories.${topNote}`;
}

export interface AccessibleTableModel {
  caption: string;
  headers: string[];
  rows: string[][];
}

const MAX_SR_ROWS = 60;

export function buildAccessibleTableModel(
  visual: VisualConfig,
  agg: VisualAggregationResult | null,
  valueLabel: string,
  columnFormat?: ColumnNumberFormat
): AccessibleTableModel {
  const caption = `${visual.title} — accessible data summary`;
  if (!agg) {
    return { caption, headers: ['Status'], rows: [['No aggregated data available']] };
  }

  const fmt = (v: number) => formatMetricValue(v, visual.aggregation, false, columnFormat);

  if (visual.type === 'kpi') {
    if (agg.chartData.length > 0) {
      return {
        caption,
        headers: ['Period', valueLabel, 'Records'],
        rows: agg.chartData.slice(0, MAX_SR_ROWS).map((d) => [
          d.label,
          fmt(d.value),
          String(d.count),
        ]),
      };
    }
    return {
      caption,
      headers: ['Metric', 'Value', 'Records'],
      rows: [[valueLabel, fmt(agg.kpiResult.value), String(agg.kpiResult.count)]],
    };
  }

  if (visual.type === 'gauge') {
    const target =
      visual.gaugeTarget && visual.gaugeTarget > 0
        ? visual.gaugeTarget
        : Math.max(agg.kpiResult.value * 1.25, 100);
    const pct = target > 0 ? ((agg.kpiResult.value / target) * 100).toFixed(1) : '0.0';
    return {
      caption,
      headers: ['Metric', 'Current', 'Target', 'Progress'],
      rows: [[valueLabel, fmt(agg.kpiResult.value), fmt(target), `${pct}%`]],
    };
  }

  if (visual.type === 'stacked_column' && agg.stackedData && agg.stackedSeriesKeys) {
    const keys = agg.stackedSeriesKeys.slice(0, 8);
    return {
      caption,
      headers: [agg.effectiveCategoryField || 'Category', ...keys, 'Total'],
      rows: agg.stackedData.slice(0, MAX_SR_ROWS).map((row) => [
        row.label,
        ...keys.map((k) => fmt(row.values[k] ?? 0)),
        fmt(row.total),
      ]),
    };
  }

  if (visual.type === 'combo' && agg.comboData) {
    const lineLabel = agg.effectiveSecondaryValueField || 'Line series';
    return {
      caption,
      headers: [agg.effectiveCategoryField || 'Category', valueLabel, lineLabel, 'Records'],
      rows: agg.comboData.slice(0, MAX_SR_ROWS).map((d) => [
        d.label,
        fmt(d.barValue),
        formatMetricValue(d.lineValue, visual.secondaryAggregation ?? visual.aggregation, false),
        String(d.count),
      ]),
    };
  }

  if (visual.type === 'scatter' && agg.scatterData) {
    return {
      caption,
      headers: [
        agg.effectiveCategoryField || 'Item',
        agg.effectiveValueField || 'X',
        agg.effectiveSecondaryValueField || 'Y',
        'Records',
      ],
      rows: agg.scatterData.slice(0, MAX_SR_ROWS).map((pt) => [
        pt.label,
        fmt(pt.x),
        String(Number(pt.y.toFixed(2))),
        String(pt.count),
      ]),
    };
  }

  if (visual.type === 'waterfall' && agg.waterfallData) {
    return {
      caption,
      headers: ['Step', 'Delta', 'Running Total'],
      rows: agg.waterfallData.slice(0, MAX_SR_ROWS).map((w) => [
        w.label,
        fmt(w.delta),
        fmt(w.runningTotal),
      ]),
    };
  }

  if (visual.type === 'heatmap' && agg.correlationData) {
    return {
      caption,
      headers: ['Row Field', 'Column Field', 'Pearson r', 'Pairs'],
      rows: agg.correlationData.cells.slice(0, MAX_SR_ROWS).map((c) => [
        c.rowField,
        c.colField,
        c.r !== null ? c.r.toFixed(3) : 'N/A',
        String(c.pairCount),
      ]),
    };
  }

  if (visual.type === 'heatmap' && agg.heatmapData) {
    const rowLabelMap = new Map(agg.heatmapData.rowItems.map((r) => [r.key, r.label]));
    const colLabelMap = new Map(agg.heatmapData.colItems.map((c) => [c.key, c.label]));
    return {
      caption,
      headers: [agg.heatmapData.rowField, agg.heatmapData.colField, valueLabel, 'Records'],
      rows: agg.heatmapData.cells
        .filter((c) => c.hasData)
        .slice(0, MAX_SR_ROWS)
        .map((c) => [
          rowLabelMap.get(c.rowKey) ?? c.rowKey,
          colLabelMap.get(c.colKey) ?? c.colKey,
          fmt(c.value),
          String(c.count),
        ]),
    };
  }

  return {
    caption,
    headers: [agg.effectiveCategoryField || 'Category', valueLabel, 'Records'],
    rows: agg.chartData.slice(0, MAX_SR_ROWS).map((d) => [
      d.label,
      fmt(d.value),
      String(d.filteredCount),
    ]),
  };
}
