import {
  Activity,
  BarChart2,
  BarChart3,
  CircleDot,
  Filter,
  Gauge,
  Grid3x3,
  Hash,
  Layers,
  LayoutGrid,
  LineChart,
  PieChart,
  SlidersHorizontal,
  Table2,
  TrendingUp,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  AggregationType,
  ColumnSchema,
  DateGranularity,
  MeasureDef,
  VisualConfig,
  VisualType,
  isNumericColumnType,
} from '../types/bi';
import { buildDefaultVisualLayoutForType } from '../utils/askDataSchema';

interface AddVisualModalProps {
  columns: ColumnSchema[];
  measures?: MeasureDef[];
  initialType?: VisualType;
  initialCategoryField?: string;
  initialValueField?: string;
  onClose: () => void;
  onAdd: (config: Omit<VisualConfig, 'id'>) => void;
}

const TYPE_OPTIONS: Array<{ type: VisualType; label: string; icon: typeof BarChart3 }> = [
  { type: 'kpi', label: 'KPI card', icon: Hash },
  { type: 'column', label: 'Column chart', icon: BarChart3 },
  { type: 'stacked_column', label: 'Stacked col', icon: Layers },
  { type: 'bar', label: 'Bar chart', icon: BarChart2 },
  { type: 'line', label: 'Line chart', icon: LineChart },
  { type: 'combo', label: 'Combo', icon: TrendingUp },
  { type: 'scatter', label: 'Scatter', icon: CircleDot },
  { type: 'pie', label: 'Pie / Donut', icon: PieChart },
  { type: 'heatmap', label: 'Heatmap', icon: Grid3x3 },
  { type: 'treemap', label: 'Treemap', icon: LayoutGrid },
  { type: 'waterfall', label: 'Waterfall', icon: Activity },
  { type: 'funnel', label: 'Funnel', icon: SlidersHorizontal },
  { type: 'gauge', label: 'Gauge', icon: Gauge },
  { type: 'table', label: 'Table', icon: Table2 },
  { type: 'slicer', label: 'Slicer', icon: Filter },
];

export function AddVisualModal({
  columns,
  measures = [],
  initialType = 'column',
  initialCategoryField,
  initialValueField,
  onClose,
  onAdd,
}: AddVisualModalProps) {
  const defaultCategory =
    initialCategoryField ??
    columns.find((c) => !isNumericColumnType(c.type) && c.type !== 'id')?.name ??
    columns.find((c) => !isNumericColumnType(c.type))?.name ??
    columns[0]?.name ??
    '';
  const defaultSecondaryCategory =
    columns.find(
      (c) =>
        c.name !== defaultCategory &&
        !isNumericColumnType(c.type) &&
        c.type !== 'id'
    )?.name ??
    columns.find((c) => c.name !== defaultCategory && !isNumericColumnType(c.type))?.name ??
    columns.find((c) => c.name !== defaultCategory)?.name ??
    defaultCategory;
  const defaultValue =
    initialValueField ??
    columns.find((c) => isNumericColumnType(c.type))?.name ??
    columns[0]?.name ??
    '';
  const defaultSecondaryValue =
    columns.find((c) => isNumericColumnType(c.type) && c.name !== defaultValue)?.name ??
    defaultValue;

  const [type, setType] = useState<VisualType>(initialType);
  const [categoryField, setCategoryField] = useState(defaultCategory);
  const [secondaryCategoryField, setSecondaryCategoryField] = useState(defaultSecondaryCategory);
  const [valueField, setValueField] = useState(defaultValue);
  const [secondaryValueField, setSecondaryValueField] = useState(defaultSecondaryValue);
  const defaultValueType = columns.find((c) => c.name === defaultValue)?.type ?? 'text';
  const [aggregation, setAggregation] = useState<AggregationType>(
    isNumericColumnType(defaultValueType) ? 'sum' : 'count'
  );
  const [dateGranularity, setDateGranularity] = useState<DateGranularity>('month');
  const [heatmapMode, setHeatmapMode] = useState<'matrix' | 'correlation'>('matrix');
  const [title, setTitle] = useState('');

  const categoricalCols = useMemo(
    () => columns.filter((c) => !isNumericColumnType(c.type)),
    [columns]
  );
  const numericCols = useMemo(
    () => columns.filter((c) => isNumericColumnType(c.type)),
    [columns]
  );

  const selectedCatCol = columns.find((c) => c.name === categoryField);
  const selectedSecondaryCol = columns.find((c) => c.name === secondaryCategoryField);
  const isCorrelationHeatmap = type === 'heatmap' && heatmapMode === 'correlation';
  const showCategory = type !== 'kpi' && type !== 'gauge' && !isCorrelationHeatmap;
  const showSecondaryCategory =
    (type === 'heatmap' && !isCorrelationHeatmap) || type === 'stacked_column';
  const showSecondaryValue = type === 'combo' || type === 'scatter';
  const hasDateColumn = columns.some((c) => c.type === 'date');
  const showDateGranularity =
    !isCorrelationHeatmap &&
    ((type === 'kpi' && hasDateColumn) ||
      (showCategory &&
        (selectedCatCol?.type === 'date' ||
          (showSecondaryCategory && selectedSecondaryCol?.type === 'date'))));
  const showValueAndAgg = type !== 'slicer' && !isCorrelationHeatmap;

  const isMeasureSelected = measures.some((m) => m.name === valueField);

  const buildDefaultTitle = () => {
    if (isCorrelationHeatmap) return 'Numeric correlation matrix';
    const aggWord =
      aggregation === 'distinct_count'
        ? 'Distinct count'
        : aggregation.charAt(0).toUpperCase() + aggregation.slice(1);
    const valTitle = isMeasureSelected
      ? valueField
      : aggregation === 'count'
        ? `Count of ${valueField}`
        : `${aggWord} of ${valueField}`;
    if (type === 'kpi' || type === 'gauge') {
      return valTitle;
    }
    if (type === 'slicer') {
      return `Filter by ${categoryField}`;
    }
    if (type === 'heatmap') {
      return `${valTitle} (${categoryField} × ${secondaryCategoryField})`;
    }
    if (type === 'stacked_column') {
      return `${valTitle} by ${categoryField} & ${secondaryCategoryField}`;
    }
    if (type === 'combo') {
      return `${valueField} & ${secondaryValueField} by ${categoryField}`;
    }
    if (type === 'scatter') {
      return `${valueField} vs ${secondaryValueField}`;
    }
    if (type === 'waterfall') {
      return `${valTitle} bridge by ${categoryField}`;
    }
    if (type === 'funnel') {
      return `${valTitle} funnel`;
    }
    return `${valTitle} by ${categoryField}`;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalTitle = title.trim() || buildDefaultTitle();
    const layout = buildDefaultVisualLayoutForType(type);

    onAdd({
      type,
      title: finalTitle,
      categoryField,
      secondaryCategoryField:
        showSecondaryCategory ? secondaryCategoryField : undefined,
      valueField,
      secondaryValueField: showSecondaryValue ? secondaryValueField : undefined,
      aggregation,
      dateGranularity,
      heatmapMode: type === 'heatmap' ? heatmapMode : undefined,
      colorPalette: 'theme',
      donut: type === 'pie',
      sortMode:
        selectedCatCol?.type === 'date' || type === 'waterfall' ? 'label-asc' : 'value-desc',
      colSpan: layout.colSpan,
      height: layout.height,
    });
  };

  const renderHeatmapAxisOptions = () => {
    const nonCatCols = columns.filter((c) => isNumericColumnType(c.type));
    if (categoricalCols.length === 0) {
      return columns.map((c) => (
        <option key={c.id} value={c.name}>
          {c.name} ({c.type})
        </option>
      ));
    }
    return (
      <>
        <optgroup label="Categorical fields">
          {categoricalCols.map((c) => (
            <option key={c.id} value={c.name}>
              {c.name} ({c.type})
            </option>
          ))}
        </optgroup>
        {nonCatCols.length > 0 && (
          <optgroup label="Other fields">
            {nonCatCols.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name} ({c.type})
              </option>
            ))}
          </optgroup>
        )}
      </>
    );
  };

  const renderMetricOptions = () => {
    const nonNumCols = columns.filter((c) => !isNumericColumnType(c.type));
    if (numericCols.length === 0 && measures.length === 0) {
      return columns.map((c) => (
        <option key={c.id} value={c.name}>
          {c.name} ({c.type})
        </option>
      ));
    }
    return (
      <>
        {measures.length > 0 && (
          <optgroup label="Measures">
            {measures.map((m) => (
              <option key={m.id} value={m.name}>
                {m.name} (measure)
              </option>
            ))}
          </optgroup>
        )}
        {numericCols.length > 0 && (
          <optgroup label="Numeric fields">
            {numericCols.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name} ({c.type})
              </option>
            ))}
          </optgroup>
        )}
        {nonNumCols.length > 0 && (
          <optgroup label="Other fields (use Count)">
            {nonNumCols.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name} ({c.type})
              </option>
            ))}
          </optgroup>
        )}
      </>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-visual-heading"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-lg dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <h2
            id="add-visual-heading"
            className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            Add a visual
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Visual type
            </span>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {TYPE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = type === opt.type;
                return (
                  <button
                    key={opt.type}
                    type="button"
                    onClick={() => setType(opt.type)}
                    aria-pressed={active}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-950/60 dark:text-blue-200'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {type === 'heatmap' && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setHeatmapMode('matrix')}
                aria-pressed={heatmapMode === 'matrix'}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                  heatmapMode === 'matrix'
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-950/60 dark:text-blue-200'
                    : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                Category Matrix
              </button>
              <button
                type="button"
                onClick={() => setHeatmapMode('correlation')}
                aria-pressed={heatmapMode === 'correlation'}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                  heatmapMode === 'correlation'
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-950/60 dark:text-blue-200'
                    : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                Correlation Matrix
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {showCategory && (
              <div>
                <label
                  htmlFor="add-vis-cat"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {type === 'slicer'
                    ? 'Filter field'
                    : type === 'heatmap'
                      ? 'Row axis (categorical)'
                      : type === 'scatter'
                        ? 'Point group / label'
                        : 'Category field'}
                </label>
                <select
                  id="add-vis-cat"
                  value={categoryField}
                  onChange={(e) => setCategoryField(e.target.value)}
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {type === 'heatmap'
                    ? renderHeatmapAxisOptions()
                    : columns.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name} ({c.type})
                        </option>
                      ))}
                </select>
              </div>
            )}

            {showSecondaryCategory && (
              <div>
                <label
                  htmlFor="add-vis-cat-secondary"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {type === 'stacked_column'
                    ? 'Stack series field'
                    : 'Column axis (categorical)'}
                </label>
                <select
                  id="add-vis-cat-secondary"
                  value={secondaryCategoryField}
                  onChange={(e) => setSecondaryCategoryField(e.target.value)}
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {renderHeatmapAxisOptions()}
                </select>
              </div>
            )}

            {showDateGranularity && (
              <div>
                <label
                  htmlFor="add-vis-granularity"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Date hierarchy
                </label>
                <select
                  id="add-vis-granularity"
                  value={dateGranularity}
                  onChange={(e) => setDateGranularity(e.target.value as DateGranularity)}
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="year">Year</option>
                  <option value="quarter">Quarter</option>
                  <option value="month">Month</option>
                  <option value="full">Full date</option>
                </select>
              </div>
            )}

            {showValueAndAgg && (
              <>
                <div>
                  <label
                    htmlFor="add-vis-val"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    {type === 'heatmap'
                      ? 'Value intensity (numeric)'
                      : type === 'scatter'
                        ? 'X-axis metric'
                        : type === 'combo'
                          ? 'Bar series metric'
                          : 'Value field'}
                  </label>
                  <select
                    id="add-vis-val"
                    value={valueField}
                    onChange={(e) => setValueField(e.target.value)}
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {renderMetricOptions()}
                  </select>
                </div>

                {showSecondaryValue && (
                  <div>
                    <label
                      htmlFor="add-vis-val-secondary"
                      className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {type === 'scatter' ? 'Y-axis metric' : 'Line series metric'}
                    </label>
                    <select
                      id="add-vis-val-secondary"
                      value={secondaryValueField}
                      onChange={(e) => setSecondaryValueField(e.target.value)}
                      className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      {renderMetricOptions()}
                    </select>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="add-vis-agg"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Calculation
                  </label>
                  <select
                    id="add-vis-agg"
                    value={aggregation}
                    disabled={isMeasureSelected}
                    title={
                      isMeasureSelected
                        ? 'Calculation is defined by the selected measure formula'
                        : undefined
                    }
                    onChange={(e) => setAggregation(e.target.value as AggregationType)}
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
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
          </div>

          <div>
            <label
              htmlFor="add-vis-title"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Title (optional)
            </label>
            <input
              id="add-vis-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={buildDefaultTitle()}
              className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              Add to dashboard
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
