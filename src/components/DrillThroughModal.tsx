import { Download, Search, Table2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { ColumnSchema, DataRow, VisualConfig } from '../types/bi';
import { exportFilteredCsv } from '../utils/exporters';

interface DrillThroughModalProps {
  visual: VisualConfig;
  columns: ColumnSchema[];
  rows: DataRow[];
  onClose: () => void;
}

const PAGE_SIZE = 50;

export function DrillThroughModal({
  visual,
  columns,
  rows,
  onClose,
}: DrillThroughModalProps) {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      columns.some((col) => {
        const val = row[col.name];
        return val !== null && val !== undefined && String(val).toLowerCase().includes(q);
      })
    );
  }, [rows, columns, query]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const visibleRows = filteredRows.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  // Highlight relevant chart fields first for easier inspection
  const orderedColumns = useMemo(() => {
    const prioritized = new Set(
      [
        visual.categoryField,
        visual.secondaryCategoryField,
        visual.valueField,
        visual.secondaryValueField,
      ].filter(Boolean)
    );
    return [
      ...columns.filter((c) => prioritized.has(c.name)),
      ...columns.filter((c) => !prioritized.has(c.name)),
    ];
  }, [columns, visual]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${t('Underlying rows', 'Əsas sətirlər')}: ${visual.title}`}
        className="flex max-h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
              <Table2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('Underlying rows', 'Əsas sətirlər')} — {visual.title}
              </h2>
              <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {filteredRows.length.toLocaleString()} {t('matching rows', 'uyğun sətir')} ·{' '}
                {columns.length} {t('columns', 'sütun')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
                placeholder={t('Search rows…', 'Sətirlərdə axtar…')}
                className="w-48 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-2.5 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none sm:w-56 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <button
              type="button"
              disabled={filteredRows.length === 0}
              onClick={() => exportFilteredCsv(orderedColumns, filteredRows, `${visual.title}-rows`)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t('Export CSV', 'CSV ixrac')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('Close drill-through', 'Cədvəli bağla')}
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Table body */}
        <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
          {visibleRows.length === 0 ? (
            <div className="flex h-48 items-center justify-center text-xs text-slate-500 dark:text-slate-400">
              {t('No matching rows found.', 'Uyğun sətir tapılmadı.')}
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-100 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <tr>
                  <th className="w-12 border-b border-slate-200 px-3 py-2 text-right font-mono dark:border-slate-700">
                    #
                  </th>
                  {orderedColumns.map((col) => {
                    const isChartField =
                      col.name === visual.categoryField ||
                      col.name === visual.secondaryCategoryField ||
                      col.name === visual.valueField ||
                      col.name === visual.secondaryValueField;
                    return (
                      <th
                        key={col.id}
                        className={`border-b border-slate-200 px-3 py-2 whitespace-nowrap dark:border-slate-700 ${
                          isChartField ? 'text-blue-700 dark:text-blue-300' : ''
                        }`}
                      >
                        {col.name}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleRows.map((row, idx) => {
                  const rowNum = safePage * PAGE_SIZE + idx + 1;
                  return (
                    <tr
                      key={rowNum}
                      className="bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/60"
                    >
                      <td className="px-3 py-1.5 text-right font-mono text-[11px] text-slate-400 tabular-nums">
                        {rowNum}
                      </td>
                      {orderedColumns.map((col) => {
                        const raw = row[col.name];
                        const display =
                          raw === null || raw === undefined || raw === '' ? '—' : String(raw);
                        return (
                          <td
                            key={col.id}
                            className="max-w-[240px] truncate px-3 py-1.5 text-slate-700 dark:text-slate-200"
                            title={display}
                          >
                            {display}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          <span className="tabular-nums">
            {t('Page', 'Səhifə')} {safePage + 1} / {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"
            >
              {t('Previous', 'Əvvəlki')}
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"
            >
              {t('Next', 'Növbəti')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
