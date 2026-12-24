import {
  ActiveFilter,
  AnalystHistoryTurn,
  ColumnNumberFormat,
  ColumnSchema,
  DataRow,
  MeasureDef,
  MetricGoalDef,
  VisualConfig,
  isCategoricalColumnType,
  isNumericColumnType,
} from '../types/bi';
import {
  ValidatedAskDataResponse,
  buildDefaultVisualLayoutForType,
  validateAndResolveAskDataResponse,
} from './askDataSchema';
import { aggregateData, computeKpiValue } from './aggregator';
import { evaluateMetricGoal } from './metricsTargets';
import { parseNumericValue } from './dataParser';
import { buildAggregatedDatasetSummary } from './trendAnalysisClient';

export interface AnalystEvidenceMetric {
  label: string;
  value: string;
  detail: string;
  source: 'verified_calculation' | 'estimate';
}

export interface AnalystDriverItem {
  label: string;
  impact: string;
  direction: 'positive' | 'negative' | 'neutral';
}

export interface AnalystCorrelationItem {
  pair: string;
  r: string;
  interpretation: string;
}

export interface AnalystResponse {
  answer: string;
  evidence: AnalystEvidenceMetric[];
  drivers?: AnalystDriverItem[];
  correlations?: AnalystCorrelationItem[];
  calculationNote: string;
  recommendations: string[];
  followUpQuestions: string[];
  insufficientData: boolean;
  visualPlan?: {
    visualConfig: Omit<VisualConfig, 'id'>;
    explanation: string;
  };
}

export type AnalystTurn = AnalystHistoryTurn;

export interface ExecutiveBriefSummary {
  headline: string;
  metrics: Array<{
    label: string;
    value: string;
    numericValue?: number;
    maxFractionDigits?: number;
    delta?: string;
    deltaPositive?: boolean;
  }>;
  topDriver?: { label: string; sharePct: number; value: string };
  bottomDriver?: { label: string; sharePct: number; value: string };
  topCorrelation?: { pair: string; r: number };
  goalsSummary?: { total: number; onTrackOrExceeded: number; atRiskOrBehind: number };
}

function computePearson(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 4) return null;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  if (den <= 0) return null;
  return num / den;
}

export function computeDriverAndCorrelationPack(params: {
  columns: ColumnSchema[];
  rows: DataRow[];
}): {
  drivers: AnalystDriverItem[];
  correlations: AnalystCorrelationItem[];
} {
  const { columns, rows } = params;
  const drivers: AnalystDriverItem[] = [];
  const correlations: AnalystCorrelationItem[] = [];
  if (rows.length === 0 || columns.length === 0) return { drivers, correlations };

  const numericCols = columns.filter((c) => isNumericColumnType(c.type));
  const revCol =
    numericCols.find((c) => /\b(revenue|sales|amount|turnover|gmv)\b/i.test(c.name)) ??
    numericCols[0];
  const catCol = columns.find((c) => isCategoricalColumnType(c.type) && c.type !== 'id');

  if (revCol && catCol) {
    const grouped = aggregateData(
      rows,
      columns,
      catCol.name,
      revCol.name,
      'sum',
      'full',
      'value-desc'
    );
    const total = grouped.reduce((acc, g) => acc + Math.abs(g.value), 0);
    if (grouped.length > 0 && total > 0) {
      const top = grouped[0];
      const topShare = (Math.abs(top.value) / total) * 100;
      drivers.push({
        label: `Top ${catCol.name}: ${top.label}`,
        impact: `${topShare.toFixed(1)}% share (${top.value.toLocaleString(undefined, { maximumFractionDigits: 1 })})`,
        direction: 'positive',
      });
      if (grouped.length >= 2) {
        const second = grouped[1];
        const share = (Math.abs(second.value) / total) * 100;
        drivers.push({
          label: `#2 ${catCol.name}: ${second.label}`,
          impact: `${share.toFixed(1)}% share (${second.value.toLocaleString(undefined, { maximumFractionDigits: 1 })})`,
          direction: 'neutral',
        });
      }
      if (grouped.length >= 3) {
        const bottom = grouped[grouped.length - 1];
        const share = (Math.abs(bottom.value) / total) * 100;
        drivers.push({
          label: `Lowest ${catCol.name}: ${bottom.label}`,
          impact: `${share.toFixed(1)}% share (${bottom.value.toLocaleString(undefined, { maximumFractionDigits: 1 })})`,
          direction: 'negative',
        });
      }
    }
  }

  // Pairwise Pearson correlations across up to 5 numeric columns
  const sampleCols = numericCols.slice(0, 5);
  const scored: Array<{ pair: string; r: number }> = [];
  for (let i = 0; i < sampleCols.length; i++) {
    for (let j = i + 1; j < sampleCols.length; j++) {
      const a = sampleCols[i];
      const b = sampleCols[j];
      const xs: number[] = [];
      const ys: number[] = [];
      for (let r = 0; r < rows.length; r++) {
        const vx = parseNumericValue(rows[r][a.name]);
        const vy = parseNumericValue(rows[r][b.name]);
        if (vx !== null && vy !== null && Number.isFinite(vx) && Number.isFinite(vy)) {
          xs.push(vx);
          ys.push(vy);
        }
      }
      const corr = computePearson(xs, ys);
      if (corr !== null && Number.isFinite(corr)) {
        scored.push({ pair: `${a.name} ↔ ${b.name}`, r: corr });
      }
    }
  }
  scored
    .sort((a, b) => Math.abs(b.r) - Math.abs(a.r))
    .slice(0, 3)
    .forEach((item) => {
      const strength =
        Math.abs(item.r) >= 0.7 ? 'Strong' : Math.abs(item.r) >= 0.4 ? 'Moderate' : 'Weak';
      const dir = item.r >= 0 ? 'positive' : 'negative';
      correlations.push({
        pair: item.pair,
        r: `${item.r >= 0 ? '+' : ''}${item.r.toFixed(2)}`,
        interpretation: `${strength} ${dir} linear correlation`,
      });
    });

  return { drivers, correlations };
}

/**
 * Computes strictly verified mathematical facts from the active filtered dataset
 * and active Business Goals before calling Gemini Hydrogen.
 */
export function buildVerifiedFactPack(params: {
  columns: ColumnSchema[];
  rows: DataRow[];
  goals?: MetricGoalDef[];
  columnFormats?: Record<string, ColumnNumberFormat>;
}) {
  const { columns, rows, goals, columnFormats } = params;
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

  // Append active goal evaluations so the analyst cites exact target progress
  if (goals && goals.length > 0) {
    goals.slice(0, 4).forEach((goal) => {
      const ev = evaluateMetricGoal(goal, rows, columns, columnFormats);
      facts.push({
        label: `Goal: ${goal.name}`,
        value: `${ev.formattedActual} / ${ev.formattedTarget}`,
        detail: `Status: ${ev.status.replace('_', ' ')} (variance ${ev.formattedVariance})`,
      });
    });
  }

  return facts.slice(0, 10);
}

/**
 * Computes an instant, strictly local executive brief upon data import or filter change.
 */
export function computeExecutiveBrief(params: {
  datasetName: string;
  columns: ColumnSchema[];
  rows: DataRow[];
  goals?: MetricGoalDef[];
  columnFormats?: Record<string, ColumnNumberFormat>;
}): ExecutiveBriefSummary | null {
  const { datasetName, columns, rows, goals, columnFormats } = params;
  if (columns.length === 0 || rows.length === 0) return null;

  const numericCols = columns.filter((c) => isNumericColumnType(c.type));
  const dateCol = columns.find((c) => c.type === 'date');
  const revCol =
    numericCols.find((c) => /\b(revenue|sales|amount|turnover|gmv)\b/i.test(c.name)) ??
    numericCols[0];
  const profitCol = numericCols.find((c) => /\b(profit|margin|net_?income|earnings)\b/i.test(c.name));
  const catCol = columns.find((c) => isCategoricalColumnType(c.type) && c.type !== 'id');

  const metrics: ExecutiveBriefSummary['metrics'] = [];
  let momDelta: string | undefined;
  let momPositive: boolean | undefined;

  if (dateCol && revCol) {
    const monthly = aggregateData(rows, columns, dateCol.name, revCol.name, 'sum', 'month', 'label-asc');
    if (monthly.length >= 2) {
      const latest = monthly[monthly.length - 1];
      const prev = monthly[monthly.length - 2];
      if (Math.abs(prev.value) > 0) {
        const pct = ((latest.value - prev.value) / Math.abs(prev.value)) * 100;
        momDelta = `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}% MoM`;
        momPositive = pct >= 0;
      }
    }
  }

  if (revCol) {
    const sum = computeKpiValue(rows, revCol.name, 'sum').value;
    metrics.push({
      label: `Total ${revCol.name}`,
      value: sum.toLocaleString(undefined, { maximumFractionDigits: 1 }),
      numericValue: sum,
      maxFractionDigits: 1,
      delta: momDelta,
      deltaPositive: momPositive,
    });
  }

  if (profitCol && revCol && profitCol.name !== revCol.name) {
    const pSum = computeKpiValue(rows, profitCol.name, 'sum').value;
    const rSum = computeKpiValue(rows, revCol.name, 'sum').value;
    metrics.push({
      label: `Total ${profitCol.name}`,
      value: pSum.toLocaleString(undefined, { maximumFractionDigits: 1 }),
      numericValue: pSum,
      maxFractionDigits: 1,
      delta: Math.abs(rSum) > 0 ? `${((pSum / rSum) * 100).toFixed(1)}% margin` : undefined,
      deltaPositive: pSum >= 0,
    });
  }

  metrics.push({
    label: 'Active rows',
    value: rows.length.toLocaleString(),
    numericValue: rows.length,
    maxFractionDigits: 0,
  });

  let topDriver: ExecutiveBriefSummary['topDriver'];
  let bottomDriver: ExecutiveBriefSummary['bottomDriver'];
  if (revCol && catCol) {
    const grouped = aggregateData(rows, columns, catCol.name, revCol.name, 'sum', 'full', 'value-desc');
    const total = grouped.reduce((acc, g) => acc + Math.abs(g.value), 0);
    if (grouped.length > 0 && total > 0) {
      topDriver = {
        label: `${catCol.name}: ${grouped[0].label}`,
        sharePct: Number(((Math.abs(grouped[0].value) / total) * 100).toFixed(1)),
        value: grouped[0].value.toLocaleString(undefined, { maximumFractionDigits: 1 }),
      };
      if (grouped.length >= 2) {
        const last = grouped[grouped.length - 1];
        bottomDriver = {
          label: `${catCol.name}: ${last.label}`,
          sharePct: Number(((Math.abs(last.value) / total) * 100).toFixed(1)),
          value: last.value.toLocaleString(undefined, { maximumFractionDigits: 1 }),
        };
      }
    }
  }

  const { correlations } = computeDriverAndCorrelationPack({ columns, rows });
  const topCorr = correlations[0]
    ? { pair: correlations[0].pair, r: Number(correlations[0].r) }
    : undefined;

  let goalsSummary: ExecutiveBriefSummary['goalsSummary'];
  if (goals && goals.length > 0) {
    const evaluated = goals.map((g) => evaluateMetricGoal(g, rows, columns, columnFormats));
    const onTrackOrExceeded = evaluated.filter(
      (e) => e.status === 'exceeded' || e.status === 'on_track'
    ).length;
    goalsSummary = {
      total: evaluated.length,
      onTrackOrExceeded,
      atRiskOrBehind: evaluated.length - onTrackOrExceeded,
    };
  }

  const headline = topDriver
    ? `${datasetName || 'Dataset'}: ${topDriver.label} leads at ${topDriver.sharePct}% share across ${rows.length.toLocaleString()} active rows.`
    : `${datasetName || 'Dataset'}: ${rows.length.toLocaleString()} active rows across ${columns.length} columns ready for analysis.`;

  return {
    headline,
    metrics,
    topDriver,
    bottomDriver,
    topCorrelation: topCorr,
    goalsSummary,
  };
}

export async function runBusinessAnalyst(params: {
  question: string;
  datasetName: string;
  columns: ColumnSchema[];
  measures?: MeasureDef[];
  goals?: MetricGoalDef[];
  columnFormats?: Record<string, ColumnNumberFormat>;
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
    goals: params.goals,
    columnFormats: params.columnFormats,
  });
  const localPack = computeDriverAndCorrelationPack({
    columns: params.columns,
    rows: params.filteredRows,
  });

  const activeGoals = (params.goals ?? []).slice(0, 6).map((goal) => {
    const ev = evaluateMetricGoal(goal, params.filteredRows, params.columns, params.columnFormats);
    return {
      name: goal.name,
      category: goal.category,
      metricField: goal.metricField,
      actual: ev.formattedActual,
      target: ev.formattedTarget,
      status: ev.status,
      variance: ev.formattedVariance,
    };
  });

  const response = await fetch('/api/analyst', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...summary,
      question: params.question.trim(),
      measures: measures.map((m) => ({ name: m.name, expression: m.expression })),
      verifiedFacts,
      activeGoals,
      drivers: localPack.drivers,
      correlations: localPack.correlations,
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

  const drivers: AnalystDriverItem[] =
    Array.isArray(data.drivers) && data.drivers.length > 0
      ? data.drivers
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .slice(0, 4)
          .map((item): AnalystDriverItem => ({
            label: String(item.label ?? '').slice(0, 80),
            impact: String(item.impact ?? '').slice(0, 80),
            direction:
              item.direction === 'positive'
                ? 'positive'
                : item.direction === 'negative'
                  ? 'negative'
                  : 'neutral',
          }))
          .filter((d) => d.label && d.impact)
      : localPack.drivers;

  const correlations: AnalystCorrelationItem[] =
    Array.isArray(data.correlations) && data.correlations.length > 0
      ? data.correlations
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .slice(0, 3)
          .map((item): AnalystCorrelationItem => ({
            pair: String(item.pair ?? '').slice(0, 80),
            r: String(item.r ?? '').slice(0, 16),
            interpretation: String(item.interpretation ?? '').slice(0, 120),
          }))
          .filter((c) => c.pair && c.r)
      : localPack.correlations;

  return {
    answer: data.answer.trim(),
    evidence,
    drivers,
    correlations,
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
