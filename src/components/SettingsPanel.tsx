import {
  BarChart2,
  BarChart3,
  Filter,
  Hash,
  LineChart as LineChartIcon,
  PieChart as PieChartIcon,
  Table2,
} from 'lucide-react';
import {
  AggregationType,
  ColumnSchema,
  DateGranularity,
  SortMode,
  VisualConfig,
  VisualType,
} from '../types/bi';
import { COLOR_PALETTES } from '../utils/palettes';

interface SettingsPanelProps {
  selectedVisual: VisualConfig | null;
  columns: ColumnSchema[];
  onUpdateVisual: (visualId: string, patch: Partial<VisualConfig>) => void;
  onQuickCreateVisual: (type: VisualType) => void;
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
          <div className="settings-panel-line-chart-options">
            <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
              <span>Smoothed trend line</span>
              <input
                type="checkbox"
                checked={Boolean(selectedVisual.trendLine)}
                onChange={(e) =>
                  onUpdateVisual(selectedVisual.id, { trendLine: e.target.checked })
                }
                aria-label="Smoothed trend line"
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
                onChange={(e) =>
                  onUpdateVisual(selectedVisual.id, { colSpan: Number(e.target.value) })
                }
                className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {WIDTH_OPTIONS.map((w) => (
                  <option key={w.cols} value={w.cols}>
                    {w.label}
                  </option>
                ))}
              </select>
            </div>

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
      </div>
    </aside>
  );
}
