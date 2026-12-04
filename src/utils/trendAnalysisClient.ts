import { ActiveFilter, ColumnSchema, DataRow } from '../types/bi';
import { aggregateData, computeKpiValue, getDateBucket } from './aggregator';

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

export async function runGeminiTrendAnalysis(params: {
  datasetName: string;
  columns: ColumnSchema[];
  filteredRows: DataRow[];
  totalRowCount: number;
  filters: ActiveFilter[];
  seasonalityDetection?: boolean;
}): Promise<GeminiTrendAnalysisResult> {
  const {
    datasetName,
    columns,
    filteredRows,
    totalRowCount,
    filters,
    seasonalityDetection = false,
  } = params;

  const numericCols = columns.filter((c) => c.type === 'number');
  const textCols = columns.filter((c) => c.type === 'text');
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

  const response = await fetch('/api/trend-analysis', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      datasetName,
      filteredRowCount: filteredRows.length,
      totalRowCount,
      activeFilters,
      columns: columns.map((c) => ({ name: c.name, type: c.type })),
      numericSummary,
      categoryBreakdowns,
      timeSeries,
      sampleRows: filteredRows.slice(0, 10),
      seasonalityDetection: Boolean(seasonalityDetection),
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
