import {
  ActiveFilter,
  ColumnSchema,
  DataRow,
  MeasureDef,
  VisualConfig,
  isNumericColumnType,
} from '../types/bi';
import {
  ValidatedAskDataResponse,
  buildDefaultVisualLayoutForType,
  validateAndResolveAskDataResponse,
} from './askDataSchema';
import { aggregateData, computeKpiValue } from './aggregator';
import { buildAggregatedDatasetSummary } from './trendAnalysisClient';

export interface AnalystEvidenceMetric {
  label: string;
  value: string;
  detail: string;
  source: 'verified_calculation' | 'estimate';
}

export interface AnalystResponse {
  answer: string;
  evidence: AnalystEvidenceMetric[];
  calculationNote: string;
  recommendations: string[];
  followUpQuestions: string[];
  insufficientData: boolean;
  visualPlan?: {
    visualConfig: Omit<VisualConfig, 'id'>;
    explanation: string;
  };
}

export interface AnalystTurn {
  id: string;
  role: 'user' | 'assistant';
  question?: string;
  response?: AnalystResponse;
  error?: string;
  timestamp: string;
}

/**
 * Computes strictly verified mathematical facts from the active filtered dataset
 * before calling Gemini Hydrogen so the AI never fabricates numbers.
 */
export function buildVerifiedFactPack(params: {
  columns: ColumnSchema[];
  rows: DataRow[];
}) {
  const { columns, rows } = params;
  const facts: Array<{ label: string; value: string; detail: string }> = [];
  if (rows.length === 0 || columns.length === 0) return facts;

  const numericCols = columns.filter((c) => isNumericColumnType(c.type));
  const dateCol = columns.find((c) => c.type === 'date');
  const revCol =
    numericCols.find((c) => /\b(revenue|sales|amount|turnover|gmv)\b/i.test(c.name)) ??
    numericCols[0];
  const profitCol = numericCols.find((c) => /\b(profit|margin|net_?income|earnings)\b/i.test(c.name));
  const costCol = numericCols.find((c) => /\b(cost|expense|spend|cogs)\b/i.test(c.name));

  if (revCol) {
    const sum = computeKpiValue(rows, revCol.name, 'sum');
    const avg = computeKpiValue(rows, revCol.name, 'average');
    facts.push({
      label: `Total ${revCol.name}`,
      value: sum.value.toLocaleString(undefined, { maximumFractionDigits: 2 }),
      detail: `Sum across ${sum.count.toLocaleString()} records (avg ${avg.value.toLocaleString(undefined, { maximumFractionDigits: 2 })})`,
    });
  }

  if (profitCol && revCol && profitCol.name !== revCol.name) {
    const pSum = computeKpiValue(rows, profitCol.name, 'sum').value;
    const rSum = computeKpiValue(rows, revCol.name, 'sum').value;
    if (Math.abs(rSum) > 0) {
      facts.push({
        label: `Overall ${profitCol.name} margin`,
        value: `${((pSum / rSum) * 100).toFixed(1)}%`,
        detail: `${pSum.toLocaleString(undefined, { maximumFractionDigits: 2 })} / ${rSum.toLocaleString(undefined, { maximumFractionDigits: 2 })}`,
      });
    }
  }

  if (costCol && costCol.name !== revCol?.name) {
    const cSum = computeKpiValue(rows, costCol.name, 'sum');
    facts.push({
      label: `Total ${costCol.name}`,
      value: cSum.value.toLocaleString(undefined, { maximumFractionDigits: 2 }),
      detail: `Across ${cSum.count.toLocaleString()} non-empty records`,
    });
  }

  // Month-over-month verified change
  if (dateCol && revCol) {
    const monthly = aggregateData(
      rows,
      columns,
      dateCol.name,
      revCol.name,
      'sum',
      'month',
      'label-asc'
    );
    if (monthly.length >= 2) {
      const latest = monthly[monthly.length - 1];
      const prev = monthly[monthly.length - 2];
      const changePct =
        Math.abs(prev.value) > 0
          ? ((latest.value - prev.value) / Math.abs(prev.value)) * 100
          : null;
      facts.push({
        label: `Latest month (${latest.label}) vs ${prev.label}`,
        value: changePct !== null ? `${changePct >= 0 ? '+' : ''}${changePct.toFixed(1)}%` : 'N/A',
        detail: `${latest.value.toLocaleString(undefined, { maximumFractionDigits: 2 })} vs ${prev.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`,
      });
    }
  }

  return facts.slice(0, 8);
}

export async function runBusinessAnalyst(params: {
  question: string;
  datasetName: string;
  columns: ColumnSchema[];
  measures?: MeasureDef[];
  filteredRows: DataRow[];
  totalRowCount: number;
  filters: ActiveFilter[];
  history?: Array<{ question: string; answer: string }>;
}): Promise<AnalystResponse> {
  const summary = buildAggregatedDatasetSummary(params);
  const measures = params.measures ?? [];
  const verifiedFacts = buildVerifiedFactPack({
    columns: params.columns,
    rows: params.filteredRows,
  });

  const response = await fetch('/api/analyst', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...summary,
      question: params.question.trim(),
      measures: measures.map((m) => ({ name: m.name, expression: m.expression })),
      verifiedFacts,
      history: (params.history ?? []).slice(-4),
    }),
  });

  const data = (await response.json().catch(() => null)) as
    | (Record<string, unknown> & { error?: string })
    | null;

  if (!response.ok) {
    throw new Error(data?.error || `AI Business Analyst request failed (${response.status}).`);
  }

  if (!data || typeof data.answer !== 'string' || !data.answer.trim()) {
    throw new Error('Received an unexpected empty answer from the analyst service.');
  }

  // Safely validate optional visual suggestion against real columns/measures
  let visualPlan: AnalystResponse['visualPlan'];
  if (data.suggestedVisual && typeof data.suggestedVisual === 'object') {
    const checked = validateAndResolveAskDataResponse(
      {
        visual: data.suggestedVisual,
        filters: [],
        explanation: data.answer,
      },
      params.columns,
      measures
    );
    if (checked.ok) {
      const { visual }: ValidatedAskDataResponse = checked.result;
      const layout = buildDefaultVisualLayoutForType(visual.type);
      const catCol = params.columns.find((c) => c.name === visual.categoryField);
      visualPlan = {
        visualConfig: {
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
          ...(visual.tableConditionalFormatting ? { tableConditionalFormatting: true } : {}),
          colSpan: layout.colSpan,
          height: layout.height,
        },
        explanation: String(data.calculationNote ?? ''),
      };
    }
  }

  const evidence: AnalystEvidenceMetric[] = Array.isArray(data.evidence)
    ? data.evidence
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .slice(0, 6)
        .map((item): AnalystEvidenceMetric => ({
          label: String(item.label ?? '').slice(0, 80),
          value: String(item.value ?? '').slice(0, 48),
          detail: String(item.detail ?? '').slice(0, 180),
          source: item.source === 'estimate' ? 'estimate' : 'verified_calculation',
        }))
        .filter((item) => item.label && item.value)
    : [];

  return {
    answer: data.answer.trim(),
    evidence,
    calculationNote: typeof data.calculationNote === 'string' ? data.calculationNote.trim() : '',
    recommendations: Array.isArray(data.recommendations)
      ? data.recommendations.map((r) => String(r)).filter(Boolean).slice(0, 5)
      : [],
    followUpQuestions: Array.isArray(data.followUpQuestions)
      ? data.followUpQuestions.map((q) => String(q)).filter(Boolean).slice(0, 4)
      : [],
    insufficientData: Boolean(data.insufficientData),
    visualPlan,
  };
}
