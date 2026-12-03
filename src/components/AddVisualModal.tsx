import {
  BarChart2,
  BarChart3,
  Filter,
  Hash,
  LineChart,
  PieChart,
  Table2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  AggregationType,
  ColumnSchema,
  DateGranularity,
  VisualConfig,
  VisualType,
} from '../types/bi';

interface AddVisualModalProps {
  columns: ColumnSchema[];
  initialType?: VisualType;
  initialCategoryField?: string;
  initialValueField?: string;
  onClose: () => void;
  onAdd: (config: Omit<VisualConfig, 'id'>) => void;
}

const TYPE_OPTIONS: Array<{ type: VisualType; label: string; icon: typeof BarChart3 }> = [
  { type: 'kpi', label: 'KPI card', icon: Hash },
  { type: 'column', label: 'Column chart', icon: BarChart3 },
  { type: 'bar', label: 'Bar chart', icon: BarChart2 },
  { type: 'line', label: 'Line chart', icon: LineChart },
  { type: 'pie', label: 'Pie / Donut', icon: PieChart },
  { type: 'table', label: 'Table', icon: Table2 },
  { type: 'slicer', label: 'Slicer', icon: Filter },
];

export function AddVisualModal({
  columns,
  initialType = 'column',
  initialCategoryField,
  initialValueField,
  onClose,
  onAdd,
}: AddVisualModalProps) {
  const defaultCategory =
    initialCategoryField ??
    columns.find((c) => c.type !== 'number')?.name ??
    columns[0]?.name ??
    '';
  const defaultValue =
    initialValueField ??
    columns.find((c) => c.type === 'number')?.name ??
    columns[0]?.name ??
    '';

  const [type, setType] = useState<VisualType>(initialType);
  const [categoryField, setCategoryField] = useState(defaultCategory);
  const [valueField, setValueField] = useState(defaultValue);
  const [aggregation, setAggregation] = useState<AggregationType>(
    columns.find((c) => c.name === defaultValue)?.type === 'number' ? 'sum' : 'count'
  );
  const [dateGranularity, setDateGranularity] = useState<DateGranularity>('month');
  const [title, setTitle] = useState('');

  const selectedCatCol = columns.find((c) => c.name === categoryField);
  const showCategory = type !== 'kpi';
  const showDateGranularity = showCategory && selectedCatCol?.type === 'date';
  const showValueAndAgg = type !== 'slicer';

  const buildDefaultTitle = () => {
    const aggWord = aggregation.charAt(0).toUpperCase() + aggregation.slice(1);
    if (type === 'kpi') {
      return aggregation === 'count' ? `Count of ${valueField}` : `${aggWord} of ${valueField}`;
    }
    if (type === 'slicer') {
      return `Filter by ${categoryField}`;
    }
    return `${aggWord} of ${valueField} by ${categoryField}`;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalTitle = title.trim() || buildDefaultTitle();
    const defaultColSpan = type === 'kpi' ? 3 : type === 'slicer' ? 4 : 6;
    const defaultHeight = type === 'kpi' ? 180 : 320;

    onAdd({
      type,
      title: finalTitle,
      categoryField,
      valueField,
      aggregation,
      dateGranularity,
      colorPalette: type === 'pie' ? 'classic' : 'blue',
      donut: type === 'pie',
      sortMode: selectedCatCol?.type === 'date' ? 'label-asc' : 'value-desc',
      colSpan: defaultColSpan,
      height: defaultHeight,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-visual-heading"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5 shadow-lg dark:border-slate-800 dark:bg-slate-900">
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
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {TYPE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = type === opt.type;
                return (
                  <button
                    key={opt.type}
                    type="button"
                    onClick={() => setType(opt.type)}
                    aria-pressed={active}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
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

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {showCategory && (
              <div>
                <label
                  htmlFor="add-vis-cat"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {type === 'slicer' ? 'Filter field' : 'Category field'}
                </label>
                <select
                  id="add-vis-cat"
                  value={categoryField}
                  onChange={(e) => setCategoryField(e.target.value)}
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {columns.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name} ({c.type})
                    </option>
                  ))}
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
                    Value field
                  </label>
                  <select
                    id="add-vis-val"
                    value={valueField}
                    onChange={(e) => setValueField(e.target.value)}
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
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
                    htmlFor="add-vis-agg"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Calculation
                  </label>
                  <select
                    id="add-vis-agg"
                    value={aggregation}
                    onChange={(e) => setAggregation(e.target.value as AggregationType)}
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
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
