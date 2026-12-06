import {
  ActiveFilter,
  ColumnSchema,
  DataRow,
  MeasureDef,
  VisualConfig,
  isCategoricalColumnType,
  isNumericColumnType,
} from '../types/bi';
import { aggregateData, computeKpiValue, getDateBucket } from './aggregator';
import {
  ValidatedAskDataResponse,
  buildDefaultVisualLayoutForType,
  validateAndResolveAskDataResponse,
} from './askDataSchema';

export interface GeminiTrendItem {
  title: string;
  direction: 'up' | 'down' | 'mixed' | 'stable' | string;
  metricHighlight: string;
  detail: string;
}

export interface GeminiInsightItem {
  category: string;
  finding: string;
  recommendation: string;
}

export interface GeminiTrendAnalysisResult {
  headline: string;
  trends: GeminiTrendItem[];
  insights: GeminiInsightItem[];
  nextQuestions: string[];
}

export function buildAggregatedDatasetSummary(params: {
  datasetName: string;
  columns: ColumnSchema[];
  filteredRows: DataRow[];
  totalRowCount: number;
  filters: ActiveFilter[];
}) {
  const { datasetName, columns, filteredRows, totalRowCount, filters } = params;

  const numericCols = columns.filter((c) => isNumericColumnType(c.type));
  const nonIdCatCols = columns.filter(
    (c) => isCategoricalColumnType(c.type) && c.type !== 'id'
  );
  const textCols =
    nonIdCatCols.length > 0
      ? nonIdCatCols
      : columns.filter((c) => isCategoricalColumnType(c.type));
  const dateCols = columns.filter((c) => c.type === 'date');

  const primaryMetric = numericCols[0]?.name ?? '';

  const numericSummary = numericCols.slice(0, 8).map((col) => {
    const sum = computeKpiValue(filteredRows, col.name, 'sum');
    const avg = computeKpiValue(filteredRows, col.name, 'average');
    const min = computeKpiValue(filteredRows, col.name, 'min');
    const max = computeKpiValue(filteredRows, col.name, 'max');
    return {
      column: col.name,
      sum: Number(sum.value.toFixed(2)),
      average: Number(avg.value.toFixed(2)),
      min: Number(min.value.toFixed(2)),
      max: Number(max.value.toFixed(2)),
      records: sum.count,
    };
  });

  const categoryBreakdowns = textCols.slice(0, 4).map((col) => {
    const items = aggregateData(
      filteredRows,
      columns,
      col.name,
      primaryMetric,
      primaryMetric ? 'sum' : 'count',
      'month',
      'value-desc'
    ).slice(0, 8);
    return {
      column: col.name,
      metric: primaryMetric || 'count',
      topValues: items.map((d) => ({
        label: d.label,
        value: Number(d.value.toFixed(2)),
        count: d.count,
      })),
    };
  });

  const timeSeries =
    dateCols.length > 0
      ? aggregateData(
          filteredRows,
          columns,
          dateCols[0].name,
          primaryMetric,
          primaryMetric ? 'sum' : 'count',
          'month',
          'label-asc'
        )
          .slice(-24)
          .map((d) => ({
            period: d.label,
            value: Number(d.value.toFixed(2)),
            count: d.count,
          }))
      : [];

  const colMap = new Map(columns.map((c) => [c.name, c]));
  const activeFilters = filters.map((f) => {
    const col = colMap.get(f.field);
    return {
      field: f.field,
      values: f.values.map((v) =>
        col?.type === 'date' ? getDateBucket(v, f.granularity).label : v
      ),
    };
  });

  return {
    datasetName,
    filteredRowCount: filteredRows.length,
    totalRowCount,
    activeFilters,
    columns: columns.map((c) => ({ name: c.name, type: c.type })),
    numericSummary,
    categoryBreakdowns,
    timeSeries,
  };
}

export async function runGeminiTrendAnalysis(params: {
  datasetName: string;
  columns: ColumnSchema[];
  filteredRows: DataRow[];
  totalRowCount: number;
  filters: ActiveFilter[];
  seasonalityDetection?: boolean;
}): Promise<GeminiTrendAnalysisResult> {
  const summary = buildAggregatedDatasetSummary(params);

  const response = await fetch('/api/trend-analysis', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...summary,
      seasonalityDetection: Boolean(params.seasonalityDetection),
    }),
  });

  const data = (await response.json().catch(() => null)) as
    | (GeminiTrendAnalysisResult & { error?: string })
    | null;

  if (!response.ok) {
    throw new Error(data?.error || `Trend analysis failed (${response.status}).`);
  }

  if (!data || !data.headline || !Array.isArray(data.trends)) {
    throw new Error('Received an unexpected response format from the analysis service.');
  }

  return {
    headline: data.headline,
    trends: data.trends,
    insights: Array.isArray(data.insights) ? data.insights : [],
    nextQuestions: Array.isArray(data.nextQuestions) ? data.nextQuestions : [],
  };
}

export interface AskDataRenderPlan {
  visualConfig: Omit<VisualConfig, 'id'>;
  filters: ValidatedAskDataResponse['filters'];
  explanation: string;
}

export async function askDataForVisual(params: {
  question: string;
  datasetName: string;
  columns: ColumnSchema[];
  measures?: MeasureDef[];
  filteredRows: DataRow[];
  totalRowCount: number;
  filters: ActiveFilter[];
}): Promise<AskDataRenderPlan> {
  const summary = buildAggregatedDatasetSummary(params);
  const measures = params.measures ?? [];

  const response = await fetch('/api/ask-data', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...summary,
      question: params.question.trim(),
      measures: measures.map((m) => ({ name: m.name, expression: m.expression })),
    }),
  });

  const data = (await response.json().catch(() => null)) as
    | (Record<string, unknown> & { error?: string })
    | null;

  if (!response.ok) {
    throw new Error(data?.error || `Ask your data failed (${response.status}).`);
  }

  const checked = validateAndResolveAskDataResponse(data, params.columns, measures);
  if (!checked.ok) {
    throw new Error(`Invalid visual config from server: ${checked.error}`);
  }

  const { visual, filters, explanation } = checked.result;
  const layout = buildDefaultVisualLayoutForType(visual.type);
  const catCol = params.columns.find((c) => c.name === visual.categoryField);

  const visualConfig: Omit<VisualConfig, 'id'> = {
    type: visual.type,
    title: visual.title,
    categoryField: visual.categoryField,
    ...(visual.secondaryCategoryField
      ? { secondaryCategoryField: visual.secondaryCategoryField }
      : {}),
    valueField: visual.valueField,
    ...(visual.secondaryValueField ? { secondaryValueField: visual.secondaryValueField } : {}),
    aggregation: visual.aggregation,
    dateGranularity: visual.dateGranularity,
    colorPalette: 'theme',
    donut: visual.type === 'pie',
    sortMode:
      visual.sortMode ??
      (catCol?.type === 'date' || visual.type === 'waterfall' ? 'label-asc' : 'value-desc'),
    ...(visual.showTrendLine ? { showTrendLine: true } : {}),
    ...(visual.showForecast ? { showForecast: true, forecastSteps: 3 } : {}),
    ...(visual.showConfidenceBand ? { showConfidenceBand: true } : {}),
    ...(visual.anomalyMethod ? { anomalyDetection: visual.anomalyMethod } : {}),
    ...(visual.heatmapMode ? { heatmapMode: visual.heatmapMode } : {}),
    ...(visual.gaugeTarget !== undefined ? { gaugeTarget: visual.gaugeTarget } : {}),
    ...(visual.enableDrillDown ? { enableDrillDown: true } : {}),
    ...(visual.tableConditionalFormatting ? { tableConditionalFormatting: true } : {}),
    colSpan: layout.colSpan,
    height: layout.height,
  };

  return {
    visualConfig,
    filters,
    explanation,
  };
}
