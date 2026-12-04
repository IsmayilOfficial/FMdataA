import { Filter, Globe, TrendingUp, X } from 'lucide-react';
import { ActiveFilter, ColumnSchema } from '../types/bi';
import { getDateBucket } from '../utils/aggregator';

interface FilterBarProps {
  filters: ActiveFilter[];
  columns: ColumnSchema[];
  totalRows: number;
  filteredRowsCount: number;
  onRemoveFilterValue: (filterId: string, value: string) => void;
  onToggleFilterGlobal: (filterId: string) => void;
  onToggleAllGlobal: (isGlobal: boolean) => void;
  onClearAll: () => void;
  onRunTrendAnalysis: () => void;
}

export function FilterBar({
  filters,
  columns,
  totalRows,
  filteredRowsCount,
  onRemoveFilterValue,
  onToggleFilterGlobal,
  onToggleAllGlobal,
  onClearAll,
  onRunTrendAnalysis,
}: FilterBarProps) {
  const colMap = new Map(columns.map((c) => [c.name, c]));

  const chips = filters.flatMap((filter) => {
    const col = colMap.get(filter.field);
    return filter.values.map((val) => {
      const displayLabel =
        col?.type === 'date' ? getDateBucket(val, filter.granularity).label : val;
      return {
        key: `${filter.id}__${val}`,
        filterId: filter.id,
        field: filter.field,
        rawValue: val,
        displayLabel,
        isGlobal: Boolean(filter.isGlobal),
      };
    });
  });

  const hasActiveFilters = filters.length > 0;
  const allGlobal = hasActiveFilters && filters.every((f) => Boolean(f.isGlobal));

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
          <Filter className="h-3.5 w-3.5 shrink-0" />
          <span>Filters</span>
        </span>

        {chips.length === 0 ? (
          <span className="text-xs text-slate-400 dark:text-slate-500">
            Click any bar, slice, point, table row, or slicer item to cross-filter this page.
          </span>
        ) : (
          <>
            {chips.map((chip) => (
              <span
                key={chip.key}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                  chip.isGlobal
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200'
                    : 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onToggleFilterGlobal(chip.filterId)}
                  aria-pressed={chip.isGlobal}
                  title={
                    chip.isGlobal
                      ? 'Global filter (applied to all pages) — click to limit to current page'
                      : 'Page filter — click to apply globally to all pages'
                  }
                  aria-label={`Toggle global scope for ${chip.field}: ${chip.displayLabel}`}
                  className={`rounded p-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 ${
                    chip.isGlobal
                      ? 'text-indigo-600 hover:bg-indigo-100 dark:text-indigo-300 dark:hover:bg-indigo-900/60'
                      : 'text-blue-400 hover:bg-blue-100 hover:text-blue-700 dark:text-blue-400/70 dark:hover:bg-blue-900/60 dark:hover:text-blue-200'
                  }`}
                >
                  <Globe className="h-3 w-3 shrink-0" />
                </button>
                <span
                  className={
                    chip.isGlobal
                      ? 'text-indigo-600 dark:text-indigo-300'
                      : 'text-blue-600 dark:text-blue-400'
                  }
                >
                  {chip.field}:
                </span>
                <span className="max-w-[160px] truncate">{chip.displayLabel}</span>
                <button
                  type="button"
                  onClick={() => onRemoveFilterValue(chip.filterId, chip.rawValue)}
                  title={`Remove filter ${chip.field}: ${chip.displayLabel}`}
                  aria-label={`Remove filter ${chip.field}: ${chip.displayLabel}`}
                  className="rounded p-0.5 transition-colors hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-1 dark:hover:bg-white/10"
                >
                  <X className="h-3 w-3 shrink-0" />
                </button>
              </span>
            ))}

            <button
              type="button"
              role="switch"
              aria-checked={allGlobal}
              onClick={() => onToggleAllGlobal(!allGlobal)}
              title={
                allGlobal
                  ? 'Active filters apply globally to all pages'
                  : 'Apply active filters globally across all report pages'
              }
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                allGlobal
                  ? 'border-indigo-500 bg-indigo-600 text-white hover:bg-indigo-700 dark:border-indigo-500 dark:bg-indigo-600 dark:hover:bg-indigo-500'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Globe className="h-3 w-3 shrink-0" />
              <span>Global</span>
            </button>

            <button
              type="button"
              onClick={onClearAll}
              className="rounded-md px-2 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              Clear all
            </button>
          </>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-3">
        {totalRows > 0 && (
          <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {filteredRowsCount === totalRows
              ? `${totalRows.toLocaleString()} rows`
              : `${filteredRowsCount.toLocaleString()} of ${totalRows.toLocaleString()} rows`}
          </span>
        )}
        <button
          type="button"
          onClick={onRunTrendAnalysis}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60"
        >
          <TrendingUp className="h-3.5 w-3.5" />
          Trend analysis
        </button>
      </div>
    </div>
  );
}
