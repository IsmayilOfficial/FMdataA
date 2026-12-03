import { Filter, X } from 'lucide-react';
import { ActiveFilter, ColumnSchema } from '../types/bi';
import { getDateBucket } from '../utils/aggregator';

interface FilterBarProps {
  filters: ActiveFilter[];
  columns: ColumnSchema[];
  totalRows: number;
  filteredRowsCount: number;
  onRemoveFilterValue: (filterId: string, value: string) => void;
  onClearAll: () => void;
}

export function FilterBar({
  filters,
  columns,
  totalRows,
  filteredRowsCount,
  onRemoveFilterValue,
  onClearAll,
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
      };
    });
  });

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
              <button
                key={chip.key}
                type="button"
                onClick={() => onRemoveFilterValue(chip.filterId, chip.rawValue)}
                title={`Remove filter ${chip.field}: ${chip.displayLabel}`}
                className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-medium text-blue-800 transition-colors hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200 dark:hover:bg-blue-900/60"
              >
                <span className="text-blue-600 dark:text-blue-400">{chip.field}:</span>
                <span className="max-w-[160px] truncate">{chip.displayLabel}</span>
                <X className="h-3 w-3 shrink-0" />
              </button>
            ))}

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

      {totalRows > 0 && (
        <span className="shrink-0 text-xs text-slate-500 tabular-nums dark:text-slate-400">
          {filteredRowsCount === totalRows
            ? `${totalRows.toLocaleString()} rows`
            : `${filteredRowsCount.toLocaleString()} of ${totalRows.toLocaleString()} rows`}
        </span>
      )}
    </div>
  );
}
