import { Plus, Search, Sigma } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ColumnSchema, MeasureDef } from '../types/bi';
import { FieldIcon } from './FieldIcon';

interface FieldsPanelProps {
  datasetName: string;
  columns: ColumnSchema[];
  measures?: MeasureDef[];
  rowCount: number;
  onQuickAddField: (column: ColumnSchema) => void;
  onQuickAddMeasure?: (measure: MeasureDef) => void;
  onUploadClick: () => void;
  onLoadSample: () => void;
}

export function FieldsPanel({
  datasetName,
  columns,
  measures = [],
  rowCount,
  onQuickAddField,
  onQuickAddMeasure,
  onUploadClick,
  onLoadSample,
}: FieldsPanelProps) {
  const [query, setQuery] = useState('');

  const filteredColumns = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return columns;
    return columns.filter((col) => col.name.toLowerCase().includes(q));
  }, [columns, query]);

  const filteredMeasures = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return measures;
    return measures.filter((m) => m.name.toLowerCase().includes(q));
  }, [measures, query]);

  return (
    <aside
      aria-label="Data fields"
      className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Fields
          </h2>
          {columns.length > 0 && (
            <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {columns.length + measures.length}
            </span>
          )}
        </div>
        {columns.length > 0 ? (
          <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400" title={datasetName}>
            {datasetName} · <span className="tabular-nums">{rowCount.toLocaleString()}</span> rows
          </p>
        ) : (
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            No data loaded yet
          </p>
        )}
      </div>

      {columns.length > 0 ? (
        <>
          <div className="border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find a field"
                aria-label="Find a field"
                className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pr-2.5 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400 dark:focus:bg-slate-800"
              />
            </div>
          </div>

          <div className="scrollbar-thin flex-1 overflow-y-auto px-2 py-2">
            {filteredColumns.length === 0 && filteredMeasures.length === 0 ? (
              <p className="px-2 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                No fields match “{query}”.
              </p>
            ) : (
              <div className="space-y-3">
                {filteredMeasures.length > 0 && (
                  <div>
                    <div className="px-2.5 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                      Measures
                    </div>
                    <ul className="space-y-0.5" role="list">
                      {filteredMeasures.map((m) => (
                        <li key={m.id}>
                          <button
                            type="button"
                            onClick={() => onQuickAddMeasure?.(m)}
                            title={`Add a visual using measure ${m.name}`}
                            className="group flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium text-blue-700 transition-colors hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/50"
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <Sigma className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{m.name}</span>
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5">
                              <span className="font-mono text-[10px] font-normal opacity-75">
                                calc
                              </span>
                              <Plus className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {filteredColumns.length > 0 && (
                  <ul className="space-y-0.5" role="list">
                    {filteredColumns.map((col) => (
                      <li key={col.id}>
                        <button
                          type="button"
                          onClick={() => onQuickAddField(col)}
                          title={`Add a visual using ${col.name}`}
                          className="group flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <FieldIcon type={col.type} />
                            <span className="truncate">{col.name}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5">
                            <span className="text-[11px] font-normal text-slate-400 capitalize dark:text-slate-500">
                              {col.isCalculated ? 'fx' : col.type}
                            </span>
                            <Plus className="h-3.5 w-3.5 text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 dark:text-slate-500" />
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center px-4 py-8 text-center">
          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Upload a CSV or Excel file to see your fields here.
          </p>
          <div className="mt-4 flex w-full flex-col gap-2">
            <button
              type="button"
              onClick={onUploadClick}
              className="w-full rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700"
            >
              Upload file
            </button>
            <button
              type="button"
              onClick={onLoadSample}
              className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Load sample data
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
