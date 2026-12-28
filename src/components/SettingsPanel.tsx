import {
  Activity,
  AlertTriangle,
  BarChart2,
  BarChart3,
  CheckCircle2,
  CircleDot,
  Copy,
  Filter,
  Gauge,
  Grid3x3,
  Hash,
  Layers,
  LayoutGrid,
  LineChart as LineChartIcon,
  PanelRightClose,
  PanelRightOpen,
  PieChart as PieChartIcon,
  RotateCcw,
  SlidersHorizontal,
  Table2,
  Terminal,
  TrendingUp,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AggregationType,
  BarCornerStyle,
  CardSurfaceStyle,
  ChartGridlineStyle,
  ColumnNumberFormat,
  ColumnSchema,
  DateGranularity,
  DonutThickness,
  KpiAlertHighlightMode,
  KpiAlignment,
  LineCurveType,
  LineStrokeWeight,
  MeasureDef,
  ScatterDotSize,
  SlicerDisplayMode,
  SortMode,
  StackedDisplayMode,
  TableDensity,
  TrendLineType,
  ValueTransformMode,
  VisualConfig,
  VisualType,
  YAxisNumberFormat,
  isNumericColumnType,
} from '../types/bi';
import { useRechartsTheme } from '../context/RechartsThemeContext';
import { formatMetricValue } from '../utils/aggregator';
import { AnomalyMethod } from '../utils/analyticsMath';
import { buildDefaultVisualLayoutForType } from '../utils/askDataSchema';
import { clampColStart } from '../utils/gridSnapping';
import { COLOR_PALETTES, isGlobalColorSchemeId } from '../utils/palettes';

export interface LoggedTrendSlopeSummary {
  slope: number | null;
  intercept: number | null;
  trendLineType?: TrendLineType;
  rSquared?: number;
  equation?: string;
}

interface SettingsPanelProps {
  selectedVisual: VisualConfig | null;
  columns: ColumnSchema[];
  measures?: MeasureDef[];
  columnFormats?: Record<string, ColumnNumberFormat>;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  onCloseDrawer?: () => void;
  onUpdateColumnFormat?: (columnName: string, format: ColumnNumberFormat | null) => void;
  onUpdateVisual: (visualId: string, patch: Partial<VisualConfig>) => void;
  onApplySurfaceStyleToPage?: (surfaceStyle: CardSurfaceStyle) => void;
  onQuickCreateVisual: (type: VisualType) => void;
  onDuplicateVisual: (visualId: string) => void;
  onLogTrendSlope?: (visual: VisualConfig) => LoggedTrendSlopeSummary | void;
}

const VISUAL_TYPE_OPTIONS: Array<{
  type: VisualType;
  label: string;
  icon: typeof BarChart3;
}> = [
  { type: 'kpi', label: 'KPI card', icon: Hash },
  { type: 'column', label: 'Column', icon: BarChart3 },
  { type: 'stacked_column', label: 'Stacked col', icon: Layers },
  { type: 'bar', label: 'Bar', icon: BarChart2 },
  { type: 'line', label: 'Line', icon: LineChartIcon },
  { type: 'combo', label: 'Combo', icon: TrendingUp },
  { type: 'scatter', label: 'Scatter', icon: CircleDot },
  { type: 'pie', label: 'Pie / Donut', icon: PieChartIcon },
  { type: 'heatmap', label: 'Heatmap', icon: Grid3x3 },
  { type: 'treemap', label: 'Treemap', icon: LayoutGrid },
  { type: 'waterfall', label: 'Waterfall', icon: Activity },
  { type: 'funnel', label: 'Funnel', icon: SlidersHorizontal },
  { type: 'gauge', label: 'Gauge', icon: Gauge },
  { type: 'table', label: 'Table', icon: Table2 },
  { type: 'slicer', label: 'Slicer', icon: Filter },
];

const WIDTH_OPTIONS = [
  { cols: 3, label: 'Quarter (3)' },
  { cols: 4, label: 'Third (4)' },
  { cols: 6, label: 'Half (6)' },
  { cols: 8, label: 'Two-thirds (8)' },
  { cols: 12, label: 'Full (12)' },
];

export function SettingsPanel({
  selectedVisual,
  columns,
  measures = [],
  columnFormats = {},
  isCollapsed = false,
  onToggleCollapse,
  onCloseDrawer,
  onUpdateColumnFormat,
  onUpdateVisual,
  onApplySurfaceStyleToPage,
  onQuickCreateVisual,
  onDuplicateVisual,
  onLogTrendSlope,
}: SettingsPanelProps) {
  const { scheme, palette: globalPalette, trendStroke } = useRechartsTheme();
  const [lastLoggedDebug, setLastLoggedDebug] = useState<{
    visualId: string;
    slope: number | null;
    intercept: number | null;
  } | null>(null);
  const [slopeToastVisualId, setSlopeToastVisualId] = useState<string | null>(null);
  const slopeToastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setSlopeToastVisualId(null);
    if (slopeToastTimerRef.current !== null) {
      window.clearTimeout(slopeToastTimerRef.current);
      slopeToastTimerRef.current = null;
    }
  }, [selectedVisual?.id]);

  useEffect(() => {
    return () => {
      if (slopeToastTimerRef.current !== null) {
        window.clearTimeout(slopeToastTimerRef.current);
      }
    };
  }, []);

  const triggerSlopeLoggedToast = (visualId: string) => {
    if (slopeToastTimerRef.current !== null) {
      window.clearTimeout(slopeToastTimerRef.current);
    }
    setSlopeToastVisualId(visualId);
    slopeToastTimerRef.current = window.setTimeout(() => {
      setSlopeToastVisualId((current) => (current === visualId ? null : current));
      slopeToastTimerRef.current = null;
    }, 2400);
  };
  const defaultFormatColumn = useMemo(
    () =>
      columns.find((c) => isNumericColumnType(c.type))?.name ??
      measures[0]?.name ??
      columns[0]?.name ??
      '',
    [columns, measures]
  );
  const [formatColumnName, setFormatColumnName] = useState<string>(defaultFormatColumn);

  const formattableNames = useMemo(
    () => new Set([...columns.map((c) => c.name), ...measures.map((m) => m.name)]),
    [columns, measures]
  );

  useEffect(() => {
    if (
      selectedVisual &&
      selectedVisual.type !== 'slicer' &&
      formattableNames.has(selectedVisual.valueField)
    ) {
      setFormatColumnName(selectedVisual.valueField);
      return;
    }
    if (!formattableNames.has(formatColumnName)) {
      setFormatColumnName(defaultFormatColumn);
    }
  }, [
    selectedVisual?.id,
    selectedVisual?.type,
    selectedVisual?.valueField,
    formattableNames,
    defaultFormatColumn,
    formatColumnName,
  ]);

  const activeFormatColName = formattableNames.has(formatColumnName)
    ? formatColumnName
    : defaultFormatColumn;
  const activeColFormat = activeFormatColName
    ? (columnFormats[activeFormatColName] ?? {})
    : {};
  const hasCustomFormat = Boolean(
    activeColFormat.decimals !== undefined ||
      (activeColFormat.prefix && activeColFormat.prefix.length > 0) ||
      (activeColFormat.suffix && activeColFormat.suffix.length > 0) ||
      activeColFormat.compact
  );
  const formattedColumnCount = Object.keys(columnFormats).length;

  const updateActiveColumnFormat = (patch: Partial<ColumnNumberFormat>) => {
    if (!activeFormatColName || !onUpdateColumnFormat) return;
    const next: ColumnNumberFormat = {
      ...activeColFormat,
      ...patch,
    };
    const isEmpty =
      next.decimals === undefined &&
      !next.prefix &&
      !next.suffix &&
      !next.compact;
    onUpdateColumnFormat(activeFormatColName, isEmpty ? null : next);
  };

  const renderNumberFormatSection = () => {
    if (columns.length === 0 || !onUpdateColumnFormat) return null;

    const isDefaultPreset = !hasCustomFormat;
    const isCurrencyPreset =
      activeColFormat.prefix === '$' &&
      !activeColFormat.suffix &&
      activeColFormat.decimals === 2;
    const isPercentPreset =
      activeColFormat.suffix === '%' &&
      !activeColFormat.prefix &&
      activeColFormat.decimals === 1;

    return (
      <section
        aria-label="Number Format"
        className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
              Number Format
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Applies globally across all visuals
            </p>
          </div>
          {formattedColumnCount > 0 && (
            <span className="text-[11px] font-medium text-blue-600 tabular-nums dark:text-blue-400">
              {formattedColumnCount} active
            </span>
          )}
        </div>

        <div>
          <label
            htmlFor="global-numfmt-column"
            className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Column
          </label>
          <select
            id="global-numfmt-column"
            value={activeFormatColName}
            onChange={(e) => setFormatColumnName(e.target.value)}
            className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {measures.length > 0 && (
              <optgroup label="Measures">
                {measures.map((m) => {
                  const hasFmt = Boolean(columnFormats[m.name]);
                  return (
                    <option key={m.id} value={m.name}>
                      {m.name} (measure){hasFmt ? ' •' : ''}
                    </option>
                  );
                })}
              </optgroup>
            )}
            <optgroup label="Columns">
              {columns.map((c) => {
                const hasFmt = Boolean(columnFormats[c.name]);
                return (
                  <option key={c.id} value={c.name}>
                    {c.name} ({c.type}){hasFmt ? ' •' : ''}
                  </option>
                );
              })}
            </optgroup>
          </select>
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Format preset
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => onUpdateColumnFormat(activeFormatColName, null)}
              aria-pressed={isDefaultPreset}
              className={`rounded-md border px-2 py-1.5 text-xs font-medium transition-colors ${
                isDefaultPreset
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              Auto
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateColumnFormat(activeFormatColName, {
                  prefix: '$',
                  decimals: 2,
                  compact: activeColFormat.compact,
                })
              }
              aria-pressed={isCurrencyPreset}
              className={`rounded-md border px-2 py-1.5 text-xs font-medium transition-colors ${
                isCurrencyPreset
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              $ Currency
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateColumnFormat(activeFormatColName, {
                  suffix: '%',
                  decimals: 1,
                  compact: activeColFormat.compact,
                })
              }
              aria-pressed={isPercentPreset}
              className={`rounded-md border px-2 py-1.5 text-xs font-medium transition-colors ${
                isPercentPreset
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              % Percent
            </button>
          </div>
        </div>

        <div>
          <label
            htmlFor="global-numfmt-decimals"
            className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Decimal places
          </label>
          <select
            id="global-numfmt-decimals"
            value={
              activeColFormat.decimals === undefined
                ? 'auto'
                : String(activeColFormat.decimals)
            }
            onChange={(e) => {
              const raw = e.target.value;
              updateActiveColumnFormat({
                decimals: raw === 'auto' ? undefined : Number(raw),
              });
            }}
            className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="auto">Auto</option>
            <option value="0">0 (1,234)</option>
            <option value="1">1 (1,234.5)</option>
            <option value="2">2 (1,234.56)</option>
            <option value="3">3 (1,234.567)</option>
            <option value="4">4 (1,234.5678)</option>
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label
              htmlFor="global-numfmt-prefix"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Prefix
            </label>
            <input
              id="global-numfmt-prefix"
              type="text"
              maxLength={12}
              value={activeColFormat.prefix ?? ''}
              onChange={(e) =>
                updateActiveColumnFormat({
                  prefix: e.target.value || undefined,
                })
              }
              placeholder="e.g. $"
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div>
            <label
              htmlFor="global-numfmt-suffix"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Suffix
            </label>
            <input
              id="global-numfmt-suffix"
              type="text"
              maxLength={12}
              value={activeColFormat.suffix ?? ''}
              onChange={(e) =>
                updateActiveColumnFormat({
                  suffix: e.target.value || undefined,
                })
              }
              placeholder="e.g. %"
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </div>

        <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
          <span>Compact (K / M / B)</span>
          <input
            type="checkbox"
            checked={Boolean(activeColFormat.compact)}
            onChange={(e) =>
              updateActiveColumnFormat({
                compact: e.target.checked ? true : undefined,
              })
            }
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
        </label>

        <div className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-800/70">
          <span className="truncate text-slate-600 dark:text-slate-300">
            Preview:{' '}
            <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
              {formatMetricValue(12345.678, 'sum', false, activeColFormat)}
            </span>
          </span>
          {hasCustomFormat && (
            <button
              type="button"
              onClick={() => onUpdateColumnFormat(activeFormatColName, null)}
              className="shrink-0 font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              Reset
            </button>
          )}
        </div>
      </section>
    );
  };

  if (isCollapsed) {
    return (
      <aside
        aria-label="Visual settings (collapsed)"
        className="hidden w-10 shrink-0 flex-col items-center border-l border-slate-200 bg-white py-3 lg:flex dark:border-slate-800 dark:bg-slate-900"
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expand Settings panel"
          aria-label="Expand Settings panel"
          className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <PanelRightOpen className="h-4 w-4" />
        </button>
        <span className="mt-4 text-[11px] font-semibold tracking-wider text-slate-400 uppercase [writing-mode:vertical-rl] dark:text-slate-500">
          Settings
        </span>
      </aside>
    );
  }

  if (columns.length === 0) {
    return (
      <aside
        aria-label="Visual settings"
        className="hidden w-72 shrink-0 flex-col border-l border-slate-200 bg-white p-4 xl:flex dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Visual settings
          </h2>
          {onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Collapse Settings panel"
              aria-label="Collapse Settings panel"
              className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <PanelRightClose className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Load a dataset first to build and customize charts, KPI cards, tables, and slicers.
        </p>
      </aside>
    );
  }

  if (!selectedVisual) {
    return (
      <aside
        aria-label="Visual settings"
        className="scrollbar-thin fixed inset-y-0 right-0 z-40 flex w-80 max-w-full shrink-0 flex-col gap-5 overflow-y-auto border-l border-slate-200 bg-white p-4 shadow-2xl lg:static lg:z-auto lg:w-72 lg:shadow-none dark:border-slate-800 dark:bg-slate-900"
      >
        <div>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Visualizations
            </h2>
            {(onCloseDrawer || onToggleCollapse) && (
              <button
                type="button"
                onClick={onCloseDrawer ?? onToggleCollapse}
                title="Close Visualizations panel"
                aria-label="Close Visualizations panel"
                className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Choose a visual type to add it to the current page, or click a visual on the canvas to edit it.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-2">
            {VISUAL_TYPE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.type}
                  type="button"
                  onClick={() => onQuickCreateVisual(opt.type)}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:border-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {renderNumberFormatSection()}
      </aside>
    );
  }

  const categoryColumn = columns.find((c) => c.name === selectedVisual.categoryField);
  const resolvedSecondaryField =
    selectedVisual.secondaryCategoryField ??
    columns.find(
      (c) =>
        c.name !== selectedVisual.categoryField &&
        !isNumericColumnType(c.type) &&
        c.type !== 'id'
    )?.name ??
    columns.find((c) => c.name !== selectedVisual.categoryField)?.name ??
    columns[0]?.name ??
    '';
  const resolvedSecondaryValueField =
    selectedVisual.secondaryValueField ??
    columns.find(
      (c) => isNumericColumnType(c.type) && c.name !== selectedVisual.valueField
    )?.name ??
    selectedVisual.valueField;
  const secondaryCategoryColumn = columns.find((c) => c.name === resolvedSecondaryField);
  const dateColumns = columns.filter((c) => c.type === 'date');
  const isCorrelationHeatmap =
    selectedVisual.type === 'heatmap' && selectedVisual.heatmapMode === 'correlation';
  const showCategoryField =
    selectedVisual.type !== 'kpi' &&
    selectedVisual.type !== 'gauge' &&
    !isCorrelationHeatmap;
  const showSecondaryCategoryField =
    (selectedVisual.type === 'heatmap' && !isCorrelationHeatmap) ||
    selectedVisual.type === 'stacked_column';
  const showSecondaryValueField =
    selectedVisual.type === 'combo' || selectedVisual.type === 'scatter';
  const showKpiSparklineDateField =
    selectedVisual.type === 'kpi' && dateColumns.length > 1;
  const showDateHierarchy =
    !isCorrelationHeatmap &&
    ((selectedVisual.type === 'kpi' && dateColumns.length > 0) ||
      (showCategoryField &&
        (categoryColumn?.type === 'date' ||
          (showSecondaryCategoryField && secondaryCategoryColumn?.type === 'date'))));
  const supportsDrillDown =
    !isCorrelationHeatmap &&
    categoryColumn?.type === 'date' &&
    (selectedVisual.type === 'column' ||
      selectedVisual.type === 'bar' ||
      selectedVisual.type === 'stacked_column' ||
      selectedVisual.type === 'line' ||
      selectedVisual.type === 'combo' ||
      selectedVisual.type === 'waterfall' ||
      selectedVisual.type === 'table');
  const showValueAndAgg = selectedVisual.type !== 'slicer' && !isCorrelationHeatmap;
  const showSortOrder =
    selectedVisual.type !== 'kpi' &&
    selectedVisual.type !== 'gauge' &&
    selectedVisual.type !== 'scatter' &&
    !isCorrelationHeatmap;
  const showTopNLimit =
    selectedVisual.type === 'bar' ||
    selectedVisual.type === 'column' ||
    selectedVisual.type === 'pie' ||
    selectedVisual.type === 'treemap' ||
    selectedVisual.type === 'funnel' ||
    selectedVisual.type === 'table';
  const showValueTransform =
    selectedVisual.type === 'bar' ||
    selectedVisual.type === 'column' ||
    selectedVisual.type === 'line' ||
    selectedVisual.type === 'combo' ||
    selectedVisual.type === 'pie' ||
    selectedVisual.type === 'treemap' ||
    selectedVisual.type === 'funnel' ||
    selectedVisual.type === 'table';

  const handleResetToDefaults = () => {
    const type = selectedVisual.type;
    const defaultCategoryCol =
      (type === 'line'
        ? columns.find((c) => c.type === 'date')
        : undefined) ??
      columns.find((c) => !isNumericColumnType(c.type) && c.type !== 'id') ??
      columns.find((c) => !isNumericColumnType(c.type)) ??
      columns[0];
    const defaultCategoryField = defaultCategoryCol?.name ?? '';
    const defaultSecondaryField =
      columns.find(
        (c) =>
          c.name !== defaultCategoryField &&
          !isNumericColumnType(c.type) &&
          c.type !== 'id'
      )?.name ??
      columns.find((c) => c.name !== defaultCategoryField)?.name ??
      defaultCategoryField;

    const numericCol = columns.find((c) => isNumericColumnType(c.type));
    const secondNumericCol = columns.find(
      (c) => isNumericColumnType(c.type) && c.name !== numericCol?.name
    );
    const defaultValueField = numericCol?.name ?? columns[0]?.name ?? '';
    const defaultSecondaryValField = secondNumericCol?.name ?? defaultValueField;
    const defaultAggregation: AggregationType =
      type === 'slicer' ? 'count' : numericCol ? 'sum' : 'count';
    const defaultDateGranularity: DateGranularity = 'month';
    const defaultSortMode: SortMode =
      defaultCategoryCol?.type === 'date' || type === 'waterfall' ? 'label-asc' : 'value-desc';
    const defaultColorPalette = 'theme';
    const layout = buildDefaultVisualLayoutForType(type);

    const defaultTitleMap: Record<VisualType, string> = {
      kpi: `${defaultAggregation === 'sum' ? 'Total' : 'Count of'} ${defaultValueField}`,
      column: `${defaultValueField} by ${defaultCategoryField}`,
      stacked_column: `${defaultValueField} by ${defaultCategoryField} & ${defaultSecondaryField}`,
      bar: `${defaultValueField} by ${defaultCategoryField}`,
      line: `${defaultValueField} over ${defaultCategoryField}`,
      combo: `${defaultValueField} & ${defaultSecondaryValField} by ${defaultCategoryField}`,
      scatter: `${defaultValueField} vs ${defaultSecondaryValField}`,
      pie: `${defaultValueField} share by ${defaultCategoryField}`,
      heatmap: `${defaultValueField} (${defaultCategoryField} × ${defaultSecondaryField})`,
      treemap: `${defaultValueField} treemap by ${defaultCategoryField}`,
      waterfall: `${defaultValueField} bridge by ${defaultCategoryField}`,
      funnel: `${defaultValueField} funnel by ${defaultCategoryField}`,
      gauge: `${defaultValueField} goal`,
      table: `${defaultCategoryField} summary`,
      slicer: `Filter by ${defaultCategoryField}`,
    };

    onUpdateVisual(selectedVisual.id, {
      title: defaultTitleMap[type],
      categoryField: defaultCategoryField,
      secondaryCategoryField:
        type === 'heatmap' || type === 'stacked_column' ? defaultSecondaryField : undefined,
      valueField: defaultValueField,
      secondaryValueField:
        type === 'combo' || type === 'scatter' ? defaultSecondaryValField : undefined,
      secondaryAggregation: undefined,
      aggregation: defaultAggregation,
      dateGranularity: defaultDateGranularity,
      colorPalette: defaultColorPalette,
      donut: type === 'pie',
      donutThickness: 'standard',
      showDonutCenterTotal: false,
      showPieLegend: true,
      showTrendLine: false,
      trendLineType: 'linear',
      trendLineColor: undefined,
      showTrendLineLabel: true,
      trendLineLabel: '',
      showTrendLineSlopeInTooltip: false,
      highlightTrendlineIntersections: false,
      showForecast: false,
      forecastSteps: 3,
      showConfidenceBand: true,
      showTrendConfidenceBand: false,
      showRegressionStats: true,
      showTrendR2: true,
      showTrendEquation: true,
      anomalyDetection: 'none',
      anomalyThreshold: undefined,
      autoDetectOutliers: false,
      heatmapMode: type === 'heatmap' ? 'matrix' : undefined,
      showHeatmapLabels: true,
      gaugeTarget: undefined,
      gaugeMin: undefined,
      gaugeMax: undefined,
      enableDrillDown: false,
      drillPath: undefined,
      tableConditionalFormatting: false,
      showTableTotals: true,
      showTableSearch: true,
      showTableRank: false,
      showTableShare: true,
      showTableDataBars: false,
      showTableZebra: false,
      tableDensity: 'comfortable',
      showTreemapPercent: false,
      showAreaFill: false,
      useGradientFill: false,
      lineCurveType: undefined,
      lineStrokeWidth: 'medium',
      barCornerStyle: 'rounded',
      stackedDisplayMode: 'stacked',
      showStackedTotals: false,
      slicerDisplayMode: 'list',
      showXAxis: true,
      showYAxis: true,
      yAxisFormat: 'none',
      showLegend: false,
      showGridLines: true,
      showDots: true,
      showTooltip: true,
      showDataLabels: false,
      showParetoLine: false,
      showPiePercentLabels: false,
      hideZeroValues: false,
      showWaterfallTotal: true,
      showScatterQuadrants: false,
      showScatterLabels: false,
      scatterDotSize: 'medium',
      showFunnelConversion: false,
      subtitle: undefined,
      showKpiPeriodComparison: true,
      showKpiSparkline: true,
      kpiAlignment: 'left',
      kpiThresholds: undefined,
      numberFormatOverride: undefined,
      targetLineValue: undefined,
      targetLineLabel: undefined,
      showAverageLine: false,
      showMedianLine: false,
      movingAverageWindow: undefined,
      seasonalityDetection: false,
      sortMode: defaultSortMode,
      topNLimit: undefined,
      groupOtherBucket: true,
      valueTransform: 'none',
      note: undefined,
      noteCollapsed: false,
      colSpan: layout.colSpan,
      colStart: undefined,
      height: layout.height,
      backgroundOpacity: 100,
      showCardAccent: false,
      highlightOnClick: undefined,
    });
  };

  return (
    <aside
      aria-label="Visual settings"
      className="scrollbar-thin fixed inset-y-0 right-0 z-40 flex w-80 max-w-full shrink-0 flex-col overflow-y-auto border-l border-slate-200 bg-white p-4 shadow-2xl lg:static lg:z-auto lg:w-72 lg:shadow-none dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
          Visual settings
        </h2>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-slate-500 capitalize dark:text-slate-400">
            {selectedVisual.type}
          </span>
          {onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Collapse Settings panel"
              aria-label="Collapse Settings panel"
              className="hidden rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 lg:inline-flex dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <PanelRightClose className="h-3.5 w-3.5" />
            </button>
          )}
          {onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              title="Close Visual settings"
              aria-label="Close Visual settings"
              className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 lg:hidden dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="mt-4 space-y-4">
        {/* Visual Type */}
        <div>
          <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Visual type
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {VISUAL_TYPE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = selectedVisual.type === opt.type;
              return (
                <button
                  key={opt.type}
                  type="button"
                  onClick={() => onUpdateVisual(selectedVisual.id, { type: opt.type })}
                  aria-pressed={active}
                  className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Title */}
        <div>
          <label
            htmlFor="vis-title-input"
            className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Title
          </label>
          <input
            id="vis-title-input"
            type="text"
            value={selectedVisual.title}
            onChange={(e) => onUpdateVisual(selectedVisual.id, { title: e.target.value })}
            className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        {/* Subtitle */}
        <div>
          <label
            htmlFor="vis-subtitle-input"
            className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Subtitle (optional)
          </label>
          <input
            id="vis-subtitle-input"
            type="text"
            value={selectedVisual.subtitle ?? ''}
            onChange={(e) => {
              const val = e.target.value;
              onUpdateVisual(selectedVisual.id, {
                subtitle: val.length > 0 ? val : undefined,
              });
            }}
            placeholder="e.g. USD, excluding refunds"
            className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        {/* Card Commentary Note */}
        <div>
          <label
            htmlFor="vis-note-input"
            className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Commentary note
          </label>
          <textarea
            id="vis-note-input"
            rows={2}
            value={selectedVisual.note ?? ''}
            onChange={(e) => {
              const val = e.target.value;
              onUpdateVisual(selectedVisual.id, {
                note: val.trim() ? val : undefined,
                ...(val.trim() ? {} : { noteCollapsed: false }),
              });
            }}
            placeholder="Optional analyst or executive takeaway..."
            className="w-full resize-y rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        {/* Heatmap mode selector */}
        {selectedVisual.type === 'heatmap' && (
          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Heatmap mode
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateVisual(selectedVisual.id, { heatmapMode: 'matrix' })}
                aria-pressed={!isCorrelationHeatmap}
                className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  !isCorrelationHeatmap
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                Category Matrix
              </button>
              <button
                type="button"
                onClick={() => onUpdateVisual(selectedVisual.id, { heatmapMode: 'correlation' })}
                aria-pressed={isCorrelationHeatmap}
                className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  isCorrelationHeatmap
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                Correlation Matrix
              </button>
            </div>
            {!isCorrelationHeatmap && (
              <div className="mt-2 flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
                <label
                  htmlFor="vis-heatmap-labels"
                  className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Show cell value labels
                </label>
                <button
                  id="vis-heatmap-labels"
                  type="button"
                  role="switch"
                  aria-checked={selectedVisual.showHeatmapLabels ?? true}
                  aria-label="Show cell value labels"
                  onClick={() =>
                    onUpdateVisual(selectedVisual.id, {
                      showHeatmapLabels: !(selectedVisual.showHeatmapLabels ?? true),
                    })
                  }
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    (selectedVisual.showHeatmapLabels ?? true)
                      ? 'bg-blue-600 dark:bg-blue-500'
                      : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                      (selectedVisual.showHeatmapLabels ?? true) ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Category Field */}
        {showCategoryField && (
          <div>
            <label
              htmlFor="vis-cat-select"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {selectedVisual.type === 'slicer'
                ? 'Filter field'
                : selectedVisual.type === 'heatmap'
                  ? 'Row axis (categorical)'
                  : selectedVisual.type === 'scatter'
                    ? 'Point group / label'
                    : 'Category field'}
            </label>
            <select
              id="vis-cat-select"
              value={selectedVisual.categoryField}
              onChange={(e) => {
                const nextField = e.target.value;
                const nextCol = columns.find((c) => c.name === nextField);
                onUpdateVisual(selectedVisual.id, {
                  categoryField: nextField,
                  drillPath: undefined,
                  sortMode: nextCol?.type === 'date' ? 'label-asc' : selectedVisual.sortMode,
                });
              }}
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {columns.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name} ({c.type})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Secondary Category Field (Heatmap Column Axis / Stacked Column Series) */}
        {showSecondaryCategoryField && (
          <div>
            <label
              htmlFor="vis-secondary-cat-select"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {selectedVisual.type === 'stacked_column'
                ? 'Stack series field'
                : 'Column axis (categorical)'}
            </label>
            <select
              id="vis-secondary-cat-select"
              value={resolvedSecondaryField}
              onChange={(e) =>
                onUpdateVisual(selectedVisual.id, {
                  secondaryCategoryField: e.target.value,
                })
              }
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {columns.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name} ({c.type})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Sparkline Date Field (KPI with multiple date columns) */}
        {showKpiSparklineDateField && (
          <div>
            <label
              htmlFor="vis-kpi-date-select"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Sparkline date field
            </label>
            <select
              id="vis-kpi-date-select"
              value={
                categoryColumn?.type === 'date'
                  ? selectedVisual.categoryField
                  : (dateColumns[0]?.name ?? '')
              }
              onChange={(e) =>
                onUpdateVisual(selectedVisual.id, { categoryField: e.target.value })
              }
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {dateColumns.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* KPI Sparkline Visibility Toggle */}
        {selectedVisual.type === 'kpi' && (
          <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
            <label
              htmlFor="vis-kpi-show-sparkline"
              className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Show trend sparkline
            </label>
            <button
              id="vis-kpi-show-sparkline"
              type="button"
              role="switch"
              aria-checked={selectedVisual.showKpiSparkline ?? true}
              aria-label="Show trend sparkline"
              onClick={() =>
                onUpdateVisual(selectedVisual.id, {
                  showKpiSparkline: !(selectedVisual.showKpiSparkline ?? true),
                })
              }
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                (selectedVisual.showKpiSparkline ?? true)
                  ? 'bg-blue-600 dark:bg-blue-500'
                  : 'bg-slate-300 dark:bg-slate-600'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                  (selectedVisual.showKpiSparkline ?? true) ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        )}

        {/* KPI Alignment */}
        {selectedVisual.type === 'kpi' && (
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              KPI alignment
            </span>
            <div
              className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800/60"
              role="radiogroup"
              aria-label="KPI alignment"
            >
              {(
                [
                  { id: 'left', label: 'Left' },
                  { id: 'center', label: 'Centered' },
                ] as Array<{ id: KpiAlignment; label: string }>
              ).map((opt) => {
                const active = (selectedVisual.kpiAlignment ?? 'left') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() =>
                      onUpdateVisual(selectedVisual.id, { kpiAlignment: opt.id })
                    }
                    className={`rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-900 dark:text-blue-300'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Date Hierarchy */}
        {showDateHierarchy && (
          <div>
            <label
              htmlFor="vis-date-granularity"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {selectedVisual.type === 'kpi' ? 'Sparkline date hierarchy' : 'Date hierarchy'}
            </label>
            <select
              id="vis-date-granularity"
              value={selectedVisual.dateGranularity}
              onChange={(e) =>
                onUpdateVisual(selectedVisual.id, {
                  dateGranularity: e.target.value as DateGranularity,
                })
              }
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="year">Year</option>
              <option value="quarter">Quarter</option>
              <option value="month">Month</option>
              <option value="full">Full date</option>
            </select>
          </div>
        )}

        {/* Date Drill-down Toggle */}
        {supportsDrillDown && (
          <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
            <span>Drill-down (Year &gt; Quarter &gt; Month)</span>
            <input
              type="checkbox"
              checked={Boolean(selectedVisual.enableDrillDown)}
              onChange={(e) =>
                onUpdateVisual(selectedVisual.id, {
                  enableDrillDown: e.target.checked,
                  drillPath: undefined,
                })
              }
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
          </label>
        )}

        {/* Value Field & Calculation */}
        {showValueAndAgg && (
          <>
            <div>
              <label
                htmlFor="vis-val-select"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {selectedVisual.type === 'heatmap'
                  ? 'Value intensity (numeric)'
                  : selectedVisual.type === 'scatter'
                    ? 'X-axis metric'
                    : selectedVisual.type === 'combo'
                      ? 'Bar series metric'
                      : 'Value field'}
              </label>
              <select
                id="vis-val-select"
                value={selectedVisual.valueField}
                onChange={(e) => onUpdateVisual(selectedVisual.id, { valueField: e.target.value })}
                className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {measures.length > 0 && (
                  <optgroup label="Measures">
                    {measures.map((m) => (
                      <option key={m.id} value={m.name}>
                        {m.name} (measure)
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Columns">
                  {columns.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name} ({c.type})
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            {(() => {
              const usesMeasure = measures.some((m) => m.name === selectedVisual.valueField);
              return (
                <div>
                  <label
                    htmlFor="vis-agg-select"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    {showSecondaryValueField ? 'Primary calculation' : 'Calculation'}
                  </label>
                  <select
                    id="vis-agg-select"
                    value={selectedVisual.aggregation}
                    disabled={usesMeasure}
                    onChange={(e) =>
                      onUpdateVisual(selectedVisual.id, {
                        aggregation: e.target.value as AggregationType,
                      })
                    }
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="sum">Sum</option>
                    <option value="average">Average</option>
                    <option value="median">Median</option>
                    <option value="count">Count</option>
                    <option value="distinct_count">Distinct Count</option>
                    <option value="min">Min</option>
                    <option value="max">Max</option>
                  </select>
                  {usesMeasure && (
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Defined by measure expression
                    </p>
                  )}
                </div>
              );
            })()}

            {showSecondaryValueField && (
              <>
                <div>
                  <label
                    htmlFor="vis-secondary-val-select"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    {selectedVisual.type === 'scatter' ? 'Y-axis metric' : 'Line series metric'}
                  </label>
                  <select
                    id="vis-secondary-val-select"
                    value={resolvedSecondaryValueField}
                    onChange={(e) =>
                      onUpdateVisual(selectedVisual.id, {
                        secondaryValueField: e.target.value,
                      })
                    }
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {measures.length > 0 && (
                      <optgroup label="Measures">
                        {measures.map((m) => (
                          <option key={m.id} value={m.name}>
                            {m.name} (measure)
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="Columns">
                      {columns.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name} ({c.type})
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="vis-secondary-agg-select"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    {selectedVisual.type === 'scatter'
                      ? 'Y-axis calculation'
                      : 'Line series calculation'}
                  </label>
                  <select
                    id="vis-secondary-agg-select"
                    value={selectedVisual.secondaryAggregation ?? selectedVisual.aggregation}
                    onChange={(e) =>
                      onUpdateVisual(selectedVisual.id, {
                        secondaryAggregation: e.target.value as AggregationType,
                      })
                    }
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="sum">Sum</option>
                    <option value="average">Average</option>
                    <option value="median">Median</option>
                    <option value="count">Count</option>
                    <option value="distinct_count">Distinct Count</option>
                    <option value="min">Min</option>
                    <option value="max">Max</option>
                  </select>
                </div>
              </>
            )}
          </>
        )}

        {/* Sort Order */}
        {showSortOrder && (
          <div>
            <label
              htmlFor="vis-sort-select"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Sort order
            </label>
            <select
              id="vis-sort-select"
              value={selectedVisual.sortMode ?? 'value-desc'}
              onChange={(e) =>
                onUpdateVisual(selectedVisual.id, {
                  sortMode: e.target.value as SortMode,
                })
              }
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="value-desc">Value (high to low)</option>
              <option value="value-asc">Value (low to high)</option>
              <option value="label-asc">Label / Date (A–Z)</option>
            </select>
          </div>
        )}

        {/* Top N Category Limit */}
        {showTopNLimit && (
          <div className="space-y-2 rounded-md border border-slate-200 p-2.5 dark:border-slate-700">
            <div>
              <label
                htmlFor="vis-topn-select"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Category limit
              </label>
              <select
                id="vis-topn-select"
                value={selectedVisual.topNLimit ?? 0}
                onChange={(e) => {
                  const limit = Number(e.target.value);
                  onUpdateVisual(selectedVisual.id, {
                    topNLimit: limit > 0 ? limit : undefined,
                  });
                }}
                className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value={0}>All categories</option>
                <option value={5}>Top 5</option>
                <option value={10}>Top 10</option>
                <option value={20}>Top 20</option>
              </select>
            </div>
            {(selectedVisual.topNLimit ?? 0) > 0 && (
              <label className="flex cursor-pointer items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                <span>Group remaining into &ldquo;Other&rdquo;</span>
                <input
                  type="checkbox"
                  checked={selectedVisual.groupOtherBucket ?? true}
                  onChange={(e) =>
                    onUpdateVisual(selectedVisual.id, {
                      groupOtherBucket: e.target.checked,
                    })
                  }
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
              </label>
            )}
          </div>
        )}

        {/* Value Calculation (Percent of Total / Running Total) */}
        {showValueTransform && (
          <div>
            <label
              htmlFor="vis-value-transform-select"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Value calculation
            </label>
            <select
              id="vis-value-transform-select"
              value={selectedVisual.valueTransform ?? 'none'}
              onChange={(e) =>
                onUpdateVisual(selectedVisual.id, {
                  valueTransform: e.target.value as ValueTransformMode,
                })
              }
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="none">Raw value (default)</option>
              <option value="percent_of_total">% of total</option>
              {selectedVisual.type !== 'pie' && (
                <option value="running_total">Cumulative running total</option>
              )}
            </select>
          </div>
        )}

        {/* Custom Target Reference Line */}
        {(selectedVisual.type === 'column' ||
          selectedVisual.type === 'bar' ||
          selectedVisual.type === 'line' ||
          selectedVisual.type === 'combo') && (
          <div className="space-y-2 rounded-md border border-slate-200 p-2.5 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Target reference line
              </span>
              {selectedVisual.targetLineValue !== undefined && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateVisual(selectedVisual.id, {
                      targetLineValue: undefined,
                      targetLineLabel: undefined,
                    })
                  }
                  className="text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="vis-target-line-val"
                  className="mb-0.5 block text-[10px] text-slate-500 dark:text-slate-400"
                >
                  Target value
                </label>
                <input
                  id="vis-target-line-val"
                  type="number"
                  step="any"
                  value={selectedVisual.targetLineValue ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === '') {
                      onUpdateVisual(selectedVisual.id, { targetLineValue: undefined });
                      return;
                    }
                    const num = Number(raw);
                    if (Number.isFinite(num)) {
                      onUpdateVisual(selectedVisual.id, { targetLineValue: num });
                    }
                  }}
                  placeholder="e.g. 50000"
                  className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="vis-target-line-label"
                  className="mb-0.5 block text-[10px] text-slate-500 dark:text-slate-400"
                >
                  Label
                </label>
                <input
                  id="vis-target-line-label"
                  type="text"
                  maxLength={24}
                  value={selectedVisual.targetLineLabel ?? ''}
                  onChange={(e) =>
                    onUpdateVisual(selectedVisual.id, {
                      targetLineLabel: e.target.value || undefined,
                    })
                  }
                  placeholder="Target"
                  className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>
          </div>
        )}

        {/* Average Reference Line Toggle */}
        {(selectedVisual.type === 'column' ||
          selectedVisual.type === 'bar' ||
          selectedVisual.type === 'line') && (
          <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
            <label
              htmlFor="vis-show-average-line"
              className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Average reference line
            </label>
            <button
              id="vis-show-average-line"
              type="button"
              role="switch"
              aria-checked={Boolean(selectedVisual.showAverageLine)}
              aria-label="Average reference line"
              onClick={() =>
                onUpdateVisual(selectedVisual.id, {
                  showAverageLine: !selectedVisual.showAverageLine,
                })
              }
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                selectedVisual.showAverageLine
                  ? 'bg-blue-600 dark:bg-blue-500'
                  : 'bg-slate-300 dark:bg-slate-600'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                  selectedVisual.showAverageLine ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        )}

        {/* Median Reference Line Toggle */}
        {(selectedVisual.type === 'column' ||
          selectedVisual.type === 'bar' ||
          selectedVisual.type === 'line') && (
          <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
            <label
              htmlFor="vis-show-median-line"
              className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Median reference line
            </label>
            <button
              id="vis-show-median-line"
              type="button"
              role="switch"
              aria-checked={Boolean(selectedVisual.showMedianLine)}
              aria-label="Median reference line"
              onClick={() =>
                onUpdateVisual(selectedVisual.id, {
                  showMedianLine: !selectedVisual.showMedianLine,
                })
              }
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                selectedVisual.showMedianLine
                  ? 'bg-blue-600 dark:bg-blue-500'
                  : 'bg-slate-300 dark:bg-slate-600'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                  selectedVisual.showMedianLine ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        )}

        {/* Line Curve Style Selector (Line & Combo) */}
        {(selectedVisual.type === 'line' || selectedVisual.type === 'combo') && (
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Line curve style
            </span>
            <div
              className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800/60"
              role="radiogroup"
              aria-label="Line curve style"
            >
              {(
                [
                  { id: 'monotone', label: 'Smooth' },
                  { id: 'linear', label: 'Straight' },
                  { id: 'stepAfter', label: 'Step' },
                ] as Array<{ id: LineCurveType; label: string }>
              ).map((opt) => {
                const effectiveCurve: LineCurveType =
                  selectedVisual.lineCurveType ??
                  (selectedVisual.type === 'combo' || selectedVisual.showTrendLine
                    ? 'monotone'
                    : 'linear');
                const isActive = effectiveCurve === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    onClick={() =>
                      onUpdateVisual(selectedVisual.id, {
                        lineCurveType: opt.id,
                      })
                    }
                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                      isActive
                        ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-700 dark:text-blue-200'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <span className="mt-2 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Line thickness
            </span>
            <div
              className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800/60"
              role="radiogroup"
              aria-label="Line thickness"
            >
              {(
                [
                  { id: 'thin', label: 'Thin' },
                  { id: 'medium', label: 'Medium' },
                  { id: 'bold', label: 'Bold' },
                ] as Array<{ id: LineStrokeWeight; label: string }>
              ).map((opt) => {
                const effectiveWeight: LineStrokeWeight =
                  selectedVisual.lineStrokeWidth ?? 'medium';
                const isActive = effectiveWeight === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    onClick={() =>
                      onUpdateVisual(selectedVisual.id, {
                        lineStrokeWidth: opt.id,
                      })
                    }
                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                      isActive
                        ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-700 dark:text-blue-200'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Bar Corner Style Selector */}
        {(selectedVisual.type === 'column' ||
          selectedVisual.type === 'bar' ||
          selectedVisual.type === 'stacked_column' ||
          selectedVisual.type === 'combo' ||
          selectedVisual.type === 'waterfall') && (
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Bar corner style
            </span>
            <div
              className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800/60"
              role="radiogroup"
              aria-label="Bar corner style"
            >
              {(
                [
                  { id: 'rounded', label: 'Rounded' },
                  { id: 'square', label: 'Square' },
                ] as Array<{ id: BarCornerStyle; label: string }>
              ).map((opt) => {
                const effectiveStyle: BarCornerStyle =
                  selectedVisual.barCornerStyle ?? 'rounded';
                const isActive = effectiveStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    onClick={() =>
                      onUpdateVisual(selectedVisual.id, {
                        barCornerStyle: opt.id,
                      })
                    }
                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                      isActive
                        ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-700 dark:text-blue-200'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Smooth Gradient Fill Toggle (Area & Column/Bar Charts) */}
        {(selectedVisual.type === 'column' ||
          selectedVisual.type === 'bar' ||
          selectedVisual.type === 'stacked_column' ||
          selectedVisual.type === 'combo' ||
          selectedVisual.type === 'line') && (
          <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
            <label
              htmlFor="vis-use-gradient-fill"
              className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Smooth gradient fill
            </label>
            <button
              id="vis-use-gradient-fill"
              type="button"
              role="switch"
              aria-checked={Boolean(selectedVisual.useGradientFill)}
              aria-label="Smooth gradient fill"
              onClick={() =>
                onUpdateVisual(selectedVisual.id, {
                  useGradientFill: !selectedVisual.useGradientFill,
                })
              }
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                selectedVisual.useGradientFill
                  ? 'bg-blue-600 dark:bg-blue-500'
                  : 'bg-slate-300 dark:bg-slate-600'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                  selectedVisual.useGradientFill ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        )}

        {/* Column Chart Pareto Toggle */}
        {selectedVisual.type === 'column' && (
          <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
            <label
              htmlFor="vis-column-pareto"
              className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Pareto cumulative % line
            </label>
            <button
              id="vis-column-pareto"
              type="button"
              role="switch"
              aria-checked={Boolean(selectedVisual.showParetoLine)}
              aria-label="Pareto cumulative % line"
              onClick={() => {
                const next = !selectedVisual.showParetoLine;
                onUpdateVisual(
                  selectedVisual.id,
                  next
                    ? { showParetoLine: true, sortMode: 'value-desc' }
                    : { showParetoLine: false }
                );
              }}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                selectedVisual.showParetoLine
                  ? 'bg-blue-600 dark:bg-blue-500'
                  : 'bg-slate-300 dark:bg-slate-600'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                  selectedVisual.showParetoLine ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        )}

        {/* Scatter Plot Options */}
        {selectedVisual.type === 'scatter' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <label
                htmlFor="vis-scatter-quadrants"
                className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Average quadrant lines
              </label>
              <button
                id="vis-scatter-quadrants"
                type="button"
                role="switch"
                aria-checked={Boolean(selectedVisual.showScatterQuadrants)}
                aria-label="Average quadrant lines"
                onClick={() =>
                  onUpdateVisual(selectedVisual.id, {
                    showScatterQuadrants: !selectedVisual.showScatterQuadrants,
                  })
                }
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  selectedVisual.showScatterQuadrants
                    ? 'bg-blue-600 dark:bg-blue-500'
                    : 'bg-slate-300 dark:bg-slate-600'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                    selectedVisual.showScatterQuadrants ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
            <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <label
                htmlFor="vis-scatter-labels"
                className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Show point labels
              </label>
              <button
                id="vis-scatter-labels"
                type="button"
                role="switch"
                aria-checked={Boolean(selectedVisual.showScatterLabels)}
                aria-label="Show point labels"
                onClick={() =>
                  onUpdateVisual(selectedVisual.id, {
                    showScatterLabels: !selectedVisual.showScatterLabels,
                  })
                }
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  selectedVisual.showScatterLabels
                    ? 'bg-blue-600 dark:bg-blue-500'
                    : 'bg-slate-300 dark:bg-slate-600'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                    selectedVisual.showScatterLabels ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Dot size
              </span>
              <div
                className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800/60"
                role="radiogroup"
                aria-label="Scatter dot size"
              >
                {(
                  [
                    { id: 'small', label: 'Small' },
                    { id: 'medium', label: 'Medium' },
                    { id: 'large', label: 'Large' },
                  ] as Array<{ id: ScatterDotSize; label: string }>
                ).map((opt) => {
                  const active = (selectedVisual.scatterDotSize ?? 'medium') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() =>
                        onUpdateVisual(selectedVisual.id, { scatterDotSize: opt.id })
                      }
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-700 dark:text-blue-200'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Funnel Step Conversion Toggle */}
        {selectedVisual.type === 'funnel' && (
          <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
            <label
              htmlFor="vis-funnel-conversion"
              className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Step conversion %
            </label>
            <button
              id="vis-funnel-conversion"
              type="button"
              role="switch"
              aria-checked={Boolean(selectedVisual.showFunnelConversion)}
              aria-label="Step conversion %"
              onClick={() =>
                onUpdateVisual(selectedVisual.id, {
                  showFunnelConversion: !selectedVisual.showFunnelConversion,
                })
              }
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                selectedVisual.showFunnelConversion
                  ? 'bg-blue-600 dark:bg-blue-500'
                  : 'bg-slate-300 dark:bg-slate-600'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                  selectedVisual.showFunnelConversion ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        )}

        {/* Treemap Share % Toggle */}
        {selectedVisual.type === 'treemap' && (
          <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
            <label
              htmlFor="vis-treemap-percent"
              className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Share % labels on tiles
            </label>
            <button
              id="vis-treemap-percent"
              type="button"
              role="switch"
              aria-checked={Boolean(selectedVisual.showTreemapPercent)}
              aria-label="Share % labels on tiles"
              onClick={() =>
                onUpdateVisual(selectedVisual.id, {
                  showTreemapPercent: !selectedVisual.showTreemapPercent,
                })
              }
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                selectedVisual.showTreemapPercent
                  ? 'bg-blue-600 dark:bg-blue-500'
                  : 'bg-slate-300 dark:bg-slate-600'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                  selectedVisual.showTreemapPercent ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        )}

        {/* Donut & Slice Percent Label Toggles */}
        {selectedVisual.type === 'pie' && (
          <div className="space-y-2">
            <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
              <span>Donut style</span>
              <input
                type="checkbox"
                checked={Boolean(selectedVisual.donut)}
                onChange={(e) => onUpdateVisual(selectedVisual.id, { donut: e.target.checked })}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
            </label>
            {selectedVisual.donut && (
              <>
                <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
                  <span>Center total label</span>
                  <input
                    type="checkbox"
                    checked={Boolean(selectedVisual.showDonutCenterTotal)}
                    onChange={(e) =>
                      onUpdateVisual(selectedVisual.id, { showDonutCenterTotal: e.target.checked })
                    }
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                </label>
                <div className="space-y-1.5 pt-0.5">
                  <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Donut ring thickness
                  </span>
                  <div
                    className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800/60"
                    role="radiogroup"
                    aria-label="Donut ring thickness"
                  >
                    {(
                      [
                        { id: 'thin', label: 'Thin' },
                        { id: 'standard', label: 'Standard' },
                        { id: 'bold', label: 'Bold' },
                      ] as Array<{ id: DonutThickness; label: string }>
                    ).map((opt) => {
                      const active = (selectedVisual.donutThickness ?? 'standard') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() =>
                            onUpdateVisual(selectedVisual.id, { donutThickness: opt.id })
                          }
                          className={`rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                            active
                              ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-900 dark:text-blue-300'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
            <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
              <span>Slice percent labels</span>
              <input
                type="checkbox"
                checked={Boolean(selectedVisual.showPiePercentLabels)}
                onChange={(e) =>
                  onUpdateVisual(selectedVisual.id, { showPiePercentLabels: e.target.checked })
                }
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
              <span>Show side legend</span>
              <input
                type="checkbox"
                checked={selectedVisual.showPieLegend ?? true}
                onChange={(e) =>
                  onUpdateVisual(selectedVisual.id, { showPieLegend: e.target.checked })
                }
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
            </label>
          </div>
        )}

        {/* Waterfall Total Bar Toggle */}
        {selectedVisual.type === 'waterfall' && (
          <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
            <label
              htmlFor="vis-waterfall-total"
              className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Show final total bar
            </label>
            <button
              id="vis-waterfall-total"
              type="button"
              role="switch"
              aria-checked={selectedVisual.showWaterfallTotal ?? true}
              aria-label="Show final total bar"
              onClick={() =>
                onUpdateVisual(selectedVisual.id, {
                  showWaterfallTotal: !(selectedVisual.showWaterfallTotal ?? true),
                })
              }
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                (selectedVisual.showWaterfallTotal ?? true)
                  ? 'bg-blue-600 dark:bg-blue-500'
                  : 'bg-slate-300 dark:bg-slate-600'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                  (selectedVisual.showWaterfallTotal ?? true) ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        )}

        {/* Hide Zero-Value Items Toggle */}
        {(selectedVisual.type === 'column' ||
          selectedVisual.type === 'bar' ||
          selectedVisual.type === 'line' ||
          selectedVisual.type === 'pie' ||
          selectedVisual.type === 'table' ||
          selectedVisual.type === 'funnel' ||
          selectedVisual.type === 'treemap') && (
          <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
            <label
              htmlFor="vis-hide-zero-values"
              className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Hide zero-value items
            </label>
            <button
              id="vis-hide-zero-values"
              type="button"
              role="switch"
              aria-checked={Boolean(selectedVisual.hideZeroValues)}
              aria-label="Hide zero-value items"
              onClick={() =>
                onUpdateVisual(selectedVisual.id, {
                  hideZeroValues: !selectedVisual.hideZeroValues,
                })
              }
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                selectedVisual.hideZeroValues
                  ? 'bg-blue-600 dark:bg-blue-500'
                  : 'bg-slate-300 dark:bg-slate-600'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                  selectedVisual.hideZeroValues ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        )}

        {/* Gauge Target & Range */}
        {selectedVisual.type === 'gauge' && (
          <div className="space-y-2.5">
            <div>
              <label
                htmlFor="vis-gauge-target"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Target value (optional)
              </label>
              <input
                id="vis-gauge-target"
                type="number"
                min={1}
                step="any"
                value={selectedVisual.gaugeTarget ?? ''}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (!raw) {
                    onUpdateVisual(selectedVisual.id, { gaugeTarget: undefined });
                    return;
                  }
                  const num = Number(raw);
                  if (Number.isFinite(num) && num > 0) {
                    onUpdateVisual(selectedVisual.id, { gaugeTarget: num });
                  }
                }}
                placeholder="Auto (+20% of value)"
                className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="vis-gauge-min"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Min range
                </label>
                <input
                  id="vis-gauge-min"
                  type="number"
                  step="any"
                  value={selectedVisual.gaugeMin ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (!raw) {
                      onUpdateVisual(selectedVisual.id, { gaugeMin: undefined });
                      return;
                    }
                    const num = Number(raw);
                    if (Number.isFinite(num)) {
                      onUpdateVisual(selectedVisual.id, { gaugeMin: num });
                    }
                  }}
                  placeholder="0"
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="vis-gauge-max"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Max range
                </label>
                <input
                  id="vis-gauge-max"
                  type="number"
                  step="any"
                  value={selectedVisual.gaugeMax ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (!raw) {
                      onUpdateVisual(selectedVisual.id, { gaugeMax: undefined });
                      return;
                    }
                    const num = Number(raw);
                    if (Number.isFinite(num)) {
                      onUpdateVisual(selectedVisual.id, { gaugeMax: num });
                    }
                  }}
                  placeholder="Auto (target)"
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>
          </div>
        )}

        {/* Table Options */}
        {selectedVisual.type === 'table' && (
          <div className="space-y-1.5">
            <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
              <span>Conditional formatting</span>
              <input
                type="checkbox"
                checked={Boolean(selectedVisual.tableConditionalFormatting)}
                onChange={(e) =>
                  onUpdateVisual(selectedVisual.id, {
                    tableConditionalFormatting: e.target.checked,
                  })
                }
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
              <span>Show totals row</span>
              <input
                type="checkbox"
                checked={selectedVisual.showTableTotals ?? true}
                onChange={(e) =>
                  onUpdateVisual(selectedVisual.id, {
                    showTableTotals: e.target.checked,
                  })
                }
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
              <span>Show search bar</span>
              <input
                type="checkbox"
                checked={selectedVisual.showTableSearch ?? true}
                onChange={(e) =>
                  onUpdateVisual(selectedVisual.id, {
                    showTableSearch: e.target.checked,
                  })
                }
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
              <span>Show rank column</span>
              <input
                type="checkbox"
                checked={Boolean(selectedVisual.showTableRank)}
                onChange={(e) =>
                  onUpdateVisual(selectedVisual.id, {
                    showTableRank: e.target.checked,
                  })
                }
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
              <span>Show share % column</span>
              <input
                type="checkbox"
                checked={selectedVisual.showTableShare ?? true}
                onChange={(e) =>
                  onUpdateVisual(selectedVisual.id, {
                    showTableShare: e.target.checked,
                  })
                }
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
              <span>Inline data bars</span>
              <input
                type="checkbox"
                checked={Boolean(selectedVisual.showTableDataBars)}
                onChange={(e) =>
                  onUpdateVisual(selectedVisual.id, {
                    showTableDataBars: e.target.checked,
                  })
                }
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
              <span>Zebra row striping</span>
              <input
                type="checkbox"
                checked={Boolean(selectedVisual.showTableZebra)}
                onChange={(e) =>
                  onUpdateVisual(selectedVisual.id, {
                    showTableZebra: e.target.checked,
                  })
                }
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
            </label>
            <div className="space-y-1.5 pt-0.5">
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Row density
              </span>
              <div
                className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800/60"
                role="radiogroup"
                aria-label="Table row density"
              >
                {(
                  [
                    { id: 'comfortable', label: 'Comfortable' },
                    { id: 'compact', label: 'Compact' },
                  ] as Array<{ id: TableDensity; label: string }>
                ).map((opt) => {
                  const active = (selectedVisual.tableDensity ?? 'comfortable') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() =>
                        onUpdateVisual(selectedVisual.id, { tableDensity: opt.id })
                      }
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-700 dark:text-blue-200'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Stacked Column Display Mode */}
        {selectedVisual.type === 'stacked_column' && (
          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Comparison mode
            </span>
            <div
              className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800/60"
              role="radiogroup"
              aria-label="Stacked column comparison mode"
            >
              {(
                [
                  { id: 'stacked', label: 'Stacked' },
                  { id: 'percent', label: '100%' },
                  { id: 'grouped', label: 'Grouped' },
                ] as Array<{ id: StackedDisplayMode; label: string }>
              ).map((opt) => {
                const active = (selectedVisual.stackedDisplayMode ?? 'stacked') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() =>
                      onUpdateVisual(selectedVisual.id, { stackedDisplayMode: opt.id })
                    }
                    className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors ${
                      active
                        ? 'bg-white text-blue-700 shadow-2xs dark:bg-slate-900 dark:text-blue-300'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            {(selectedVisual.stackedDisplayMode ?? 'stacked') === 'stacked' && (
              <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
                <label
                  htmlFor="vis-show-stacked-totals"
                  className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Total labels above bars
                </label>
                <button
                  id="vis-show-stacked-totals"
                  type="button"
                  role="switch"
                  aria-checked={Boolean(selectedVisual.showStackedTotals)}
                  aria-label="Total labels above bars"
                  onClick={() =>
                    onUpdateVisual(selectedVisual.id, {
                      showStackedTotals: !selectedVisual.showStackedTotals,
                    })
                  }
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    selectedVisual.showStackedTotals
                      ? 'bg-blue-600 dark:bg-blue-500'
                      : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                      selectedVisual.showStackedTotals ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Slicer Display Mode */}
        {selectedVisual.type === 'slicer' && (
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Display mode
            </span>
            <div
              className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800/60"
              role="radiogroup"
              aria-label="Slicer display mode"
            >
              {(
                [
                  { id: 'list', label: 'List' },
                  { id: 'chips', label: 'Chips' },
                  { id: 'dropdown', label: 'Dropdown' },
                ] as Array<{ id: SlicerDisplayMode; label: string }>
              ).map((opt) => {
                const active = (selectedVisual.slicerDisplayMode ?? 'list') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() =>
                      onUpdateVisual(selectedVisual.id, { slicerDisplayMode: opt.id })
                    }
                    className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors ${
                      active
                        ? 'bg-white text-blue-700 shadow-2xs dark:bg-slate-900 dark:text-blue-300'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* KPI Options */}
        {selectedVisual.type === 'kpi' && (
          <div className="space-y-2.5">
            <div className="rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="vis-kpi-period-comparison"
                  className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Period comparison badge
                </label>
                <button
                  id="vis-kpi-period-comparison"
                  type="button"
                  role="switch"
                  aria-checked={selectedVisual.showKpiPeriodComparison ?? true}
                  aria-label="Period comparison badge"
                  onClick={() =>
                    onUpdateVisual(selectedVisual.id, {
                      showKpiPeriodComparison: !(selectedVisual.showKpiPeriodComparison ?? true),
                    })
                  }
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    (selectedVisual.showKpiPeriodComparison ?? true)
                      ? 'bg-blue-600 dark:bg-blue-500'
                      : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                      (selectedVisual.showKpiPeriodComparison ?? true)
                        ? 'translate-x-4'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
              <p className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">
                Compares latest time period vs previous period when a date column is available
              </p>
            </div>

            <div className="space-y-2.5 rounded-md border border-slate-200 p-2.5 dark:border-slate-700">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                  Threshold warning alerts
                </span>
                {(selectedVisual.kpiThresholds?.goodAbove !== undefined ||
                  selectedVisual.kpiThresholds?.warnAbove !== undefined ||
                  Boolean(selectedVisual.kpiThresholds?.alertMessage?.trim())) && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateVisual(selectedVisual.id, { kpiThresholds: undefined })
                    }
                    className="text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div>
                <span className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">
                  Trigger alert when metric
                </span>
                <div
                  role="group"
                  aria-label="KPI threshold alert direction"
                  className="grid grid-cols-2 gap-1 rounded-md bg-slate-100 p-0.5 dark:bg-slate-800"
                >
                  {[
                    { invert: false, label: 'Falls below' },
                    { invert: true, label: 'Exceeds limit' },
                  ].map((opt) => {
                    const active = Boolean(selectedVisual.kpiThresholds?.invertDirection) === opt.invert;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          const current = selectedVisual.kpiThresholds;
                          onUpdateVisual(selectedVisual.id, {
                            kpiThresholds: {
                              ...current,
                              invertDirection: opt.invert,
                            },
                          });
                        }}
                        className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                          active
                            ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="vis-kpi-good-threshold"
                    className="mb-1 block text-[11px] text-emerald-700 dark:text-emerald-400"
                  >
                    {selectedVisual.kpiThresholds?.invertDirection ? 'Safe (<=)' : 'Target (>=)'}
                  </label>
                  <input
                    id="vis-kpi-good-threshold"
                    type="number"
                    step="any"
                    value={selectedVisual.kpiThresholds?.goodAbove ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const num = raw === '' ? undefined : Number(raw);
                      if (raw !== '' && !Number.isFinite(num)) return;
                      const next = {
                        ...selectedVisual.kpiThresholds,
                        goodAbove: num,
                      };
                      const empty =
                        next.goodAbove === undefined &&
                        next.warnAbove === undefined &&
                        !next.alertMessage?.trim();
                      onUpdateVisual(selectedVisual.id, {
                        kpiThresholds: empty ? undefined : next,
                      });
                    }}
                    placeholder={
                      selectedVisual.kpiThresholds?.invertDirection ? 'e.g. 500' : 'e.g. 10000'
                    }
                    className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="vis-kpi-warn-threshold"
                    className="mb-1 block text-[11px] text-amber-700 dark:text-amber-400"
                  >
                    {selectedVisual.kpiThresholds?.invertDirection ? 'Warn (<=)' : 'Warn (>=)'}
                  </label>
                  <input
                    id="vis-kpi-warn-threshold"
                    type="number"
                    step="any"
                    value={selectedVisual.kpiThresholds?.warnAbove ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const num = raw === '' ? undefined : Number(raw);
                      if (raw !== '' && !Number.isFinite(num)) return;
                      const next = {
                        ...selectedVisual.kpiThresholds,
                        warnAbove: num,
                      };
                      const empty =
                        next.goodAbove === undefined &&
                        next.warnAbove === undefined &&
                        !next.alertMessage?.trim();
                      onUpdateVisual(selectedVisual.id, {
                        kpiThresholds: empty ? undefined : next,
                      });
                    }}
                    placeholder={
                      selectedVisual.kpiThresholds?.invertDirection ? 'e.g. 1000' : 'e.g. 5000'
                    }
                    className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>
              <p className="text-[10px] text-slate-400 dark:text-slate-500">
                {selectedVisual.kpiThresholds?.invertDirection
                  ? 'Values above Warn trigger a critical red highlight; between Safe and Warn trigger amber.'
                  : 'Values below Warn trigger a critical red highlight; between Warn and Target trigger amber.'}
              </p>

              <div>
                <span className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">
                  Highlight style
                </span>
                <div
                  role="group"
                  aria-label="KPI alert highlight style"
                  className="grid grid-cols-3 gap-1 rounded-md bg-slate-100 p-0.5 dark:bg-slate-800"
                >
                  {(
                    [
                      { id: 'card', label: 'Card' },
                      { id: 'accent', label: 'Accent' },
                      { id: 'badge', label: 'Badge' },
                    ] as Array<{ id: KpiAlertHighlightMode; label: string }>
                  ).map((opt) => {
                    const active =
                      (selectedVisual.kpiThresholds?.highlightMode ?? 'card') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateVisual(selectedVisual.id, {
                            kpiThresholds: {
                              ...selectedVisual.kpiThresholds,
                              highlightMode: opt.id,
                            },
                          })
                        }
                        className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                          active
                            ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="vis-kpi-alert-message"
                  className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400"
                >
                  Alert banner message (optional)
                </label>
                <input
                  id="vis-kpi-alert-message"
                  type="text"
                  maxLength={80}
                  value={selectedVisual.kpiThresholds?.alertMessage ?? ''}
                  onChange={(e) => {
                    const msg = e.target.value;
                    const next = {
                      ...selectedVisual.kpiThresholds,
                      alertMessage: msg || undefined,
                    };
                    const empty =
                      next.goodAbove === undefined &&
                      next.warnAbove === undefined &&
                      !next.alertMessage?.trim();
                    onUpdateVisual(selectedVisual.id, {
                      kpiThresholds: empty ? undefined : next,
                    });
                  }}
                  placeholder={
                    selectedVisual.kpiThresholds?.invertDirection
                      ? 'e.g. Limit exceeded — review spend'
                      : 'e.g. Below goal — action needed'
                  }
                  className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>
          </div>
        )}

        {/* Line Chart Options */}
        {selectedVisual.type === 'line' && (
          <div className="settings-panel-line-chart-options space-y-2.5">
            <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <label
                htmlFor="vis-line-area-fill"
                className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Area fill under line
              </label>
              <button
                id="vis-line-area-fill"
                type="button"
                role="switch"
                aria-checked={Boolean(selectedVisual.showAreaFill)}
                aria-label="Area fill under line"
                onClick={() =>
                  onUpdateVisual(selectedVisual.id, {
                    showAreaFill: !selectedVisual.showAreaFill,
                  })
                }
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  selectedVisual.showAreaFill
                    ? 'bg-blue-600 dark:bg-blue-500'
                    : 'bg-slate-300 dark:bg-slate-600'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                    selectedVisual.showAreaFill ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div>
              <label
                htmlFor="vis-moving-avg-window"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Moving average overlay
              </label>
              <select
                id="vis-moving-avg-window"
                value={selectedVisual.movingAverageWindow ?? 0}
                onChange={(e) => {
                  const w = Number(e.target.value);
                  onUpdateVisual(selectedVisual.id, {
                    movingAverageWindow: w >= 2 ? w : undefined,
                  });
                }}
                className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value={0}>Off</option>
                <option value={3}>3-period moving avg</option>
                <option value={5}>5-period moving avg</option>
                <option value={7}>7-period moving avg</option>
                <option value={12}>12-period moving avg</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="vis-trend-line-type"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Trendline
              </label>
              <select
                id="vis-trend-line-type"
                aria-label="Trendline"
                value={
                  selectedVisual.showTrendLine
                    ? selectedVisual.trendLineType === 'polynomial'
                      ? 'polynomial'
                      : 'linear'
                    : 'none'
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'none') {
                    onUpdateVisual(selectedVisual.id, { showTrendLine: false });
                  } else {
                    onUpdateVisual(selectedVisual.id, {
                      showTrendLine: true,
                      trendLineType: val as TrendLineType,
                    });
                  }
                }}
                className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="none">None</option>
                <option value="linear">Linear</option>
                <option value="polynomial">Polynomial</option>
              </select>
            </div>

            <div className="space-y-1.5 rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="vis-trendline-color"
                  className="text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Trendline & CI color
                </label>
                <div className="flex items-center gap-1.5">
                  {selectedVisual.trendLineColor && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateVisual(selectedVisual.id, { trendLineColor: undefined })
                      }
                      className="rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      Reset
                    </button>
                  )}
                  <span className="font-mono text-[10px] uppercase text-slate-500 dark:text-slate-400">
                    {selectedVisual.trendLineColor || 'Auto'}
                  </span>
                  <input
                    id="vis-trendline-color"
                    type="color"
                    aria-label="Trendline and confidence band color"
                    value={
                      /^#[0-9a-fA-F]{6}$/.test(selectedVisual.trendLineColor ?? '')
                        ? selectedVisual.trendLineColor!
                        : /^#[0-9a-fA-F]{6}$/.test(trendStroke)
                          ? trendStroke
                          : '#dc2626'
                    }
                    onChange={(e) =>
                      onUpdateVisual(selectedVisual.id, {
                        trendLineColor: e.target.value,
                      })
                    }
                    className="h-6 w-8 cursor-pointer rounded border border-slate-200 bg-transparent p-0.5 dark:border-slate-700"
                  />
                </div>
              </div>
              <div className="flex items-center gap-1.5 pt-0.5" role="group" aria-label="Preset trendline colors">
                {['#dc2626', '#f97316', '#ca8a04', '#10b981', '#0ea5e9', '#6366f1', '#ec4899'].map(
                  (preset) => {
                    const isActive =
                      selectedVisual.trendLineColor?.toLowerCase() === preset.toLowerCase();
                    return (
                      <button
                        key={preset}
                        type="button"
                        aria-label={`Set trendline color ${preset}`}
                        aria-pressed={isActive}
                        onClick={() =>
                          onUpdateVisual(selectedVisual.id, { trendLineColor: preset })
                        }
                        style={{ backgroundColor: preset }}
                        className={`h-4 w-4 rounded-full border transition-transform hover:scale-110 ${
                          isActive
                            ? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-slate-900'
                            : 'border-white/70 dark:border-slate-700'
                        }`}
                      />
                    );
                  }
                )}
              </div>
            </div>

            <div className="space-y-1.5 rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <label className="flex cursor-pointer items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                <span>Show trendline label</span>
                <input
                  type="checkbox"
                  checked={selectedVisual.showTrendLineLabel ?? true}
                  onChange={(e) =>
                    onUpdateVisual(selectedVisual.id, {
                      showTrendLineLabel: e.target.checked,
                    })
                  }
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
              </label>

              {(selectedVisual.showTrendLineLabel ?? true) && (
                <input
                  type="text"
                  value={selectedVisual.trendLineLabel ?? ''}
                  onChange={(e) =>
                    onUpdateVisual(selectedVisual.id, { trendLineLabel: e.target.value })
                  }
                  placeholder="Auto (regression formula)"
                  aria-label="Custom trendline label"
                  className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              )}
            </div>

            <div className="rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="vis-show-trendline-slope-tooltip"
                  className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Show trendline slope in tooltip
                </label>
                <button
                  id="vis-show-trendline-slope-tooltip"
                  type="button"
                  role="switch"
                  aria-checked={Boolean(
                    selectedVisual.showTrendLineSlopeInTooltip &&
                      (selectedVisual.showTrendLine || selectedVisual.showForecast)
                  )}
                  aria-label="Show trendline slope in tooltip"
                  onClick={() => {
                    const hasActiveTrend = Boolean(
                      selectedVisual.showTrendLine || selectedVisual.showForecast
                    );
                    const nextEnabled = !(
                      selectedVisual.showTrendLineSlopeInTooltip && hasActiveTrend
                    );
                    onUpdateVisual(selectedVisual.id, {
                      showTrendLineSlopeInTooltip: nextEnabled,
                      ...(nextEnabled && !hasActiveTrend
                        ? {
                            showTrendLine: true,
                            trendLineType:
                              selectedVisual.trendLineType === 'polynomial'
                                ? 'polynomial'
                                : 'linear',
                          }
                        : {}),
                    });
                  }}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    selectedVisual.showTrendLineSlopeInTooltip &&
                    (selectedVisual.showTrendLine || selectedVisual.showForecast)
                      ? 'bg-blue-600 dark:bg-blue-500'
                      : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                      selectedVisual.showTrendLineSlopeInTooltip &&
                      (selectedVisual.showTrendLine || selectedVisual.showForecast)
                        ? 'translate-x-4'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
              <p className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">
                {selectedVisual.showTrendLine || selectedVisual.showForecast
                  ? selectedVisual.showTrendLineSlopeInTooltip
                    ? `Including ${
                        selectedVisual.trendLineType === 'polynomial' ? 'instant' : 'linear'
                      } slope metadata in point tooltips`
                    : 'Displays regression slope value inside chart tooltips'
                  : 'Select Linear or Polynomial trendline (or turn on to enable Linear)'}
              </p>
            </div>

            <div className="rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="vis-highlight-trendline-intersections"
                  className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Highlight trendline intersections
                </label>
                <button
                  id="vis-highlight-trendline-intersections"
                  type="button"
                  role="switch"
                  aria-checked={Boolean(
                    selectedVisual.highlightTrendlineIntersections &&
                      (selectedVisual.showTrendLine || selectedVisual.showForecast)
                  )}
                  aria-label="Highlight trendline intersections"
                  onClick={() => {
                    const hasActiveTrend = Boolean(
                      selectedVisual.showTrendLine || selectedVisual.showForecast
                    );
                    const nextEnabled = !(
                      selectedVisual.highlightTrendlineIntersections && hasActiveTrend
                    );
                    onUpdateVisual(selectedVisual.id, {
                      highlightTrendlineIntersections: nextEnabled,
                      ...(nextEnabled && !hasActiveTrend
                        ? {
                            showTrendLine: true,
                            trendLineType:
                              selectedVisual.trendLineType === 'polynomial'
                                ? 'polynomial'
                                : 'linear',
                          }
                        : {}),
                    });
                  }}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    selectedVisual.highlightTrendlineIntersections &&
                    (selectedVisual.showTrendLine || selectedVisual.showForecast)
                      ? 'bg-blue-600 dark:bg-blue-500'
                      : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                      selectedVisual.highlightTrendlineIntersections &&
                      (selectedVisual.showTrendLine || selectedVisual.showForecast)
                        ? 'translate-x-4'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
              <p className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">
                {selectedVisual.showTrendLine || selectedVisual.showForecast
                  ? selectedVisual.highlightTrendlineIntersections
                    ? `Highlighting ${
                        selectedVisual.trendLineType === 'polynomial' ? 'polynomial' : 'linear'
                      } intersection dots`
                    : 'Highlights points meeting or crossing the trendline'
                  : 'Select Linear or Polynomial trendline (or turn on to enable Linear)'}
              </p>
            </div>

            {/* R² & Equation + Forecast & Confidence Bands */}
            <div className="space-y-2 rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="vis-show-trend-r2"
                  className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Show R² value
                </label>
                <button
                  id="vis-show-trend-r2"
                  type="button"
                  role="switch"
                  aria-checked={
                    selectedVisual.showTrendR2 ??
                    selectedVisual.showRegressionStats ??
                    true
                  }
                  aria-label="Show R² value"
                  onClick={() => {
                    const current =
                      selectedVisual.showTrendR2 ??
                      selectedVisual.showRegressionStats ??
                      true;
                    onUpdateVisual(selectedVisual.id, {
                      showTrendR2: !current,
                    });
                  }}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    (selectedVisual.showTrendR2 ??
                    selectedVisual.showRegressionStats ??
                    true)
                      ? 'bg-blue-600 dark:bg-blue-500'
                      : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                      (selectedVisual.showTrendR2 ??
                      selectedVisual.showRegressionStats ??
                      true)
                        ? 'translate-x-4'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between">
                <label
                  htmlFor="vis-show-trend-equation"
                  className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Show equation string
                </label>
                <button
                  id="vis-show-trend-equation"
                  type="button"
                  role="switch"
                  aria-checked={
                    selectedVisual.showTrendEquation ??
                    selectedVisual.showRegressionStats ??
                    true
                  }
                  aria-label="Show equation string"
                  onClick={() => {
                    const current =
                      selectedVisual.showTrendEquation ??
                      selectedVisual.showRegressionStats ??
                      true;
                    onUpdateVisual(selectedVisual.id, {
                      showTrendEquation: !current,
                    });
                  }}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    (selectedVisual.showTrendEquation ??
                    selectedVisual.showRegressionStats ??
                    true)
                      ? 'bg-blue-600 dark:bg-blue-500'
                      : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                      (selectedVisual.showTrendEquation ??
                      selectedVisual.showRegressionStats ??
                      true)
                        ? 'translate-x-4'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between">
                <label
                  htmlFor="vis-show-trend-confidence-band"
                  className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Show 95% confidence bands
                </label>
                <button
                  id="vis-show-trend-confidence-band"
                  type="button"
                  role="switch"
                  aria-checked={Boolean(
                    selectedVisual.showTrendConfidenceBand &&
                      (selectedVisual.showTrendLine || selectedVisual.showForecast)
                  )}
                  aria-label="Show 95% confidence bands"
                  onClick={() => {
                    const hasActiveTrend = Boolean(
                      selectedVisual.showTrendLine || selectedVisual.showForecast
                    );
                    const nextEnabled = !(
                      selectedVisual.showTrendConfidenceBand && hasActiveTrend
                    );
                    onUpdateVisual(selectedVisual.id, {
                      showTrendConfidenceBand: nextEnabled,
                      ...(nextEnabled && !hasActiveTrend
                        ? {
                            showTrendLine: true,
                            trendLineType:
                              selectedVisual.trendLineType === 'polynomial'
                                ? 'polynomial'
                                : 'linear',
                          }
                        : {}),
                    });
                  }}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    selectedVisual.showTrendConfidenceBand &&
                    (selectedVisual.showTrendLine || selectedVisual.showForecast)
                      ? 'bg-blue-600 dark:bg-blue-500'
                      : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                      selectedVisual.showTrendConfidenceBand &&
                      (selectedVisual.showTrendLine || selectedVisual.showForecast)
                        ? 'translate-x-4'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
              <p className="text-[10px] text-slate-400 dark:text-slate-500">
                {selectedVisual.showTrendLine || selectedVisual.showForecast
                  ? selectedVisual.showTrendConfidenceBand
                    ? `Showing 95% confidence band around ${
                        selectedVisual.trendLineType === 'polynomial' ? 'polynomial' : 'linear'
                      } trendline`
                    : 'Displays 95% confidence intervals around the trendline'
                  : 'Select Linear or Polynomial trendline (or turn on to enable Linear)'}
              </p>

              <label className="flex cursor-pointer items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                <span>Forecast ahead</span>
                <input
                  type="checkbox"
                  checked={Boolean(selectedVisual.showForecast)}
                  onChange={(e) =>
                    onUpdateVisual(selectedVisual.id, {
                      showForecast: e.target.checked,
                      showTrendLine: e.target.checked ? true : selectedVisual.showTrendLine,
                      forecastSteps: selectedVisual.forecastSteps ?? 3,
                      showConfidenceBand: selectedVisual.showConfidenceBand ?? true,
                    })
                  }
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
              </label>

              {Boolean(selectedVisual.showForecast) && (
                <div className="space-y-1.5 border-t border-slate-100 pt-1.5 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <label
                      htmlFor="vis-forecast-steps"
                      className="text-slate-600 dark:text-slate-300"
                    >
                      Forecast periods
                    </label>
                    <select
                      id="vis-forecast-steps"
                      value={selectedVisual.forecastSteps ?? 3}
                      onChange={(e) =>
                        onUpdateVisual(selectedVisual.id, {
                          forecastSteps: Number(e.target.value),
                        })
                      }
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      {[1, 2, 3, 4, 5, 6, 8, 12].map((n) => (
                        <option key={n} value={n}>
                          +{n}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="flex cursor-pointer items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span>95% confidence band</span>
                    <input
                      type="checkbox"
                      checked={selectedVisual.showConfidenceBand ?? true}
                      onChange={(e) =>
                        onUpdateVisual(selectedVisual.id, {
                          showConfidenceBand: e.target.checked,
                        })
                      }
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                  </label>
                </div>
              )}

              <div className="border-t border-slate-100 pt-2 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <button
                    id="vis-log-trend-slope"
                    type="button"
                    onClick={() => {
                      try {
                        if (onLogTrendSlope) {
                          const summary = onLogTrendSlope(selectedVisual);
                          if (summary) {
                            setLastLoggedDebug({
                              visualId: selectedVisual.id,
                              slope: summary.slope,
                              intercept: summary.intercept,
                            });
                          }
                          triggerSlopeLoggedToast(selectedVisual.id);
                        } else {
                          const fallback = {
                            visualId: selectedVisual.id,
                            title: selectedVisual.title,
                            trendLineType: selectedVisual.trendLineType ?? 'linear',
                            slope: null,
                            intercept: null,
                          };
                          console.log(
                            `[Mini BI] Regression debug (${selectedVisual.title}):`,
                            fallback
                          );
                          setLastLoggedDebug({
                            visualId: selectedVisual.id,
                            slope: null,
                            intercept: null,
                          });
                          triggerSlopeLoggedToast(selectedVisual.id);
                        }
                      } catch {
                        // Do not show success toast if logging failed
                      }
                    }}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Terminal className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                    Log Slope
                  </button>
                  {slopeToastVisualId === selectedVisual.id && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-[11px] font-medium text-emerald-700 shadow-xs transition-opacity duration-200 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>Logged</span>
                    </div>
                  )}
                </div>
                {lastLoggedDebug?.visualId === selectedVisual.id && (
                  <p className="mt-1 text-center font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                    Logged: slope={lastLoggedDebug.slope !== null ? lastLoggedDebug.slope.toFixed(4) : 'null'}, intercept=
                    {lastLoggedDebug.intercept !== null ? lastLoggedDebug.intercept.toFixed(4) : 'null'}
                  </p>
                )}
              </div>
            </div>

            {/* Auto-detect Outliers (IQR) */}
            <div className="rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="vis-auto-detect-outliers"
                  className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Auto-detect outliers
                </label>
                <button
                  id="vis-auto-detect-outliers"
                  type="button"
                  role="switch"
                  aria-checked={Boolean(selectedVisual.autoDetectOutliers)}
                  aria-label="Auto-detect outliers"
                  onClick={() =>
                    onUpdateVisual(selectedVisual.id, {
                      autoDetectOutliers: !selectedVisual.autoDetectOutliers,
                    })
                  }
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    selectedVisual.autoDetectOutliers
                      ? 'bg-blue-600 dark:bg-blue-500'
                      : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                      selectedVisual.autoDetectOutliers ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
              <p className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">
                {selectedVisual.autoDetectOutliers
                  ? selectedVisual.showTrendLine || selectedVisual.showForecast
                    ? 'IQR (1.5×) outliers highlighted & excluded from trendline fit'
                    : 'IQR (1.5×) outliers highlighted (excluded when trendline is enabled)'
                  : 'Detects outliers via IQR (1.5×) and excludes them from trendline fit'}
              </p>
            </div>

            {/* Anomaly Detection */}
            <div className="space-y-1.5 rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <label
                htmlFor="vis-anomaly-method"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Anomaly detection
              </label>
              <select
                id="vis-anomaly-method"
                value={selectedVisual.anomalyDetection ?? 'none'}
                onChange={(e) => {
                  const method = e.target.value as AnomalyMethod;
                  onUpdateVisual(selectedVisual.id, {
                    anomalyDetection: method,
                    anomalyThreshold:
                      method === 'zscore' ? 2.0 : method === 'iqr' ? 1.5 : undefined,
                  });
                }}
                className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="none">Off</option>
                <option value="zscore">Z-score</option>
                <option value="iqr">IQR fences</option>
              </select>

              {(selectedVisual.anomalyDetection ?? 'none') !== 'none' && (
                <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                  <label
                    htmlFor="vis-anomaly-threshold"
                    className="text-slate-600 dark:text-slate-300"
                  >
                    {selectedVisual.anomalyDetection === 'zscore'
                      ? 'Z threshold'
                      : 'IQR multiplier'}
                  </label>
                  <select
                    id="vis-anomaly-threshold"
                    value={
                      selectedVisual.anomalyThreshold ??
                      (selectedVisual.anomalyDetection === 'zscore' ? 2.0 : 1.5)
                    }
                    onChange={(e) =>
                      onUpdateVisual(selectedVisual.id, {
                        anomalyThreshold: Number(e.target.value),
                      })
                    }
                    className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {selectedVisual.anomalyDetection === 'zscore' ? (
                      <>
                        <option value={1.5}>1.5σ (sensitive)</option>
                        <option value={2.0}>2.0σ (standard)</option>
                        <option value={2.5}>2.5σ (strict)</option>
                        <option value={3.0}>3.0σ (extreme)</option>
                      </>
                    ) : (
                      <>
                        <option value={1.0}>1.0× IQR (sensitive)</option>
                        <option value={1.5}>1.5× IQR (standard)</option>
                        <option value={2.0}>2.0× IQR (strict)</option>
                      </>
                    )}
                  </select>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <label
                htmlFor="vis-show-legend"
                className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Show legend
              </label>
              <button
                id="vis-show-legend"
                type="button"
                role="switch"
                aria-checked={Boolean(selectedVisual.showLegend)}
                aria-label="Show legend"
                onClick={() =>
                  onUpdateVisual(selectedVisual.id, {
                    showLegend: !selectedVisual.showLegend,
                  })
                }
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  selectedVisual.showLegend
                    ? 'bg-blue-600 dark:bg-blue-500'
                    : 'bg-slate-300 dark:bg-slate-600'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                    selectedVisual.showLegend ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <label
                htmlFor="vis-show-grid-lines"
                className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Show grid lines
              </label>
              <button
                id="vis-show-grid-lines"
                type="button"
                role="switch"
                aria-checked={selectedVisual.showGridLines ?? true}
                aria-label="Show grid lines"
                onClick={() =>
                  onUpdateVisual(selectedVisual.id, {
                    showGridLines: !(selectedVisual.showGridLines ?? true),
                  })
                }
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  (selectedVisual.showGridLines ?? true)
                    ? 'bg-blue-600 dark:bg-blue-500'
                    : 'bg-slate-300 dark:bg-slate-600'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                    (selectedVisual.showGridLines ?? true) ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <label
                htmlFor="vis-show-dots"
                className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Show data points
              </label>
              <button
                id="vis-show-dots"
                type="button"
                role="switch"
                aria-checked={selectedVisual.showDots ?? true}
                aria-label="Show data points"
                onClick={() =>
                  onUpdateVisual(selectedVisual.id, {
                    showDots: !(selectedVisual.showDots ?? true),
                  })
                }
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  (selectedVisual.showDots ?? true)
                    ? 'bg-blue-600 dark:bg-blue-500'
                    : 'bg-slate-300 dark:bg-slate-600'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                    (selectedVisual.showDots ?? true) ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <label
                htmlFor="vis-show-tooltip"
                className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Show tooltip
              </label>
              <button
                id="vis-show-tooltip"
                type="button"
                role="switch"
                aria-checked={selectedVisual.showTooltip ?? true}
                aria-label="Show tooltip"
                onClick={() =>
                  onUpdateVisual(selectedVisual.id, {
                    showTooltip: !(selectedVisual.showTooltip ?? true),
                  })
                }
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  (selectedVisual.showTooltip ?? true)
                    ? 'bg-blue-600 dark:bg-blue-500'
                    : 'bg-slate-300 dark:bg-slate-600'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                    (selectedVisual.showTooltip ?? true) ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <label
                htmlFor="vis-seasonality-detection"
                className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Seasonality Detection
              </label>
              <button
                id="vis-seasonality-detection"
                type="button"
                role="switch"
                aria-checked={Boolean(selectedVisual.seasonalityDetection)}
                aria-label="Seasonality Detection"
                onClick={() =>
                  onUpdateVisual(selectedVisual.id, {
                    seasonalityDetection: !selectedVisual.seasonalityDetection,
                  })
                }
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  selectedVisual.seasonalityDetection
                    ? 'bg-blue-600 dark:bg-blue-500'
                    : 'bg-slate-300 dark:bg-slate-600'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                    selectedVisual.seasonalityDetection ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div>
              <label
                htmlFor="vis-line-palette-select"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Chart color palette
              </label>
              <select
                id="vis-line-palette-select"
                value={selectedVisual.colorPalette}
                onChange={(e) =>
                  onUpdateVisual(selectedVisual.id, { colorPalette: e.target.value })
                }
                className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {COLOR_PALETTES.map((pal) => (
                  <option key={pal.id} value={pal.id}>
                    {pal.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
                <span>Show X axis</span>
                <input
                  type="checkbox"
                  checked={selectedVisual.showXAxis ?? true}
                  onChange={(e) =>
                    onUpdateVisual(selectedVisual.id, { showXAxis: e.target.checked })
                  }
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
                <span>Show Y axis</span>
                <input
                  type="checkbox"
                  checked={selectedVisual.showYAxis ?? true}
                  onChange={(e) =>
                    onUpdateVisual(selectedVisual.id, { showYAxis: e.target.checked })
                  }
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
              </label>
            </div>

            <div>
              <label
                htmlFor="vis-yaxis-format-select"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Y-axis number format
              </label>
              <select
                id="vis-yaxis-format-select"
                value={selectedVisual.yAxisFormat ?? 'none'}
                onChange={(e) =>
                  onUpdateVisual(selectedVisual.id, {
                    yAxisFormat: e.target.value as YAxisNumberFormat,
                  })
                }
                className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="none">None</option>
                <option value="currency">Currency ($)</option>
                <option value="percentage">Percentage (%)</option>
                <option value="compact">Compact (K/M)</option>
              </select>
            </div>
          </div>
        )}

        {/* Show Data Labels */}
        {(selectedVisual.type === 'column' ||
          selectedVisual.type === 'bar' ||
          selectedVisual.type === 'stacked_column' ||
          selectedVisual.type === 'combo' ||
          selectedVisual.type === 'line' ||
          selectedVisual.type === 'waterfall' ||
          selectedVisual.type === 'pie' ||
          selectedVisual.type === 'funnel') && (
          <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
            <label
              htmlFor="vis-show-data-labels"
              className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Show data labels
            </label>
            <button
              id="vis-show-data-labels"
              type="button"
              role="switch"
              aria-checked={Boolean(selectedVisual.showDataLabels)}
              aria-label="Show data labels"
              onClick={() =>
                onUpdateVisual(selectedVisual.id, {
                  showDataLabels: !selectedVisual.showDataLabels,
                })
              }
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                selectedVisual.showDataLabels
                  ? 'bg-blue-600 dark:bg-blue-500'
                  : 'bg-slate-300 dark:bg-slate-600'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                  selectedVisual.showDataLabels ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        )}

        {/* Interactions (Highlight on click) */}
        {selectedVisual.type !== 'kpi' &&
          selectedVisual.type !== 'gauge' &&
          selectedVisual.type !== 'slicer' &&
          !isCorrelationHeatmap && (
            <div className="rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="vis-highlight-on-click"
                  className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Highlight on click
                </label>
                <button
                  id="vis-highlight-on-click"
                  type="button"
                  role="switch"
                  aria-checked={selectedVisual.highlightOnClick ?? true}
                  aria-label="Highlight on click"
                  onClick={() =>
                    onUpdateVisual(selectedVisual.id, {
                      highlightOnClick: !(selectedVisual.highlightOnClick ?? true),
                    })
                  }
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    (selectedVisual.highlightOnClick ?? true)
                      ? 'bg-blue-600 dark:bg-blue-500'
                      : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                      (selectedVisual.highlightOnClick ?? true) ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
              <p className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">
                Clicking a data point filters other compatible visuals on this page
              </p>
            </div>
          )}

        {/* Inline Format Override (per-visual) */}
        {showValueAndAgg && (
          <div className="space-y-2 rounded-md border border-slate-200 p-2.5 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Format override (this card)
              </span>
              {selectedVisual.numberFormatOverride && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateVisual(selectedVisual.id, { numberFormatOverride: undefined })
                  }
                  className="text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  Inherit
                </button>
              )}
            </div>
            <div className="grid grid-cols-4 gap-1">
              {[
                { label: 'Auto', patch: null },
                { label: '$', patch: { prefix: '$', suffix: '', decimals: 2 } },
                { label: '%', patch: { prefix: '', suffix: '%', decimals: 1 } },
                { label: 'K/M', patch: { compact: true } },
              ].map((preset) => {
                const ov = selectedVisual.numberFormatOverride;
                const active =
                  preset.patch === null
                    ? !ov
                    : preset.label === '$'
                      ? ov?.prefix === '$'
                      : preset.label === '%'
                        ? ov?.suffix === '%'
                        : Boolean(ov?.compact);
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      onUpdateVisual(selectedVisual.id, {
                        numberFormatOverride:
                          preset.patch === null
                            ? undefined
                            : {
                                ...selectedVisual.numberFormatOverride,
                                ...preset.patch,
                              },
                      })
                    }
                    className={`rounded border px-1.5 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <div>
                <label
                  htmlFor="vis-fmt-prefix"
                  className="mb-0.5 block text-[10px] text-slate-500 dark:text-slate-400"
                >
                  Prefix
                </label>
                <input
                  id="vis-fmt-prefix"
                  type="text"
                  maxLength={8}
                  value={selectedVisual.numberFormatOverride?.prefix ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    const next: ColumnNumberFormat = {
                      ...selectedVisual.numberFormatOverride,
                      prefix: val === '' ? undefined : val,
                    };
                    const empty =
                      next.prefix === undefined &&
                      next.suffix === undefined &&
                      next.decimals === undefined &&
                      next.compact === undefined;
                    onUpdateVisual(selectedVisual.id, {
                      numberFormatOverride: empty ? undefined : next,
                    });
                  }}
                  placeholder="Inherit"
                  className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="vis-fmt-suffix"
                  className="mb-0.5 block text-[10px] text-slate-500 dark:text-slate-400"
                >
                  Suffix
                </label>
                <input
                  id="vis-fmt-suffix"
                  type="text"
                  maxLength={8}
                  value={selectedVisual.numberFormatOverride?.suffix ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    const next: ColumnNumberFormat = {
                      ...selectedVisual.numberFormatOverride,
                      suffix: val === '' ? undefined : val,
                    };
                    const empty =
                      next.prefix === undefined &&
                      next.suffix === undefined &&
                      next.decimals === undefined &&
                      next.compact === undefined;
                    onUpdateVisual(selectedVisual.id, {
                      numberFormatOverride: empty ? undefined : next,
                    });
                  }}
                  placeholder="Inherit"
                  className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="vis-fmt-decimals"
                  className="mb-0.5 block text-[10px] text-slate-500 dark:text-slate-400"
                >
                  Decimals
                </label>
                <select
                  id="vis-fmt-decimals"
                  value={
                    selectedVisual.numberFormatOverride?.decimals === undefined
                      ? 'inherit'
                      : String(selectedVisual.numberFormatOverride.decimals)
                  }
                  onChange={(e) => {
                    const raw = e.target.value;
                    const next: ColumnNumberFormat = {
                      ...selectedVisual.numberFormatOverride,
                      decimals: raw === 'inherit' ? undefined : Number(raw),
                    };
                    const empty =
                      next.prefix === undefined &&
                      next.suffix === undefined &&
                      next.decimals === undefined &&
                      next.compact === undefined;
                    onUpdateVisual(selectedVisual.id, {
                      numberFormatOverride: empty ? undefined : next,
                    });
                  }}
                  className="w-full rounded border border-slate-200 bg-white px-1.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="inherit">Auto</option>
                  <option value="0">0</option>
                  <option value="1">1</option>
                  <option value="2">2</option>
                </select>
              </div>
            </div>
            <label className="flex cursor-pointer items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
              <span>Compact notation (K / M / B)</span>
              <input
                type="checkbox"
                checked={Boolean(
                  selectedVisual.numberFormatOverride?.compact ??
                    columnFormats[selectedVisual.valueField]?.compact
                )}
                onChange={(e) => {
                  const next: ColumnNumberFormat = {
                    ...selectedVisual.numberFormatOverride,
                    compact: e.target.checked,
                  };
                  onUpdateVisual(selectedVisual.id, {
                    numberFormatOverride: next,
                  });
                }}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
            </label>
          </div>
        )}

        {/* Color Palette */}
        <div>
          <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Color theme
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {(() => {
              const followsGlobal =
                !selectedVisual.colorPalette ||
                selectedVisual.colorPalette === 'theme' ||
                isGlobalColorSchemeId(selectedVisual.colorPalette);
              return (
                <button
                  type="button"
                  onClick={() => onUpdateVisual(selectedVisual.id, { colorPalette: 'theme' })}
                  title={`Follow global palette (${scheme.label})`}
                  aria-pressed={followsGlobal}
                  className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-xs transition-colors ${
                    followsGlobal
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-950/60 dark:text-blue-200'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  <span
                    className="h-3 w-3 shrink-0 rounded-full border border-black/10 dark:border-white/20"
                    style={{ backgroundColor: globalPalette.primary }}
                  />
                  <span className="truncate text-[11px]">{scheme.label}</span>
                </button>
              );
            })()}
            {COLOR_PALETTES.map((pal) => {
              const active = selectedVisual.colorPalette === pal.id;
              return (
                <button
                  key={pal.id}
                  type="button"
                  onClick={() => onUpdateVisual(selectedVisual.id, { colorPalette: pal.id })}
                  title={pal.label}
                  aria-pressed={active}
                  className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-xs transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-950/60 dark:text-blue-200'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  <span
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: pal.primary }}
                  />
                  <span className="truncate text-[11px]">{pal.label.split(' ')[1] ?? pal.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Card Surface Style (Flat, Elevated, Glassmorphism) */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
            <span>Card surface style</span>
            {onApplySurfaceStyleToPage && (
              <button
                type="button"
                onClick={() =>
                  onApplySurfaceStyleToPage(selectedVisual.cardSurfaceStyle ?? 'flat')
                }
                title="Apply this surface style to all visual cards on the active page"
                className="text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                Apply to page
              </button>
            )}
          </div>
          <div
            role="group"
            aria-label="Card surface style"
            className="grid grid-cols-3 gap-1 rounded-md bg-slate-100 p-0.5 dark:bg-slate-800"
          >
            {(
              [
                { id: 'flat', label: 'Flat' },
                { id: 'elevated', label: 'Elevated' },
                { id: 'glass', label: 'Glass' },
              ] as Array<{ id: CardSurfaceStyle; label: string }>
            ).map((opt) => {
              const active = (selectedVisual.cardSurfaceStyle ?? 'flat') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onUpdateVisual(selectedVisual.id, {
                      cardSurfaceStyle: opt.id,
                    })
                  }
                  className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Chart Gridline Style */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
            <span>Chart gridline style</span>
          </div>
          <div
            role="group"
            aria-label="Chart gridline style"
            className="grid grid-cols-4 gap-1 rounded-md bg-slate-100 p-0.5 dark:bg-slate-800"
          >
            {(
              [
                { id: 'dashed', label: 'Dashed' },
                { id: 'dotted', label: 'Dotted' },
                { id: 'solid', label: 'Solid' },
                { id: 'none', label: 'None' },
              ] as Array<{ id: ChartGridlineStyle; label: string }>
            ).map((opt) => {
              const active = (selectedVisual.gridlineStyle ?? 'dashed') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onUpdateVisual(selectedVisual.id, {
                      gridlineStyle: opt.id,
                    })
                  }
                  className={`rounded px-1 py-1 text-[10px] font-medium transition-colors ${
                    active
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Card Background Opacity */}
        <div>
          <div className="mb-1 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
            <label htmlFor="vis-bg-opacity-range">Background opacity</label>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {selectedVisual.backgroundOpacity ?? 100}%
            </span>
          </div>
          <input
            id="vis-bg-opacity-range"
            type="range"
            min={0}
            max={100}
            step={5}
            value={selectedVisual.backgroundOpacity ?? 100}
            onChange={(e) =>
              onUpdateVisual(selectedVisual.id, {
                backgroundOpacity: Number(e.target.value),
              })
            }
            className="w-full accent-blue-600"
          />
        </div>

        {/* Colored Top Accent Strip Toggle */}
        <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
          <label
            htmlFor="vis-show-card-accent"
            className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Colored top accent strip
          </label>
          <button
            id="vis-show-card-accent"
            type="button"
            role="switch"
            aria-checked={Boolean(selectedVisual.showCardAccent)}
            aria-label="Colored top accent strip"
            onClick={() =>
              onUpdateVisual(selectedVisual.id, {
                showCardAccent: !selectedVisual.showCardAccent,
              })
            }
            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
              selectedVisual.showCardAccent
                ? 'bg-blue-600 dark:bg-blue-500'
                : 'bg-slate-300 dark:bg-slate-600'
            }`}
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                selectedVisual.showCardAccent ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Grid Size */}
        <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
          <span className="mb-2 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Size on grid
          </span>
          <div className="space-y-2.5">
            <div>
              <label
                htmlFor="vis-width-select"
                className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400"
              >
                Width (12-column grid)
              </label>
              <select
                id="vis-width-select"
                value={selectedVisual.colSpan}
                onChange={(e) => {
                  const nextColSpan = Number(e.target.value);
                  onUpdateVisual(selectedVisual.id, {
                    colSpan: nextColSpan,
                    colStart: clampColStart(selectedVisual.colStart, nextColSpan),
                  });
                }}
                className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {WIDTH_OPTIONS.map((w) => (
                  <option key={w.cols} value={w.cols}>
                    {w.label}
                  </option>
                ))}
              </select>
            </div>

            {selectedVisual.colStart !== undefined && (
              <div className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-800/70">
                <span className="text-slate-600 tabular-nums dark:text-slate-300">
                  Snapped to column {selectedVisual.colStart}
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateVisual(selectedVisual.id, { colStart: undefined })}
                  className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  Auto
                </button>
              </div>
            )}

            <div>
              <div className="mb-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <label htmlFor="vis-height-range">Height</label>
                <span className="font-mono tabular-nums">{selectedVisual.height}px</span>
              </div>
              <input
                id="vis-height-range"
                type="range"
                min={160}
                max={560}
                step={20}
                value={selectedVisual.height}
                onChange={(e) =>
                  onUpdateVisual(selectedVisual.id, { height: Number(e.target.value) })
                }
                className="w-full accent-blue-600"
              />
            </div>
          </div>
        </div>

        {renderNumberFormatSection()}

        {/* Duplicate & Reset actions */}
        <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
          <button
            type="button"
            onClick={() => onDuplicateVisual(selectedVisual.id)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Copy className="h-3.5 w-3.5" />
            Duplicate
          </button>
          <button
            type="button"
            onClick={handleResetToDefaults}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset to defaults
          </button>
        </div>
      </div>
    </aside>
  );
}
