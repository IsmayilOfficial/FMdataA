import {
  type AggregationType,
  type ColumnNumberFormat,
  type KpiThresholdsConfig,
  type StackedDisplayMode,
  type StackedSeriesDatum,
  type ValueTransformMode,
} from '../types/bi.ts';

export interface KpiThresholdEvaluation {
  status: 'good' | 'warn' | 'bad';
  label: string;
}

export interface TableSummaryTotal {
  label: string;
  value: number;
  showTotalShare: boolean;
}

/**
 * Merges a per-visual inline format override onto a column-level number format,
 * while ensuring `% of total` transforms keep percentage formatting.
 */
export function resolveVisualColumnFormat(
  baseFormat: ColumnNumberFormat | undefined,
  override: ColumnNumberFormat | undefined,
  valueTransform: ValueTransformMode = 'none'
): ColumnNumberFormat | undefined {
  if (valueTransform === 'percent_of_total') {
    const decimals =
      typeof override?.decimals === 'number' && Number.isFinite(override.decimals)
        ? override.decimals
        : 1;
    return { decimals, suffix: '%' };
  }

  if (!override) return baseFormat;

  const hasAnyOverride =
    override.decimals !== undefined ||
    override.prefix !== undefined ||
    override.suffix !== undefined ||
    override.compact !== undefined;

  if (!hasAnyOverride) return baseFormat;

  const merged: ColumnNumberFormat = {
    decimals: override.decimals !== undefined ? override.decimals : baseFormat?.decimals,
    prefix:
      override.prefix !== undefined
        ? override.prefix === ''
          ? undefined
          : override.prefix
        : baseFormat?.prefix,
    suffix:
      override.suffix !== undefined
        ? override.suffix === ''
          ? undefined
          : override.suffix
        : baseFormat?.suffix,
    compact: override.compact !== undefined ? override.compact : baseFormat?.compact,
  };

  if (
    merged.decimals === undefined &&
    merged.prefix === undefined &&
    merged.suffix === undefined &&
    merged.compact === undefined
  ) {
    return undefined;
  }

  return merged;
}

/**
 * Evaluates a KPI numeric value against optional Good / Warning thresholds.
 * Supports both higher-is-better (default) and lower-is-better (invertDirection) metrics.
 */
export function evaluateKpiThresholdStatus(
  value: number,
  thresholds: KpiThresholdsConfig | undefined
): KpiThresholdEvaluation | null {
  if (!Number.isFinite(value) || !thresholds) return null;

  const good =
    typeof thresholds.goodAbove === 'number' && Number.isFinite(thresholds.goodAbove)
      ? thresholds.goodAbove
      : undefined;
  const warn =
    typeof thresholds.warnAbove === 'number' && Number.isFinite(thresholds.warnAbove)
      ? thresholds.warnAbove
      : undefined;

  if (good === undefined && warn === undefined) return null;

  if (thresholds.invertDirection) {
    if (good !== undefined && value <= good) {
      return { status: 'good', label: 'On Target' };
    }
    if (warn !== undefined && value <= warn) {
      return { status: 'warn', label: 'Warning' };
    }
    return { status: 'bad', label: 'Above Target' };
  }

  if (good !== undefined && value >= good) {
    return { status: 'good', label: 'On Target' };
  }
  if (warn !== undefined && value >= warn) {
    return { status: 'warn', label: 'Warning' };
  }
  return { status: 'bad', label: 'Below Target' };
}

/**
 * Computes the pinned summary/totals row for summary table cards based on the active
 * aggregation mode and value transform.
 */
export function computeTableSummaryTotal(
  items: Array<{ value: number }>,
  aggregation: AggregationType,
  overallKpiValue: number,
  valueTransform: ValueTransformMode = 'none'
): TableSummaryTotal {
  if (items.length === 0) {
    return { label: 'Total', value: 0, showTotalShare: false };
  }

  if (valueTransform === 'percent_of_total') {
    const sum = items.reduce((acc, item) => acc + (Number.isFinite(item.value) ? item.value : 0), 0);
    return { label: 'Total', value: sum, showTotalShare: true };
  }

  if (valueTransform === 'running_total') {
    const last = items[items.length - 1]?.value ?? 0;
    return {
      label: 'Cumulative',
      value: Number.isFinite(last) ? last : 0,
      showTotalShare: false,
    };
  }

  if (aggregation === 'average') {
    return {
      label: 'Overall Avg',
      value: Number.isFinite(overallKpiValue) ? overallKpiValue : 0,
      showTotalShare: false,
    };
  }

  if (aggregation === 'median') {
    return {
      label: 'Overall Median',
      value: Number.isFinite(overallKpiValue) ? overallKpiValue : 0,
      showTotalShare: false,
    };
  }

  if (aggregation === 'distinct_count') {
    return {
      label: 'Overall Distinct',
      value: Number.isFinite(overallKpiValue) ? overallKpiValue : 0,
      showTotalShare: false,
    };
  }

  if (aggregation === 'min') {
    const minVal = items.reduce(
      (min, item) => (Number.isFinite(item.value) && item.value < min ? item.value : min),
      Infinity
    );
    return {
      label: 'Overall Min',
      value: Number.isFinite(minVal) ? minVal : 0,
      showTotalShare: false,
    };
  }

  if (aggregation === 'max') {
    const maxVal = items.reduce(
      (max, item) => (Number.isFinite(item.value) && item.value > max ? item.value : max),
      -Infinity
    );
    return {
      label: 'Overall Max',
      value: Number.isFinite(maxVal) ? maxVal : 0,
      showTotalShare: false,
    };
  }

  const sum = items.reduce((acc, item) => acc + (Number.isFinite(item.value) ? item.value : 0), 0);
  return { label: 'Total', value: sum, showTotalShare: true };
}

/**
 * Prepares stacked column series data for standard stacked, 100% normalized stacked,
 * or side-by-side grouped rendering, preserving raw values in `raw_s_i` for tooltips.
 */
export function normalizeStackedColumnRows(
  stackedData: StackedSeriesDatum[],
  stackedSeriesKeys: string[],
  mode: StackedDisplayMode = 'stacked'
): Array<Record<string, string | number>> {
  return stackedData.map((row) => {
    const rec: Record<string, string | number> = {
      key: row.key,
      label: row.label,
      total: row.total,
      count: row.count,
    };

    const rawSum =
      mode === 'percent'
        ? stackedSeriesKeys.reduce((acc, sk) => {
            const v = row.values[sk] ?? 0;
            return acc + (Number.isFinite(v) ? Math.abs(v) : 0);
          }, 0)
        : 0;

    stackedSeriesKeys.forEach((sk, idx) => {
      const rawVal = row.values[sk] ?? 0;
      const safeRaw = Number.isFinite(rawVal) ? rawVal : 0;
      rec[`raw_s_${idx}`] = safeRaw;
      if (mode === 'percent') {
        rec[`s_${idx}`] = rawSum > 1e-12 ? (Math.abs(safeRaw) / rawSum) * 100 : 0;
      } else {
        rec[`s_${idx}`] = safeRaw;
      }
    });

    return rec;
  });
}

/**
 * Computes cumulative Pareto percentages (0..100) across an ordered series using
 * positive magnitudes so the curve progresses monotonically without NaN on zero totals.
 */
export function computeParetoSeries<T extends { value: number }>(
  items: T[]
): Array<T & { paretoPct: number }> {
  if (items.length === 0) return [];
  const positiveTotal = items.reduce((acc, item) => {
    const v = Number.isFinite(item.value) && item.value > 0 ? item.value : 0;
    return acc + v;
  }, 0);

  if (positiveTotal <= 1e-12) {
    return items.map((item) => ({ ...item, paretoPct: 0 }));
  }

  let running = 0;
  return items.map((item, idx) => {
    const v = Number.isFinite(item.value) && item.value > 0 ? item.value : 0;
    running += v;
    const rawPct = idx === items.length - 1 ? 100 : (running / positiveTotal) * 100;
    const clampedPct = Math.min(100, Math.max(0, rawPct));
    return {
      ...item,
      paretoPct: Number(clampedPct.toFixed(2)),
    };
  });
}

/**
 * Formats pie/donut slice labels based on independent value and percentage toggles,
 * suppressing labels for slices below minPercentThreshold to avoid overlapping text.
 */
export function formatPieSliceLabel(
  valueLabel: string,
  percentFraction: number | undefined,
  showValue: boolean,
  showPercent: boolean,
  minPercentThreshold = 4
): string {
  if (!showValue && !showPercent) return '';
  const pct =
    typeof percentFraction === 'number' && Number.isFinite(percentFraction)
      ? percentFraction * 100
      : 0;
  if (pct < minPercentThreshold) return '';
  const roundedPct = Math.round(pct);
  if (showValue && showPercent) return `${valueLabel} (${roundedPct}%)`;
  if (showPercent) return `${roundedPct}%`;
  return valueLabel;
}

export interface ScatterQuadrantMeans {
  meanX: number;
  meanY: number;
}

export type ScatterQuadrantLabel = 'High / High' | 'High / Low' | 'Low / High' | 'Low / Low';

/**
 * Computes arithmetic mean X and Y across finite scatter points.
 * Returns null when fewer than 2 valid points exist.
 */
export function computeScatterQuadrantMeans(
  points: Array<{ x: number; y: number }>
): ScatterQuadrantMeans | null {
  const valid = points.filter((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y));
  if (valid.length < 2) return null;
  const sumX = valid.reduce((acc, pt) => acc + pt.x, 0);
  const sumY = valid.reduce((acc, pt) => acc + pt.y, 0);
  return {
    meanX: sumX / valid.length,
    meanY: sumY / valid.length,
  };
}

/**
 * Classifies a scatter coordinate relative to the X/Y mean crosshairs.
 */
export function classifyScatterQuadrant(
  x: number,
  y: number,
  meanX: number,
  meanY: number
): ScatterQuadrantLabel {
  if (x >= meanX) {
    return y >= meanY ? 'High / High' : 'High / Low';
  }
  return y >= meanY ? 'Low / High' : 'Low / Low';
}

/**
 * Computes step-to-step conversion % (vs previous stage) and cumulative conversion %
 * (vs first stage) across ordered funnel stages, safely handling zero values.
 */
export function computeFunnelConversions<T extends { value: number }>(
  items: T[]
): Array<T & { stepConversionPct: number; totalConversionPct: number }> {
  if (items.length === 0) return [];
  const firstValue = Number.isFinite(items[0].value) && items[0].value > 0 ? items[0].value : 0;

  return items.map((item, idx) => {
    const curr = Number.isFinite(item.value) && item.value > 0 ? item.value : 0;
    const prev =
      idx > 0 && Number.isFinite(items[idx - 1].value) && items[idx - 1].value > 0
        ? items[idx - 1].value
        : 0;

    const rawStep = idx === 0 ? 100 : prev > 0 ? (curr / prev) * 100 : 0;
    const rawTotal = firstValue > 0 ? (curr / firstValue) * 100 : 0;

    return {
      ...item,
      stepConversionPct: Number(Math.min(999, Math.max(0, rawStep)).toFixed(1)),
      totalConversionPct: Number(Math.min(999, Math.max(0, rawTotal)).toFixed(1)),
    };
  });
}


