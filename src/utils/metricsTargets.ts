import {
  ColumnNumberFormat,
  ColumnSchema,
  DataRow,
  MeasureDef,
  MetricGoalDef,
  VisualConfig,
} from '../types/bi';
import { aggregateData, computeKpiValue, formatMetricValue } from './aggregator';

export type GoalStatus = 'exceeded' | 'on_track' | 'at_risk' | 'behind';

export interface EvaluatedMetricGoal {
  goal: MetricGoalDef;
  actualValue: number;
  targetValue: number;
  variance: number;
  variancePct: number | null;
  progressPct: number; // clamped 0..150 for visual bars
  status: GoalStatus;
  formattedActual: string;
  formattedTarget: string;
  formattedVariance: string;
  periodLabel: string;
  previousPeriodValue: number | null;
  periodChangePct: number | null;
  yoyChangePct: number | null;
  rowCount: number;
}

export function formatForGoal(
  value: number,
  goal: MetricGoalDef,
  columnFormats?: Record<string, ColumnNumberFormat>
): string {
  const colFmt = columnFormats?.[goal.metricField];
  const mergedFmt: ColumnNumberFormat = {
    decimals: colFmt?.decimals ?? (goal.unit === 'percentage' ? 1 : goal.unit === 'currency' ? 0 : 1),
    prefix:
      goal.prefix ??
      colFmt?.prefix ??
      (goal.unit === 'currency' ? '$' : undefined),
    suffix:
      goal.suffix ??
      colFmt?.suffix ??
      (goal.unit === 'percentage' ? '%' : undefined),
    compact: colFmt?.compact ?? Math.abs(value) >= 100_000,
  };
  return formatMetricValue(value, goal.aggregation, mergedFmt.compact, mergedFmt);
}

export function evaluateMetricGoal(
  goal: MetricGoalDef,
  rows: DataRow[],
  columns: ColumnSchema[],
  columnFormats?: Record<string, ColumnNumberFormat>,
  _measures: MeasureDef[] = []
): EvaluatedMetricGoal {
  const colExists = columns.some((c) => c.name === goal.metricField);
  const dateCol =
    (goal.dateField && columns.find((c) => c.name === goal.dateField && c.type === 'date')) ??
    columns.find((c) => c.type === 'date');

  let actualValue = 0;
  let rowCount = rows.length;
  let periodLabel = 'All filtered data';
  let previousPeriodValue: number | null = null;
  let periodChangePct: number | null = null;
  let yoyChangePct: number | null = null;

  if (colExists && rows.length > 0) {
    if (dateCol && goal.period !== 'all') {
      const series = aggregateData(
        rows,
        columns,
        dateCol.name,
        goal.metricField,
        goal.aggregation,
        goal.period,
        'label-asc'
      );
      if (series.length > 0) {
        const latest = series[series.length - 1];
        actualValue = latest.value;
        rowCount = latest.count;
        periodLabel = latest.label;
        if (series.length >= 2) {
          const prev = series[series.length - 2];
          previousPeriodValue = prev.value;
          if (Math.abs(prev.value) > 0) {
            periodChangePct = ((latest.value - prev.value) / Math.abs(prev.value)) * 100;
          }
        }
        // Compute YoY when looking at month/quarter with enough history
        if (goal.period === 'month' && series.length >= 13) {
          const yoy = series[series.length - 13];
          if (Math.abs(yoy.value) > 0) {
            yoyChangePct = ((latest.value - yoy.value) / Math.abs(yoy.value)) * 100;
          }
        } else if (goal.period === 'quarter' && series.length >= 5) {
          const yoy = series[series.length - 5];
          if (Math.abs(yoy.value) > 0) {
            yoyChangePct = ((latest.value - yoy.value) / Math.abs(yoy.value)) * 100;
          }
        } else if (goal.period === 'year' && series.length >= 2) {
          yoyChangePct = periodChangePct;
        }
      }
    } else {
      const kpi = computeKpiValue(rows, goal.metricField, goal.aggregation);
      actualValue = kpi.value;
      rowCount = kpi.count;

      // Compute MoM / YoY reference even when target spans "all"
      if (dateCol) {
        const monthly = aggregateData(
          rows,
          columns,
          dateCol.name,
          goal.metricField,
          goal.aggregation,
          'month',
          'label-asc'
        );
        if (monthly.length >= 2) {
          const cur = monthly[monthly.length - 1];
          const prev = monthly[monthly.length - 2];
          previousPeriodValue = prev.value;
          if (Math.abs(prev.value) > 0) {
            periodChangePct = ((cur.value - prev.value) / Math.abs(prev.value)) * 100;
          }
          if (monthly.length >= 13) {
            const yoy = monthly[monthly.length - 13];
            if (Math.abs(yoy.value) > 0) {
              yoyChangePct = ((cur.value - yoy.value) / Math.abs(yoy.value)) * 100;
            }
          }
        }
      }
    }
  }

  const targetValue = goal.targetValue;
  const variance = actualValue - targetValue;
  const variancePct =
    Math.abs(targetValue) > 0 ? (variance / Math.abs(targetValue)) * 100 : null;

  let progressRatio = 0;
  if (goal.direction === 'higher_is_better') {
    progressRatio = targetValue > 0 ? actualValue / targetValue : actualValue >= targetValue ? 1 : 0;
  } else {
    // lower_is_better (e.g. cost/budget target): at or below target is 100%+
    progressRatio =
      actualValue <= 0
        ? 1
        : targetValue > 0
          ? targetValue / actualValue
          : 0;
  }

  let status: GoalStatus;
  if (goal.direction === 'higher_is_better') {
    if (progressRatio >= 1.0) status = 'exceeded';
    else if (progressRatio >= 0.85) status = 'on_track';
    else if (progressRatio >= 0.65) status = 'at_risk';
    else status = 'behind';
  } else {
    if (actualValue <= targetValue * 0.9) status = 'exceeded';
    else if (actualValue <= targetValue) status = 'on_track';
    else if (actualValue <= targetValue * 1.15) status = 'at_risk';
    else status = 'behind';
  }

  const sign = variance > 0 ? '+' : '';
  return {
    goal,
    actualValue,
    targetValue,
    variance,
    variancePct,
    progressPct: Math.max(0, Math.min(150, progressRatio * 100)),
    status,
    formattedActual: formatForGoal(actualValue, goal, columnFormats),
    formattedTarget: formatForGoal(targetValue, goal, columnFormats),
    formattedVariance: `${sign}${formatForGoal(variance, goal, columnFormats)}`,
    periodLabel,
    previousPeriodValue,
    periodChangePct,
    yoyChangePct,
    rowCount,
  };
}

export function buildGoalSummaryStats(evaluated: EvaluatedMetricGoal[]) {
  return {
    total: evaluated.length,
    exceeded: evaluated.filter((e) => e.status === 'exceeded').length,
    onTrack: evaluated.filter((e) => e.status === 'on_track').length,
    atRisk: evaluated.filter((e) => e.status === 'at_risk').length,
    behind: evaluated.filter((e) => e.status === 'behind').length,
  };
}

/**
 * Finds an active MetricGoalDef whose metricField and aggregation match the visual,
 * ensuring target reference lines share the same mathematical unit and scale.
 */
export function findMatchingGoalForVisual(
  visual: Pick<VisualConfig, 'type' | 'valueField' | 'aggregation'>,
  goals: MetricGoalDef[]
): MetricGoalDef | null {
  if (!goals || goals.length === 0) return null;
  const field = visual.valueField?.trim().toLowerCase();
  if (!field) return null;
  if (
    visual.type === 'table' ||
    visual.type === 'slicer' ||
    visual.type === 'pie' ||
    visual.type === 'treemap' ||
    visual.type === 'heatmap' ||
    visual.type === 'scatter' ||
    visual.type === 'funnel' ||
    visual.type === 'waterfall'
  ) {
    return null;
  }

  return (
    goals.find(
      (g) =>
        Number.isFinite(g.targetValue) &&
        g.metricField.trim().toLowerCase() === field &&
        g.aggregation === visual.aggregation
    ) ?? null
  );
}

export function formatGoalTargetLabel(
  goal: MetricGoalDef,
  columnFormats?: Record<string, ColumnNumberFormat>
): string {
  const formatted = formatForGoal(goal.targetValue, goal, columnFormats);
  const shortName = goal.name.trim().length > 18 ? `${goal.name.trim().slice(0, 17)}…` : goal.name.trim();
  return shortName ? `${shortName}: ${formatted}` : `Goal: ${formatted}`;
}
