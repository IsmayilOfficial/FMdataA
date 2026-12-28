import {
  type AggregationType,
  type BarCornerStyle,
  type ColumnNumberFormat,
  type DonutThickness,
  type KpiThresholdsConfig,
  type LineCurveType,
  type LineStrokeWeight,
  type ScatterDotSize,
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

/**
 * Computes proportional inline data bar width (0..100%) for a table cell value
 * relative to the maximum absolute value in the visible table.
 */
export function computeDataBarWidthPercent(value: number, maxAbs: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(maxAbs) || maxAbs <= 1e-12) return 0;
  const pct = (Math.abs(value) / maxAbs) * 100;
  return Number(Math.min(100, Math.max(0, pct)).toFixed(1));
}

/**
 * Formats a treemap tile's share percentage relative to the total positive treemap value.
 */
export function formatTreemapShareLabel(value: number, total: number): string {
  if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(total) || total <= 1e-12) {
    return '';
  }
  const pct = (value / total) * 100;
  return `${pct.toFixed(1)}%`;
}

/**
 * Computes the arithmetic mean across finite series values for average benchmark lines.
 */
export function computeSeriesMean(items: Array<{ value: number }>): number | null {
  let sum = 0;
  let count = 0;
  for (const item of items) {
    if (Number.isFinite(item.value)) {
      sum += item.value;
      count += 1;
    }
  }
  if (count === 0) return null;
  return sum / count;
}

export interface GaugeMetrics {
  min: number;
  max: number;
  target: number;
  ratio: number;
  pctOfTarget: number;
  achieved: number;
  remaining: number;
}

/**
 * Computes normalized gauge fill metrics honoring optional custom min/max bounds.
 */
export function computeGaugeMetrics(
  currentVal: number,
  targetVal: number,
  minOverride?: number,
  maxOverride?: number
): GaugeMetrics {
  const safeCurrent = Number.isFinite(currentVal) ? currentVal : 0;
  const safeTarget = Number.isFinite(targetVal) && targetVal > 0 ? targetVal : 100;
  const min =
    typeof minOverride === 'number' && Number.isFinite(minOverride) ? minOverride : 0;
  const max =
    typeof maxOverride === 'number' && Number.isFinite(maxOverride) && maxOverride > min
      ? maxOverride
      : Math.max(safeTarget, min + 1);
  const span = Math.max(1e-9, max - min);
  const ratio = Math.max(0, Math.min(1, (safeCurrent - min) / span));
  const targetSpan = safeTarget - min;
  const pctOfTarget = targetSpan > 1e-9 ? ((safeCurrent - min) / targetSpan) * 100 : 0;
  const achieved = Math.max(0, Math.min(span, safeCurrent - min));
  const remaining = Math.max(0, span - achieved);

  return {
    min,
    max,
    target: safeTarget,
    ratio,
    pctOfTarget,
    achieved,
    remaining,
  };
}

/**
 * Sums finite numeric slice values for centered donut ring total readouts.
 */
export function computeDonutCenterTotal(items: Array<{ value: number }>): number {
  let sum = 0;
  for (const item of items) {
    if (Number.isFinite(item.value)) {
      sum += item.value;
    }
  }
  return sum;
}

/**
 * Truncates scatter point category labels cleanly so dots stay legible.
 */
export function truncateScatterPointLabel(label: unknown, maxLength = 14): string {
  const raw = label === null || label === undefined ? '' : String(label).trim();
  if (!raw) return '';
  if (maxLength <= 1 || raw.length <= maxLength) return raw;
  return `${raw.slice(0, maxLength - 1)}…`;
}

/**
 * Removes near-zero items when hideZeros is enabled, preserving non-zero positive and negative values.
 */
export function filterZeroValueItems<T extends { value: number }>(
  items: T[],
  hideZeros: boolean
): T[] {
  if (!hideZeros) return items;
  return items.filter((item) => Number.isFinite(item.value) && Math.abs(item.value) > 1e-12);
}

/**
 * Computes the statistical median across finite series values for median benchmark lines.
 */
export function computeSeriesMedian(items: Array<{ value: number }>): number | null {
  const valid: number[] = [];
  for (const item of items) {
    if (Number.isFinite(item.value)) {
      valid.push(item.value);
    }
  }
  if (valid.length === 0) return null;
  valid.sort((a, b) => a - b);
  const mid = Math.floor(valid.length / 2);
  if (valid.length % 2 === 1) {
    return valid[mid];
  }
  return (valid[mid - 1] + valid[mid]) / 2;
}

/**
 * Resolves the effective Recharts line curve type, preserving monotone smoothing when trend lines are shown.
 */
export function resolveLineCurveType(
  curveType: LineCurveType | undefined,
  showTrendLine: boolean
): LineCurveType {
  if (curveType === 'monotone' || curveType === 'linear' || curveType === 'stepAfter') {
    return curveType;
  }
  return showTrendLine ? 'monotone' : 'linear';
}

/**
 * Resolves the effective Recharts stroke width in pixels for thin, medium, or bold line weights.
 */
export function resolveLineStrokeWidth(weight: LineStrokeWeight | undefined): number {
  if (weight === 'thin') return 1.5;
  if (weight === 'bold') return 3.5;
  return 2.25;
}

/**
 * Returns a Recharts 4-corner bar radius tuple honoring rounded vs square corner style.
 */
export function resolveBarCornerRadius(
  style: BarCornerStyle | undefined,
  orientation: 'vertical' | 'horizontal' | 'all' = 'vertical',
  px = 4
): [number, number, number, number] {
  if (style === 'square') return [0, 0, 0, 0];
  if (orientation === 'horizontal') return [0, px, px, 0];
  if (orientation === 'all') return [px, px, px, px];
  return [px, px, 0, 0];
}

export interface GradientStop {
  offset: string;
  opacity: number;
}

/**
 * Produces a DOM-safe SVG gradient ID suffix from a visual ID.
 */
export function sanitizeGradientId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_');
}

/**
 * Returns multi-stop opacity definitions for smooth SVG linear gradients on area and bar/column fills.
 */
export function computeGradientStops(
  kind: 'area' | 'column' | 'bar',
  useGradient: boolean,
  isDark: boolean
): GradientStop[] {
  if (kind === 'area') {
    if (useGradient) {
      return isDark
        ? [
            { offset: '0%', opacity: 0.56 },
            { offset: '55%', opacity: 0.22 },
            { offset: '100%', opacity: 0.02 },
          ]
        : [
            { offset: '0%', opacity: 0.46 },
            { offset: '55%', opacity: 0.16 },
            { offset: '100%', opacity: 0.02 },
          ];
    }
    return [
      { offset: '5%', opacity: isDark ? 0.34 : 0.26 },
      { offset: '95%', opacity: 0.02 },
    ];
  }

  if (kind === 'bar') {
    return isDark
      ? [
          { offset: '0%', opacity: 0.56 },
          { offset: '55%', opacity: 0.86 },
          { offset: '100%', opacity: 1 },
        ]
      : [
          { offset: '0%', opacity: 0.58 },
          { offset: '55%', opacity: 0.88 },
          { offset: '100%', opacity: 1 },
        ];
  }

  return isDark
    ? [
        { offset: '0%', opacity: 1 },
        { offset: '55%', opacity: 0.86 },
        { offset: '100%', opacity: 0.56 },
      ]
    : [
        { offset: '0%', opacity: 1 },
        { offset: '55%', opacity: 0.88 },
        { offset: '100%', opacity: 0.58 },
      ];
}

/**
 * Resolves the SVG circle radius in pixels for scatter plot data points.
 */
export function resolveScatterDotRadius(size: ScatterDotSize | undefined): number {
  if (size === 'small') return 3.5;
  if (size === 'large') return 8;
  return 5.5;
}

/**
 * Resolves the Recharts Pie innerRadius percentage string for donut thickness presets.
 */
export function resolveDonutInnerRadius(thickness: DonutThickness | undefined): string {
  if (thickness === 'thin') return '68%';
  if (thickness === 'bold') return '36%';
  return '52%';
}







