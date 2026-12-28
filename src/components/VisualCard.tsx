import { AlertOctagon, AlertTriangle, ArrowDown, ArrowDownRight, ArrowRight, ArrowUp, ArrowUpDown, ArrowUpRight, Check, CheckCircle2, ChevronDown, ChevronRight, ChevronUp, Copy, Download, Globe, GripVertical, Image as ImageIcon, Maximize2, Minus, MoreVertical, Pencil, Pin, RotateCcw, Search, Sparkles, StickyNote, Table2, Target, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Dot,
  Funnel,
  FunnelChart,
  LabelList,
  Legend,
  Line,
  Pie,
  PieChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  Treemap,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ActiveFilter,
  AnnotationPinColor,
  ChartGridlineStyle,
  ColumnNumberFormat,
  ColumnSchema,
  ComboDatum,
  CorrelationMatrixCell,
  DataRow,
  DateGranularity,
  HeatmapCellDatum,
  MeasureDef,
  MetricGoalDef,
  ScatterPointDatum,
  TrendLineType,
  VisualAnnotation,
  VisualConfig,
  WaterfallDatum,
  YAxisNumberFormat,
  isNumericColumnType,
} from '../types/bi';
import {
  CrossHighlightedDatum,
  VisualAggregationResult,
  computeVisualAggregation,
  formatMetricValue,
} from '../utils/aggregator';
import {
  AnomalyMethod,
  advanceDrillPath,
  computeKpiPeriodComparison,
  computeMovingAverage,
  computeTrendRegression,
  detectAnomaliesIQR,
  detectLineAnomalies,
  detectTrendlineIntersections,
} from '../utils/analyticsMath';
import { useRechartsTheme } from '../context/RechartsThemeContext';
import {
  buildAccessibleTableModel,
  buildChartAriaSummary,
  computeKeyboardMoveOrResize,
} from '../utils/chartAccessibility';
import { dataEngineClient } from '../utils/dataEngineClient';
import { exportVisualAggregatedCsv, exportVisualPng } from '../utils/exporters';
import { clampColStart } from '../utils/gridSnapping';
import { findMatchingGoalForVisual, formatGoalTargetLabel } from '../utils/metricsTargets';
import { prefersReducedMotion, useAnimatedNumber } from '../hooks/useAnimatedNumber';
import { buildChartMotionKey, getStaggerStyle } from '../utils/chartAnimation';
import {
  classifyScatterQuadrant,
  computeContributionTotal,
  computeDataBarWidthPercent,
  computeDonutCenterTotal,
  computeFunnelConversions,
  computeGaugeMetrics,
  computeGradientStops,
  computeParetoSeries,
  computeScatterQuadrantMeans,
  computeSeriesMean,
  computeSeriesMedian,
  computeTableSummaryTotal,
  computeValueContributionPercent,
  filterZeroValueItems,
  formatContributionPercent,
  formatPieSliceLabel,
  formatTreemapShareLabel,
  normalizeStackedColumnRows,
  resolveAnnotationPinColor,
  resolveBarCornerRadius,
  resolveCardSurfaceStyle,
  resolveDonutInnerRadius,
  resolveGridlineStyle,
  resolveKpiAlertPresentation,
  resolveLineCurveType,
  resolveLineStrokeWidth,
  resolveScatterDotRadius,
  resolveVisualColumnFormat,
  sanitizeGradientId,
  truncateScatterPointLabel,
} from '../utils/visualFormatting';

interface VisualCardProps {
  visual: VisualConfig;
  datasetKey?: string;
  columns: ColumnSchema[];
  measures?: MeasureDef[];
  rows: DataRow[];
  filters: ActiveFilter[];
  columnFormats?: Record<string, ColumnNumberFormat>;
  metricGoals?: MetricGoalDef[];
  slicerVisualIds?: string[];
  isSelected: boolean;
  isDark: boolean;
  isReadOnly?: boolean;
  isFocused?: boolean;
  disableCountUp?: boolean;
  highlightOnClick?: boolean;
  gridContainerWidth: number;
  zoomScale?: number;
  onSelect: (visualId: string) => void;
  onUpdate: (visualId: string, patch: Partial<VisualConfig>) => void;
  onMoveOrder?: (visualId: string, direction: -1 | 1) => void;
  onDuplicate?: (visualId: string) => void;
  otherPages?: Array<{ id: string; name: string }>;
  onCopyToPage?: (visualId: string, targetPageId: string) => void;
  onMoveToPage?: (visualId: string, targetPageId: string) => void;
  onRemove: (visualId: string) => void;
  onFocus?: (visual: VisualConfig) => void;
  onInspectRows?: (visual: VisualConfig) => void;
  onExplainChart?: (visual: VisualConfig) => void;
  onToggleFilter: (
    sourceVisualId: string,
    field: string,
    granularity: DateGranularity,
    key: string,
    options?: { multiSelect?: boolean }
  ) => void;
  onSetFilterValues?: (
    sourceVisualId: string,
    field: string,
    granularity: DateGranularity,
    values: string[]
  ) => void;
  onToggleFilterGlobal?: (filterId: string) => void;
  onClearVisualFilter: (sourceVisualId: string) => void;
  onDragStartCard: (visualId: string, grabOffsetX: number) => void;
  onDropOnCard: (targetVisualId: string, clientX: number) => void;
  isDragTarget: boolean;
  isBeingDragged?: boolean;
  entranceDelayMs?: number;
  onDragEnterCard: (visualId: string) => void;
}

const AGGREGATION_LABELS: Record<VisualConfig['aggregation'], string> = {
  sum: 'Sum',
  average: 'Average',
  median: 'Median',
  count: 'Count',
  distinct_count: 'Distinct count',
  min: 'Min',
  max: 'Max',
};

const COL_SPAN_CLASSES: Record<number, string> = {
  3: 'md:col-span-6 lg:col-span-3',
  4: 'md:col-span-6 lg:col-span-4',
  6: 'md:col-span-6 lg:col-span-6',
  8: 'md:col-span-12 lg:col-span-8',
  9: 'md:col-span-12 lg:col-span-9',
  12: 'md:col-span-12 lg:col-span-12',
};

const MD_COL_SPAN_CLASSES: Record<number, string> = {
  3: 'md:col-span-6',
  4: 'md:col-span-6',
  6: 'md:col-span-6',
  8: 'md:col-span-12',
  9: 'md:col-span-12',
  12: 'md:col-span-12',
};

const SNAP_COLS = [3, 4, 6, 8, 9, 12];
const WORKER_AGGREGATION_THRESHOLD = 5_000;

interface TooltipPayloadDatum extends CrossHighlightedDatum {
  trendValue?: number;
  trendSlope?: number;
  trendLineType?: TrendLineType;
  trendFormulaLabel?: string;
  isForecastPoint?: boolean;
  forecastValue?: number;
  confidenceLower?: number;
  confidenceUpper?: number;
  isAnomaly?: boolean;
  anomalyMethod?: AnomalyMethod;
  anomalyScore?: number;
  anomalyDirection?: 'high' | 'low' | 'normal';
  isAutoOutlier?: boolean;
  outlierDirection?: 'high' | 'low' | 'normal';
  outlierScore?: number;
  isTrendIntersection?: boolean;
  trendIntersectionKind?: 'exact' | 'crossing' | 'none';
  movingAvgValue?: number | null;
  movingAvgWindow?: number;
  paretoPct?: number;
  stepConversionPct?: number;
  totalConversionPct?: number;
}

interface TrendlineTooltipMetadata {
  enabled: boolean;
  showSlope: boolean;
  trendType: TrendLineType;
  seriesName: string;
  slope: number | null;
  formulaLabel: string;
  color?: string;
  rSquared?: number;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    dataKey?: string | number;
    name?: string;
    value?: number | null;
    payload: TooltipPayloadDatum;
  }>;
  aggregation: VisualConfig['aggregation'];
  valueLabel: string;
  columnFormat?: ColumnNumberFormat;
  trendlineMetadata?: TrendlineTooltipMetadata;
  totalValue?: number;
  hideSharePercent?: boolean;
}

function formatTrendSlopeValue(
  slope: number,
  aggregation: VisualConfig['aggregation'],
  columnFormat?: ColumnNumberFormat
): string {
  if (!Number.isFinite(slope) || Math.abs(slope) < 1e-12) {
    return formatMetricValue(0, aggregation, false, columnFormat);
  }
  const absSlope = Math.abs(slope);
  const sign = slope > 0 ? '+' : '-';
  if (absSlope < 0.01) {
    const prefix = columnFormat?.prefix ?? '';
    const suffix = columnFormat?.suffix ?? '';
    const tiny = absSlope.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
    return `${sign}${prefix}${tiny}${suffix}`;
  }
  return `${sign}${formatMetricValue(absSlope, aggregation, false, columnFormat)}`;
}

function ChartTooltip({
  active,
  payload,
  aggregation,
  valueLabel,
  columnFormat,
  trendlineMetadata,
  totalValue,
  hideSharePercent,
}: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  const hasBaselineDiff =
    !item.isForecastPoint &&
    Number.isFinite(item.baselineValue) &&
    (Math.abs(item.baselineValue - item.value) > 1e-6 ||
      item.baselineCount !== item.filteredCount);

  const isBaselineSeries = payload[0]?.dataKey === 'baselineValue';
  const primarySharePct =
    !hideSharePercent &&
    !item.isForecastPoint &&
    typeof totalValue === 'number' &&
    (!isBaselineSeries || !hasBaselineDiff)
      ? computeValueContributionPercent(
          isBaselineSeries ? item.baselineValue : item.value,
          totalValue
        )
      : null;
  const baselineSharePct =
    !hideSharePercent &&
    !item.isForecastPoint &&
    hasBaselineDiff &&
    isBaselineSeries &&
    typeof totalValue === 'number'
      ? computeValueContributionPercent(item.baselineValue, totalValue)
      : null;

  const showSlopeMeta = Boolean(trendlineMetadata?.enabled && trendlineMetadata.showSlope);
  const resolvedSlope =
    typeof item.trendSlope === 'number' && Number.isFinite(item.trendSlope)
      ? item.trendSlope
      : typeof trendlineMetadata?.slope === 'number' && Number.isFinite(trendlineMetadata.slope)
        ? trendlineMetadata.slope
        : null;
  const resolvedTrendValue =
    typeof item.trendValue === 'number' && Number.isFinite(item.trendValue)
      ? item.trendValue
      : null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <p className="font-medium text-slate-900 dark:text-slate-100">
        {item.label}
        {item.isForecastPoint && (
          <span className="ml-1.5 text-[10px] font-normal text-blue-600 dark:text-blue-400">
            (Forecast)
          </span>
        )}
      </p>

      {item.isForecastPoint && typeof item.forecastValue === 'number' ? (
        <div className="mt-1 space-y-0.5">
          <p className="font-mono text-slate-700 tabular-nums dark:text-slate-300">
            Predicted:{' '}
            <span className="font-semibold text-slate-900 dark:text-white">
              {formatMetricValue(item.forecastValue, aggregation, false, columnFormat)}
            </span>
          </p>
          {typeof item.confidenceLower === 'number' && typeof item.confidenceUpper === 'number' && (
            <p className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              95% CI: {formatMetricValue(item.confidenceLower, aggregation, true, columnFormat)} –{' '}
              {formatMetricValue(item.confidenceUpper, aggregation, true, columnFormat)}
            </p>
          )}
        </div>
      ) : (
        <>
          <p className="mt-1 font-mono text-slate-700 tabular-nums dark:text-slate-300">
            {hasBaselineDiff ? 'Highlighted' : valueLabel}:{' '}
            <span className="font-semibold text-slate-900 dark:text-white">
              {formatMetricValue(item.value, aggregation, false, columnFormat)}
            </span>
            {primarySharePct !== null && (
              <span className="ml-1.5 font-normal text-slate-500 tabular-nums dark:text-slate-400">
                ({formatContributionPercent(primarySharePct)})
              </span>
            )}
          </p>
          {hasBaselineDiff && (
            <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              Total: {formatMetricValue(item.baselineValue, aggregation, false, columnFormat)}
              {baselineSharePct !== null && (
                <span className="ml-1.5 tabular-nums">
                  ({formatContributionPercent(baselineSharePct)})
                </span>
              )}
            </p>
          )}
        </>
      )}

      {item.isAnomaly && (
        <p className="mt-1 font-medium text-rose-600 dark:text-rose-400">
          Anomaly ({item.anomalyDirection === 'high' ? 'spike' : 'drop'}
          {item.anomalyMethod === 'zscore' && typeof item.anomalyScore === 'number'
            ? ` · Z=${item.anomalyScore >= 0 ? '+' : ''}${item.anomalyScore.toFixed(2)}`
            : ' · outside IQR fence'}
          )
        </p>
      )}

      {item.isAutoOutlier && (
        <p className="mt-1 font-medium text-orange-600 dark:text-orange-400">
          IQR Outlier ({item.outlierDirection === 'high' ? 'high' : 'low'} · excluded from trendline)
        </p>
      )}

      {item.isTrendIntersection && (
        <p className="mt-1 font-medium text-amber-600 dark:text-amber-400">
          {item.trendIntersectionKind === 'exact'
            ? 'Intersects regression trendline'
            : 'Crosses regression trendline'}
        </p>
      )}

      {showSlopeMeta && resolvedSlope !== null && (
        <div
          data-trend-slope={resolvedSlope}
          className="mt-1.5 space-y-0.5 border-t border-slate-100 pt-1 text-[11px] dark:border-slate-800"
        >
          <p className="flex items-center justify-between gap-3 text-slate-600 dark:text-slate-300">
            <span className="text-slate-500 dark:text-slate-400">
              {trendlineMetadata?.trendType === 'linear' ? 'Trend slope' : 'Instant slope'}:
            </span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-white">
              {formatTrendSlopeValue(resolvedSlope, aggregation, columnFormat)} / pt
            </span>
          </p>
          {resolvedTrendValue !== null && (
            <p className="flex items-center justify-between gap-3 text-[10px] text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                {trendlineMetadata?.color && (
                  <span
                    aria-hidden="true"
                    className="inline-block h-2 w-2 rounded-full"
                    style={{ backgroundColor: trendlineMetadata.color }}
                  />
                )}
                <span>{trendlineMetadata?.seriesName ?? 'Trend'}</span>
              </span>
              <span className="font-mono tabular-nums">
                {formatMetricValue(resolvedTrendValue, aggregation, false, columnFormat)}
              </span>
            </p>
          )}
        </div>
      )}

      {typeof item.paretoPct === 'number' && Number.isFinite(item.paretoPct) && (
        <p className="mt-1 flex items-center justify-between gap-3 text-[11px] text-amber-600 dark:text-amber-400">
          <span>Cumulative share:</span>
          <span className="font-mono font-semibold tabular-nums">
            {item.paretoPct.toFixed(1)}%
          </span>
        </p>
      )}

      {typeof item.stepConversionPct === 'number' && Number.isFinite(item.stepConversionPct) && (
        <div className="mt-1 space-y-0.5 border-t border-slate-100 pt-1 text-[11px] dark:border-slate-800">
          <p className="flex items-center justify-between gap-3 text-emerald-700 dark:text-emerald-400">
            <span>From prev stage:</span>
            <span className="font-mono font-semibold tabular-nums">
              {item.stepConversionPct.toFixed(1)}%
            </span>
          </p>
          {typeof item.totalConversionPct === 'number' && Number.isFinite(item.totalConversionPct) && (
            <p className="flex items-center justify-between gap-3 text-slate-500 dark:text-slate-400">
              <span>Of first stage:</span>
              <span className="font-mono tabular-nums">
                {item.totalConversionPct.toFixed(1)}%
              </span>
            </p>
          )}
        </div>
      )}

      {typeof item.movingAvgValue === 'number' && Number.isFinite(item.movingAvgValue) && (
        <p className="mt-1 flex items-center justify-between gap-3 text-[11px] text-sky-600 dark:text-sky-400">
          <span>{item.movingAvgWindow ? `${item.movingAvgWindow}-pt Moving Avg:` : 'Moving Avg:'}</span>
          <span className="font-mono font-semibold tabular-nums">
            {formatMetricValue(item.movingAvgValue, aggregation, false, columnFormat)}
          </span>
        </p>
      )}

      {!item.isForecastPoint &&
        typeof item.confidenceLower === 'number' &&
        typeof item.confidenceUpper === 'number' && (
          <p className="mt-1 flex items-center justify-between gap-3 text-[10px] text-slate-500 dark:text-slate-400">
            <span>Trend 95% CI:</span>
            <span className="font-mono tabular-nums">
              {formatMetricValue(item.confidenceLower, aggregation, true, columnFormat)} –{' '}
              {formatMetricValue(item.confidenceUpper, aggregation, true, columnFormat)}
            </span>
          </p>
        )}

      {!item.isForecastPoint && (
        <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
          {hasBaselineDiff
            ? `${item.filteredCount.toLocaleString()} of ${item.baselineCount.toLocaleString()} rows`
            : `${item.count.toLocaleString()} ${item.count === 1 ? 'row' : 'rows'}`}
        </p>
      )}
    </div>
  );
}

function formatLineYAxisTick(
  value: number,
  format: YAxisNumberFormat,
  aggregation: VisualConfig['aggregation'],
  columnFormat?: ColumnNumberFormat
): string {
  if (!Number.isFinite(value)) return '0';
  switch (format) {
    case 'currency':
      return new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: Math.abs(value) >= 100 ? 0 : 2,
      }).format(value);
    case 'percentage':
      return new Intl.NumberFormat(undefined, {
        style: 'percent',
        maximumFractionDigits: 1,
      }).format(value);
    case 'compact':
      return new Intl.NumberFormat(undefined, {
        notation: 'compact',
        maximumFractionDigits: 1,
      }).format(value);
    case 'none':
    default:
      return formatMetricValue(value, aggregation, false, columnFormat);
  }
}

function getCorrelationAppearance(
  r: number | null,
  isDark: boolean
): { backgroundColor: string; textColor: string } {
  if (r === null || !Number.isFinite(r)) {
    return {
      backgroundColor: isDark ? 'rgba(30,41,59,0.5)' : 'rgba(241,245,249,0.9)',
      textColor: isDark ? '#94a3b8' : '#64748b',
    };
  }
  const absR = Math.min(1, Math.abs(r));
  const alpha = 0.12 + absR * 0.78;
  // Positive: emerald/teal, Negative: rose
  const rgb = r >= 0 ? { r: 16, g: 185, b: 129 } : { r: 244, g: 63, b: 94 };
  const bgR = isDark ? 15 : 255;
  const bgG = isDark ? 23 : 255;
  const bgB = isDark ? 42 : 255;
  const compR = rgb.r * alpha + bgR * (1 - alpha);
  const compG = rgb.g * alpha + bgG * (1 - alpha);
  const compB = rgb.b * alpha + bgB * (1 - alpha);
  const lum =
    0.2126 * relativeLuminanceChannel(compR) +
    0.7152 * relativeLuminanceChannel(compG) +
    0.0722 * relativeLuminanceChannel(compB);
  const contrastWhite = 1.05 / (lum + 0.05);
  const contrastDark = (lum + 0.05) / (0.008 + 0.05);
  return {
    backgroundColor: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha.toFixed(3)})`,
    textColor: contrastWhite >= contrastDark ? '#ffffff' : '#0f172a',
  };
}

interface CustomTreemapContentProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  depth?: number;
  index?: number;
  name?: string;
  value?: number;
  categoryKey?: string;
  colors: string[];
  formattedValue?: string;
  shareLabel?: string;
  showSharePercent?: boolean;
  isHighlighted?: boolean;
  interactive?: boolean;
  onSelectKey?: (
    key: string,
    event?: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean }
  ) => void;
}

function CustomTreemapTile(props: CustomTreemapContentProps) {
  const {
    x = 0,
    y = 0,
    width = 0,
    height = 0,
    depth = 1,
    index = 0,
    name = '',
    colors,
    formattedValue = '',
    shareLabel = '',
    showSharePercent = false,
    isHighlighted = true,
    interactive = true,
    onSelectKey,
    categoryKey,
  } = props;
  if (depth === 0 || width <= 2 || height <= 2) return null;
  const fill = colors[index % Math.max(1, colors.length)] ?? '#2563eb';
  const showLabel = width > 56 && height > 28;
  const showValue = width > 70 && height > 44;
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={4}
        ry={4}
        fill={fill}
        fillOpacity={isHighlighted ? 0.9 : 0.25}
        stroke="#ffffff"
        strokeWidth={2}
        className={interactive ? 'cursor-pointer' : undefined}
        onClick={(e) => {
          e.stopPropagation();
          if (interactive && categoryKey && onSelectKey) {
            onSelectKey(categoryKey, e);
          }
        }}
      />
      {showLabel && (
        <text
          x={x + 8}
          y={y + 18}
          fill="#ffffff"
          fontSize={11}
          fontWeight={600}
          className="pointer-events-none select-none"
        >
          {name.length > Math.floor(width / 7)
            ? `${name.slice(0, Math.max(4, Math.floor(width / 7) - 1))}…`
            : name}
        </text>
      )}
      {(showValue && formattedValue) || (showSharePercent && shareLabel && width > 64 && height > 44) ? (
        <text
          x={x + 8}
          y={y + 34}
          fill="rgba(255,255,255,0.9)"
          fontSize={10}
          className="pointer-events-none font-mono select-none"
        >
          {showSharePercent && shareLabel
            ? showValue && formattedValue && width > 110
              ? `${formattedValue} · ${shareLabel}`
              : shareLabel
            : formattedValue}
        </text>
      ) : null}
    </g>
  );
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  const normalized =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return { r: 37, g: 99, b: 235 };
  }
  return {
    r: parseInt(normalized.slice(0, 2), 16),
    g: parseInt(normalized.slice(2, 4), 16),
    b: parseInt(normalized.slice(4, 6), 16),
  };
}

function relativeLuminanceChannel(channel255: number): number {
  const c = channel255 / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function getHeatmapCellAppearance(
  value: number,
  minValue: number,
  maxValue: number,
  primaryHex: string,
  isDark: boolean
): { backgroundColor: string; textColor: string; ratio: number } {
  const { r, g, b } = hexToRgb(primaryHex);
  const span = maxValue - minValue;
  const ratio =
    span > 1e-12
      ? Math.max(0, Math.min(1, (value - minValue) / span))
      : maxValue === 0
        ? 0.15
        : 0.65;

  const alpha = 0.1 + ratio * 0.82;
  const bgR = isDark ? 15 : 255;
  const bgG = isDark ? 23 : 255;
  const bgB = isDark ? 42 : 255;

  const compR = r * alpha + bgR * (1 - alpha);
  const compG = g * alpha + bgG * (1 - alpha);
  const compB = b * alpha + bgB * (1 - alpha);

  const lum =
    0.2126 * relativeLuminanceChannel(compR) +
    0.7152 * relativeLuminanceChannel(compG) +
    0.0722 * relativeLuminanceChannel(compB);

  const darkInkLum = 0.008;
  const contrastWhite = 1.05 / (lum + 0.05);
  const contrastDark = (lum + 0.05) / (darkInkLum + 0.05);

  return {
    backgroundColor: `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`,
    textColor: contrastWhite >= contrastDark ? '#ffffff' : '#0f172a',
    ratio,
  };
}

export function VisualCard({
  visual,
  datasetKey = 'active',
  columns,
  measures = [],
  rows,
  filters,
  columnFormats = {},
  metricGoals = [],
  slicerVisualIds,
  isSelected,
  isDark,
  isReadOnly = false,
  isFocused = false,
  disableCountUp = false,
  highlightOnClick = true,
  gridContainerWidth,
  zoomScale = 1,
  onSelect,
  onUpdate,
  onMoveOrder,
  onDuplicate,
  otherPages = [],
  onCopyToPage,
  onMoveToPage,
  onRemove,
  onFocus,
  onInspectRows,
  onExplainChart,
  onToggleFilter,
  onSetFilterValues,
  onToggleFilterGlobal,
  onClearVisualFilter,
  onDragStartCard,
  onDropOnCard,
  isDragTarget,
  isBeingDragged = false,
  entranceDelayMs = 0,
  onDragEnterCard,
}: VisualCardProps) {
  const cardRef = useRef<HTMLElement>(null);
  const [hasEntered, setHasEntered] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(visual.title);
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(visual.note ?? '');
  const [cardMenuOpen, setCardMenuOpen] = useState(false);
  const [cardMenuPageAction, setCardMenuPageAction] = useState<'copy' | 'move' | 'type' | null>(null);
  const [isExportingCardPng, setIsExportingCardPng] = useState(false);
  const cardMenuRef = useRef<HTMLDivElement>(null);
  const [slicerSearch, setSlicerSearch] = useState('');
  const [slicerDropdownOpen, setSlicerDropdownOpen] = useState(false);
  const slicerDropdownRef = useRef<HTMLDivElement>(null);
  const [tableSearch, setTableSearch] = useState('');
  const [tableSort, setTableSort] = useState<{
    key: 'label' | 'value' | 'share';
    dir: 'asc' | 'desc';
  } | null>(null);
  const [isResizing, setIsResizing] = useState(false);
  const [annotationModalOpen, setAnnotationModalOpen] = useState(false);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [newPinPointKey, setNewPinPointKey] = useState<string>('');
  const [newPinTitle, setNewPinTitle] = useState<string>('');
  const [newPinText, setNewPinText] = useState<string>('');
  const [newPinColor, setNewPinColor] = useState<AnnotationPinColor>('indigo');
  const [editingPinId, setEditingPinId] = useState<string | null>(null);

  useEffect(() => {
    if (!editingNote) {
      setNoteDraft(visual.note ?? '');
    }
  }, [visual.id, visual.note, editingNote]);

  useEffect(() => {
    if (!slicerDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (slicerDropdownRef.current && !slicerDropdownRef.current.contains(e.target as Node)) {
        setSlicerDropdownOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSlicerDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [slicerDropdownOpen]);

  useEffect(() => {
    if (!cardMenuOpen) {
      setCardMenuPageAction(null);
      return;
    }
    const handleOutside = (e: MouseEvent) => {
      if (cardMenuRef.current && !cardMenuRef.current.contains(e.target as Node)) {
        setCardMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCardMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [cardMenuOpen]);
  const [workerAggResult, setWorkerAggResult] = useState<VisualAggregationResult | null>(null);
  const [isComputingWorker, setIsComputingWorker] = useState(false);
  const [hoveredHeatmapCell, setHoveredHeatmapCell] = useState<{
    rowLabel: string;
    colLabel: string;
    cell: HeatmapCellDatum;
  } | null>(null);
  const [hoveredCorrelationCell, setHoveredCorrelationCell] =
    useState<CorrelationMatrixCell | null>(null);
  const resizeStartRef = useRef<{
    startX: number;
    startY: number;
    startColSpan: number;
    startHeight: number;
  } | null>(null);

  const rechartsTheme = useRechartsTheme();
  const palette = rechartsTheme.resolveVisualPalette(visual.colorPalette);

  const slicerIdSet = useMemo(() => new Set(slicerVisualIds ?? []), [slicerVisualIds]);

  const externalFilters = useMemo(
    () =>
      filters.filter(
        (f) =>
          f.sourceVisualId !== visual.id &&
          (f.values.length > 0 ||
            Boolean(f.relativePreset) ||
            Boolean(f.numericRange) ||
            Boolean(f.dateRange))
      ),
    [filters, visual.id]
  );

  const externalHighlightFilters = useMemo(
    () => externalFilters.filter((f) => !slicerIdSet.has(f.sourceVisualId)),
    [externalFilters, slicerIdSet]
  );

  const hasCrossHighlight = externalHighlightFilters.length > 0;

  // Active selections initiated by THIS visual
  const ownFilter = useMemo(
    () => filters.find((f) => f.sourceVisualId === visual.id),
    [filters, visual.id]
  );
  const selectedKeys = useMemo(() => new Set(ownFilter?.values ?? []), [ownFilter]);
  const hasOwnSelection = selectedKeys.size > 0;

  const activeMeasure = measures.find((m) => m.name === visual.valueField);
  const categoryCol = columns.find((c) => c.name === visual.categoryField);
  const effectiveCategoryField = categoryCol?.name ?? columns[0]?.name ?? '';
  const effectiveValueField =
    activeMeasure?.name ??
    columns.find((c) => c.name === visual.valueField)?.name ??
    columns.find((c) => isNumericColumnType(c.type))?.name ??
    columns[0]?.name ??
    '';

  const hasSameFieldHighlight = useMemo(
    () =>
      externalHighlightFilters.some(
        (f) => f.field === effectiveCategoryField && f.granularity === visual.dateGranularity
      ),
    [externalHighlightFilters, effectiveCategoryField, visual.dateGranularity]
  );

  const shouldUseWorker = rows.length >= WORKER_AGGREGATION_THRESHOLD;

  const syncAggResult = useMemo<VisualAggregationResult | null>(() => {
    if (shouldUseWorker) return null;
    return computeVisualAggregation(
      rows,
      columns,
      visual,
      filters,
      slicerVisualIds ?? [],
      measures
    );
  }, [shouldUseWorker, rows, columns, visual, filters, slicerVisualIds, measures]);

  useEffect(() => {
    if (!shouldUseWorker) {
      setWorkerAggResult(null);
      setIsComputingWorker(false);
      return;
    }

    let cancelled = false;
    setIsComputingWorker(true);

    dataEngineClient
      .computeVisual(datasetKey, columns, rows, visual, filters, slicerVisualIds ?? [], measures)
      .then((res) => {
        if (!cancelled) {
          setWorkerAggResult(res);
          setIsComputingWorker(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          // Fallback safely if worker cannot respond
          const fallback = computeVisualAggregation(
            rows,
            columns,
            visual,
            filters,
            slicerVisualIds ?? [],
            measures
          );
          setWorkerAggResult(fallback);
          setIsComputingWorker(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [shouldUseWorker, datasetKey, columns, rows, visual, filters, slicerVisualIds, measures]);

  const activeAggResult = shouldUseWorker ? workerAggResult : syncAggResult;
  const baselineRowCount = activeAggResult?.baselineRowCount ?? 0;
  const filteredRowCount = activeAggResult?.filteredRowCount ?? 0;
  const baselineKpiResult = activeAggResult?.baselineKpiResult ?? { value: 0, count: 0 };
  const kpiResult = activeAggResult?.kpiResult ?? { value: 0, count: 0 };
  const shouldAnimateMetric =
    !disableCountUp && (visual.type === 'kpi' || visual.type === 'gauge');
  const animatedKpiValue = useAnimatedNumber(kpiResult.value, {
    durationMs: 480,
    resetKey: datasetKey,
    enabled: shouldAnimateMetric,
  });
  const animatedKpiCount = useAnimatedNumber(kpiResult.count, {
    durationMs: 420,
    resetKey: datasetKey,
    enabled: shouldAnimateMetric && visual.type === 'kpi',
  });
  const rawChartData = activeAggResult?.chartData ?? [];
  const shouldHideZeros =
    Boolean(visual.hideZeroValues) &&
    (visual.type === 'column' ||
      visual.type === 'bar' ||
      visual.type === 'line' ||
      visual.type === 'pie' ||
      visual.type === 'table' ||
      visual.type === 'funnel' ||
      visual.type === 'treemap');
  const chartData = shouldHideZeros ? filterZeroValueItems(rawChartData, true) : rawChartData;
  const heatmapData = activeAggResult?.heatmapData;
  const correlationData = activeAggResult?.correlationData;
  const stackedData = activeAggResult?.stackedData ?? [];
  const stackedSeriesKeys = activeAggResult?.stackedSeriesKeys ?? [];
  const comboData = activeAggResult?.comboData ?? [];
  const scatterData = activeAggResult?.scatterData ?? [];
  const rawWaterfallData = activeAggResult?.waterfallData ?? [];
  const waterfallData =
    visual.showWaterfallTotal === false
      ? rawWaterfallData.filter((d) => !d.isTotal)
      : rawWaterfallData;
  const sparklineField = activeAggResult?.sparklineField;
  const effectiveDateGranularity =
    activeAggResult?.effectiveDateGranularity ?? visual.dateGranularity;
  const resolvedSecondaryValueField =
    activeAggResult?.effectiveSecondaryValueField ?? visual.secondaryValueField ?? effectiveValueField;

  const canDrill =
    Boolean(visual.enableDrillDown) &&
    categoryCol?.type === 'date' &&
    visual.type !== 'kpi' &&
    visual.type !== 'gauge' &&
    visual.type !== 'slicer' &&
    visual.type !== 'scatter' &&
    !(visual.type === 'heatmap' && visual.heatmapMode === 'correlation');

  useEffect(() => {
    setHoveredHeatmapCell(null);
    setHoveredCorrelationCell(null);
  }, [visual.id, heatmapData, correlationData]);

  const canHighlightOnClick =
    visual.type === 'slicer' || (highlightOnClick && visual.highlightOnClick !== false);

  const baseTableData = useMemo(() => {
    if (visual.type !== 'table') return chartData;
    if (!hasCrossHighlight || hasSameFieldHighlight) return chartData;
    const subset = chartData.filter((d) => d.filteredCount > 0);
    const sortMode = visual.sortMode ?? (categoryCol?.type === 'date' ? 'label-asc' : 'value-desc');
    return [...subset].sort((a, b) => {
      if (sortMode === 'value-desc') {
        return b.value - a.value || String(a.sortOrder).localeCompare(String(b.sortOrder));
      }
      if (sortMode === 'value-asc') {
        return a.value - b.value || String(a.sortOrder).localeCompare(String(b.sortOrder));
      }
      return String(a.sortOrder).localeCompare(String(b.sortOrder), undefined, { numeric: true });
    });
  }, [visual.type, visual.sortMode, categoryCol?.type, chartData, hasCrossHighlight, hasSameFieldHighlight]);

  const displayedTableData = useMemo(() => {
    if (visual.type !== 'table') return chartData;
    const searchEnabled = visual.showTableSearch ?? true;
    const q = searchEnabled ? tableSearch.trim().toLowerCase() : '';
    const filtered = q
      ? baseTableData.filter((d) => d.label.toLowerCase().includes(q))
      : baseTableData;
    if (!tableSort) return filtered;
    const dirFactor = tableSort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (tableSort.key === 'label') {
        return (
          dirFactor *
          String(a.label).localeCompare(String(b.label), undefined, { numeric: true })
        );
      }
      // value and share share identical numeric ordering
      return (
        dirFactor * (a.value - b.value) ||
        String(a.sortOrder).localeCompare(String(b.sortOrder), undefined, { numeric: true })
      );
    });
  }, [visual.type, visual.showTableSearch, chartData, baseTableData, tableSearch, tableSort]);

  const totalTableSum = useMemo(
    () => displayedTableData.reduce((acc, d) => acc + Math.max(0, d.value), 0),
    [displayedTableData]
  );

  const maxAbsTableValue = useMemo(
    () => displayedTableData.reduce((m, d) => Math.max(m, Math.abs(d.value)), 0),
    [displayedTableData]
  );

  const filteredSlicerItems = useMemo(() => {
    if (visual.type !== 'slicer') return [];
    const q = slicerSearch.trim().toLowerCase();
    if (!q) return chartData;
    return chartData.filter((d) => d.label.toLowerCase().includes(q));
  }, [visual.type, chartData, slicerSearch]);

  const handleItemClick = (
    key: string,
    event?: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean }
  ) => {
    if (!effectiveCategoryField || key === '__other__') return;
    if (canDrill && (effectiveDateGranularity === 'year' || effectiveDateGranularity === 'quarter')) {
      const nextDrill = advanceDrillPath(visual.drillPath, key, effectiveDateGranularity);
      if (nextDrill) {
        onUpdate(visual.id, { drillPath: nextDrill });
        return;
      }
    }
    if (!canHighlightOnClick) return;
    const multiSelect =
      visual.type === 'slicer' ||
      Boolean(event?.ctrlKey || event?.metaKey || event?.shiftKey);
    onToggleFilter(visual.id, effectiveCategoryField, effectiveDateGranularity, key, {
      multiSelect,
    });
  };

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== visual.title) {
      onUpdate(visual.id, { title: trimmed });
    } else {
      setTitleDraft(visual.title);
    }
    setEditingTitle(false);
  };

  const handleResizePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    onSelect(visual.id);
    setIsResizing(true);
    resizeStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startColSpan: visual.colSpan,
      startHeight: visual.height,
    };

    const handleMove = (moveEvent: PointerEvent) => {
      if (!resizeStartRef.current) return;
      const safeScale = zoomScale > 0 ? zoomScale : 1;
      const dx = (moveEvent.clientX - resizeStartRef.current.startX) / safeScale;
      const dy = (moveEvent.clientY - resizeStartRef.current.startY) / safeScale;

      const colWidth = Math.max(60, (gridContainerWidth || 960) / 12);
      const rawCols = Math.round(resizeStartRef.current.startColSpan + dx / colWidth);
      const clampedCols = Math.max(3, Math.min(12, rawCols));
      const nearestSnap = SNAP_COLS.reduce((prev, curr) =>
        Math.abs(curr - clampedCols) < Math.abs(prev - clampedCols) ? curr : prev
      );

      const nextHeight = Math.max(
        160,
        Math.min(560, Math.round((resizeStartRef.current.startHeight + dy) / 20) * 20)
      );

      onUpdate(visual.id, {
        colSpan: nearestSnap,
        colStart: clampColStart(visual.colStart, nearestSnap),
        height: nextHeight,
      });
    };

    const handleUp = () => {
      setIsResizing(false);
      resizeStartRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const snappedColStart = clampColStart(visual.colStart, visual.colSpan);
  const colSpanClass = snappedColStart
    ? `${MD_COL_SPAN_CLASSES[visual.colSpan] ?? 'md:col-span-6'} lg:[grid-column:var(--col-placement)]`
    : (COL_SPAN_CLASSES[visual.colSpan] ?? 'md:col-span-6 lg:col-span-6');
  const gridStroke = rechartsTheme.gridStroke;
  const axisTickColor = rechartsTheme.axisTickColor;
  const gridlineCfg = resolveGridlineStyle(visual.gridlineStyle);

  const activeChartLabels = useMemo(() => {
    return new Set((chartData || []).map((d) => d.label));
  }, [chartData]);

  const availablePointKeys = useMemo(() => {
    const keys = new Set<string>();
    if (Array.isArray(chartData)) {
      for (const d of chartData) {
        if (d && typeof d.label === 'string' && d.label.trim()) {
          keys.add(d.label.trim());
        }
      }
    }
    if (visual.annotations) {
      for (const a of visual.annotations) {
        if (a && typeof a.dataPointKey === 'string' && a.dataPointKey.trim()) {
          keys.add(a.dataPointKey.trim());
        }
      }
    }
    return Array.from(keys);
  }, [chartData, visual.annotations]);

  const renderAnnotationReferenceLines = () => {
    if (visual.showAnnotations === false || !visual.annotations || visual.annotations.length === 0) {
      return null;
    }
    return visual.annotations
      .filter((ann) => activeChartLabels.has(ann.dataPointKey))
      .map((ann) => {
        const pinStyle = resolveAnnotationPinColor(ann.color);
        return (
          <ReferenceLine
            key={`ann_pin_${ann.id}`}
            x={ann.dataPointKey}
            stroke={pinStyle.hex}
            strokeDasharray="3 3"
            strokeWidth={1.5}
            label={{
              value: `📍 ${ann.title || ann.dataPointKey}`,
              fill: pinStyle.hex,
              fontSize: 10,
              position: 'insideTopLeft',
            }}
          />
        );
      });
  };

  const activeValueTransform = visual.valueTransform ?? 'none';
  const baseValueLabel = activeMeasure
    ? activeMeasure.name
    : visual.aggregation === 'count'
      ? 'Count'
      : `${AGGREGATION_LABELS[visual.aggregation]} of ${effectiveValueField}`;
  const valueLabel =
    activeValueTransform === 'percent_of_total'
      ? `${baseValueLabel} (% of total)`
      : activeValueTransform === 'running_total'
        ? `${baseValueLabel} (Running total)`
        : baseValueLabel;

  const matchingGoal = useMemo(
    () =>
      activeMeasure || activeValueTransform !== 'none'
        ? null
        : findMatchingGoalForVisual(visual, metricGoals),
    [activeMeasure, activeValueTransform, visual, metricGoals]
  );
  const goalTargetLabel = useMemo(
    () => (matchingGoal ? formatGoalTargetLabel(matchingGoal, columnFormats) : null),
    [matchingGoal, columnFormats]
  );
  const goalLineColor = isDark ? '#34d399' : '#059669';

  const rawColumnFormat = activeMeasure
    ? columnFormats[activeMeasure.name]
    : visual.aggregation === 'count' || visual.aggregation === 'distinct_count'
      ? undefined
      : columnFormats[effectiveValueField];
  const activeColumnFormat: ColumnNumberFormat | undefined = resolveVisualColumnFormat(
    rawColumnFormat,
    visual.numberFormatOverride,
    activeValueTransform
  );
  const activeSecondaryColumnFormat: ColumnNumberFormat | undefined = resolveVisualColumnFormat(
    columnFormats[resolvedSecondaryValueField],
    undefined,
    activeValueTransform
  );
  const customTargetValue =
    typeof visual.targetLineValue === 'number' && Number.isFinite(visual.targetLineValue)
      ? visual.targetLineValue
      : null;
  const customTargetColor = isDark ? '#fbbf24' : '#d97706';
  const customTargetDisplay =
    customTargetValue !== null
      ? `${visual.targetLineLabel?.trim() || 'Target'}: ${formatMetricValue(
          customTargetValue,
          visual.aggregation,
          true,
          activeColumnFormat
        )}`
      : null;
  const averageLineValue =
    visual.showAverageLine &&
    (visual.type === 'column' || visual.type === 'bar' || visual.type === 'line')
      ? computeSeriesMean(chartData)
      : null;
  const averageLineColor = isDark ? '#38bdf8' : '#0284c7';
  const averageLineDisplay =
    averageLineValue !== null
      ? `Avg: ${formatMetricValue(
          averageLineValue,
          visual.aggregation,
          true,
          activeColumnFormat
        )}`
      : null;
  const medianLineValue =
    visual.showMedianLine &&
    (visual.type === 'column' || visual.type === 'bar' || visual.type === 'line')
      ? computeSeriesMedian(chartData)
      : null;
  const medianLineColor = isDark ? '#c084fc' : '#9333ea';
  const medianLineDisplay =
    medianLineValue !== null
      ? `Median: ${formatMetricValue(
          medianLineValue,
          visual.aggregation,
          true,
          activeColumnFormat
        )}`
      : null;
  const resolvedLineCurve = resolveLineCurveType(
    visual.lineCurveType,
    Boolean(visual.showTrendLine)
  );
  const resolvedComboCurve = resolveLineCurveType(visual.lineCurveType, true);
  const resolvedLineStrokeWidth = resolveLineStrokeWidth(visual.lineStrokeWidth);
  const barRadiusVertical = resolveBarCornerRadius(visual.barCornerStyle, 'vertical');
  const barRadiusHorizontal = resolveBarCornerRadius(visual.barCornerStyle, 'horizontal');
  const barRadiusAll = resolveBarCornerRadius(visual.barCornerStyle, 'all');
  const useGradientFill = Boolean(visual.useGradientFill);
  const safeVisualGradId = sanitizeGradientId(visual.id);
  const areaGradientStops = computeGradientStops('area', useGradientFill, isDark);
  const columnGradientStops = computeGradientStops('column', useGradientFill, isDark);
  const barGradientStops = computeGradientStops('bar', useGradientFill, isDark);

  const shouldAnimateChart = !disableCountUp && !prefersReducedMotion();
  const showDataLabels = Boolean(visual.showDataLabels);
  const formatDataLabel = (val: unknown): string => {
    const num = Number(val);
    if (!Number.isFinite(num)) return '';
    return formatMetricValue(num, visual.aggregation, true, activeColumnFormat);
  };
  const chartMotionKey = useMemo(
    () =>
      buildChartMotionKey({
        datasetKey,
        externalFilters,
        categoryField: effectiveCategoryField,
        valueField: effectiveValueField,
        aggregation: visual.aggregation,
        granularity: effectiveDateGranularity,
        drillPath: visual.drillPath,
        topNLimit: visual.topNLimit,
        groupOtherBucket: visual.groupOtherBucket,
        valueTransform: visual.valueTransform,
      }),
    [
      datasetKey,
      externalFilters,
      effectiveCategoryField,
      effectiveValueField,
      visual.aggregation,
      effectiveDateGranularity,
      visual.drillPath,
      visual.topNLimit,
      visual.groupOtherBucket,
      visual.valueTransform,
    ]
  );

  const hasKpiData =
    visual.type === 'kpi' &&
    baselineRowCount > 0 &&
    (filteredRowCount > 0 || hasCrossHighlight);
  const kpiAlert = hasKpiData
    ? resolveKpiAlertPresentation(kpiResult.value, visual.kpiThresholds, isDark)
    : null;

  const renderChartBody = () => {
    if (!activeAggResult && isComputingWorker) {
      return (
        <div className="flex h-full items-center justify-center px-4 text-center text-xs text-slate-500 dark:text-slate-400">
          Aggregating {rows.length.toLocaleString()} rows…
        </div>
      );
    }

    if (baselineRowCount === 0 || (filteredRowCount === 0 && !hasCrossHighlight)) {
      return (
        <div className="flex h-full items-center justify-center px-4 text-center text-xs text-slate-500 dark:text-slate-400">
          No rows match the active filters.
        </div>
      );
    }

    if (visual.type === 'kpi') {
      const displayKpiValue = shouldAnimateMetric ? animatedKpiValue : kpiResult.value;
      const displayKpiCount = shouldAnimateMetric
        ? Math.max(0, Math.round(animatedKpiCount))
        : kpiResult.count;
      const formatted = formatMetricValue(
        displayKpiValue,
        visual.aggregation,
        false,
        activeColumnFormat
      );
      const isSubsetActive =
        hasCrossHighlight &&
        (baselineKpiResult.count !== kpiResult.count ||
          Math.abs(baselineKpiResult.value - kpiResult.value) > 1e-6);
      const formattedBaseline = isSubsetActive
        ? formatMetricValue(baselineKpiResult.value, visual.aggregation, true, activeColumnFormat)
        : null;
      const hasSparkline = (visual.showKpiSparkline ?? true) && chartData.length >= 2;
      const sparkGradId = `kpi_spark_${visual.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
      const periodComparison =
        (visual.showKpiPeriodComparison ?? true) ? computeKpiPeriodComparison(chartData) : null;
      const kpiValueColor = kpiAlert ? kpiAlert.valueColor : palette.primary;

      const isKpiCentered = visual.kpiAlignment === 'center';

      return (
        <div className="flex h-full min-w-0 flex-col justify-between gap-1 px-3 py-2.5 sm:px-4">
          <div className={`min-w-0 ${isKpiCentered ? 'text-center' : ''}`}>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {activeMeasure
                ? activeMeasure.name
                : `${AGGREGATION_LABELS[visual.aggregation]} of ${effectiveValueField || 'rows'}`}
            </p>
            <div className={`mt-1 flex min-w-0 flex-wrap items-baseline gap-2 ${isKpiCentered ? 'justify-center' : ''}`}>
              <p
                title={formatted}
                className="max-w-full truncate font-display text-xl font-bold tracking-tight tabular-nums sm:text-2xl xl:text-3xl"
                style={{ color: kpiValueColor }}
              >
                {formatted}
              </p>
              {formattedBaseline && (
                <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  of {formattedBaseline}
                </span>
              )}
              {kpiAlert && (
                <span
                  aria-label={`KPI status: ${kpiAlert.label}`}
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${kpiAlert.badgeClass}`}
                >
                  {kpiAlert.status === 'good' ? (
                    <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                  ) : kpiAlert.status === 'warn' ? (
                    <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertOctagon className="h-3 w-3 shrink-0" aria-hidden="true" />
                  )}
                  {kpiAlert.label}
                </span>
              )}
              {periodComparison && (
                <span
                  aria-label={`Period comparison vs ${periodComparison.previousLabel}`}
                  title={`${periodComparison.previousLabel}: ${formatMetricValue(periodComparison.previousValue, visual.aggregation, false, activeColumnFormat)} → ${periodComparison.currentLabel}: ${formatMetricValue(periodComparison.currentValue, visual.aggregation, false, activeColumnFormat)}`}
                  className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                    periodComparison.direction === 'up'
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : periodComparison.direction === 'down'
                        ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {periodComparison.direction === 'up' ? (
                    <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                  ) : periodComparison.direction === 'down' ? (
                    <ArrowDownRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                  ) : (
                    <Minus className="h-3 w-3 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {periodComparison.deltaPercent !== null
                      ? `${periodComparison.deltaPercent > 0 ? '+' : ''}${periodComparison.deltaPercent.toFixed(1)}%`
                      : `${periodComparison.deltaValue > 0 ? '+' : ''}${formatMetricValue(periodComparison.deltaValue, visual.aggregation, true, activeColumnFormat)}`}
                  </span>
                  <span className="font-sans text-[10px] font-normal opacity-80">
                    vs {periodComparison.previousLabel}
                  </span>
                </span>
              )}
            </div>
            {kpiAlert?.alertMessage && (
              <div
                role="status"
                className={`mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium ${kpiAlert.badgeClass} ${
                  isKpiCentered ? 'mx-auto' : ''
                }`}
              >
                {kpiAlert.status === 'warn' ? (
                  <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertOctagon className="h-3 w-3 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{kpiAlert.alertMessage}</span>
              </div>
            )}
          </div>

          {hasSparkline && (
            <div
              className="min-h-[36px] flex-1"
              aria-label={`Trend of ${effectiveValueField || 'rows'} by ${sparklineField ?? 'date'} (${visual.dateGranularity})`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 4, right: 2, left: 2, bottom: 2 }}>
                  <defs>
                    <linearGradient id={sparkGradId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={palette.primary} stopOpacity={0.28} />
                      <stop offset="95%" stopColor={palette.primary} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <Tooltip
                    cursor={{ stroke: axisTickColor, strokeDasharray: '2 2', strokeWidth: 1 }}
                    content={
                      <ChartTooltip
                        aggregation={visual.aggregation}
                        valueLabel={valueLabel}
                        columnFormat={activeColumnFormat}
                        totalValue={computeContributionTotal(chartData.map((d) => d.value))}
                        hideSharePercent={activeValueTransform !== 'none'}
                      />
                    }
                  />
                  <Area
                    type="monotone"
                    dataKey="value"
                    stroke={palette.primary}
                    strokeWidth={1.75}
                    fill={`url(#${sparkGradId})`}
                    fillOpacity={1}
                    dot={false}
                    activeDot={{ r: 3.5, fill: palette.primary, strokeWidth: 0 }}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className={`flex items-center gap-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400 ${isKpiCentered ? 'justify-center text-center' : 'justify-between'}`}>
            <span className="truncate">
              Based on {displayKpiCount.toLocaleString()}{' '}
              {hasCrossHighlight && baselineKpiResult.count !== kpiResult.count
                ? `of ${baselineKpiResult.count.toLocaleString()} records`
                : kpiResult.count === 1
                  ? 'record'
                  : 'records'}
            </span>
            {matchingGoal && matchingGoal.targetValue > 0 ? (
              (() => {
                const ratioPct = (displayKpiValue / matchingGoal.targetValue) * 100;
                const onTarget =
                  matchingGoal.direction === 'lower_is_better'
                    ? kpiResult.value <= matchingGoal.targetValue
                    : kpiResult.value >= matchingGoal.targetValue;
                return (
                  <span
                    title={goalTargetLabel ?? undefined}
                    className={`inline-flex shrink-0 items-center gap-1 font-medium ${
                      onTarget
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : ratioPct >= 85 && matchingGoal.direction !== 'lower_is_better'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    <Target className="h-3 w-3" aria-hidden="true" />
                    {Math.round(ratioPct)}% of goal
                  </span>
                );
              })()
            ) : (
              hasSparkline && (
                <span className="shrink-0 text-[10px] text-slate-400 dark:text-slate-500">
                  By {visual.dateGranularity}
                </span>
              )
            )}
          </div>
        </div>
      );
    }

    if (visual.type === 'gauge') {
      const currentVal = shouldAnimateMetric ? animatedKpiValue : kpiResult.value;
      const isSubsetActive =
        hasCrossHighlight &&
        (baselineKpiResult.count !== kpiResult.count ||
          Math.abs(baselineKpiResult.value - kpiResult.value) > 1e-6);
      const autoTarget =
        currentVal > 0 ? Math.ceil((currentVal * 1.25) / 10) * 10 || currentVal * 1.25 : 100;
      const targetVal =
        typeof visual.gaugeTarget === 'number' &&
        Number.isFinite(visual.gaugeTarget) &&
        visual.gaugeTarget > 0
          ? visual.gaugeTarget
          : matchingGoal && matchingGoal.targetValue > 0
            ? matchingGoal.targetValue
            : autoTarget;
      const gaugeMetrics = computeGaugeMetrics(
        currentVal,
        targetVal,
        visual.gaugeMin,
        visual.gaugeMax
      );
      const ratio = gaugeMetrics.ratio;
      const pct = gaugeMetrics.pctOfTarget;
      const gaugeData = [
        { name: 'Achieved', value: gaugeMetrics.achieved },
        { name: 'Remaining', value: gaugeMetrics.remaining },
      ];

      return (
        <div className="flex h-full flex-col justify-between px-3 py-2">
          <div className="relative min-h-0 flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={gaugeData}
                  dataKey="value"
                  cx="50%"
                  cy="76%"
                  startAngle={180}
                  endAngle={0}
                  innerRadius="68%"
                  outerRadius="96%"
                  stroke="none"
                  isAnimationActive={false}
                >
                  <Cell fill={palette.primary} />
                  <Cell fill={isDark ? '#1e293b' : '#e2e8f0'} />
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-x-0 bottom-2 flex flex-col items-center">
              <span
                className="font-display text-xl font-bold tabular-nums sm:text-2xl"
                style={{ color: palette.primary }}
              >
                {formatMetricValue(currentVal, visual.aggregation, true, activeColumnFormat)}
              </span>
              <span className="text-[11px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
                {pct.toFixed(1)}% of{' '}
                {formatMetricValue(targetVal, visual.aggregation, true, activeColumnFormat)} target
              </span>
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 pt-1.5 text-[11px] text-slate-500 tabular-nums dark:border-slate-800 dark:text-slate-400">
            <span>
              {formatMetricValue(gaugeMetrics.min, visual.aggregation, true, activeColumnFormat)}
            </span>
            <span>
              {isSubsetActive
                ? `Subset of ${formatMetricValue(baselineKpiResult.value, visual.aggregation, true, activeColumnFormat)}`
                : `${Math.round(ratio * 100)}%`}
            </span>
            <span>
              {formatMetricValue(gaugeMetrics.max, visual.aggregation, true, activeColumnFormat)}
            </span>
          </div>
        </div>
      );
    }

    if (visual.type === 'heatmap') {
      if (visual.heatmapMode === 'correlation') {
        if (!correlationData || correlationData.fields.length === 0) {
          return (
            <div className="flex h-full items-center justify-center px-4 text-center text-xs text-slate-500 dark:text-slate-400">
              Need at least 2 numeric columns in the dataset to compute a correlation matrix.
            </div>
          );
        }

        const corrMap = new Map<string, CorrelationMatrixCell>();
        for (const c of correlationData.cells) {
          corrMap.set(`${c.rowField}\u0000${c.colField}`, c);
        }

        return (
          <div className="flex h-full flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-1.5 text-[11px] dark:border-slate-800">
              <div className="min-w-0 truncate text-slate-600 dark:text-slate-300" aria-live="polite">
                {hoveredCorrelationCell ? (
                  <span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {hoveredCorrelationCell.rowField} × {hoveredCorrelationCell.colField}
                    </span>
                    {': '}
                    <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-white">
                      r = {hoveredCorrelationCell.r !== null ? hoveredCorrelationCell.r.toFixed(3) : 'N/A'}
                    </span>
                    <span className="ml-1.5 text-slate-400 tabular-nums">
                      (n = {hoveredCorrelationCell.pairCount.toLocaleString()})
                    </span>
                  </span>
                ) : (
                  <span>
                    Pearson correlation ({correlationData.fields.length}×
                    {correlationData.fields.length} numeric metrics)
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                <span className="font-mono">-1.0</span>
                <span
                  className="h-2.5 w-20 rounded-sm border border-slate-200/70 dark:border-slate-700/70"
                  style={{
                    backgroundImage:
                      'linear-gradient(90deg, rgba(244,63,94,0.88) 0%, rgba(148,163,184,0.2) 50%, rgba(16,185,129,0.88) 100%)',
                  }}
                  aria-hidden="true"
                />
                <span className="font-mono">+1.0</span>
              </div>
            </div>

            <div className="scrollbar-thin flex-1 overflow-auto px-2.5 py-2">
              <table
                className="w-full border-separate border-spacing-1 text-[11px]"
                role="grid"
                aria-label={`${visual.title} correlation matrix`}
              >
                <thead>
                  <tr>
                    <th className="sticky top-0 left-0 z-20 min-w-[90px] rounded bg-white/95 px-2 py-1 text-left font-medium text-slate-500 dark:bg-slate-900/95 dark:text-slate-400">
                      Metric
                    </th>
                    {correlationData.fields.map((f) => (
                      <th
                        key={f}
                        title={f}
                        className="sticky top-0 z-10 min-w-[56px] max-w-[96px] rounded bg-white/95 px-1.5 py-1 text-center font-medium text-slate-600 dark:bg-slate-900/95 dark:text-slate-300"
                      >
                        <span className="block truncate">{f}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {correlationData.fields.map((rowF) => (
                    <tr key={rowF}>
                      <th
                        scope="row"
                        title={rowF}
                        className="sticky left-0 z-10 max-w-[120px] truncate rounded bg-white/95 px-2 py-1.5 text-left font-medium text-slate-700 dark:bg-slate-900/95 dark:text-slate-200"
                      >
                        {rowF}
                      </th>
                      {correlationData.fields.map((colF) => {
                        const cell = corrMap.get(`${rowF}\u0000${colF}`) ?? {
                          rowField: rowF,
                          colField: colF,
                          r: null,
                          pairCount: 0,
                        };
                        const app = getCorrelationAppearance(cell.r, isDark);
                        return (
                          <td key={`${rowF}__${colF}`} className="p-0">
                            <div
                              onMouseEnter={() => setHoveredCorrelationCell(cell)}
                              onMouseLeave={() => setHoveredCorrelationCell(null)}
                              style={{
                                backgroundColor: app.backgroundColor,
                                color: app.textColor,
                              }}
                              title={`${rowF} × ${colF}: r = ${cell.r !== null ? cell.r.toFixed(3) : 'N/A'} (n=${cell.pairCount})`}
                              className="flex h-8 min-w-[56px] items-center justify-center rounded px-1.5 font-mono text-[11px] font-medium tabular-nums"
                            >
                              {cell.r !== null ? cell.r.toFixed(2) : '—'}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      }

      if (!heatmapData || heatmapData.rowItems.length === 0 || heatmapData.colItems.length === 0) {
        return (
          <div className="flex h-full items-center justify-center px-4 text-center text-xs text-slate-500 dark:text-slate-400">
            Select two categorical fields and a value field in settings to render the heatmap.
          </div>
        );
      }

      const cellLookup = new Map<string, HeatmapCellDatum>();
      for (let i = 0; i < heatmapData.cells.length; i++) {
        const cell = heatmapData.cells[i];
        cellLookup.set(`${cell.rowKey}\u0000${cell.colKey}`, cell);
      }

      const primaryRgb = hexToRgb(palette.primary);
      const legendGradient = `linear-gradient(90deg, rgba(${primaryRgb.r}, ${primaryRgb.g}, ${primaryRgb.b}, 0.10) 0%, rgba(${primaryRgb.r}, ${primaryRgb.g}, ${primaryRgb.b}, 0.92) 100%)`;
      const heatmapTotal = computeContributionTotal(
        heatmapData.cells.filter((c) => c.hasData).map((c) => c.value)
      );
      const hoveredHeatmapSharePct =
        hoveredHeatmapCell && activeValueTransform === 'none'
          ? computeValueContributionPercent(hoveredHeatmapCell.cell.value, heatmapTotal)
          : null;

      return (
        <div className="flex h-full flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-1.5 text-[11px] dark:border-slate-800">
            <div className="min-w-0 truncate text-slate-600 dark:text-slate-300" aria-live="polite">
              {hoveredHeatmapCell ? (
                <span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {hoveredHeatmapCell.rowLabel} × {hoveredHeatmapCell.colLabel}
                  </span>
                  {': '}
                  <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-white">
                    {formatMetricValue(
                      hoveredHeatmapCell.cell.value,
                      visual.aggregation,
                      false,
                      activeColumnFormat
                    )}
                  </span>
                  {hoveredHeatmapSharePct !== null && (
                    <span className="ml-1 font-mono text-slate-500 tabular-nums dark:text-slate-400">
                      ({formatContributionPercent(hoveredHeatmapSharePct)})
                    </span>
                  )}
                  <span className="ml-1.5 text-slate-500 tabular-nums dark:text-slate-400">
                    ({hoveredHeatmapCell.cell.count.toLocaleString()}{' '}
                    {hoveredHeatmapCell.cell.count === 1 ? 'row' : 'rows'})
                  </span>
                </span>
              ) : (
                <span>
                  {heatmapData.rowField} × {heatmapData.colField}
                  <span className="ml-1.5 text-slate-400 tabular-nums dark:text-slate-500">
                    ({heatmapData.rowItems.length}×{heatmapData.colItems.length})
                  </span>
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
              <span className="font-mono tabular-nums">
                {formatMetricValue(
                  heatmapData.minValue,
                  visual.aggregation,
                  true,
                  activeColumnFormat
                )}
              </span>
              <span
                className="h-2.5 w-20 rounded-sm border border-slate-200/70 dark:border-slate-700/70"
                style={{ backgroundImage: legendGradient }}
                aria-hidden="true"
              />
              <span className="font-mono tabular-nums">
                {formatMetricValue(
                  heatmapData.maxValue,
                  visual.aggregation,
                  true,
                  activeColumnFormat
                )}
              </span>
            </div>
          </div>

          <div className="scrollbar-thin flex-1 overflow-auto px-2.5 py-2">
            <table
              className="w-full border-separate border-spacing-1 text-[11px]"
              role="grid"
              aria-label={`${visual.title} heatmap matrix`}
            >
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="sticky top-0 left-0 z-20 min-w-[96px] max-w-[140px] rounded bg-white/95 px-2 py-1 text-left font-medium text-slate-500 backdrop-blur-xs dark:bg-slate-900/95 dark:text-slate-400"
                    title={`${heatmapData.rowField} × ${heatmapData.colField}`}
                  >
                    <span className="block truncate">
                      {heatmapData.rowField} \ {heatmapData.colField}
                    </span>
                  </th>
                  {heatmapData.colItems.map((colItem) => (
                    <th
                      key={colItem.key}
                      scope="col"
                      title={colItem.label}
                      className="sticky top-0 z-10 min-w-[64px] max-w-[110px] rounded bg-white/95 px-1.5 py-1 text-center font-medium text-slate-600 backdrop-blur-xs dark:bg-slate-900/95 dark:text-slate-300"
                    >
                      <span className="block truncate">{colItem.label}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {heatmapData.rowItems.map((rowItem) => {
                  const isRowSelected = selectedKeys.has(rowItem.key);
                  return (
                    <tr key={rowItem.key}>
                      <th
                        scope="row"
                        className="sticky left-0 z-10 max-w-[140px] bg-white/95 p-0 text-left font-normal backdrop-blur-xs dark:bg-slate-900/95"
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleItemClick(rowItem.key, e);
                          }}
                          aria-pressed={isRowSelected}
                          title={canHighlightOnClick ? `Filter by ${rowItem.label}` : rowItem.label}
                          className={`w-full truncate rounded px-2 py-1.5 text-left font-medium transition-colors motion-reduce:transition-none ${
                            isRowSelected
                              ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-200'
                              : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                          }`}
                        >
                          {rowItem.label}
                        </button>
                      </th>
                      {heatmapData.colItems.map((colItem) => {
                        const cell = cellLookup.get(`${rowItem.key}\u0000${colItem.key}`);
                        if (!cell || !cell.hasData) {
                          return (
                            <td key={`${rowItem.key}__${colItem.key}`} className="p-0">
                              <div
                                className="flex h-8 min-w-[64px] items-center justify-center rounded bg-slate-50/80 font-mono text-[10px] text-slate-300 dark:bg-slate-800/40 dark:text-slate-600"
                                aria-label={`${rowItem.label}, ${colItem.label}: No data`}
                              >
                                —
                              </div>
                            </td>
                          );
                        }

                        const appearance = getHeatmapCellAppearance(
                          cell.value,
                          heatmapData.minValue,
                          heatmapData.maxValue,
                          palette.primary,
                          isDark
                        );
                        const isDimmed =
                          (hasCrossHighlight && !cell.isHighlighted) ||
                          (hasOwnSelection && !isRowSelected);
                        const compactVal = formatMetricValue(
                          cell.value,
                          visual.aggregation,
                          true,
                          activeColumnFormat
                        );
                        const fullVal = formatMetricValue(
                          cell.value,
                          visual.aggregation,
                          false,
                          activeColumnFormat
                        );

                        return (
                          <td key={`${rowItem.key}__${colItem.key}`} className="p-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleItemClick(cell.rowKey, e);
                              }}
                              onMouseEnter={() =>
                                setHoveredHeatmapCell({
                                  rowLabel: rowItem.label,
                                  colLabel: colItem.label,
                                  cell,
                                })
                              }
                              onMouseLeave={() => setHoveredHeatmapCell(null)}
                              onFocus={() =>
                                setHoveredHeatmapCell({
                                  rowLabel: rowItem.label,
                                  colLabel: colItem.label,
                                  cell,
                                })
                              }
                              onBlur={() => setHoveredHeatmapCell(null)}
                              aria-pressed={isRowSelected}
                              aria-label={`${rowItem.label}, ${colItem.label}: ${fullVal} (${cell.count} rows)`}
                              title={`${rowItem.label} × ${colItem.label}: ${fullVal} (${cell.count} rows)`}
                              style={{
                                backgroundColor: appearance.backgroundColor,
                                color: appearance.textColor,
                              }}
                              className={`flex h-8 w-full min-w-[64px] items-center justify-center rounded px-1.5 font-mono text-[11px] font-medium tabular-nums transition-opacity motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                                isRowSelected ? 'ring-1 ring-slate-900/70 dark:ring-white/80' : ''
                              } ${isDimmed ? 'opacity-30' : 'opacity-100 hover:brightness-95 dark:hover:brightness-110'}`}
                            >
                              {(visual.showHeatmapLabels ?? true) ? compactVal : null}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (visual.type === 'stacked_column') {
      if (stackedData.length === 0 || stackedSeriesKeys.length === 0) {
        return (
          <div className="flex h-full items-center justify-center px-4 text-center text-xs text-slate-500 dark:text-slate-400">
            Select category and stack series fields in settings to display stacked columns.
          </div>
        );
      }

      const stackedMode = visual.stackedDisplayMode ?? 'stacked';
      const isPercentStacked = stackedMode === 'percent';
      const isGroupedMode = stackedMode === 'grouped';
      const flattenedData = normalizeStackedColumnRows(
        stackedData,
        stackedSeriesKeys,
        stackedMode
      );
      const stackedGrandTotal = computeContributionTotal(
        flattenedData.map((r) => Number(r.total ?? 0))
      );

      return (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            key={`${chartMotionKey}-${stackedMode}`}
            data={flattenedData}
            margin={{ top: 10, right: 12, left: 4, bottom: 20 }}
            barGap={isGroupedMode ? 3 : undefined}
          >
            {useGradientFill && (
              <defs>
                {stackedSeriesKeys.map((seriesName, idx) => {
                  const seriesColor = palette.colors[idx % palette.colors.length];
                  return (
                    <linearGradient
                      key={seriesName}
                      id={`stacked_grad_${safeVisualGradId}_${idx}`}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      {columnGradientStops.map((s) => (
                        <stop
                          key={s.offset}
                          offset={s.offset}
                          stopColor={seriesColor}
                          stopOpacity={s.opacity}
                        />
                      ))}
                    </linearGradient>
                  );
                })}
              </defs>
            )}
            {gridlineCfg.visible && (
              <CartesianGrid strokeDasharray={gridlineCfg.strokeDasharray} vertical={false} stroke={gridStroke} />
            )}
            <XAxis
              dataKey="label"
              tick={{ fill: axisTickColor, fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: gridStroke }}
              interval={flattenedData.length > 12 ? 'preserveStartEnd' : 0}
              angle={flattenedData.length > 7 ? -25 : 0}
              textAnchor={flattenedData.length > 7 ? 'end' : 'middle'}
              height={flattenedData.length > 7 ? 46 : 26}
            />
            <YAxis
              tick={{ fill: axisTickColor, fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={isPercentStacked ? 44 : 56}
              domain={isPercentStacked ? [0, 100] : undefined}
              tickFormatter={(v: number) =>
                isPercentStacked
                  ? `${Math.round(v)}%`
                  : formatMetricValue(v, visual.aggregation, true, activeColumnFormat)
              }
            />
            <Tooltip
              cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null;
                const rowMeta = payload[0]?.payload as Record<string, string | number> | undefined;
                const rowSeriesTotal =
                  typeof rowMeta?.total === 'number' && rowMeta.total > 0
                    ? rowMeta.total
                    : computeContributionTotal(
                        payload.map((entry) => {
                          const dataKeyStr = String(entry.dataKey ?? '');
                          return rowMeta
                            ? Number(rowMeta[`raw_${dataKeyStr}`] ?? entry.value ?? 0)
                            : Number(entry.value ?? 0);
                        })
                      );
                const barSharePct =
                  typeof rowMeta?.total === 'number' && activeValueTransform === 'none'
                    ? computeValueContributionPercent(rowMeta.total, stackedGrandTotal)
                    : null;
                return (
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-sm dark:border-slate-700 dark:bg-slate-900">
                    <p className="font-medium text-slate-900 dark:text-slate-100">
                      {String(rowMeta?.label ?? '')}
                    </p>
                    <div className="mt-1 space-y-0.5">
                      {payload.map((entry) => {
                        const dataKeyStr = String(entry.dataKey ?? '');
                        const rawVal = rowMeta ? Number(rowMeta[`raw_${dataKeyStr}`] ?? 0) : 0;
                        const pctVal = Number(entry.value ?? 0);
                        const seriesVal = Number(entry.value ?? 0);
                        const seriesSharePct =
                          !isPercentStacked && activeValueTransform === 'none'
                            ? computeValueContributionPercent(seriesVal, rowSeriesTotal)
                            : null;
                        return (
                          <p
                            key={String(entry.name)}
                            className="flex items-center justify-between gap-3 font-mono text-[11px] text-slate-700 tabular-nums dark:text-slate-300"
                          >
                            <span className="font-sans text-slate-500 dark:text-slate-400">
                              {String(entry.name ?? '')}
                            </span>
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {isPercentStacked ? (
                                <>
                                  {pctVal.toFixed(1)}%{' '}
                                  <span className="font-normal text-slate-500 dark:text-slate-400">
                                    (
                                    {formatMetricValue(
                                      rawVal,
                                      visual.aggregation,
                                      false,
                                      activeColumnFormat
                                    )}
                                    )
                                  </span>
                                </>
                              ) : (
                                <>
                                  {formatMetricValue(
                                    seriesVal,
                                    visual.aggregation,
                                    false,
                                    activeColumnFormat
                                  )}
                                  {seriesSharePct !== null && (
                                    <span className="ml-1.5 font-normal text-slate-500 dark:text-slate-400">
                                      ({formatContributionPercent(seriesSharePct)})
                                    </span>
                                  )}
                                </>
                              )}
                            </span>
                          </p>
                        );
                      })}
                    </div>
                    {typeof rowMeta?.total === 'number' && (
                      <p className="mt-1 border-t border-slate-100 pt-1 font-mono text-[11px] text-slate-600 tabular-nums dark:border-slate-800 dark:text-slate-300">
                        Total:{' '}
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {formatMetricValue(
                            rowMeta.total,
                            visual.aggregation,
                            false,
                            activeColumnFormat
                          )}
                        </span>
                        {barSharePct !== null && (
                          <span className="ml-1.5 font-normal text-slate-500 dark:text-slate-400">
                            ({formatContributionPercent(barSharePct)})
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                );
              }}
            />
            <Legend wrapperStyle={{ fontSize: '11px', color: axisTickColor }} />
            {stackedSeriesKeys.map((seriesName, idx) => {
              const seriesColor = palette.colors[idx % palette.colors.length];
              const seriesFill = useGradientFill
                ? `url(#stacked_grad_${safeVisualGradId}_${idx})`
                : seriesColor;
              const isTopBar = isGroupedMode || idx === stackedSeriesKeys.length - 1;
              return (
                <Bar
                  key={seriesName}
                  name={seriesName}
                  dataKey={`s_${idx}`}
                  stackId={isGroupedMode ? undefined : 'stacked'}
                  fill={seriesFill}
                  radius={isTopBar ? barRadiusVertical : [0, 0, 0, 0]}
                  maxBarSize={isGroupedMode ? 28 : 48}
                  isAnimationActive={false}
                  className={canHighlightOnClick ? 'cursor-pointer' : undefined}
                  onClick={(_entry, index, e) => {
                    e?.stopPropagation?.();
                    const row = stackedData[index];
                    if (row?.key) handleItemClick(row.key, e);
                  }}
                >
                  {stackedData.map((row, rowIdx) => (
                    <Cell
                      key={`${seriesName}_${row.key}`}
                      fill={seriesFill}
                      fillOpacity={row.isHighlighted ? 0.95 : 0.22}
                      className={shouldAnimateChart ? 'animate-chart-bar-y' : undefined}
                      style={getStaggerStyle(rowIdx, shouldAnimateChart, 22, 18)}
                    />
                  ))}
                  {showDataLabels && isPercentStacked && (
                    <LabelList
                      dataKey={`s_${idx}`}
                      position="center"
                      fill="#ffffff"
                      fontSize={9}
                      formatter={(val: unknown) => {
                        const num = Number(val);
                        return Number.isFinite(num) && num >= 12 ? `${Math.round(num)}%` : '';
                      }}
                    />
                  )}
                  {showDataLabels && isGroupedMode && (
                    <LabelList
                      dataKey={`s_${idx}`}
                      position="top"
                      fill={axisTickColor}
                      fontSize={9}
                      formatter={formatDataLabel}
                    />
                  )}
                  {(showDataLabels || Boolean(visual.showStackedTotals)) &&
                    stackedMode === 'stacked' &&
                    idx === stackedSeriesKeys.length - 1 && (
                    <LabelList
                      dataKey="total"
                      position="top"
                      fill={axisTickColor}
                      fontSize={10}
                      formatter={formatDataLabel}
                    />
                  )}
                </Bar>
              );
            })}
            {!isPercentStacked && matchingGoal && goalTargetLabel && (
              <ReferenceLine
                y={matchingGoal.targetValue}
                stroke={goalLineColor}
                strokeDasharray="6 4"
                strokeWidth={1.75}
                ifOverflow="extendDomain"
                label={{
                  value: goalTargetLabel,
                  position: 'insideTopRight',
                  fill: goalLineColor,
                  fontSize: 10,
                  fontWeight: 600,
                }}
              />
            )}
          </BarChart>
        </ResponsiveContainer>
      );
    }

    if (visual.type === 'combo') {
      if (comboData.length === 0) {
        return (
          <div className="flex h-full items-center justify-center px-4 text-center text-xs text-slate-500 dark:text-slate-400">
            No data available for combo chart.
          </div>
        );
      }

      const lineColor =
        palette.colors.find((c) => c !== palette.primary) ?? rechartsTheme.trendStroke;
      const comboBarTotal = computeContributionTotal(comboData.map((d) => d.barValue));
      const comboLineTotal = computeContributionTotal(comboData.map((d) => d.lineValue));

      return (
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart key={chartMotionKey} data={comboData} margin={{ top: 10, right: 16, left: 4, bottom: 20 }}>
            {useGradientFill && (
              <defs>
                <linearGradient
                  id={`combo_bar_grad_${safeVisualGradId}`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  {columnGradientStops.map((s) => (
                    <stop
                      key={s.offset}
                      offset={s.offset}
                      stopColor={palette.primary}
                      stopOpacity={s.opacity}
                    />
                  ))}
                </linearGradient>
              </defs>
            )}
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
            <XAxis
              dataKey="label"
              tick={{ fill: axisTickColor, fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: gridStroke }}
              interval={comboData.length > 12 ? 'preserveStartEnd' : 0}
              angle={comboData.length > 7 ? -25 : 0}
              textAnchor={comboData.length > 7 ? 'end' : 'middle'}
              height={comboData.length > 7 ? 46 : 26}
            />
            <YAxis
              yAxisId="left"
              tick={{ fill: axisTickColor, fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={54}
              tickFormatter={(v: number) =>
                formatMetricValue(v, visual.aggregation, true, activeColumnFormat)
              }
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              tick={{ fill: axisTickColor, fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={54}
              tickFormatter={(v: number) =>
                formatMetricValue(
                  v,
                  visual.secondaryAggregation ?? visual.aggregation,
                  true,
                  activeSecondaryColumnFormat
                )
              }
            />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null;
                const d = payload[0].payload as ComboDatum;
                const hasDiff =
                  hasCrossHighlight &&
                  (Math.abs(d.baselineBarValue - d.barValue) > 1e-6 ||
                    Math.abs(d.baselineLineValue - d.lineValue) > 1e-6);
                const barSharePct =
                  activeValueTransform === 'none'
                    ? computeValueContributionPercent(d.barValue, comboBarTotal)
                    : null;
                const lineSharePct =
                  activeValueTransform === 'none'
                    ? computeValueContributionPercent(d.lineValue, comboLineTotal)
                    : null;
                return (
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-sm dark:border-slate-700 dark:bg-slate-900">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{d.label}</p>
                    <p className="mt-1 font-mono text-slate-700 tabular-nums dark:text-slate-300">
                      {effectiveValueField}:{' '}
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {formatMetricValue(d.barValue, visual.aggregation, false, activeColumnFormat)}
                      </span>
                      {barSharePct !== null && (
                        <span className="ml-1.5 font-normal text-slate-500 dark:text-slate-400">
                          ({formatContributionPercent(barSharePct)})
                        </span>
                      )}
                      {hasDiff && (
                        <span className="ml-1 text-[10px] text-slate-400">
                          (of {formatMetricValue(d.baselineBarValue, visual.aggregation, true, activeColumnFormat)})
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 font-mono text-slate-700 tabular-nums dark:text-slate-300">
                      {resolvedSecondaryValueField}:{' '}
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {formatMetricValue(
                          d.lineValue,
                          visual.secondaryAggregation ?? visual.aggregation,
                          false,
                          activeSecondaryColumnFormat
                        )}
                      </span>
                      {lineSharePct !== null && (
                        <span className="ml-1.5 font-normal text-slate-500 dark:text-slate-400">
                          ({formatContributionPercent(lineSharePct)})
                        </span>
                      )}
                      {hasDiff && (
                        <span className="ml-1 text-[10px] text-slate-400">
                          (of{' '}
                          {formatMetricValue(
                            d.baselineLineValue,
                            visual.secondaryAggregation ?? visual.aggregation,
                            true,
                            activeSecondaryColumnFormat
                          )}
                          )
                        </span>
                      )}
                    </p>
                  </div>
                );
              }}
            />
            <Legend wrapperStyle={{ fontSize: '11px', color: axisTickColor }} />
            <Bar
              yAxisId="left"
              name={effectiveValueField}
              dataKey="barValue"
              radius={barRadiusVertical}
              maxBarSize={44}
              isAnimationActive={false}
              className={canHighlightOnClick ? 'cursor-pointer' : undefined}
              onClick={(_entry, index, e) => {
                e?.stopPropagation?.();
                const item = comboData[index];
                if (item?.key) handleItemClick(item.key, e);
              }}
            >
              {comboData.map((entry, idx) => (
                <Cell
                  key={entry.key}
                  fill={useGradientFill ? `url(#combo_bar_grad_${safeVisualGradId})` : palette.primary}
                  fillOpacity={entry.isHighlighted ? 0.9 : 0.22}
                  className={shouldAnimateChart ? 'animate-chart-bar-y' : undefined}
                  style={getStaggerStyle(idx, shouldAnimateChart)}
                />
              ))}
              {showDataLabels && (
                <LabelList
                  dataKey="barValue"
                  position="top"
                  fill={axisTickColor}
                  fontSize={10}
                  formatter={formatDataLabel}
                />
              )}
            </Bar>
            {hasCrossHighlight && (
              <Line
                yAxisId="right"
                type={resolvedComboCurve}
                dataKey="baselineLineValue"
                stroke={lineColor}
                strokeOpacity={0.22}
                strokeWidth={1.75}
                dot={false}
                activeDot={false}
                legendType="none"
                isAnimationActive={false}
              />
            )}
            <Line
              yAxisId="right"
              type={resolvedComboCurve}
              name={resolvedSecondaryValueField}
              dataKey="lineValue"
              stroke={lineColor}
              strokeWidth={resolvedLineStrokeWidth}
              isAnimationActive={shouldAnimateChart}
              animationDuration={420}
              dot={(dotProps) => {
                const { cx, cy, index = 0, payload } = dotProps as {
                  cx?: number;
                  cy?: number;
                  index?: number;
                  payload?: ComboDatum;
                };
                if (cx === undefined || cy === undefined || !payload) {
                  return <g key={`combo_empty_${payload?.key ?? Math.random()}`} />;
                }
                return (
                  <Dot
                    key={`combo_dot_${payload.key}`}
                    cx={cx}
                    cy={cy}
                    r={payload.isHighlighted ? 4 : 3}
                    fill={lineColor}
                    fillOpacity={payload.isHighlighted ? 1 : 0.25}
                    stroke={isDark ? '#0f172a' : '#ffffff'}
                    strokeWidth={1.5}
                    style={getStaggerStyle(index, shouldAnimateChart, 26, 20)}
                    className={`${canHighlightOnClick ? 'cursor-pointer ' : ''}${
                      shouldAnimateChart ? 'animate-chart-point' : ''
                    }`.trim() || undefined}
                    onClick={(_p, e) => {
                      e?.stopPropagation();
                      handleItemClick(payload.key, e);
                    }}
                  />
                );
              }}
              activeDot={(dotProps) => {
                const { cx, cy, payload } = dotProps as {
                  cx?: number;
                  cy?: number;
                  payload?: ComboDatum;
                };
                if (cx === undefined || cy === undefined || !payload) {
                  return <g key="combo_active_empty" />;
                }
                return (
                  <Dot
                    cx={cx}
                    cy={cy}
                    r={5.5}
                    fill={lineColor}
                    stroke={isDark ? '#0f172a' : '#ffffff'}
                    strokeWidth={2}
                    className={canHighlightOnClick ? 'cursor-pointer' : undefined}
                    onClick={(_p, e) => {
                      e?.stopPropagation();
                      handleItemClick(payload.key, e);
                    }}
                  />
                );
              }}
            />
            {matchingGoal && goalTargetLabel && (
              <ReferenceLine
                yAxisId="left"
                y={matchingGoal.targetValue}
                stroke={goalLineColor}
                strokeDasharray="6 4"
                strokeWidth={1.75}
                ifOverflow="extendDomain"
                label={{
                  value: goalTargetLabel,
                  position: 'insideTopRight',
                  fill: goalLineColor,
                  fontSize: 10,
                  fontWeight: 600,
                }}
              />
            )}
            {customTargetValue !== null && customTargetDisplay && (
              <ReferenceLine
                yAxisId="left"
                y={customTargetValue}
                stroke={customTargetColor}
                strokeDasharray="5 3"
                strokeWidth={1.75}
                ifOverflow="extendDomain"
                label={{
                  value: customTargetDisplay,
                  position: 'insideTopLeft',
                  fill: customTargetColor,
                  fontSize: 10,
                  fontWeight: 600,
                }}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      );
    }

    if (visual.type === 'scatter') {
      if (scatterData.length === 0) {
        return (
          <div className="flex h-full items-center justify-center px-4 text-center text-xs text-slate-500 dark:text-slate-400">
            Select two numeric metrics to render the scatter plot.
          </div>
        );
      }

      const quadrantMeans = visual.showScatterQuadrants
        ? computeScatterQuadrantMeans(scatterData)
        : null;
      const quadrantLineColor = isDark ? '#94a3b8' : '#64748b';
      const scatterDotRadius = resolveScatterDotRadius(visual.scatterDotSize);
      const scatterXTotal = computeContributionTotal(scatterData.map((d) => d.x));
      const scatterYTotal = computeContributionTotal(scatterData.map((d) => d.y));

      return (
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart key={chartMotionKey} margin={{ top: 12, right: 16, left: 8, bottom: 16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
            <XAxis
              type="number"
              dataKey="x"
              name={effectiveValueField}
              tick={{ fill: axisTickColor, fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: gridStroke }}
              tickFormatter={(v: number) =>
                formatMetricValue(v, visual.aggregation, true, activeColumnFormat)
              }
            />
            <YAxis
              type="number"
              dataKey="y"
              name={resolvedSecondaryValueField}
              tick={{ fill: axisTickColor, fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={60}
              tickFormatter={(v: number) =>
                formatMetricValue(
                  v,
                  visual.secondaryAggregation ?? visual.aggregation,
                  true,
                  columnFormats[resolvedSecondaryValueField]
                )
              }
            />
            {quadrantMeans && (
              <>
                <ReferenceLine
                  x={quadrantMeans.meanX}
                  stroke={quadrantLineColor}
                  strokeDasharray="4 4"
                  strokeWidth={1.25}
                  label={{
                    value: `Avg: ${formatMetricValue(quadrantMeans.meanX, visual.aggregation, true, activeColumnFormat)}`,
                    position: 'insideTopRight',
                    fill: quadrantLineColor,
                    fontSize: 10,
                  }}
                />
                <ReferenceLine
                  y={quadrantMeans.meanY}
                  stroke={quadrantLineColor}
                  strokeDasharray="4 4"
                  strokeWidth={1.25}
                  label={{
                    value: `Avg: ${formatMetricValue(
                      quadrantMeans.meanY,
                      visual.secondaryAggregation ?? visual.aggregation,
                      true,
                      columnFormats[resolvedSecondaryValueField]
                    )}`,
                    position: 'insideTopLeft',
                    fill: quadrantLineColor,
                    fontSize: 10,
                  }}
                />
              </>
            )}
            <Tooltip
              cursor={{ strokeDasharray: '3 3' }}
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null;
                const pt = payload[0].payload as ScatterPointDatum;
                const xSharePct = computeValueContributionPercent(pt.x, scatterXTotal);
                const ySharePct = computeValueContributionPercent(pt.y, scatterYTotal);
                return (
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-sm dark:border-slate-700 dark:bg-slate-900">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{pt.label}</p>
                    <p className="mt-1 font-mono text-slate-700 tabular-nums dark:text-slate-300">
                      {effectiveValueField}:{' '}
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {formatMetricValue(pt.x, visual.aggregation, false, activeColumnFormat)}
                      </span>
                      {xSharePct !== null && (
                        <span className="ml-1.5 font-normal text-slate-500 dark:text-slate-400">
                          ({formatContributionPercent(xSharePct)})
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 font-mono text-slate-700 tabular-nums dark:text-slate-300">
                      {resolvedSecondaryValueField}:{' '}
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {formatMetricValue(
                          pt.y,
                          visual.secondaryAggregation ?? visual.aggregation,
                          false,
                          columnFormats[resolvedSecondaryValueField]
                        )}
                      </span>
                      {ySharePct !== null && (
                        <span className="ml-1.5 font-normal text-slate-500 dark:text-slate-400">
                          ({formatContributionPercent(ySharePct)})
                        </span>
                      )}
                    </p>
                    {quadrantMeans && (
                      <p className="mt-1 text-[11px] font-medium text-sky-700 dark:text-sky-400">
                        Quadrant: {classifyScatterQuadrant(pt.x, pt.y, quadrantMeans.meanX, quadrantMeans.meanY)}
                      </p>
                    )}
                    <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      {pt.count.toLocaleString()} {pt.count === 1 ? 'row' : 'rows'}
                    </p>
                  </div>
                );
              }}
            />
            <Scatter
              name={`${effectiveValueField} vs ${resolvedSecondaryValueField}`}
              data={scatterData}
              isAnimationActive={false}
              className={canHighlightOnClick ? 'cursor-pointer' : undefined}
              shape={(dotProps: unknown) => {
                const { cx, cy, fill, fillOpacity } = (dotProps ?? {}) as {
                  cx?: number;
                  cy?: number;
                  fill?: string;
                  fillOpacity?: number;
                };
                if (
                  typeof cx !== 'number' ||
                  typeof cy !== 'number' ||
                  !Number.isFinite(cx) ||
                  !Number.isFinite(cy)
                ) {
                  return <g />;
                }
                return (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={scatterDotRadius}
                    fill={fill}
                    fillOpacity={fillOpacity ?? 0.85}
                  />
                );
              }}
              onClick={(node, index, e) => {
                e?.stopPropagation?.();
                const pt =
                  (node as unknown as { payload?: ScatterPointDatum })?.payload ??
                  (node as unknown as ScatterPointDatum) ??
                  scatterData[index];
                if (pt?.key) handleItemClick(pt.key, e);
              }}
            >
              {scatterData.map((pt, idx) => (
                <Cell
                  key={pt.id}
                  fill={palette.colors[idx % palette.colors.length]}
                  fillOpacity={pt.isHighlighted ? 0.85 : 0.2}
                  className={shouldAnimateChart ? 'animate-chart-point' : undefined}
                  style={getStaggerStyle(idx, shouldAnimateChart, 18, 28)}
                />
              ))}
              {visual.showScatterLabels && (
                <LabelList
                  dataKey="label"
                  position="top"
                  offset={Math.round(scatterDotRadius + 3)}
                  fill={axisTickColor}
                  fontSize={10}
                  formatter={(v: unknown) => truncateScatterPointLabel(v, 14)}
                />
              )}
            </Scatter>
          </ScatterChart>
        </ResponsiveContainer>
      );
    }

    if (visual.type === 'waterfall') {
      if (waterfallData.length === 0) {
        return (
          <div className="flex h-full items-center justify-center px-4 text-center text-xs text-slate-500 dark:text-slate-400">
            Pick a category field to display the waterfall bridge.
          </div>
        );
      }

      const waterfallStepTotal = computeContributionTotal(
        waterfallData.filter((w) => !w.isTotal).map((w) => w.delta)
      );

      return (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart key={chartMotionKey} data={waterfallData} margin={{ top: 10, right: 12, left: 4, bottom: 20 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
            <XAxis
              dataKey="label"
              tick={{ fill: axisTickColor, fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: gridStroke }}
              interval={waterfallData.length > 10 ? 'preserveStartEnd' : 0}
              angle={waterfallData.length > 7 ? -25 : 0}
              textAnchor={waterfallData.length > 7 ? 'end' : 'middle'}
              height={waterfallData.length > 7 ? 46 : 26}
            />
            <YAxis
              tick={{ fill: axisTickColor, fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={56}
              tickFormatter={(v: number) =>
                formatMetricValue(v, visual.aggregation, true, activeColumnFormat)
              }
            />
            <ReferenceLine y={0} stroke={gridStroke} />
            <Tooltip
              cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null;
                const d = payload[0].payload as WaterfallDatum;
                const stepSharePct =
                  !d.isTotal && activeValueTransform === 'none'
                    ? computeValueContributionPercent(d.delta, waterfallStepTotal)
                    : null;
                return (
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-sm dark:border-slate-700 dark:bg-slate-900">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{d.label}</p>
                    <p className="mt-1 font-mono text-slate-700 tabular-nums dark:text-slate-300">
                      {d.isTotal ? 'Cumulative Total' : 'Step Change'}:{' '}
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {formatMetricValue(d.delta, visual.aggregation, false, activeColumnFormat)}
                      </span>
                      {stepSharePct !== null && (
                        <span className="ml-1.5 font-normal text-slate-500 dark:text-slate-400">
                          ({formatContributionPercent(stepSharePct)})
                        </span>
                      )}
                    </p>
                    {!d.isTotal && (
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        Running total:{' '}
                        {formatMetricValue(d.runningTotal, visual.aggregation, false, activeColumnFormat)}
                      </p>
                    )}
                  </div>
                );
              }}
            />
            <Bar
              dataKey="range"
              maxBarSize={46}
              radius={barRadiusAll}
              isAnimationActive={false}
              className={canHighlightOnClick ? 'cursor-pointer' : undefined}
              onClick={(_entry, index, e) => {
                e?.stopPropagation?.();
                const item = waterfallData[index];
                if (item && !item.isTotal) handleItemClick(item.key, e);
              }}
            >
              {waterfallData.map((entry, idx) => {
                const fill = entry.isTotal
                  ? palette.colors[1] ?? '#475569'
                  : entry.delta >= 0
                    ? '#10b981'
                    : '#f43f5e';
                return (
                  <Cell
                    key={entry.key}
                    fill={fill}
                    fillOpacity={entry.isHighlighted ? 0.92 : 0.25}
                    className={shouldAnimateChart ? 'animate-chart-bar-center' : undefined}
                    style={getStaggerStyle(idx, shouldAnimateChart)}
                  />
                );
              })}
              {showDataLabels && (
                <LabelList
                  dataKey="delta"
                  position="top"
                  fill={axisTickColor}
                  fontSize={10}
                  formatter={formatDataLabel}
                />
              )}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      );
    }

    if (chartData.length === 0) {
      return (
        <div className="flex h-full items-center justify-center px-4 text-center text-xs text-slate-500 dark:text-slate-400">
          Pick a category field in visual settings to display data.
        </div>
      );
    }

    if (visual.type === 'treemap') {
      const positiveTreemapData = chartData.filter((d) => d.value > 0).slice(0, 24);
      const treemapTotal = positiveTreemapData.reduce((acc, d) => acc + d.value, 0);
      const showTreemapPercent = Boolean(visual.showTreemapPercent);
      const treemapNodes = positiveTreemapData.map((d) => ({
        name: d.label,
        categoryKey: d.key,
        value: d.value,
        baselineValue: d.baselineValue,
        filteredCount: d.filteredCount,
        baselineCount: d.baselineCount,
        formattedValue: formatMetricValue(d.value, visual.aggregation, true, activeColumnFormat),
        shareLabel: formatTreemapShareLabel(d.value, treemapTotal),
        isHighlighted: d.isHighlighted,
      }));

      if (treemapNodes.length === 0) {
        return (
          <div className="flex h-full items-center justify-center px-4 text-center text-xs text-slate-500 dark:text-slate-400">
            No positive values to display in treemap.
          </div>
        );
      }

      return (
        <ResponsiveContainer width="100%" height="100%">
          <Treemap
            data={treemapNodes}
            dataKey="value"
            nameKey="name"
            isAnimationActive={false}
            content={
              <CustomTreemapTile
                colors={palette.colors}
                showSharePercent={showTreemapPercent}
                interactive={canHighlightOnClick}
                onSelectKey={handleItemClick}
              />
            }
          >
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null;
                const item = payload[0]?.payload as {
                  name?: string;
                  value?: number;
                  baselineValue?: number;
                  shareLabel?: string;
                  filteredCount?: number;
                  baselineCount?: number;
                };
                if (!item?.name) return null;
                const val = Number(item.value ?? 0);
                const baseVal = Number(item.baselineValue ?? val);
                const hasDiff =
                  hasCrossHighlight && Math.abs(baseVal - val) > 1e-6;
                const sharePct =
                  activeValueTransform === 'none'
                    ? computeValueContributionPercent(val, treemapTotal)
                    : null;
                return (
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-sm dark:border-slate-700 dark:bg-slate-900">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{item.name}</p>
                    <p className="mt-1 font-mono text-slate-700 tabular-nums dark:text-slate-300">
                      {hasDiff ? 'Highlighted' : valueLabel}:{' '}
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {formatMetricValue(val, visual.aggregation, false, activeColumnFormat)}
                      </span>
                      {sharePct !== null && (
                        <span className="ml-1.5 font-normal text-slate-500 dark:text-slate-400">
                          ({formatContributionPercent(sharePct)})
                        </span>
                      )}
                    </p>
                    {hasDiff && (
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        Total:{' '}
                        {formatMetricValue(baseVal, visual.aggregation, false, activeColumnFormat)}
                      </p>
                    )}
                  </div>
                );
              }}
            />
          </Treemap>
        </ResponsiveContainer>
      );
    }

    if (visual.type === 'funnel') {
      const funnelNodes = chartData
        .filter((d) => d.value > 0)
        .slice(0, 10)
        .map((d, idx) => ({
          ...d,
          name: d.label,
          fill: palette.colors[idx % palette.colors.length],
        }));

      if (funnelNodes.length === 0) {
        return (
          <div className="flex h-full items-center justify-center px-4 text-center text-xs text-slate-500 dark:text-slate-400">
            No positive values to display in funnel.
          </div>
        );
      }

      const showFunnelConv = Boolean(visual.showFunnelConversion);
      const renderedFunnelNodes = showFunnelConv
        ? computeFunnelConversions(funnelNodes).map((node, idx) => {
            const base = showDataLabels ? formatDataLabel(node.value) : node.label;
            const suffix = idx === 0 ? '100%' : `${node.stepConversionPct.toFixed(0)}%`;
            return {
              ...node,
              funnelDisplayLabel: `${base} (${suffix})`,
            };
          })
        : funnelNodes;

      return (
        <ResponsiveContainer width="100%" height="100%">
          <FunnelChart
            key={chartMotionKey}
            margin={{ top: 8, right: showFunnelConv ? 124 : 80, left: 8, bottom: 8 }}
          >
            <Tooltip
              content={
                <ChartTooltip
                  aggregation={visual.aggregation}
                  valueLabel={valueLabel}
                  columnFormat={activeColumnFormat}
                  totalValue={computeContributionTotal(renderedFunnelNodes.map((d) => d.value))}
                  hideSharePercent={activeValueTransform !== 'none'}
                />
              }
            />
            <Funnel
              dataKey="value"
              data={renderedFunnelNodes}
              isAnimationActive={false}
              className={canHighlightOnClick ? 'cursor-pointer' : undefined}
              onClick={(entry, index, e) => {
                e?.stopPropagation?.();
                const node = entry as unknown as { payload?: { key?: string }; key?: string };
                const key = node?.payload?.key ?? node?.key ?? renderedFunnelNodes[index]?.key;
                if (key) handleItemClick(key, e);
              }}
            >
              <LabelList
                position="right"
                fill={axisTickColor}
                stroke="none"
                dataKey={showFunnelConv ? 'funnelDisplayLabel' : showDataLabels ? 'value' : 'label'}
                fontSize={11}
                formatter={
                  !showFunnelConv && showDataLabels
                    ? (v: unknown) => formatDataLabel(v)
                    : undefined
                }
              />
              {renderedFunnelNodes.map((entry, idx) => (
                <Cell
                  key={entry.key}
                  fill={entry.fill}
                  fillOpacity={entry.isHighlighted ? 0.92 : 0.25}
                  className={shouldAnimateChart ? 'animate-chart-point' : undefined}
                  style={getStaggerStyle(idx, shouldAnimateChart)}
                />
              ))}
            </Funnel>
          </FunnelChart>
        </ResponsiveContainer>
      );
    }

    if (visual.type === 'column') {
      const showStackedRemainder =
        hasCrossHighlight && chartData.some((d) => d.remainderValue > 0);
      const showParetoLine = Boolean(visual.showParetoLine);

      if (showParetoLine) {
        const paretoData = computeParetoSeries(chartData);
        const paretoLineColor = isDark ? '#fbbf24' : '#d97706';
        return (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              key={chartMotionKey}
              data={paretoData}
              margin={{ top: showDataLabels ? 20 : 10, right: 12, left: 4, bottom: 20 }}
            >
              {useGradientFill && (
                <defs>
                  <linearGradient
                    id={`col_grad_${safeVisualGradId}`}
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    {columnGradientStops.map((s) => (
                      <stop
                        key={s.offset}
                        offset={s.offset}
                        stopColor={palette.primary}
                        stopOpacity={s.opacity}
                      />
                    ))}
                  </linearGradient>
                </defs>
              )}
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
              <XAxis
                dataKey="label"
                tick={{ fill: axisTickColor, fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: gridStroke }}
                interval={paretoData.length > 12 ? 'preserveStartEnd' : 0}
                angle={paretoData.length > 7 ? -25 : 0}
                textAnchor={paretoData.length > 7 ? 'end' : 'middle'}
                height={paretoData.length > 7 ? 46 : 26}
              />
              <YAxis
                yAxisId="left"
                tick={{ fill: axisTickColor, fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={56}
                tickFormatter={(v: number) =>
                  formatMetricValue(v, visual.aggregation, true, activeColumnFormat)
                }
              />
              <YAxis
                yAxisId="pareto"
                orientation="right"
                domain={[0, 100]}
                ticks={[0, 20, 40, 60, 80, 100]}
                tick={{ fill: paretoLineColor, fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={42}
                tickFormatter={(v: number) => `${v}%`}
              />
              <Tooltip
                cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
                content={
                  <ChartTooltip
                    aggregation={visual.aggregation}
                    valueLabel={valueLabel}
                    columnFormat={activeColumnFormat}
                    totalValue={computeContributionTotal(paretoData.map((d) => d.value))}
                    hideSharePercent={activeValueTransform !== 'none'}
                  />
                }
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar
                yAxisId="left"
                dataKey="value"
                name={valueLabel}
                stackId={showStackedRemainder ? 'cross' : undefined}
                radius={showStackedRemainder ? [0, 0, 0, 0] : barRadiusVertical}
                maxBarSize={48}
                fill={useGradientFill ? `url(#col_grad_${safeVisualGradId})` : palette.primary}
                isAnimationActive={false}
                className={canHighlightOnClick ? 'cursor-pointer' : undefined}
                onClick={(_entry, index, e) => {
                  e?.stopPropagation?.();
                  const item = paretoData[index];
                  if (item?.key) handleItemClick(item.key, e);
                }}
              >
                {paretoData.map((entry, idx) => (
                  <Cell
                    key={entry.key}
                    fill={useGradientFill ? `url(#col_grad_${safeVisualGradId})` : palette.primary}
                    fillOpacity={entry.isHighlighted ? 1 : 0.22}
                    className={shouldAnimateChart ? 'animate-chart-bar-y' : undefined}
                    style={getStaggerStyle(idx, shouldAnimateChart)}
                  />
                ))}
                {showDataLabels && (
                  <LabelList
                    dataKey="value"
                    position="top"
                    fill={axisTickColor}
                    fontSize={10}
                    formatter={formatDataLabel}
                  />
                )}
              </Bar>
              {showStackedRemainder && (
                <Bar
                  yAxisId="left"
                  dataKey="remainderValue"
                  stackId="cross"
                  legendType="none"
                  radius={barRadiusVertical}
                  maxBarSize={48}
                  isAnimationActive={false}
                  className={canHighlightOnClick ? 'cursor-pointer' : undefined}
                  onClick={(_entry, index, e) => {
                    e?.stopPropagation?.();
                    const item = paretoData[index];
                    if (item?.key) handleItemClick(item.key, e);
                  }}
                >
                  {paretoData.map((entry, idx) => (
                    <Cell
                      key={`rem_${entry.key}`}
                      fill={palette.primary}
                      fillOpacity={0.22}
                      className={shouldAnimateChart ? 'animate-chart-bar-y' : undefined}
                      style={getStaggerStyle(idx, shouldAnimateChart)}
                    />
                  ))}
                </Bar>
              )}
              <ReferenceLine
                yAxisId="pareto"
                y={80}
                stroke={paretoLineColor}
                strokeDasharray="4 4"
                strokeOpacity={0.65}
                label={{
                  value: '80%',
                  position: 'insideTopRight',
                  fill: paretoLineColor,
                  fontSize: 10,
                  fontWeight: 600,
                }}
              />
              {matchingGoal && goalTargetLabel && (
                <ReferenceLine
                  yAxisId="left"
                  y={matchingGoal.targetValue}
                  stroke={goalLineColor}
                  strokeDasharray="6 4"
                  strokeWidth={1.75}
                  ifOverflow="extendDomain"
                  label={{
                    value: goalTargetLabel,
                    position: 'insideTopRight',
                    fill: goalLineColor,
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                />
              )}
              {customTargetValue !== null && customTargetDisplay && (
                <ReferenceLine
                  yAxisId="left"
                  y={customTargetValue}
                  stroke={customTargetColor}
                  strokeDasharray="5 3"
                  strokeWidth={1.75}
                  ifOverflow="extendDomain"
                  label={{
                    value: customTargetDisplay,
                    position: 'insideTopLeft',
                    fill: customTargetColor,
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                />
              )}
              {averageLineValue !== null && averageLineDisplay && (
                <ReferenceLine
                  yAxisId="left"
                  y={averageLineValue}
                  stroke={averageLineColor}
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                  ifOverflow="extendDomain"
                  label={{
                    value: averageLineDisplay,
                    position: 'insideBottomLeft',
                    fill: averageLineColor,
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                />
              )}
              {medianLineValue !== null && medianLineDisplay && (
                <ReferenceLine
                  yAxisId="left"
                  y={medianLineValue}
                  stroke={medianLineColor}
                  strokeDasharray="6 3"
                  strokeWidth={1.5}
                  ifOverflow="extendDomain"
                  label={{
                    value: medianLineDisplay,
                    position: 'insideTopRight',
                    fill: medianLineColor,
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                />
              )}
              <Line
                yAxisId="pareto"
                type="monotone"
                dataKey="paretoPct"
                name="Cumulative %"
                stroke={paretoLineColor}
                strokeWidth={2}
                dot={{ r: 3, fill: paretoLineColor, strokeWidth: 0 }}
                activeDot={{ r: 4, fill: paretoLineColor }}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        );
      }

      return (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            key={chartMotionKey}
            data={chartData}
            margin={{ top: showDataLabels ? 20 : 10, right: 12, left: 4, bottom: 20 }}
          >
            {useGradientFill && (
              <defs>
                <linearGradient
                  id={`col_grad_${safeVisualGradId}`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  {columnGradientStops.map((s) => (
                    <stop
                      key={s.offset}
                      offset={s.offset}
                      stopColor={palette.primary}
                      stopOpacity={s.opacity}
                    />
                  ))}
                </linearGradient>
              </defs>
            )}
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
            <XAxis
              dataKey="label"
              tick={{ fill: axisTickColor, fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: gridStroke }}
              interval={chartData.length > 12 ? 'preserveStartEnd' : 0}
              angle={chartData.length > 7 ? -25 : 0}
              textAnchor={chartData.length > 7 ? 'end' : 'middle'}
              height={chartData.length > 7 ? 46 : 26}
            />
            <YAxis
              tick={{ fill: axisTickColor, fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={56}
              tickFormatter={(v: number) =>
                formatMetricValue(v, visual.aggregation, true, activeColumnFormat)
              }
            />
            <Tooltip
              cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
              content={
                <ChartTooltip
                  aggregation={visual.aggregation}
                  valueLabel={valueLabel}
                  columnFormat={activeColumnFormat}
                  totalValue={computeContributionTotal(chartData.map((d) => d.value))}
                  hideSharePercent={activeValueTransform !== 'none'}
                />
              }
            />
            <Bar
              dataKey="value"
              stackId={showStackedRemainder ? 'cross' : undefined}
              radius={showStackedRemainder ? [0, 0, 0, 0] : barRadiusVertical}
              maxBarSize={48}
              isAnimationActive={false}
              className={canHighlightOnClick ? 'cursor-pointer' : undefined}
              onClick={(_entry, index, e) => {
                e?.stopPropagation?.();
                const item = chartData[index];
                if (item?.key) handleItemClick(item.key, e);
              }}
            >
              {chartData.map((entry, idx) => (
                <Cell
                  key={entry.key}
                  fill={useGradientFill ? `url(#col_grad_${safeVisualGradId})` : palette.primary}
                  fillOpacity={entry.isHighlighted ? 1 : 0.22}
                  className={shouldAnimateChart ? 'animate-chart-bar-y' : undefined}
                  style={getStaggerStyle(idx, shouldAnimateChart)}
                />
              ))}
              {showDataLabels && (
                <LabelList
                  dataKey="value"
                  position="top"
                  fill={axisTickColor}
                  fontSize={10}
                  formatter={formatDataLabel}
                />
              )}
            </Bar>
            {showStackedRemainder && (
              <Bar
                dataKey="remainderValue"
                stackId="cross"
                radius={barRadiusVertical}
                maxBarSize={48}
                isAnimationActive={false}
                className={canHighlightOnClick ? 'cursor-pointer' : undefined}
                onClick={(_entry, index, e) => {
                  e?.stopPropagation?.();
                  const item = chartData[index];
                  if (item?.key) handleItemClick(item.key, e);
                }}
              >
                {chartData.map((entry, idx) => (
                  <Cell
                    key={`rem_${entry.key}`}
                    fill={palette.primary}
                    fillOpacity={0.22}
                    className={shouldAnimateChart ? 'animate-chart-bar-y' : undefined}
                    style={getStaggerStyle(idx, shouldAnimateChart)}
                  />
                ))}
              </Bar>
            )}
            {matchingGoal && goalTargetLabel && (
              <ReferenceLine
                y={matchingGoal.targetValue}
                stroke={goalLineColor}
                strokeDasharray="6 4"
                strokeWidth={1.75}
                ifOverflow="extendDomain"
                label={{
                  value: goalTargetLabel,
                  position: 'insideTopRight',
                  fill: goalLineColor,
                  fontSize: 10,
                  fontWeight: 600,
                }}
              />
            )}
            {customTargetValue !== null && customTargetDisplay && (
              <ReferenceLine
                y={customTargetValue}
                stroke={customTargetColor}
                strokeDasharray="5 3"
                strokeWidth={1.75}
                ifOverflow="extendDomain"
                label={{
                  value: customTargetDisplay,
                  position: 'insideTopLeft',
                  fill: customTargetColor,
                  fontSize: 10,
                  fontWeight: 600,
                }}
              />
            )}
            {averageLineValue !== null && averageLineDisplay && (
              <ReferenceLine
                y={averageLineValue}
                stroke={averageLineColor}
                strokeDasharray="4 4"
                strokeWidth={1.5}
                ifOverflow="extendDomain"
                label={{
                  value: averageLineDisplay,
                  position: 'insideBottomLeft',
                  fill: averageLineColor,
                  fontSize: 10,
                  fontWeight: 600,
                }}
              />
            )}
            {medianLineValue !== null && medianLineDisplay && (
              <ReferenceLine
                y={medianLineValue}
                stroke={medianLineColor}
                strokeDasharray="6 3"
                strokeWidth={1.5}
                ifOverflow="extendDomain"
                label={{
                  value: medianLineDisplay,
                  position: 'insideTopRight',
                  fill: medianLineColor,
                  fontSize: 10,
                  fontWeight: 600,
                }}
              />
            )}
          </BarChart>
        </ResponsiveContainer>
      );
    }

    if (visual.type === 'bar') {
      const slicedBarData = chartData.slice(0, Math.max(15, (visual.topNLimit ?? 0) + 1));
      const showStackedRemainder =
        hasCrossHighlight && slicedBarData.some((d) => d.remainderValue > 0);
      return (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            key={chartMotionKey}
            data={slicedBarData}
            layout="vertical"
            margin={{ top: 6, right: showDataLabels ? 52 : 16, left: 6, bottom: 6 }}
          >
            {useGradientFill && (
              <defs>
                <linearGradient
                  id={`bar_grad_${safeVisualGradId}`}
                  x1="0"
                  y1="0"
                  x2="1"
                  y2="0"
                >
                  {barGradientStops.map((s) => (
                    <stop
                      key={s.offset}
                      offset={s.offset}
                      stopColor={palette.primary}
                      stopOpacity={s.opacity}
                    />
                  ))}
                </linearGradient>
              </defs>
            )}
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={gridStroke} />
            <XAxis
              type="number"
              tick={{ fill: axisTickColor, fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) =>
                formatMetricValue(v, visual.aggregation, true, activeColumnFormat)
              }
            />
            <YAxis
              type="category"
              dataKey="label"
              width={104}
              tick={{ fill: axisTickColor, fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: gridStroke }}
              tickFormatter={(v: string) => (v.length > 14 ? `${v.slice(0, 13)}…` : v)}
            />
            <Tooltip
              cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
              content={
                <ChartTooltip
                  aggregation={visual.aggregation}
                  valueLabel={valueLabel}
                  columnFormat={activeColumnFormat}
                  totalValue={computeContributionTotal(slicedBarData.map((d) => d.value))}
                  hideSharePercent={activeValueTransform !== 'none'}
                />
              }
            />
            <Bar
              dataKey="value"
              stackId={showStackedRemainder ? 'cross' : undefined}
              radius={showStackedRemainder ? [0, 0, 0, 0] : barRadiusHorizontal}
              maxBarSize={26}
              isAnimationActive={false}
              className={canHighlightOnClick ? 'cursor-pointer' : undefined}
              onClick={(_entry, index, e) => {
                e?.stopPropagation?.();
                const item = slicedBarData[index];
                if (item?.key) handleItemClick(item.key, e);
              }}
            >
              {slicedBarData.map((entry, idx) => (
                <Cell
                  key={entry.key}
                  fill={useGradientFill ? `url(#bar_grad_${safeVisualGradId})` : palette.primary}
                  fillOpacity={entry.isHighlighted ? 1 : 0.22}
                  className={shouldAnimateChart ? 'animate-chart-bar-x' : undefined}
                  style={getStaggerStyle(idx, shouldAnimateChart)}
                />
              ))}
              {showDataLabels && (
                <LabelList
                  dataKey="value"
                  position="right"
                  fill={axisTickColor}
                  fontSize={10}
                  formatter={formatDataLabel}
                />
              )}
            </Bar>
            {showStackedRemainder && (
              <Bar
                dataKey="remainderValue"
                stackId="cross"
                radius={barRadiusHorizontal}
                maxBarSize={26}
                isAnimationActive={false}
                className={canHighlightOnClick ? 'cursor-pointer' : undefined}
                onClick={(_entry, index, e) => {
                  e?.stopPropagation?.();
                  const item = slicedBarData[index];
                  if (item?.key) handleItemClick(item.key, e);
                }}
              >
                {slicedBarData.map((entry, idx) => (
                  <Cell
                    key={`rem_${entry.key}`}
                    fill={palette.primary}
                    fillOpacity={0.22}
                    className={shouldAnimateChart ? 'animate-chart-bar-x' : undefined}
                    style={getStaggerStyle(idx, shouldAnimateChart)}
                  />
                ))}
              </Bar>
            )}
            {matchingGoal && goalTargetLabel && (
              <ReferenceLine
                x={matchingGoal.targetValue}
                stroke={goalLineColor}
                strokeDasharray="6 4"
                strokeWidth={1.75}
                ifOverflow="extendDomain"
                label={{
                  value: goalTargetLabel,
                  position: 'insideTopRight',
                  fill: goalLineColor,
                  fontSize: 10,
                  fontWeight: 600,
                }}
              />
            )}
            {customTargetValue !== null && customTargetDisplay && (
              <ReferenceLine
                x={customTargetValue}
                stroke={customTargetColor}
                strokeDasharray="5 3"
                strokeWidth={1.75}
                ifOverflow="extendDomain"
                label={{
                  value: customTargetDisplay,
                  position: 'insideBottomRight',
                  fill: customTargetColor,
                  fontSize: 10,
                  fontWeight: 600,
                }}
              />
            )}
            {averageLineValue !== null && averageLineDisplay && (
              <ReferenceLine
                x={averageLineValue}
                stroke={averageLineColor}
                strokeDasharray="4 4"
                strokeWidth={1.5}
                ifOverflow="extendDomain"
                label={{
                  value: averageLineDisplay,
                  position: 'insideTopRight',
                  fill: averageLineColor,
                  fontSize: 10,
                  fontWeight: 600,
                }}
              />
            )}
            {medianLineValue !== null && medianLineDisplay && (
              <ReferenceLine
                x={medianLineValue}
                stroke={medianLineColor}
                strokeDasharray="6 3"
                strokeWidth={1.5}
                ifOverflow="extendDomain"
                label={{
                  value: medianLineDisplay,
                  position: 'insideBottomLeft',
                  fill: medianLineColor,
                  fontSize: 10,
                  fontWeight: 600,
                }}
              />
            )}
          </BarChart>
        </ResponsiveContainer>
      );
    }

    if (visual.type === 'line') {
      const showTrendLine = Boolean(visual.showTrendLine);
      const trendLineType: TrendLineType = visual.trendLineType ?? 'linear';
      const showTrendLineLabel = visual.showTrendLineLabel ?? true;
      const showTrendLineSlopeInTooltip = Boolean(visual.showTrendLineSlopeInTooltip);
      const highlightTrendlineIntersections = Boolean(visual.highlightTrendlineIntersections);
      const showRegressionFallback = visual.showRegressionStats ?? true;
      const showTrendR2 = visual.showTrendR2 ?? showRegressionFallback;
      const showTrendEquation = visual.showTrendEquation ?? showRegressionFallback;
      const showForecast = Boolean(visual.showForecast);
      const forecastSteps = showForecast ? Math.max(1, Math.min(12, visual.forecastSteps ?? 3)) : 0;
      const showTrendConfidenceBand =
        Boolean(visual.showTrendConfidenceBand) &&
        (showTrendLine || showForecast) &&
        chartData.length > 1;
      const showForecastConfidenceBand = showForecast && (visual.showConfidenceBand ?? true);
      const showConfidenceBand = showTrendConfidenceBand || showForecastConfidenceBand;
      const anomalyMethod: AnomalyMethod = visual.anomalyDetection ?? 'none';
      const autoDetectOutliers = Boolean(visual.autoDetectOutliers);
      const showXAxis = visual.showXAxis ?? true;
      const showYAxis = visual.showYAxis ?? true;
      const yAxisFormat = visual.yAxisFormat ?? 'none';
      const showLegend = Boolean(visual.showLegend);
      const showGridLines = visual.showGridLines ?? true;
      const showDots = visual.showDots ?? true;
      const showTooltip = visual.showTooltip ?? true;

      const anomalies = detectLineAnomalies(
        chartData.map((d) => d.value),
        anomalyMethod,
        visual.anomalyThreshold
      );
      const anomalyCount = anomalies.filter((a) => a.isAnomaly).length;

      const autoOutliers = autoDetectOutliers
        ? detectAnomaliesIQR(
            chartData.map((d) => d.value),
            1.5
          )
        : [];
      const autoOutlierCount = autoOutliers.filter((o) => o.isAnomaly).length;

      let meanValue = 0;
      let autoFormulaLabel = '';
      let trendSeriesName = 'Linear trend';
      let trendRegressionSlope: number | null = null;
      let trendRSquared = 0;
      let trendEquation = '';
      let intersectionCount = 0;

      const movingAvgWindow =
        typeof visual.movingAverageWindow === 'number' && visual.movingAverageWindow >= 2
          ? Math.round(visual.movingAverageWindow)
          : 0;
      const movingAvgValues =
        movingAvgWindow >= 2 && chartData.length >= 2
          ? computeMovingAverage(
              chartData.map((d) => d.value),
              movingAvgWindow
            )
          : [];

      interface LinePointDatum extends TooltipPayloadDatum {
        highlightValue: number | null;
        confidenceRange?: [number, number];
      }

      let lineData: LinePointDatum[] = chartData.map((d, idx) => ({
        ...d,
        highlightValue: !hasCrossHighlight || d.filteredCount > 0 ? d.value : null,
        movingAvgValue: movingAvgValues[idx] ?? null,
        movingAvgWindow: movingAvgWindow >= 2 ? movingAvgWindow : undefined,
        isAnomaly: anomalies[idx]?.isAnomaly ?? false,
        anomalyMethod,
        anomalyScore: anomalies[idx]?.score,
        anomalyDirection: anomalies[idx]?.direction,
        isAutoOutlier: autoOutliers[idx]?.isAnomaly ?? false,
        outlierDirection: autoOutliers[idx]?.direction,
        outlierScore: autoOutliers[idx]?.score,
      }));

      if ((showTrendLine || showForecast) && chartData.length > 0) {
        const regression = computeTrendRegression(
          chartData,
          trendLineType,
          visual.aggregation,
          activeColumnFormat,
          { forecastSteps, excludeOutliersIQR: autoDetectOutliers }
        );
        meanValue = regression.meanValue;
        autoFormulaLabel = regression.formulaLabel;
        trendSeriesName = regression.seriesName;
        trendRegressionSlope = regression.slope;
        trendRSquared = regression.rSquared;
        trendEquation = regression.equation;
        const resolvedTrendFormula = visual.trendLineLabel?.trim() || regression.formulaLabel;
        const intersections =
          highlightTrendlineIntersections && chartData.length > 1
            ? detectTrendlineIntersections(
                chartData.map((d) => d.value),
                regression.values
              )
            : [];
        intersectionCount = intersections.filter((pt) => pt.isIntersection).length;

        lineData = lineData.map((d, idx) => {
          const band = regression.confidenceBands[idx];
          const trendBandProps =
            showTrendConfidenceBand && band
              ? {
                  confidenceLower: Math.min(band.lower, band.upper),
                  confidenceUpper: Math.max(band.lower, band.upper),
                  confidenceRange: [
                    Math.min(band.lower, band.upper),
                    Math.max(band.lower, band.upper),
                  ] as [number, number],
                }
              : showForecastConfidenceBand && idx === lineData.length - 1
                ? {
                    confidenceRange: [regression.values[idx], regression.values[idx]] as [
                      number,
                      number,
                    ],
                  }
                : {};
          return {
            ...d,
            trendValue: regression.values[idx],
            trendSlope: regression.slopes[idx],
            trendLineType,
            trendFormulaLabel: resolvedTrendFormula,
            isTrendIntersection: intersections[idx]?.isIntersection ?? false,
            trendIntersectionKind: intersections[idx]?.kind ?? 'none',
            ...trendBandProps,
            // Anchor forecast seamlessly to the last actual point
            ...(showForecast && idx === lineData.length - 1
              ? {
                  forecastValue: regression.values[idx],
                }
              : {}),
          };
        });

        if (showForecast && regression.forecastPoints.length > 0) {
          for (const fp of regression.forecastPoints) {
            const lower = Math.min(fp.lower, fp.upper);
            const upper = Math.max(fp.lower, fp.upper);
            lineData.push({
              key: `forecast_${fp.index}`,
              label: fp.label,
              sortOrder: `zzz_fc_${fp.index}`,
              value: fp.predicted,
              count: 0,
              baselineValue: fp.predicted,
              baselineCount: 0,
              remainderValue: 0,
              filteredCount: 0,
              isHighlighted: true,
              highlightValue: null,
              isForecastPoint: true,
              forecastValue: fp.predicted,
              confidenceLower: lower,
              confidenceUpper: upper,
              ...(showForecastConfidenceBand
                ? { confidenceRange: [lower, upper] as [number, number] }
                : {}),
            });
          }
        }
      }

      const resolvedTrendLabel = visual.trendLineLabel?.trim() || autoFormulaLabel;
      const resolvedTrendColor =
        visual.trendLineColor?.trim() ||
        (palette.id === 'orange' || palette.id === 'amber'
          ? palette.colors[3] ?? '#2563eb'
          : rechartsTheme.trendStroke);
      const trendlineTooltipMetadata: TrendlineTooltipMetadata | undefined =
        (showTrendLine || showForecast) && chartData.length > 0
          ? {
              enabled: true,
              showSlope: showTrendLineSlopeInTooltip,
              trendType: trendLineType,
              seriesName: trendSeriesName,
              slope: trendRegressionSlope,
              formulaLabel: resolvedTrendLabel,
              color: resolvedTrendColor,
              rSquared: trendRSquared,
            }
          : undefined;

      const showChartRegressionReadout =
        (showTrendLine || showForecast) &&
        chartData.length > 1 &&
        (showTrendR2 || showTrendEquation);

      const showIntersectionStrip =
        highlightTrendlineIntersections && (showTrendLine || showForecast) && chartData.length > 1;
      const intersectionDots = showIntersectionStrip
        ? lineData.filter((pt) => pt.isTrendIntersection && !pt.isForecastPoint)
        : [];
      const intersectionStyle =
        trendLineType === 'polynomial'
          ? {
              dotFill: '#8b5cf6',
              dotStroke: '#6d28d9',
              ringFill: '#8b5cf6',
              ringStroke: '#7c3aed',
              dotRadius: 6,
              refRadius: 10,
              refDash: '3 2',
            }
          : {
              dotFill: '#f59e0b',
              dotStroke: '#b45309',
              ringFill: '#f59e0b',
              ringStroke: '#d97706',
              dotRadius: 5.5,
              refRadius: 9.5,
              refDash: undefined,
            };

      const autoOutlierDots = autoDetectOutliers
        ? lineData.filter((pt) => pt.isAutoOutlier && !pt.isForecastPoint)
        : [];

      return (
        <div className="flex h-full flex-col">
          {(anomalyMethod !== 'none' || showIntersectionStrip || autoDetectOutliers) && (
            <div className="flex flex-wrap items-center justify-end gap-3 border-b border-slate-100 px-3 py-1 text-[11px] dark:border-slate-800">
              {autoDetectOutliers && (
                <span
                  className={`shrink-0 font-medium tabular-nums ${
                    autoOutlierCount > 0
                      ? 'text-orange-600 dark:text-orange-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {autoOutlierCount === 0
                    ? '0 IQR outliers'
                    : `${autoOutlierCount} IQR ${autoOutlierCount === 1 ? 'outlier' : 'outliers'}${
                        showTrendLine || showForecast ? ' (excluded from trend)' : ''
                      }`}
                </span>
              )}
              {showIntersectionStrip && (
                <span
                  className={`shrink-0 font-medium tabular-nums ${
                    trendLineType === 'polynomial'
                      ? 'text-violet-600 dark:text-violet-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {intersectionCount}{' '}
                  {intersectionCount === 1
                    ? 'trendline intersection'
                    : 'trendline intersections'}
                </span>
              )}
              {anomalyMethod !== 'none' && (
                <span
                  className={`shrink-0 font-medium tabular-nums ${
                    anomalyCount > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {anomalyCount === 0
                    ? `0 anomalies (${anomalyMethod === 'zscore' ? 'Z' : 'IQR'})`
                    : `${anomalyCount} ${anomalyCount === 1 ? 'anomaly' : 'anomalies'} (${anomalyMethod === 'zscore' ? 'Z' : 'IQR'})`}
                </span>
              )}
            </div>
          )}
          <div className="relative min-h-0 flex-1">
            {showChartRegressionReadout && (
              <div
                aria-label="Trendline regression statistics"
                className={`pointer-events-none absolute top-1.5 z-10 flex max-w-[calc(100%-5rem)] flex-wrap items-center gap-2 rounded-md border border-slate-200/80 bg-white/90 px-2 py-0.5 text-[11px] shadow-2xs backdrop-blur-xs dark:border-slate-700/80 dark:bg-slate-900/90 ${
                  showYAxis ? 'left-[68px]' : 'left-3'
                }`}
              >
                {showTrendR2 && (
                  <span className="font-mono font-semibold text-slate-800 tabular-nums dark:text-slate-100">
                    R² = {trendRSquared.toFixed(3)}
                  </span>
                )}
                {showTrendEquation && trendEquation && (
                  <span className="truncate font-mono text-[10px] text-slate-600 dark:text-slate-300">
                    {trendEquation}
                  </span>
                )}
              </div>
            )}
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart key={chartMotionKey} data={lineData} margin={{ top: 10, right: 16, left: 4, bottom: 16 }}>
                {showGridLines && (
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                )}
                <XAxis
                  hide={!showXAxis}
                  dataKey="label"
                  tick={{ fill: axisTickColor, fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: gridStroke }}
                  interval={lineData.length > 10 ? 'preserveStartEnd' : 0}
                />
                <YAxis
                  hide={!showYAxis}
                  tick={{ fill: axisTickColor, fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={64}
                  tickFormatter={(v: number) =>
                    formatLineYAxisTick(v, yAxisFormat, visual.aggregation, activeColumnFormat)
                  }
                />
                {showTooltip && (
                  <Tooltip
                    content={
                      <ChartTooltip
                        aggregation={visual.aggregation}
                        valueLabel={valueLabel}
                        columnFormat={activeColumnFormat}
                        trendlineMetadata={trendlineTooltipMetadata}
                        totalValue={computeContributionTotal(chartData.map((d) => d.value))}
                        hideSharePercent={activeValueTransform !== 'none'}
                      />
                    }
                  />
                )}
                {showLegend && (
                  <Legend
                    verticalAlign="bottom"
                    height={24}
                    wrapperStyle={{ fontSize: '11px', color: axisTickColor }}
                  />
                )}
                {showConfidenceBand && (
                  <Area
                    type="monotone"
                    name="95% CI"
                    dataKey="confidenceRange"
                    stroke={resolvedTrendColor}
                    strokeOpacity={0.34}
                    strokeWidth={1}
                    strokeDasharray="3 3"
                    fill={resolvedTrendColor}
                    fillOpacity={0.18}
                    legendType={showLegend ? 'rect' : 'none'}
                    isAnimationActive={false}
                    activeDot={false}
                  />
                )}
                {showTrendLine && chartData.length > 0 && (
                  <ReferenceLine
                    y={meanValue}
                    stroke={axisTickColor}
                    strokeDasharray="3 3"
                    strokeOpacity={0.65}
                    label={
                      showTrendLineLabel
                        ? {
                            value: resolvedTrendLabel,
                            position: 'insideTopRight',
                            fill: axisTickColor,
                            fontSize: 10,
                          }
                        : undefined
                    }
                  />
                )}
                {hasCrossHighlight && (
                  <Line
                    type={resolvedLineCurve}
                    dataKey="baselineValue"
                    stroke={palette.primary}
                    strokeOpacity={0.22}
                    strokeWidth={1.75}
                    dot={false}
                    activeDot={false}
                    legendType="none"
                    isAnimationActive={false}
                  />
                )}
                {intersectionDots.map((pt) => (
                  <ReferenceDot
                    key={`ref_xsect_${pt.key}`}
                    x={pt.label}
                    y={pt.value}
                    r={intersectionStyle.refRadius}
                    fill={intersectionStyle.ringFill}
                    fillOpacity={0.22}
                    stroke={intersectionStyle.ringStroke}
                    strokeWidth={1.75}
                    strokeDasharray={intersectionStyle.refDash}
                    ifOverflow="extendDomain"
                    className="pointer-events-none"
                  />
                ))}
                {autoOutlierDots.map((pt) => (
                  <ReferenceDot
                    key={`ref_outlier_${pt.key}`}
                    x={pt.label}
                    y={pt.value}
                    r={10}
                    fill="rgba(249, 115, 22, 0.16)"
                    stroke="#ea580c"
                    strokeWidth={1.75}
                    strokeDasharray="3 2"
                    ifOverflow="extendDomain"
                    className="pointer-events-none"
                  />
                ))}
                {(visual.showAreaFill || useGradientFill) && (
                  <defs>
                    <linearGradient
                      id={`line_area_grad_${safeVisualGradId}`}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      {areaGradientStops.map((s) => (
                        <stop
                          key={s.offset}
                          offset={s.offset}
                          stopColor={palette.primary}
                          stopOpacity={s.opacity}
                        />
                      ))}
                    </linearGradient>
                  </defs>
                )}
                {(visual.showAreaFill || useGradientFill) && (
                  <Area
                    type={resolvedLineCurve}
                    dataKey="highlightValue"
                    stroke="none"
                    fill={`url(#line_area_grad_${safeVisualGradId})`}
                    fillOpacity={1}
                    connectNulls={false}
                    isAnimationActive={shouldAnimateChart}
                    animationDuration={420}
                    legendType="none"
                    activeDot={false}
                  />
                )}
                <Line
                  type={resolvedLineCurve}
                  name={valueLabel}
                  dataKey="highlightValue"
                  connectNulls={false}
                  stroke={palette.primary}
                  strokeWidth={resolvedLineStrokeWidth}
                  isAnimationActive={shouldAnimateChart}
                  animationDuration={420}
                  dot={(dotProps) => {
                    const { cx, cy, index = 0, payload } = dotProps as {
                      cx?: number;
                      cy?: number;
                      index?: number;
                      payload?: LinePointDatum;
                    };
                    if (
                      cx === undefined ||
                      cy === undefined ||
                      !payload ||
                      payload.isForecastPoint
                    ) {
                      return <g key={`empty_${payload?.key ?? Math.random()}`} />;
                    }
                    const isAnomaly = Boolean(payload.isAnomaly);
                    const isAutoOutlier = Boolean(payload.isAutoOutlier);
                    const isTrendIntersection =
                      showIntersectionStrip && Boolean(payload.isTrendIntersection);
                    const isItemSelected = selectedKeys.has(payload.key);
                    const highlighted = payload.isHighlighted;
                    const dotStaggerStyle = getStaggerStyle(index, shouldAnimateChart, 22, 24);
                    const dotAnimClass = shouldAnimateChart ? 'animate-chart-point' : '';
                    if (
                      !showDots &&
                      !isAnomaly &&
                      !isTrendIntersection &&
                      !isAutoOutlier &&
                      !isItemSelected &&
                      !(hasCrossHighlight && highlighted)
                    ) {
                      return <g key={`nodot_${payload.key}`} />;
                    }
                    if (hasCrossHighlight && !highlighted) {
                      return <g key={`dim_${payload.key}`} />;
                    }
                    if (isAutoOutlier) {
                      const diamondSize = 6.5;
                      const points = `${cx},${cy - diamondSize} ${cx + diamondSize},${cy} ${cx},${cy + diamondSize} ${cx - diamondSize},${cy}`;
                      return (
                        <g
                          key={`iqr_outlier_${payload.key}`}
                          className={dotAnimClass || undefined}
                          style={dotStaggerStyle}
                        >
                          <polygon
                            points={points}
                            fill={isAnomaly ? '#e11d48' : isDark ? '#0f172a' : '#ffffff'}
                            fillOpacity={highlighted ? 1 : 0.45}
                            stroke="#ea580c"
                            strokeWidth={2.25}
                            className={canHighlightOnClick ? 'cursor-pointer' : undefined}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleItemClick(payload.key, e);
                            }}
                          />
                        </g>
                      );
                    }
                    if (isAnomaly) {
                      return (
                        <g
                          key={`anom_${payload.key}`}
                          className={dotAnimClass || undefined}
                          style={dotStaggerStyle}
                        >
                          <Dot
                            cx={cx}
                            cy={cy}
                            r={8}
                            fill="rgba(244, 63, 94, 0.2)"
                            stroke="#e11d48"
                            strokeWidth={1.5}
                          />
                          <Dot
                            cx={cx}
                            cy={cy}
                            r={isTrendIntersection ? intersectionStyle.dotRadius : 4.5}
                            fill="#e11d48"
                            stroke={
                              isTrendIntersection
                                ? intersectionStyle.dotStroke
                                : isDark
                                  ? '#0f172a'
                                  : '#ffffff'
                            }
                            strokeWidth={isTrendIntersection ? 2 : 1.5}
                            className={canHighlightOnClick ? 'cursor-pointer' : undefined}
                            onClick={(_dotProps, e) => {
                              e?.stopPropagation();
                              handleItemClick(payload.key, e);
                            }}
                          />
                        </g>
                      );
                    }
                    if (isTrendIntersection) {
                      return (
                        <Dot
                          key={`xsect_dot_${payload.key}`}
                          cx={cx}
                          cy={cy}
                          r={intersectionStyle.dotRadius}
                          fill={intersectionStyle.dotFill}
                          fillOpacity={highlighted ? 1 : 0.45}
                          stroke={isDark ? '#0f172a' : '#ffffff'}
                          strokeWidth={2}
                          style={dotStaggerStyle}
                          className={`${canHighlightOnClick ? 'cursor-pointer ' : ''}${dotAnimClass}`.trim() || undefined}
                          onClick={(_dotProps, e) => {
                            e?.stopPropagation();
                            handleItemClick(payload.key, e);
                          }}
                        />
                      );
                    }
                    return (
                      <Dot
                        key={payload.key}
                        cx={cx}
                        cy={cy}
                        r={isItemSelected || hasCrossHighlight ? 5.5 : 4}
                        fill={palette.primary}
                        fillOpacity={highlighted ? 1 : 0.28}
                        stroke={isDark ? '#0f172a' : '#ffffff'}
                        strokeWidth={isItemSelected || hasCrossHighlight ? 2 : 1.5}
                        style={dotStaggerStyle}
                        className={`${canHighlightOnClick ? 'cursor-pointer ' : ''}${dotAnimClass}`.trim() || undefined}
                        onClick={(_dotProps, e) => {
                          e?.stopPropagation();
                          handleItemClick(payload.key, e);
                        }}
                      />
                    );
                  }}
                  activeDot={(dotProps) => {
                    const { cx, cy, payload } = dotProps as {
                      cx?: number;
                      cy?: number;
                      payload?: LinePointDatum;
                    };
                    if (
                      cx === undefined ||
                      cy === undefined ||
                      !payload ||
                      payload.isForecastPoint
                    ) {
                      return <g key="active_empty" />;
                    }
                    return (
                      <Dot
                        cx={cx}
                        cy={cy}
                        r={6}
                        fill={palette.primary}
                        stroke={isDark ? '#0f172a' : '#ffffff'}
                        strokeWidth={2}
                        className={canHighlightOnClick ? 'cursor-pointer' : undefined}
                        onClick={(_p, e) => {
                          e?.stopPropagation();
                          handleItemClick(payload.key, e);
                        }}
                      />
                    );
                  }}
                >
                  {showDataLabels && (
                    <LabelList
                      dataKey="highlightValue"
                      position="top"
                      fill={axisTickColor}
                      fontSize={10}
                      formatter={formatDataLabel}
                    />
                  )}
                </Line>
                {movingAvgWindow >= 2 && chartData.length > 1 && (
                  <Line
                    type="monotone"
                    name={`${movingAvgWindow}-pt Moving Avg`}
                    dataKey="movingAvgValue"
                    stroke={isDark ? '#38bdf8' : '#0284c7'}
                    strokeWidth={2}
                    strokeDasharray="5 3"
                    dot={false}
                    activeDot={false}
                    connectNulls
                    isAnimationActive={false}
                    legendType={showLegend ? 'plainline' : 'none'}
                  />
                )}
                {showTrendLine && chartData.length > 1 && (
                  <Line
                    type={trendLineType === 'linear' ? 'linear' : 'monotone'}
                    name={trendSeriesName}
                    dataKey="trendValue"
                    stroke={resolvedTrendColor}
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={false}
                    activeDot={false}
                    legendType={showLegend ? 'plainline' : 'none'}
                  />
                )}
                {showForecast && chartData.length > 1 && (
                  <Line
                    type="monotone"
                    name="Forecast"
                    dataKey="forecastValue"
                    stroke={resolvedTrendColor}
                    strokeWidth={2}
                    strokeDasharray="3 3"
                    dot={{ r: 3.5, fill: resolvedTrendColor }}
                    connectNulls={false}
                  />
                )}
                {matchingGoal && goalTargetLabel && (
                  <ReferenceLine
                    y={matchingGoal.targetValue}
                    stroke={goalLineColor}
                    strokeDasharray="6 4"
                    strokeWidth={1.75}
                    ifOverflow="extendDomain"
                    label={{
                      value: goalTargetLabel,
                      position: 'insideTopRight',
                      fill: goalLineColor,
                      fontSize: 10,
                      fontWeight: 600,
                    }}
                  />
                )}
                {customTargetValue !== null && customTargetDisplay && (
                  <ReferenceLine
                    y={customTargetValue}
                    stroke={customTargetColor}
                    strokeDasharray="5 3"
                    strokeWidth={1.75}
                    ifOverflow="extendDomain"
                    label={{
                      value: customTargetDisplay,
                      position: 'insideTopLeft',
                      fill: customTargetColor,
                      fontSize: 10,
                      fontWeight: 600,
                    }}
                  />
                )}
                {averageLineValue !== null && averageLineDisplay && (
                  <ReferenceLine
                    y={averageLineValue}
                    stroke={averageLineColor}
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                    ifOverflow="extendDomain"
                    label={{
                      value: averageLineDisplay,
                      position: 'insideBottomLeft',
                      fill: averageLineColor,
                      fontSize: 10,
                      fontWeight: 600,
                    }}
                  />
                )}
                {medianLineValue !== null && medianLineDisplay && (
                  <ReferenceLine
                    y={medianLineValue}
                    stroke={medianLineColor}
                    strokeDasharray="6 3"
                    strokeWidth={1.5}
                    ifOverflow="extendDomain"
                    label={{
                      value: medianLineDisplay,
                      position: 'insideTopRight',
                      fill: medianLineColor,
                      fontSize: 10,
                      fontWeight: 600,
                    }}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      );
    }

    if (visual.type === 'pie') {
      const pieData = chartData.slice(0, Math.max(10, (visual.topNLimit ?? 0) + 1));
      const pieDataKey = hasCrossHighlight && hasSameFieldHighlight ? 'baselineValue' : 'value';
      const showPiePercentLabels = Boolean(visual.showPiePercentLabels);
      const showPieLabels = showDataLabels || showPiePercentLabels;
      const showDonutCenter = Boolean(visual.donut) && Boolean(visual.showDonutCenterTotal);
      const donutCenterValue = showDonutCenter
        ? computeDonutCenterTotal(
            pieData.map((d) => ({
              value: pieDataKey === 'baselineValue' ? d.baselineValue : d.value,
            }))
          )
        : 0;
      return (
        <div className="flex h-full flex-col sm:flex-row">
          <div className="relative min-h-0 flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart key={chartMotionKey}>
                <Tooltip
                  content={
                    <ChartTooltip
                      aggregation={visual.aggregation}
                      valueLabel={valueLabel}
                      columnFormat={activeColumnFormat}
                      totalValue={computeContributionTotal(
                        pieData.map((d) =>
                          pieDataKey === 'baselineValue' ? d.baselineValue : d.value
                        )
                      )}
                      hideSharePercent={activeValueTransform !== 'none'}
                    />
                  }
                />
                <Pie
                  data={pieData}
                  dataKey={pieDataKey}
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  innerRadius={visual.donut ? resolveDonutInnerRadius(visual.donutThickness) : 0}
                  outerRadius={showPieLabels ? '72%' : '82%'}
                  paddingAngle={visual.donut ? 2 : 1}
                  isAnimationActive={false}
                  labelLine={showPieLabels}
                  label={
                    showPieLabels
                      ? ({ percent, value }) =>
                          formatPieSliceLabel(
                            formatDataLabel(value),
                            percent,
                            showDataLabels,
                            showPiePercentLabels
                          )
                      : false
                  }
                  className={canHighlightOnClick ? 'cursor-pointer' : undefined}
                  onClick={(_entry, index, e) => {
                    e?.stopPropagation?.();
                    const item = pieData[index];
                    if (item?.key) handleItemClick(item.key, e);
                  }}
                >
                  {pieData.map((entry, idx) => {
                    const sliceColor = palette.colors[idx % palette.colors.length];
                    const isHighlighted = entry.isHighlighted;
                    const showStrongBorder =
                      selectedKeys.has(entry.key) || (hasCrossHighlight && isHighlighted);
                    return (
                      <Cell
                        key={entry.key}
                        fill={sliceColor}
                        fillOpacity={isHighlighted ? 1 : 0.22}
                        stroke={
                          showStrongBorder
                            ? isDark
                              ? '#f8fafc'
                              : '#0f172a'
                            : isDark
                              ? '#0f172a'
                              : '#ffffff'
                        }
                        strokeWidth={showStrongBorder ? 2 : 1}
                        className={shouldAnimateChart ? 'animate-chart-point' : undefined}
                        style={getStaggerStyle(idx, shouldAnimateChart, 30, 12)}
                      />
                    );
                  })}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            {showDonutCenter && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
                <span className="text-[10px] font-medium tracking-wide text-slate-400 uppercase dark:text-slate-500">
                  Total
                </span>
                <span className="font-display text-base font-bold text-slate-900 tabular-nums sm:text-lg dark:text-slate-100">
                  {formatMetricValue(donutCenterValue, visual.aggregation, true, activeColumnFormat)}
                </span>
              </div>
            )}
          </div>
          {(visual.showPieLegend ?? true) && (
            <ul
              className="scrollbar-thin flex max-h-24 shrink-0 flex-wrap gap-x-3 gap-y-1 overflow-y-auto px-3 pb-2 sm:max-h-full sm:w-40 sm:flex-col sm:justify-center sm:py-2"
              role="list"
            >
              {pieData.map((entry, idx) => {
                const sliceColor = palette.colors[idx % palette.colors.length];
                return (
                  <li key={entry.key}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleItemClick(entry.key, e);
                      }}
                      className={`flex w-full items-center gap-2 rounded px-1 py-0.5 text-left text-xs transition-opacity hover:bg-slate-100 dark:hover:bg-slate-800 ${
                        entry.isHighlighted ? 'opacity-100 font-medium' : 'opacity-35'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-sm"
                        style={{ backgroundColor: sliceColor }}
                      />
                      <span className="truncate text-slate-700 dark:text-slate-300">
                        {entry.label}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      );
    }

    if (visual.type === 'table') {
      const useCondFmt = Boolean(visual.tableConditionalFormatting);
      const showTableTotals = visual.showTableTotals ?? true;
      const showTableSearch = visual.showTableSearch ?? true;
      const showTableRank = Boolean(visual.showTableRank);
      const showTableShare = visual.showTableShare ?? true;
      const showTableDataBars = Boolean(visual.showTableDataBars);
      const isCompactTable = visual.tableDensity === 'compact';
      const cellPadClass = isCompactTable ? 'px-2.5 py-1' : 'px-3 py-2';
      const rankPadClass = isCompactTable ? 'w-8 px-2 py-1' : 'w-10 px-2.5 py-2';
      const tableSummary = computeTableSummaryTotal(
        displayedTableData,
        visual.aggregation,
        kpiResult.value,
        activeValueTransform
      );
      const handleTableHeaderSort = (key: 'label' | 'value' | 'share') => {
        setTableSort((prev) => {
          if (prev?.key === key) {
            return { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' };
          }
          return { key, dir: key === 'label' ? 'asc' : 'desc' };
        });
      };
      const renderSortIcon = (key: 'label' | 'value' | 'share') => {
        if (tableSort?.key !== key) {
          return (
            <ArrowUpDown
              className="h-3 w-3 shrink-0 text-slate-400/70 transition-opacity group-hover/th:opacity-100"
              aria-hidden="true"
            />
          );
        }
        return tableSort.dir === 'asc' ? (
          <ArrowUp className="h-3 w-3 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
        ) : (
          <ArrowDown className="h-3 w-3 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
        );
      };
      const getAriaSort = (key: 'label' | 'value' | 'share'): 'ascending' | 'descending' | 'none' => {
        if (tableSort?.key !== key) return 'none';
        return tableSort.dir === 'asc' ? 'ascending' : 'descending';
      };

      return (
        <div className="flex h-full flex-col">
          {showTableSearch && baseTableData.length > 0 && (
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-3 py-1.5 dark:border-slate-800">
              <div className="relative min-w-0 flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  placeholder={`Search ${effectiveCategoryField}...`}
                  aria-label={`Search rows in ${visual.title}`}
                  className="w-full rounded-md border border-slate-200 bg-white py-1 pr-6 pl-6.5 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
                {tableSearch && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setTableSearch('');
                    }}
                    aria-label="Clear table search"
                    className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {tableSearch.trim() ? (
                  <span>
                    {displayedTableData.length} / {baseTableData.length}
                  </span>
                ) : (
                  <span>{baseTableData.length} rows</span>
                )}
                {tableSort && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setTableSort(null);
                    }}
                    title="Reset table sort order"
                    className="rounded px-1 py-0.5 text-[10px] font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/60"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          )}
          <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
            <table className={`w-full border-collapse text-left ${isCompactTable ? 'text-[11px]' : 'text-xs'}`}>
              <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/95">
                <tr>
                  {showTableRank && (
                    <th className={`${rankPadClass} text-right font-medium text-slate-500 dark:text-slate-400`}>
                      #
                    </th>
                  )}
                  <th
                    aria-sort={getAriaSort('label')}
                    className={`${cellPadClass} font-medium text-slate-600 dark:text-slate-300`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTableHeaderSort('label');
                      }}
                      className="group/th inline-flex items-center gap-1 text-left transition-colors hover:text-slate-900 dark:hover:text-white"
                    >
                      <span>{effectiveCategoryField}</span>
                      {renderSortIcon('label')}
                    </button>
                  </th>
                  <th
                    aria-sort={getAriaSort('value')}
                    className={`${cellPadClass} text-right font-medium text-slate-600 dark:text-slate-300`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTableHeaderSort('value');
                      }}
                      className="group/th inline-flex items-center justify-end gap-1 transition-colors hover:text-slate-900 dark:hover:text-white"
                    >
                      {renderSortIcon('value')}
                      <span>{valueLabel}</span>
                    </button>
                  </th>
                  {showTableShare && (
                    <th
                      aria-sort={getAriaSort('share')}
                      className={`${cellPadClass} text-right font-medium text-slate-600 dark:text-slate-300`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleTableHeaderSort('share');
                        }}
                        className="group/th inline-flex items-center justify-end gap-1 transition-colors hover:text-slate-900 dark:hover:text-white"
                      >
                        {renderSortIcon('share')}
                        <span>Share</span>
                      </button>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {displayedTableData.length === 0 ? (
                  <tr>
                    <td
                      colSpan={2 + (showTableRank ? 1 : 0) + (showTableShare ? 1 : 0)}
                      className="px-3 py-6 text-center text-xs text-slate-500 dark:text-slate-400"
                    >
                      <span>No rows match &ldquo;{tableSearch.trim()}&rdquo;</span>
                      {tableSearch.trim() && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTableSearch('');
                          }}
                          className="ml-2 font-medium text-blue-600 hover:underline dark:text-blue-400"
                        >
                          Clear
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  displayedTableData.map((item, rowIndex) => {
                    const isRowSelected = selectedKeys.has(item.key);
                    const dimmed = !item.isHighlighted;
                    const pct =
                      totalTableSum > 0 ? Math.max(0, (item.value / totalTableSum) * 100) : 0;
                    const intensity =
                      useCondFmt && maxAbsTableValue > 0
                        ? Math.min(1, Math.abs(item.value) / maxAbsTableValue)
                        : 0;
                    const heatTint = useCondFmt
                      ? item.value >= 0
                        ? `rgba(16, 185, 129, ${(0.06 + intensity * 0.28).toFixed(3)})`
                        : `rgba(244, 63, 94, ${(0.06 + intensity * 0.28).toFixed(3)})`
                      : undefined;

                    return (
                      <tr
                        key={item.key}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleItemClick(item.key, e);
                        }}
                        className={`${canHighlightOnClick ? 'cursor-pointer' : ''} transition-colors ${
                          isRowSelected
                            ? 'bg-blue-50 font-medium dark:bg-blue-950/60'
                            : hasCrossHighlight && item.isHighlighted
                              ? 'bg-blue-50/50 font-medium hover:bg-blue-50 dark:bg-blue-950/30 dark:hover:bg-blue-950/50'
                              : Boolean(visual.showTableZebra) && rowIndex % 2 === 1
                                ? 'bg-slate-50/85 hover:bg-slate-100/80 dark:bg-slate-800/35 dark:hover:bg-slate-800/60'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        } ${dimmed ? 'opacity-35' : 'opacity-100'}`}
                      >
                        {showTableRank && (
                          <td className={`${rankPadClass} text-right font-mono text-[11px] text-slate-400 tabular-nums dark:text-slate-500`}>
                            #{rowIndex + 1}
                          </td>
                        )}
                        <td className={`max-w-[180px] truncate ${cellPadClass} text-slate-800 dark:text-slate-200`}>
                          {item.label}
                        </td>
                        <td
                          style={heatTint ? { backgroundColor: heatTint } : undefined}
                          className={`relative ${cellPadClass} text-right font-mono tabular-nums text-slate-900 dark:text-slate-100`}
                        >
                          {showTableDataBars && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-y-0.5 right-1 rounded-xs"
                              style={{
                                width: `calc(${computeDataBarWidthPercent(item.value, maxAbsTableValue)}% - 0.5rem)`,
                                backgroundColor: palette.primary,
                                opacity: isDark ? 0.28 : 0.16,
                              }}
                            />
                          )}
                          <span className="relative z-10">
                            {formatMetricValue(
                              item.value,
                              visual.aggregation,
                              false,
                              activeColumnFormat
                            )}
                          </span>
                        </td>
                        {showTableShare && (
                          <td className={`${cellPadClass} text-right font-mono text-slate-500 tabular-nums dark:text-slate-400`}>
                            {useCondFmt ? (
                              <div className="flex items-center justify-end gap-1.5">
                                <span className="h-1.5 w-12 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                                  <span
                                    className="block h-full rounded-full"
                                    style={{
                                      width: `${Math.min(100, pct)}%`,
                                      backgroundColor: palette.primary,
                                    }}
                                  />
                                </span>
                                <span>{pct.toFixed(1)}%</span>
                              </div>
                            ) : (
                              `${pct.toFixed(1)}%`
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
              {showTableTotals && displayedTableData.length > 0 && (
                <tfoot
                  className={`sticky bottom-0 z-10 border-t border-slate-200 bg-slate-50/95 font-semibold backdrop-blur-xs dark:border-slate-700 dark:bg-slate-800/95 ${
                    isCompactTable ? 'text-[11px]' : 'text-xs'
                  }`}
                >
                  <tr>
                    {showTableRank && <td className={rankPadClass} aria-hidden="true" />}
                    <td className={`${cellPadClass} text-slate-700 dark:text-slate-200`}>
                      {tableSummary.label}{' '}
                      <span className="font-normal text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                        ({displayedTableData.length})
                      </span>
                    </td>
                    <td className={`${cellPadClass} text-right font-mono tabular-nums text-slate-900 dark:text-slate-100`}>
                      {formatMetricValue(
                        tableSummary.value,
                        visual.aggregation,
                        false,
                        activeColumnFormat
                      )}
                    </td>
                    {showTableShare && (
                      <td className={`${cellPadClass} text-right font-mono tabular-nums text-slate-500 dark:text-slate-400`}>
                        {tableSummary.showTotalShare ? '100.0%' : '—'}
                      </td>
                    )}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      );
    }

    // Slicer
    const slicerDisplayMode = visual.slicerDisplayMode ?? 'list';
    const selectableSlicerKeys = filteredSlicerItems
      .filter((item) => item.key !== '__other__')
      .map((item) => item.key);
    const slicerSummaryLabel =
      selectedKeys.size === 0
        ? `All ${effectiveCategoryField} (${chartData.length})`
        : selectedKeys.size === 1
          ? (chartData.find((d) => selectedKeys.has(d.key))?.label ?? Array.from(selectedKeys)[0])
          : `${selectedKeys.size} of ${chartData.length} selected`;
    const allFilteredSlicerSelected =
      selectableSlicerKeys.length > 0 &&
      selectableSlicerKeys.every((key) => selectedKeys.has(key));

    return (
      <div className="flex h-full flex-col">
        {chartData.length > 0 && (
          <div className="flex flex-col gap-1.5 border-b border-slate-100 px-3 py-2 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-500 tabular-nums dark:text-slate-400">
                {selectedKeys.size > 0
                  ? `${selectedKeys.size} of ${chartData.length} selected`
                  : `${chartData.length} values`}
              </span>
              <div className="flex items-center gap-1.5">
                {ownFilter && onToggleFilterGlobal && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFilterGlobal(ownFilter.id);
                    }}
                    aria-pressed={Boolean(ownFilter.isGlobal)}
                    title={
                      ownFilter.isGlobal
                        ? 'Applied across all pages — click to limit to current page'
                        : 'Page only — click to apply across all pages'
                    }
                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                      ownFilter.isGlobal
                        ? 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300'
                        : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <Globe className="h-3 w-3 shrink-0" />
                    <span>{ownFilter.isGlobal ? 'All pages' : 'Page'}</span>
                  </button>
                )}
                {selectableSlicerKeys.length > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (allFilteredSlicerSelected) {
                        if (onSetFilterValues) {
                          const remaining = Array.from(selectedKeys).filter(
                            (k) => !selectableSlicerKeys.includes(k)
                          );
                          onSetFilterValues(
                            visual.id,
                            effectiveCategoryField,
                            effectiveDateGranularity,
                            remaining
                          );
                        } else {
                          onClearVisualFilter(visual.id);
                        }
                      } else if (onSetFilterValues) {
                        const merged = Array.from(
                          new Set([...Array.from(selectedKeys), ...selectableSlicerKeys])
                        );
                        onSetFilterValues(
                          visual.id,
                          effectiveCategoryField,
                          effectiveDateGranularity,
                          merged
                        );
                      } else {
                        for (const k of selectableSlicerKeys) {
                          if (!selectedKeys.has(k)) {
                            onToggleFilter(
                              visual.id,
                              effectiveCategoryField,
                              effectiveDateGranularity,
                              k,
                              { multiSelect: true }
                            );
                          }
                        }
                      }
                    }}
                    className="rounded px-1.5 py-0.5 font-medium text-blue-600 transition-colors hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/60"
                  >
                    {allFilteredSlicerSelected ? 'Deselect all' : 'Select all'}
                  </button>
                )}
                {selectedKeys.size > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onClearVisualFilter(visual.id);
                    }}
                    className="rounded px-1.5 py-0.5 font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            {slicerDisplayMode !== 'dropdown' && chartData.length > 6 && (
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={slicerSearch}
                  onChange={(e) => setSlicerSearch(e.target.value)}
                  placeholder={`Filter ${effectiveCategoryField}`}
                  aria-label={`Search ${effectiveCategoryField}`}
                  className="w-full rounded border border-slate-200 bg-slate-50 py-1 pr-2 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            )}
          </div>
        )}
        {slicerDisplayMode === 'dropdown' ? (
          <div ref={slicerDropdownRef} className="relative flex flex-1 flex-col justify-center px-3 py-3">
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSlicerDropdownOpen((prev) => !prev);
                }}
                aria-haspopup="listbox"
                aria-expanded={slicerDropdownOpen}
                className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs font-medium text-slate-800 shadow-2xs transition-colors hover:border-slate-300 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-slate-600"
              >
                <span className="truncate">{slicerSummaryLabel}</span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                    slicerDropdownOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
              {slicerDropdownOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute inset-x-0 top-full z-40 mt-1 flex max-h-60 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900"
                >
                  {chartData.length > 5 && (
                    <div className="border-b border-slate-100 p-2 dark:border-slate-800">
                      <div className="relative">
                        <Search className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          type="search"
                          value={slicerSearch}
                          autoFocus
                          onChange={(e) => setSlicerSearch(e.target.value)}
                          placeholder={`Filter ${effectiveCategoryField}`}
                          aria-label={`Search ${effectiveCategoryField}`}
                          className="w-full rounded border border-slate-200 bg-slate-50 py-1 pr-2 pl-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>
                    </div>
                  )}
                  <ul className="scrollbar-thin flex-1 overflow-y-auto p-1.5" role="listbox" aria-multiselectable="true">
                    {filteredSlicerItems.length === 0 ? (
                      <li className="py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                        No matching items.
                      </li>
                    ) : (
                      filteredSlicerItems.map((item) => {
                        const isItemSelected = selectedKeys.has(item.key);
                        return (
                          <li key={item.key} role="option" aria-selected={isItemSelected}>
                            <button
                              type="button"
                              onClick={() => handleItemClick(item.key)}
                              className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                                isItemSelected
                                  ? 'bg-blue-50 font-medium text-blue-900 dark:bg-blue-950/60 dark:text-blue-100'
                                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <span
                                  className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                                    isItemSelected
                                      ? 'border-blue-600 bg-blue-600 text-white'
                                      : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800'
                                  }`}
                                >
                                  {isItemSelected && <Check className="h-2.5 w-2.5" />}
                                </span>
                                <span className="truncate">{item.label}</span>
                              </span>
                              <span className="shrink-0 font-mono text-[10px] text-slate-400 tabular-nums">
                                {item.filteredCount}
                              </span>
                            </button>
                          </li>
                        );
                      })
                    )}
                  </ul>
                </div>
              )}
            </div>
            {selectedKeys.size > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {Array.from(selectedKeys)
                  .slice(0, 6)
                  .map((k) => {
                    const match = chartData.find((d) => d.key === k);
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleItemClick(k);
                        }}
                        className="inline-flex max-w-[140px] items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-200"
                      >
                        <span className="truncate">{match?.label ?? k}</span>
                        <X className="h-2.5 w-2.5 shrink-0" />
                      </button>
                    );
                  })}
                {selectedKeys.size > 6 && (
                  <span className="px-1.5 py-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    +{selectedKeys.size - 6} more
                  </span>
                )}
              </div>
            )}
          </div>
        ) : slicerDisplayMode === 'chips' ? (
          <div className="scrollbar-thin flex-1 overflow-y-auto px-3 py-2.5">
            {filteredSlicerItems.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                No matching items.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Filter by ${effectiveCategoryField}`}>
                {filteredSlicerItems.map((item) => {
                  const isItemSelected = selectedKeys.has(item.key);
                  const dimmed = !item.isHighlighted;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleItemClick(item.key);
                      }}
                      aria-pressed={isItemSelected}
                      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                        isItemSelected
                          ? 'border-blue-600 bg-blue-600 text-white shadow-2xs dark:border-blue-500 dark:bg-blue-500'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700'
                      } ${dimmed ? 'opacity-40' : 'opacity-100'}`}
                    >
                      <span className="truncate">{item.label}</span>
                      <span
                        className={`font-mono text-[10px] tabular-nums ${
                          isItemSelected ? 'text-blue-100' : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {item.filteredCount}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="scrollbar-thin flex-1 overflow-y-auto px-2 py-1.5">
            {filteredSlicerItems.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                No matching items.
              </p>
            ) : (
              <ul className="space-y-0.5" role="list">
                {filteredSlicerItems.map((item) => {
                  const isItemSelected = selectedKeys.has(item.key);
                  const dimmed = !item.isHighlighted;
                  return (
                    <li key={item.key}>
                      <button
                        type="button"
                        onClick={() => handleItemClick(item.key)}
                        aria-pressed={isItemSelected}
                        className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                          isItemSelected
                            ? 'bg-blue-50 font-medium text-blue-900 dark:bg-blue-950/60 dark:text-blue-100'
                            : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                        } ${dimmed ? 'opacity-40' : 'opacity-100'}`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                              isItemSelected
                                ? 'border-blue-600 bg-blue-600 text-white'
                                : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800'
                            }`}
                          >
                            {isItemSelected && <Check className="h-3 w-3" />}
                          </span>
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                          {item.filteredCount}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    );
  };

  const cardSurface = resolveCardSurfaceStyle(visual.cardSurfaceStyle, isDark);
  const bgOpacityPct =
    typeof visual.backgroundOpacity === 'number' && Number.isFinite(visual.backgroundOpacity)
      ? Math.max(0, Math.min(100, visual.backgroundOpacity))
      : Math.round(cardSurface.defaultBgAlpha * 100);
  const bgAlpha = bgOpacityPct / 100;
  const cardBackgroundColor = isDark
    ? `rgba(15, 23, 42, ${bgAlpha})`
    : `rgba(255, 255, 255, ${bgAlpha})`;

  const chartAriaSummary = buildChartAriaSummary(
    visual,
    activeAggResult,
    valueLabel,
    activeColumnFormat
  );

  const accessibleTable = useMemo(() => {
    if (visual.type === 'table' || visual.type === 'slicer') return null;
    return buildAccessibleTableModel(visual, activeAggResult, valueLabel, activeColumnFormat);
  }, [visual, activeAggResult, valueLabel, activeColumnFormat]);

  const handleCardKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(visual.id);
      return;
    }
    if (isReadOnly || isFocused) return;
    const action = computeKeyboardMoveOrResize(visual, e.key, e.shiftKey);
    if (!action) return;
    e.preventDefault();
    onSelect(visual.id);
    if (action.kind === 'update') {
      onUpdate(visual.id, action.patch);
    } else if (action.kind === 'reorder' && onMoveOrder) {
      onMoveOrder(visual.id, action.direction);
      requestAnimationFrame(() => {
        cardRef.current?.focus();
      });
    }
  };

  return (
    <section
      ref={cardRef}
      data-visual-card-id={visual.id}
      tabIndex={0}
      role="region"
      aria-roledescription="dashboard visual"
      aria-label={`${chartAriaSummary} ${isReadOnly || isFocused ? '' : 'Use arrow keys to move or Shift plus arrow keys to resize.'}`}
      onKeyDown={handleCardKeyDown}
      onClick={() => onSelect(visual.id)}
      onDragOver={(e) => {
        if (isReadOnly || isFocused) return;
        e.preventDefault();
        onDragEnterCard(visual.id);
      }}
      onDrop={(e) => {
        if (isReadOnly || isFocused) return;
        e.preventDefault();
        e.stopPropagation();
        onDropOnCard(visual.id, e.clientX);
      }}
      onAnimationEnd={() => setHasEntered(true)}
      className={`group relative col-span-12 flex min-w-0 flex-col rounded-xl border transition-all focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none ${isFocused ? 'w-full' : colSpanClass} ${
        !hasEntered && !isBeingDragged && !isFocused ? 'animate-visual-enter' : ''
      } ${cardSurface.containerClass} ${
        isDragTarget
          ? 'border-blue-500 ring-2 ring-blue-500/30'
          : isSelected && !isFocused
            ? 'border-blue-500 ring-1 ring-blue-500/40 dark:border-blue-400'
            : kpiAlert?.cardBorderClass
              ? kpiAlert.cardBorderClass
              : ''
      } ${isBeingDragged ? 'opacity-50' : ''} ${isResizing ? 'select-none' : ''}`}
      style={
        {
          height: `${visual.height}px`,
          backgroundColor: cardBackgroundColor,
          ...(kpiAlert?.cardTintStyle
            ? { backgroundImage: `linear-gradient(${kpiAlert.cardTintStyle}, ${kpiAlert.cardTintStyle})` }
            : {}),
          ...(!hasEntered && !isFocused && entranceDelayMs > 0
            ? { animationDelay: `${entranceDelayMs}ms` }
            : {}),
          ...(!isFocused && snappedColStart
            ? { '--col-placement': `${snappedColStart} / span ${visual.colSpan}` }
            : {}),
        } as React.CSSProperties
      }
    >
      {(visual.showCardAccent || kpiAlert?.showTopAccent) && (
        <div
          aria-hidden="true"
          className="h-[3px] w-full shrink-0 rounded-t-xl"
          style={{
            backgroundColor: kpiAlert?.showTopAccent ? kpiAlert.accentColor : palette.primary,
          }}
        />
      )}
      {/* Visual header (drag handle + editable title + actions) */}
      <div
        draggable={!editingTitle && !isReadOnly && !isFocused}
        onDragStart={(e) => {
          if (isReadOnly || isFocused) return;
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', visual.id);
          const cardRect =
            cardRef.current?.getBoundingClientRect() ??
            (e.currentTarget as HTMLElement).getBoundingClientRect();
          onDragStartCard(visual.id, e.clientX - cardRect.left);
        }}
        className={`flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-3 dark:border-slate-800 ${
          visual.subtitle?.trim() ? 'min-h-11 py-1.5' : 'h-11'
        } ${isReadOnly || isFocused ? '' : 'cursor-grab active:cursor-grabbing'}`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          {!isReadOnly && !isFocused && (
            <span data-export-hide="true" className="inline-flex shrink-0 opacity-35 transition-opacity group-hover:opacity-100">
              <GripVertical
                className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-colors group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300"
                aria-hidden="true"
              />
            </span>
          )}
          <div className="min-w-0 flex-1">
            {editingTitle && !isReadOnly ? (
              <input
                type="text"
                value={titleDraft}
                autoFocus
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitTitle();
                  if (e.key === 'Escape') {
                    setTitleDraft(visual.title);
                    setEditingTitle(false);
                  }
                }}
                aria-label="Edit visual title"
                className="w-full rounded border border-blue-500 bg-white px-2 py-0.5 text-sm font-semibold text-slate-900 focus:outline-none dark:bg-slate-800 dark:text-slate-100"
              />
            ) : isReadOnly ? (
              <span className="block truncate px-1 py-0.5 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                {visual.title}
              </span>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(visual.id);
                  setTitleDraft(visual.title);
                  setEditingTitle(true);
                }}
                title="Click to rename visual"
                className="block max-w-full truncate rounded px-1 py-0.5 text-left font-display text-sm font-semibold text-slate-900 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                {visual.title}
              </button>
            )}
            {visual.subtitle?.trim() && (
              <p className="truncate px-1 text-[11px] leading-tight text-slate-500 dark:text-slate-400">
                {visual.subtitle.trim()}
              </p>
            )}
          </div>
        </div>

        <div data-export-hide="true" className="flex shrink-0 items-center gap-1">
          {matchingGoal && goalTargetLabel && (
            <span
              title={`Active Goal target — ${goalTargetLabel}`}
              className="hidden items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 sm:inline-flex dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              <Target className="h-2.5 w-2.5" aria-hidden="true" />
              Goal
            </span>
          )}
          {hasCrossHighlight && !hasOwnSelection && (
            <span
              title="Showing related subset filtered by highlighted selection on this page"
              className="hidden rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 sm:inline dark:bg-blue-950/60 dark:text-blue-300"
            >
              Subset
            </span>
          )}
          {hasOwnSelection && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClearVisualFilter(visual.id);
              }}
              title="Clear highlight selection in this visual"
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/60"
            >
              <X className="h-3 w-3" />
              Clear ({selectedKeys.size})
            </button>
          )}
          {Boolean(visual.note?.trim()) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelect(visual.id);
                if (editingNote) {
                  setEditingNote(false);
                } else {
                  onUpdate(visual.id, { noteCollapsed: !visual.noteCollapsed });
                }
              }}
              aria-label={
                visual.noteCollapsed
                  ? `Show commentary note for ${visual.title}`
                  : `Collapse commentary note for ${visual.title}`
              }
              aria-expanded={!visual.noteCollapsed}
              title={visual.noteCollapsed ? 'Show commentary note' : 'Collapse commentary note'}
              className={`rounded p-1 transition-opacity focus-visible:opacity-100 ${
                !visual.noteCollapsed
                  ? 'bg-amber-50 text-amber-600 opacity-100 hover:bg-amber-100 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-900/60'
                  : 'text-amber-500 opacity-85 hover:bg-amber-50 hover:text-amber-600 dark:text-amber-400 dark:hover:bg-amber-950/50'
              }`}
            >
              <StickyNote className="h-3.5 w-3.5" />
            </button>
          )}
          <div className="relative" ref={cardMenuRef}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelect(visual.id);
                setCardMenuOpen((prev) => !prev);
              }}
              aria-label={`More actions for ${visual.title}`}
              aria-expanded={cardMenuOpen}
              aria-haspopup="menu"
              title="Card actions (Export PNG/CSV, Duplicate)"
              className="rounded p-1 text-slate-400 opacity-60 transition-opacity hover:bg-slate-100 hover:text-slate-700 group-hover:opacity-100 focus-visible:opacity-100 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <MoreVertical className="h-3.5 w-3.5" />
            </button>

            {cardMenuOpen && (
              <div
                role="menu"
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 z-40 mt-1 w-52 rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
              >
                {(!isFocused && onFocus) || onInspectRows || (!isReadOnly && onExplainChart) || !isReadOnly ? (
                  <>
                    {!isFocused && onFocus && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setCardMenuOpen(false);
                          onFocus(visual);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Maximize2 className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                        Focus mode
                      </button>
                    )}
                    {onInspectRows && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setCardMenuOpen(false);
                          onInspectRows(visual);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Table2 className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                        Inspect underlying rows
                      </button>
                    )}
                    {!isReadOnly && onExplainChart && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setCardMenuOpen(false);
                          onExplainChart(visual);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                        Explain with AI Analyst
                      </button>
                    )}
                    {!isReadOnly && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setCardMenuOpen(false);
                          setNoteDraft(visual.note ?? '');
                          setEditingNote(true);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <StickyNote className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" />
                        {visual.note?.trim() ? 'Edit commentary note' : 'Add commentary note'}
                      </button>
                    )}
                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  </>
                ) : null}
                <button
                  type="button"
                  role="menuitem"
                  disabled={isExportingCardPng}
                  onClick={async () => {
                    setCardMenuOpen(false);
                    const el = cardRef.current;
                    if (!el) return;
                    setIsExportingCardPng(true);
                    try {
                      await new Promise<void>((resolve) =>
                        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
                      );
                      await exportVisualPng(el, visual.title, isDark);
                    } finally {
                      setIsExportingCardPng(false);
                    }
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ImageIcon className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                  Export card PNG
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!activeAggResult}
                  onClick={() => {
                    setCardMenuOpen(false);
                    if (!activeAggResult) return;
                    exportVisualAggregatedCsv({
                      visual,
                      aggResult: activeAggResult,
                      valueLabel,
                      secondaryValueLabel: resolvedSecondaryValueField,
                    });
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                  Export card CSV
                </button>
                {!isReadOnly && (onDuplicate || (otherPages.length > 0 && (onCopyToPage || onMoveToPage))) && (
                  <>
                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                    {onDuplicate && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setCardMenuOpen(false);
                          onDuplicate(visual.id);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Copy className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                        Duplicate card
                      </button>
                    )}
                    {otherPages.length > 0 && onCopyToPage && (
                      <div>
                        <button
                          type="button"
                          role="menuitem"
                          aria-expanded={cardMenuPageAction === 'copy'}
                          onClick={() =>
                            setCardMenuPageAction((prev) => (prev === 'copy' ? null : 'copy'))
                          }
                          className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <span className="flex items-center gap-2">
                            <Copy className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                            Copy to page
                          </span>
                          <ChevronRight
                            className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                              cardMenuPageAction === 'copy' ? 'rotate-90' : ''
                            }`}
                          />
                        </button>
                        {cardMenuPageAction === 'copy' && (
                          <div className="bg-slate-50/80 py-1 dark:bg-slate-800/60">
                            {otherPages.map((pg) => (
                              <button
                                key={`copy-${pg.id}`}
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setCardMenuOpen(false);
                                  onCopyToPage(visual.id, pg.id);
                                }}
                                className="flex w-full items-center truncate py-1 pl-8 pr-3 text-left text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white"
                              >
                                <span className="truncate">{pg.name}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                    {otherPages.length > 0 && onMoveToPage && (
                      <div>
                        <button
                          type="button"
                          role="menuitem"
                          aria-expanded={cardMenuPageAction === 'move'}
                          onClick={() =>
                            setCardMenuPageAction((prev) => (prev === 'move' ? null : 'move'))
                          }
                          className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <span className="flex items-center gap-2">
                            <ArrowRight className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                            Move to page
                          </span>
                          <ChevronRight
                            className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                              cardMenuPageAction === 'move' ? 'rotate-90' : ''
                            }`}
                          />
                        </button>
                        {cardMenuPageAction === 'move' && (
                          <div className="bg-slate-50/80 py-1 dark:bg-slate-800/60">
                            {otherPages.map((pg) => (
                              <button
                                key={`move-${pg.id}`}
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setCardMenuOpen(false);
                                  onMoveToPage(visual.id, pg.id);
                                }}
                                className="flex w-full items-center truncate py-1 pl-8 pr-3 text-left text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white"
                              >
                                <span className="truncate">{pg.name}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                    {(
                      [
                        'column',
                        'bar',
                        'line',
                        'pie',
                        'funnel',
                        'treemap',
                        'table',
                      ] as VisualConfig['type'][]
                    ).includes(visual.type) && (
                      <div>
                        <button
                          type="button"
                          role="menuitem"
                          aria-expanded={cardMenuPageAction === 'type'}
                          onClick={() =>
                            setCardMenuPageAction((prev) => (prev === 'type' ? null : 'type'))
                          }
                          className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <span className="flex items-center gap-2">
                            <Table2 className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                            Switch chart type
                          </span>
                          <ChevronRight
                            className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                              cardMenuPageAction === 'type' ? 'rotate-90' : ''
                            }`}
                          />
                        </button>
                        {cardMenuPageAction === 'type' && (
                          <div className="bg-slate-50/80 py-1 dark:bg-slate-800/60">
                            {(
                              [
                                { id: 'column', label: 'Column' },
                                { id: 'bar', label: 'Bar' },
                                { id: 'line', label: 'Line' },
                                { id: 'pie', label: 'Pie / Donut' },
                                { id: 'funnel', label: 'Funnel' },
                                { id: 'treemap', label: 'Treemap' },
                                { id: 'table', label: 'Table' },
                              ] as Array<{ id: VisualConfig['type']; label: string }>
                            ).map((opt) => (
                              <button
                                key={`switch-${opt.id}`}
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setCardMenuOpen(false);
                                  if (opt.id === visual.type) return;
                                  onUpdate(visual.id, {
                                    type: opt.id,
                                    ...(opt.id === 'pie' ? { donut: visual.donut ?? true } : {}),
                                  });
                                }}
                                className={`flex w-full items-center justify-between py-1 pl-8 pr-3 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-700/70 ${
                                  opt.id === visual.type
                                    ? 'font-semibold text-blue-600 dark:text-blue-400'
                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                                }`}
                              >
                                <span>{opt.label}</span>
                                {opt.id === visual.type && <Check className="h-3 w-3" />}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
                {!isReadOnly && !isFocused && (
                  <>
                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setCardMenuOpen(false);
                        onRemove(visual.id);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/60"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove visual
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Collapsible commentary note banner */}
      {editingNote && !isReadOnly ? (
        <div
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          className="shrink-0 border-b border-amber-200/80 bg-amber-50/75 px-3 py-2 dark:border-amber-800/60 dark:bg-amber-950/30"
        >
          <textarea
            rows={2}
            autoFocus
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder="Add analyst or executive commentary..."
            aria-label={`Commentary note for ${visual.title}`}
            className="w-full resize-none rounded border border-amber-300 bg-white px-2 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-amber-700/70 dark:bg-slate-900 dark:text-slate-100"
          />
          <div className="mt-1.5 flex items-center justify-end gap-1.5">
            {visual.note?.trim() && (
              <button
                type="button"
                onClick={() => {
                  onUpdate(visual.id, { note: undefined, noteCollapsed: false });
                  setNoteDraft('');
                  setEditingNote(false);
                }}
                className="mr-auto rounded px-2 py-0.5 text-[11px] font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setNoteDraft(visual.note ?? '');
                setEditingNote(false);
              }}
              className="rounded px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                const trimmed = noteDraft.trim();
                onUpdate(visual.id, {
                  note: trimmed || undefined,
                  noteCollapsed: false,
                });
                setEditingNote(false);
              }}
              className="rounded bg-blue-600 px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-blue-700"
            >
              Save
            </button>
          </div>
        </div>
      ) : visual.note?.trim() ? (
        visual.noteCollapsed ? (
          <div
            onClick={(e) => {
              e.stopPropagation();
              onUpdate(visual.id, { noteCollapsed: false });
            }}
            className="flex shrink-0 cursor-pointer items-center justify-between gap-2 border-b border-amber-200/60 bg-amber-50/45 px-3 py-1 text-[11px] text-amber-900 hover:bg-amber-50/80 dark:border-amber-800/40 dark:bg-amber-950/20 dark:text-amber-200 dark:hover:bg-amber-950/35"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <StickyNote className="h-3 w-3 shrink-0 text-amber-500 dark:text-amber-400" />
              <span className="truncate">{visual.note.trim()}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1 text-[10px] font-medium text-amber-700 dark:text-amber-300">
              Show note
              <ChevronDown className="h-3 w-3" />
            </span>
          </div>
        ) : (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex shrink-0 items-start justify-between gap-2 border-b border-amber-200/70 bg-amber-50/65 px-3 py-1.5 dark:border-amber-800/50 dark:bg-amber-950/25"
          >
            <div className="flex min-w-0 items-start gap-1.5 text-xs leading-snug text-slate-700 dark:text-slate-200">
              <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-400" />
              <p className="min-w-0 break-words whitespace-pre-wrap">{visual.note.trim()}</p>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setNoteDraft(visual.note ?? '');
                    setEditingNote(true);
                  }}
                  aria-label={`Edit commentary note for ${visual.title}`}
                  title="Edit commentary note"
                  className="rounded p-1 text-slate-500 hover:bg-amber-100/80 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-amber-900/50 dark:hover:text-slate-100"
                >
                  <Pencil className="h-3 w-3" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onUpdate(visual.id, { noteCollapsed: true })}
                aria-label={`Collapse commentary note for ${visual.title}`}
                title="Collapse note"
                className="rounded p-1 text-slate-500 hover:bg-amber-100/80 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-amber-900/50 dark:hover:text-slate-100"
              >
                <ChevronUp className="h-3 w-3" />
              </button>
            </div>
          </div>
        )
      ) : null}

      {/* Body */}
      <div
        className={`flex min-h-0 flex-1 flex-col p-1.5 ${
          visual.type === 'slicer' && slicerDropdownOpen ? 'overflow-visible z-30' : 'overflow-hidden'
        }`}
      >
        {canDrill && (
          <nav
            aria-label="Date drill-down path"
            className="mb-1 flex items-center justify-between gap-2 border-b border-slate-100 px-2 pb-1 text-[11px] dark:border-slate-800"
          >
            <div className="flex min-w-0 items-center gap-1 text-slate-600 dark:text-slate-300">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (visual.drillPath) onUpdate(visual.id, { drillPath: undefined });
                }}
                className={`rounded px-1 py-0.5 transition-colors ${
                  !visual.drillPath?.year
                    ? 'font-semibold text-blue-600 dark:text-blue-400'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                All Years
              </button>
              {visual.drillPath?.year && (
                <>
                  <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (visual.drillPath?.quarter) {
                        onUpdate(visual.id, { drillPath: { year: visual.drillPath.year } });
                      }
                    }}
                    className={`rounded px-1 py-0.5 transition-colors ${
                      !visual.drillPath.quarter
                        ? 'font-semibold text-blue-600 dark:text-blue-400'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {visual.drillPath.year}
                  </button>
                </>
              )}
              {visual.drillPath?.quarter && (
                <>
                  <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
                  <span className="font-semibold text-blue-600 dark:text-blue-400">
                    {visual.drillPath.quarter}
                  </span>
                </>
              )}
            </div>
            {visual.drillPath?.year ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdate(visual.id, { drillPath: undefined });
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                Reset
              </button>
            ) : (
              <span className="shrink-0 text-[10px] text-slate-400 dark:text-slate-500">
                Click bar/point to drill
              </span>
            )}
          </nav>
        )}
        <div
          className="min-h-0 flex-1"
          {...(visual.type !== 'table' && visual.type !== 'slicer'
            ? { role: 'img', 'aria-label': chartAriaSummary }
            : {})}
        >
          {renderChartBody()}
        </div>

        {accessibleTable && (
          <div className="sr-only">
            <table>
              <caption>{accessibleTable.caption}</caption>
              <thead>
                <tr>
                  {accessibleTable.headers.map((header, idx) => (
                    <th key={`${header}_${idx}`} scope="col">
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {accessibleTable.rows.map((cells, rIdx) => (
                  <tr key={rIdx}>
                    {cells.map((cell, cIdx) => (
                      <td key={cIdx}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bottom-right resize handle */}
      {!isReadOnly && !isFocused && (
        <button
          type="button"
          data-export-hide="true"
          onPointerDown={handleResizePointerDown}
          aria-label={`Resize ${visual.title}`}
          title="Drag to resize visual"
          className="absolute right-0.5 bottom-0.5 flex h-5 w-5 cursor-nwse-resize items-end justify-end p-1 text-slate-300 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 dark:text-slate-600"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
            <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      )}
    </section>
  );
}
