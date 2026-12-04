import {
  BarChart2,
  BarChart3,
  Copy,
  Filter,
  Hash,
  LineChart as LineChartIcon,
  PieChart as PieChartIcon,
  RotateCcw,
  Table2,
} from 'lucide-react';
import {
  AggregationType,
  ColumnSchema,
  DateGranularity,
  SortMode,
  TrendLineType,
  VisualConfig,
  VisualType,
  YAxisNumberFormat,
} from '../types/bi';
import { clampColStart } from '../utils/gridSnapping';
import { COLOR_PALETTES } from '../utils/palettes';

interface SettingsPanelProps {
  selectedVisual: VisualConfig | null;
  columns: ColumnSchema[];
  onUpdateVisual: (visualId: string, patch: Partial<VisualConfig>) => void;
  onQuickCreateVisual: (type: VisualType) => void;
  onDuplicateVisual: (visualId: string) => void;
}

const VISUAL_TYPE_OPTIONS: Array<{
  type: VisualType;
  label: string;
  icon: typeof BarChart3;
}> = [
  { type: 'kpi', label: 'KPI card', icon: Hash },
  { type: 'column', label: 'Column', icon: BarChart3 },
  { type: 'bar', label: 'Bar', icon: BarChart2 },
  { type: 'line', label: 'Line', icon: LineChartIcon },
  { type: 'pie', label: 'Pie / Donut', icon: PieChartIcon },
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
  onUpdateVisual,
  onQuickCreateVisual,
  onDuplicateVisual,
}: SettingsPanelProps) {
  if (columns.length === 0) {
    return (
      <aside
        aria-label="Visual settings"
        className="hidden w-72 shrink-0 flex-col border-l border-slate-200 bg-white p-4 xl:flex dark:border-slate-800 dark:bg-slate-900"
      >
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
          Visual settings
        </h2>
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
        className="flex w-full shrink-0 flex-col border-t border-slate-200 bg-white p-4 lg:w-72 lg:border-t-0 lg:border-l dark:border-slate-800 dark:bg-slate-900"
      >
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
          Visualizations
        </h2>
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
      </aside>
    );
  }

  const categoryColumn = columns.find((c) => c.name === selectedVisual.categoryField);
  const showCategoryField = selectedVisual.type !== 'kpi';
  const showDateHierarchy = showCategoryField && categoryColumn?.type === 'date';
  const showValueAndAgg = selectedVisual.type !== 'slicer';
  const showSortOrder = selectedVisual.type !== 'kpi';

  const handleResetToDefaults = () => {
    const type = selectedVisual.type;
    const defaultCategoryCol =
      (type === 'line'
        ? columns.find((c) => c.type === 'date')
        : undefined) ??
      columns.find((c) => c.type !== 'number') ??
      columns[0];
    const defaultCategoryField = defaultCategoryCol?.name ?? '';

    const numericCol = columns.find((c) => c.type === 'number');
    const defaultValueField = numericCol?.name ?? columns[0]?.name ?? '';
    const defaultAggregation: AggregationType =
      type === 'slicer' ? 'count' : numericCol ? 'sum' : 'count';
    const defaultDateGranularity: DateGranularity = 'month';
    const defaultSortMode: SortMode =
      defaultCategoryCol?.type === 'date' ? 'label-asc' : 'value-desc';
    const defaultColorPalette = type === 'pie' ? 'classic' : 'blue';
    const defaultColSpan = type === 'kpi' ? 3 : type === 'slicer' ? 4 : 6;
    const defaultHeight = type === 'kpi' ? 180 : 320;

    const defaultTitleMap: Record<VisualType, string> = {
      kpi: `${defaultAggregation === 'sum' ? 'Total' : 'Count of'} ${defaultValueField}`,
      column: `${defaultValueField} by ${defaultCategoryField}`,
      bar: `${defaultValueField} by ${defaultCategoryField}`,
      line: `${defaultValueField} over ${defaultCategoryField}`,
      pie: `${defaultValueField} share by ${defaultCategoryField}`,
      table: `${defaultCategoryField} summary`,
      slicer: `Filter by ${defaultCategoryField}`,
    };

    onUpdateVisual(selectedVisual.id, {
      title: defaultTitleMap[type],
      categoryField: defaultCategoryField,
      valueField: defaultValueField,
      aggregation: defaultAggregation,
      dateGranularity: defaultDateGranularity,
      colorPalette: defaultColorPalette,
      donut: type === 'pie',
      showTrendLine: false,
      trendLineType: 'linear',
      showTrendLineLabel: true,
      trendLineLabel: '',
      showXAxis: true,
      showYAxis: true,
      yAxisFormat: 'none',
      showLegend: false,
      showGridLines: true,
      showDots: true,
      showTooltip: true,
      seasonalityDetection: false,
      sortMode: defaultSortMode,
      colSpan: defaultColSpan,
      colStart: undefined,
      height: defaultHeight,
      backgroundOpacity: 100,
    });
  };

  return (
    <aside
      aria-label="Visual settings"
      className="scrollbar-thin flex w-full shrink-0 flex-col overflow-y-auto border-t border-slate-200 bg-white p-4 lg:w-72 lg:border-t-0 lg:border-l dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
          Visual settings
        </h2>
        <span className="text-xs text-slate-500 capitalize dark:text-slate-400">
          {selectedVisual.type}
        </span>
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

        {/* Category Field */}
        {showCategoryField && (
          <div>
            <label
              htmlFor="vis-cat-select"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {selectedVisual.type === 'slicer' ? 'Filter field' : 'Category field'}
            </label>
            <select
              id="vis-cat-select"
              value={selectedVisual.categoryField}
              onChange={(e) => {
                const nextField = e.target.value;
                const nextCol = columns.find((c) => c.name === nextField);
                onUpdateVisual(selectedVisual.id, {
                  categoryField: nextField,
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

        {/* Date Hierarchy */}
        {showDateHierarchy && (
          <div>
            <label
              htmlFor="vis-date-granularity"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Date hierarchy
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

        {/* Value Field & Calculation */}
        {showValueAndAgg && (
          <>
            <div>
              <label
                htmlFor="vis-val-select"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Value field
              </label>
              <select
                id="vis-val-select"
                value={selectedVisual.valueField}
                onChange={(e) => onUpdateVisual(selectedVisual.id, { valueField: e.target.value })}
                className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {columns.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name} ({c.type})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="vis-agg-select"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Calculation
              </label>
              <select
                id="vis-agg-select"
                value={selectedVisual.aggregation}
                onChange={(e) =>
                  onUpdateVisual(selectedVisual.id, {
                    aggregation: e.target.value as AggregationType,
                  })
                }
                className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="sum">Sum</option>
                <option value="average">Average</option>
                <option value="count">Count</option>
                <option value="min">Min</option>
                <option value="max">Max</option>
              </select>
            </div>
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

        {/* Donut Style Toggle */}
        {selectedVisual.type === 'pie' && (
          <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
            <span>Donut style</span>
            <input
              type="checkbox"
              checked={Boolean(selectedVisual.donut)}
              onChange={(e) => onUpdateVisual(selectedVisual.id, { donut: e.target.checked })}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
          </label>
        )}

        {/* Line Chart Options */}
        {selectedVisual.type === 'line' && (
          <div className="settings-panel-line-chart-options space-y-2.5">
            <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
              <label
                htmlFor="vis-show-trend-line"
                className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Trend line
              </label>
              <button
                id="vis-show-trend-line"
                type="button"
                role="switch"
                aria-checked={Boolean(selectedVisual.showTrendLine)}
                aria-label="Trend line"
                onClick={() =>
                  onUpdateVisual(selectedVisual.id, {
                    showTrendLine: !selectedVisual.showTrendLine,
                  })
                }
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  selectedVisual.showTrendLine
                    ? 'bg-blue-600 dark:bg-blue-500'
                    : 'bg-slate-300 dark:bg-slate-600'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                    selectedVisual.showTrendLine ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div>
              <label
                htmlFor="vis-trend-line-type"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Trend line type
              </label>
              <select
                id="vis-trend-line-type"
                value={selectedVisual.trendLineType ?? 'linear'}
                onChange={(e) =>
                  onUpdateVisual(selectedVisual.id, {
                    trendLineType: e.target.value as TrendLineType,
                  })
                }
                className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="linear">Linear</option>
                <option value="exponential">Exponential</option>
                <option value="polynomial">Polynomial (2nd degree)</option>
              </select>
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

        {/* Color Palette */}
        <div>
          <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Color theme
          </span>
          <div className="grid grid-cols-3 gap-1.5">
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
