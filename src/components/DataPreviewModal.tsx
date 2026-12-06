import { ChevronDown, Plus, Table2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ColumnSchema, DataRow, isNumericColumnType } from '../types/bi';
import { computeVirtualWindow } from '../utils/virtualizer';

interface DataPreviewModalProps {
  datasetName: string;
  columns: ColumnSchema[];
  rows: DataRow[];
  onClose: () => void;
  onCreateVisual?: () => void;
}

const INITIAL_PREVIEW_LIMIT = 10;
const LOAD_MORE_STEP = 50;
const PREVIEW_ROW_HEIGHT = 33;

export function DataPreviewModal({
  datasetName,
  columns,
  rows,
  onClose,
  onCreateVisual,
}: DataPreviewModalProps) {
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_PREVIEW_LIMIT);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(420);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setVisibleLimit(INITIAL_PREVIEW_LIMIT);
    setScrollTop(0);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [datasetName, rows.length]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const updateHeight = () => {
      if (el.clientHeight > 0) setViewportHeight(el.clientHeight);
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleLimit]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const cappedCount = Math.min(visibleLimit, rows.length);
  const hasMoreRows = cappedCount < rows.length;
  const remainingRows = Math.max(0, rows.length - cappedCount);
  const nextBatchSize = Math.min(LOAD_MORE_STEP, remainingRows);

  const virtualWindow = useMemo(
    () =>
      computeVirtualWindow({
        totalCount: cappedCount,
        scrollTop,
        viewportHeight,
        rowHeight: PREVIEW_ROW_HEIGHT,
        overscan: 6,
      }),
    [cappedCount, scrollTop, viewportHeight]
  );

  const renderedRows = useMemo(
    () => rows.slice(virtualWindow.startIndex, virtualWindow.endIndex),
    [rows, virtualWindow.startIndex, virtualWindow.endIndex]
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="data-preview-heading"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-5xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Table2 className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
              <h2
                id="data-preview-heading"
                className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Data Preview
              </h2>
            </div>
            <p className="mt-1 truncate text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {datasetName} · Showing {cappedCount.toLocaleString()} of{' '}
              {rows.length.toLocaleString()} {rows.length === 1 ? 'row' : 'rows'} ·{' '}
              {columns.length} {columns.length === 1 ? 'column' : 'columns'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close data preview"
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Virtualized Table body */}
        <div className="flex min-h-0 flex-1 flex-col p-4">
          {columns.length === 0 || rows.length === 0 ? (
            <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              No rows available in the current dataset.
            </div>
          ) : (
            <div
              ref={scrollContainerRef}
              onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
              className="scrollbar-thin max-h-[54vh] min-h-0 flex-1 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800"
            >
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/95">
                  <tr>
                    <th className="w-12 border-r border-slate-200 px-3 py-2 text-center font-medium text-slate-500 tabular-nums dark:border-slate-700 dark:text-slate-400">
                      #
                    </th>
                    {columns.map((col) => (
                      <th
                        key={col.id}
                        className="border-r border-slate-200 px-3 py-2 font-medium whitespace-nowrap text-slate-700 last:border-r-0 dark:border-slate-700 dark:text-slate-200"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span>{col.name}</span>
                          <span className="text-[10px] font-normal text-slate-400 lowercase dark:text-slate-500">
                            {col.type}
                          </span>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {virtualWindow.topSpacerHeight > 0 && (
                    <tr aria-hidden="true">
                      <td
                        colSpan={columns.length + 1}
                        style={{ height: `${virtualWindow.topSpacerHeight}px`, padding: 0 }}
                      />
                    </tr>
                  )}
                  {renderedRows.map((row, idx) => {
                    const absoluteRowIndex = virtualWindow.startIndex + idx;
                    return (
                      <tr
                        key={absoluteRowIndex}
                        className="h-[33px] transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/50"
                      >
                        <td className="border-r border-slate-100 px-3 py-1.5 text-center font-mono text-[11px] text-slate-400 tabular-nums dark:border-slate-800 dark:text-slate-500">
                          {(absoluteRowIndex + 1).toLocaleString()}
                        </td>
                        {columns.map((col) => {
                          const rawVal = row[col.name];
                          const isEmpty =
                            rawVal === null ||
                            rawVal === undefined ||
                            String(rawVal).trim() === '';
                          const isNum = isNumericColumnType(col.type);
                          return (
                            <td
                              key={col.id}
                              className={`max-w-[240px] truncate border-r border-slate-100 px-3 py-1.5 last:border-r-0 dark:border-slate-800 ${
                                isNum
                                  ? 'text-right font-mono tabular-nums text-slate-900 dark:text-slate-100'
                                  : col.type === 'id'
                                    ? 'font-mono text-slate-700 dark:text-slate-300'
                                    : 'text-slate-700 dark:text-slate-300'
                              }`}
                              title={isEmpty ? undefined : String(rawVal)}
                            >
                              {isEmpty ? (
                                <span className="text-slate-400 dark:text-slate-600">—</span>
                              ) : (
                                String(rawVal)
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                  {virtualWindow.bottomSpacerHeight > 0 && (
                    <tr aria-hidden="true">
                      <td
                        colSpan={columns.length + 1}
                        style={{ height: `${virtualWindow.bottomSpacerHeight}px`, padding: 0 }}
                      />
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Progressive load controls */}
          {rows.length > INITIAL_PREVIEW_LIMIT && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {hasMoreRows
                  ? `${remainingRows.toLocaleString()} more ${remainingRows === 1 ? 'row' : 'rows'} available`
                  : `All ${rows.length.toLocaleString()} rows loaded in virtualized scroll view`}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {hasMoreRows && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setVisibleLimit((prev) => Math.min(rows.length, prev + LOAD_MORE_STEP))
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                      Load {nextBatchSize} more
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisibleLimit(rows.length)}
                      className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60"
                    >
                      View all {rows.length.toLocaleString()} rows
                    </button>
                  </>
                )}
                {visibleLimit > INITIAL_PREVIEW_LIMIT && (
                  <button
                    type="button"
                    onClick={() => {
                      setVisibleLimit(INITIAL_PREVIEW_LIMIT);
                      setScrollTop(0);
                      if (scrollContainerRef.current) {
                        scrollContainerRef.current.scrollTop = 0;
                      }
                    }}
                    className="rounded-md px-2 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    Collapse to 10
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-5 py-3 dark:border-slate-800">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Verify column types and sample values before creating visuals.
          </span>
          <div className="flex items-center gap-2">
            {onCreateVisual && (
              <button
                type="button"
                onClick={onCreateVisual}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add visual
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
