import {
  ArrowDown,
  ArrowUp,
  BarChart2,
  Check,
  Columns2,
  CopyMinus,
  Eraser,
  ListChecks,
  Replace,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CleaningStep,
  ColumnSchema,
  ColumnType,
  DataRow,
  MissingFillStrategy,
  isNumericColumnType,
} from '../types/bi';
import { analyzeDataHealth } from '../utils/dataHealth';
import { describeCleaningStep } from '../utils/dataModeling';
import {
  type ColumnDistributionProfile,
  computeColumnDistributionProfile,
  filterDataGridRows,
} from '../utils/dataProfiler';
import { computeVirtualWindow } from '../utils/virtualizer';
import { DataHealthPanel } from './DataHealthPanel';
import { FieldIcon } from './FieldIcon';

type CleaningStepDraft =
  | { type: 'remove_duplicates'; columnName?: string }
  | {
      type: 'fill_missing';
      columnName: string;
      strategy: MissingFillStrategy;
      fillValue?: string;
    }
  | { type: 'drop_missing'; columnName?: string }
  | {
      type: 'find_replace';
      columnName: string;
      findText: string;
      replaceText: string;
      exactMatch: boolean;
    }
  | {
      type: 'split_column';
      columnName: string;
      delimiter: string;
      removeOriginal?: boolean;
    }
  | { type: 'change_type'; columnName: string; newType: ColumnType }
  | { type: 'trim_whitespace'; columnName?: string }
  | { type: 'rename_column'; oldName: string; newName: string }
  | { type: 'remove_column'; columnName: string };

interface DataTabProps {
  datasetName: string;
  columns: ColumnSchema[];
  rows: DataRow[];
  cleaningSteps: CleaningStep[];
  onApplyCleaningStep: (step: CleaningStepDraft) => void;
  onApplyCleaningStepsBatch?: (steps: CleaningStepDraft[]) => void;
  onMoveCleaningStep: (stepId: string, direction: 'up' | 'down') => void;
  onRemoveCleaningStep: (stepId: string) => void;
  onClearCleaningSteps: () => void;
  onRenameColumn: (columnId: string, newName: string) => void;
  onChangeColumnType: (columnId: string, newType: ColumnType) => void;
  onRemoveColumn: (columnId: string) => void;
  onReplaceValues: (
    columnName: string,
    findText: string,
    replaceText: string,
    exactMatch: boolean
  ) => number;
  onUploadClick: () => void;
  onLoadSample: () => void;
  requestedView?: { view: 'grid' | 'health'; nonce: number };
}

const DATA_ROW_HEIGHT = 33;

export function DataTab({
  datasetName,
  columns,
  rows,
  cleaningSteps,
  onApplyCleaningStep,
  onApplyCleaningStepsBatch,
  onMoveCleaningStep,
  onRemoveCleaningStep,
  onClearCleaningSteps,
  onRenameColumn,
  onChangeColumnType,
  onRemoveColumn,
  onReplaceValues,
  onUploadClick,
  onLoadSample,
  requestedView,
}: DataTabProps) {
  const [dataView, setDataView] = useState<'grid' | 'health'>(requestedView?.view ?? 'grid');

  useEffect(() => {
    if (requestedView) {
      setDataView(requestedView.view);
    }
  }, [requestedView?.nonce, requestedView?.view]);
  const [showCleanPanel, setShowCleanPanel] = useState(true);
  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);

  // Virtual scroll state
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(520);

  // Replace values form state
  const [replaceCol, setReplaceCol] = useState<string>('');
  const [findValue, setFindValue] = useState('');
  const [newValue, setNewValue] = useState('');
  const [exactMatch, setExactMatch] = useState(true);
  const [replaceFeedback, setReplaceFeedback] = useState<string | null>(null);

  // Duplicate & trim state
  const [dedupCol, setDedupCol] = useState<string>('__all__');
  const [trimCol, setTrimCol] = useState<string>('__all__');

  // Missing values state
  const [missingCol, setMissingCol] = useState<string>('__all__');
  const [missingStrategy, setMissingStrategy] = useState<MissingFillStrategy>('custom');
  const [missingFillValue, setMissingFillValue] = useState('0');

  // Split column state
  const [splitCol, setSplitCol] = useState<string>('');
  const [splitDelimiter, setSplitDelimiter] = useState<string>(',');
  const [splitRemoveOriginal, setSplitRemoveOriginal] = useState(false);

  // Quick grid search & distribution sparklines state
  const [gridSearchQuery, setGridSearchQuery] = useState('');
  const [gridSearchCol, setGridSearchCol] = useState<string>('__all__');
  const [showDistributions, setShowDistributions] = useState(true);

  useEffect(() => {
    const el = tableScrollRef.current;
    if (!el) return;
    const updateHeight = () => {
      if (el.clientHeight > 0) setViewportHeight(el.clientHeight);
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [columns.length]);

  useEffect(() => {
    if (tableScrollRef.current) {
      tableScrollRef.current.scrollTop = 0;
    }
    setScrollTop(0);
  }, [datasetName, gridSearchQuery, gridSearchCol]);

  const filteredGridRows = useMemo(
    () => filterDataGridRows(rows, columns, gridSearchQuery, gridSearchCol),
    [rows, columns, gridSearchQuery, gridSearchCol]
  );

  const columnProfiles = useMemo(() => {
    if (!showDistributions || dataView !== 'grid') {
      return new Map<string, ColumnDistributionProfile>();
    }
    const sourceRows = gridSearchQuery.trim() ? filteredGridRows : rows;
    return new Map<string, ColumnDistributionProfile>(
      columns.map((col) => [col.id, computeColumnDistributionProfile(col, sourceRows)])
    );
  }, [showDistributions, dataView, columns, rows, filteredGridRows, gridSearchQuery]);

  const virtualWindow = useMemo(
    () =>
      computeVirtualWindow({
        totalCount: filteredGridRows.length,
        scrollTop,
        viewportHeight,
        rowHeight: DATA_ROW_HEIGHT,
        overscan: 8,
      }),
    [filteredGridRows.length, scrollTop, viewportHeight]
  );

  const visibleRows = useMemo(
    () => filteredGridRows.slice(virtualWindow.startIndex, virtualWindow.endIndex),
    [filteredGridRows, virtualWindow.startIndex, virtualWindow.endIndex]
  );

  const healthSummary = useMemo(
    () => analyzeDataHealth(columns, rows),
    [columns, rows]
  );

  const selectedReplaceColumn = useMemo(() => {
    if (replaceCol && columns.some((c) => c.name === replaceCol)) return replaceCol;
    return columns[0]?.name ?? '';
  }, [replaceCol, columns]);

  const selectedSplitColumn = useMemo(() => {
    if (splitCol && columns.some((c) => c.name === splitCol)) return splitCol;
    return columns.find((c) => c.type === 'text')?.name ?? columns[0]?.name ?? '';
  }, [splitCol, columns]);

  const selectedMissingFillColumn = useMemo(() => {
    if (missingCol !== '__all__' && columns.some((c) => c.name === missingCol)) {
      return missingCol;
    }
    return columns[0]?.name ?? '';
  }, [missingCol, columns]);

  const matchingCellCount = useMemo(() => {
    if (!selectedReplaceColumn || findValue === '') return 0;
    let count = 0;
    for (let i = 0; i < rows.length; i++) {
      const cell = rows[i][selectedReplaceColumn];
      const str = cell === null || cell === undefined ? '' : String(cell);
      if (exactMatch) {
        if (str === findValue) count++;
      } else if (str.includes(findValue)) {
        count++;
      }
    }
    return count;
  }, [rows, selectedReplaceColumn, findValue, exactMatch]);

  const startRename = (col: ColumnSchema) => {
    setEditingColId(col.id);
    setEditingName(col.name);
    setRenameError(null);
  };

  const commitRename = (col: ColumnSchema) => {
    const trimmed = editingName.trim();
    if (!trimmed) {
      setRenameError('Column name cannot be empty.');
      return;
    }
    if (trimmed !== col.name && columns.some((c) => c.name === trimmed)) {
      setRenameError(`A column named “${trimmed}” already exists.`);
      return;
    }
    if (trimmed !== col.name) {
      onRenameColumn(col.id, trimmed);
    }
    setEditingColId(null);
    setRenameError(null);
  };

  const handleApplyReplace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReplaceColumn || findValue === '') return;
    const count = onReplaceValues(selectedReplaceColumn, findValue, newValue, exactMatch);
    if (count === 0) {
      setReplaceFeedback(`No cells matched “${findValue}” in ${selectedReplaceColumn}.`);
    } else {
      setReplaceFeedback(
        `Replaced ${count} ${count === 1 ? 'value' : 'values'} in ${selectedReplaceColumn}.`
      );
      setFindValue('');
      setNewValue('');
    }
  };

  if (columns.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
        <div className="max-w-md rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
            <Upload className="h-6 w-6" />
          </div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            No data to preview
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Upload a CSV or Excel (.xlsx) file, or load the sample sales dataset to inspect rows and clean columns.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onUploadClick}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
            >
              Upload file
            </button>
            <button
              type="button"
              onClick={onLoadSample}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Load sample data
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-slate-50 dark:bg-slate-950">
      {/* Data header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            {datasetName}
          </h2>
          <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {filteredGridRows.length > 0
              ? `Rows ${(virtualWindow.startIndex + 1).toLocaleString()}–${virtualWindow.endIndex.toLocaleString()} of ${filteredGridRows.length.toLocaleString()}${
                  filteredGridRows.length !== rows.length
                    ? ` (filtered from ${rows.length.toLocaleString()})`
                    : ''
                } · ${columns.length} columns`
              : `0 matching rows (${rows.length.toLocaleString()} total) · ${columns.length} columns`}
            {cleaningSteps.length > 0 &&
              ` · ${cleaningSteps.length} cleaning ${cleaningSteps.length === 1 ? 'step' : 'steps'}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setDataView('grid')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                dataView === 'grid'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Preview & Clean
            </button>
            <button
              type="button"
              onClick={() => setDataView('health')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                dataView === 'health'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Data Health</span>
              {healthSummary.issues.length > 0 && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                  {healthSummary.issues.length}
                </span>
              )}
            </button>
          </div>
          {dataView === 'grid' && (
            <>
              <button
                type="button"
                onClick={() => setShowDistributions((prev) => !prev)}
                aria-pressed={showDistributions}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  showDistributions
                    ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <BarChart2 className="h-3.5 w-3.5" />
                Distributions
              </button>
              <button
                type="button"
                onClick={() => setShowCleanPanel((prev) => !prev)}
                aria-expanded={showCleanPanel}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  showCleanPanel
                    ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Clean data
              </button>
            </>
          )}
        </div>
      </div>

      {dataView === 'health' ? (
        <DataHealthPanel
          columns={columns}
          rows={rows}
          onApplySingleFix={(steps) => {
            if (onApplyCleaningStepsBatch) {
              onApplyCleaningStepsBatch(steps);
            } else {
              steps.forEach((s) => onApplyCleaningStep(s));
            }
          }}
          onApplyBatchFixes={(steps) => {
            if (onApplyCleaningStepsBatch) {
              onApplyCleaningStepsBatch(steps);
            } else {
              steps.forEach((s) => onApplyCleaningStep(s));
            }
          }}
        />
      ) : (
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Virtualized data grid */}
        <div className="flex min-w-0 flex-1 flex-col gap-2.5 overflow-hidden p-4">
          {/* Quick row search bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center overflow-hidden rounded-lg border border-slate-200 bg-white focus-within:border-blue-500 sm:max-w-md dark:border-slate-700 dark:bg-slate-900">
              <select
                value={gridSearchCol}
                onChange={(e) => setGridSearchCol(e.target.value)}
                aria-label="Search scope column"
                className="max-w-[130px] truncate border-r border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="__all__">All columns</option>
                {columns.map((col) => (
                  <option key={col.id} value={col.name}>
                    {col.name}
                  </option>
                ))}
              </select>
              <Search className="ml-2.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={gridSearchQuery}
                onChange={(e) => setGridSearchQuery(e.target.value)}
                placeholder={
                  gridSearchCol === '__all__'
                    ? 'Quick search across all rows…'
                    : `Search inside ${gridSearchCol}…`
                }
                aria-label="Quick search rows"
                className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
              />
              {gridSearchQuery && (
                <button
                  type="button"
                  onClick={() => setGridSearchQuery('')}
                  aria-label="Clear quick search"
                  className="mr-1.5 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {gridSearchQuery.trim() !== '' && (
              <span className="text-xs font-medium text-blue-700 tabular-nums dark:text-blue-300">
                {filteredGridRows.length.toLocaleString()} of {rows.length.toLocaleString()} matching rows
              </span>
            )}
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div
              ref={tableScrollRef}
              onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
              className="scrollbar-thin max-h-[calc(100vh-250px)] flex-1 overflow-auto"
            >
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/95">
                  <tr>
                    <th className="w-14 border-r border-slate-200 px-3 py-2 text-right align-top font-mono text-[11px] font-medium text-slate-400 dark:border-slate-700 dark:text-slate-500">
                      #
                    </th>
                    {columns.map((col) => {
                      const profile = columnProfiles.get(col.id);
                      return (
                        <th
                          key={col.id}
                          className="min-w-[152px] border-r border-slate-200 px-3 py-2 align-top font-medium text-slate-700 last:border-r-0 dark:border-slate-700 dark:text-slate-200"
                        >
                          <div className="flex items-center gap-1.5">
                            <FieldIcon type={col.type} />
                            <span className="truncate">{col.name}</span>
                            {col.isCalculated && (
                              <span className="font-mono text-[10px] text-blue-600 dark:text-blue-400">
                                fx
                              </span>
                            )}
                          </div>
                          {showDistributions && profile && (
                            <div
                              className="mt-1.5 space-y-1"
                              title={`${col.name}: ${profile.nonNullCount.toLocaleString()} values · ${profile.uniqueCount.toLocaleString()} unique${profile.missingCount > 0 ? ` · ${profile.missingCount.toLocaleString()} missing` : ''}`}
                            >
                              {profile.bins.length > 0 ? (
                                <svg
                                  viewBox="0 0 100 20"
                                  preserveAspectRatio="none"
                                  aria-label={`${col.name} distribution sparkline`}
                                  className="h-5 w-full overflow-visible"
                                >
                                  {profile.bins.map((bin, bIdx) => {
                                    const barSlot = 100 / Math.max(profile.bins.length, 1);
                                    const barW = Math.max(3, barSlot - 2);
                                    const barH = bin.count > 0 ? Math.max(2, Math.round(bin.ratio * 18)) : 1;
                                    const x = bIdx * barSlot + 1;
                                    const y = 20 - barH;
                                    return (
                                      <rect
                                        key={`${col.id}_bin_${bIdx}`}
                                        x={x}
                                        y={y}
                                        width={barW}
                                        height={barH}
                                        rx={1}
                                        className={
                                          bin.count === 0
                                            ? 'fill-slate-200 dark:fill-slate-700'
                                            : profile.kind === 'numeric'
                                              ? 'fill-blue-500/80 dark:fill-blue-400/80'
                                              : profile.kind === 'date'
                                                ? 'fill-emerald-500/80 dark:fill-emerald-400/80'
                                                : 'fill-indigo-500/75 dark:fill-indigo-400/75'
                                        }
                                      >
                                        <title>{`${bin.label}: ${bin.count.toLocaleString()} rows`}</title>
                                      </rect>
                                    );
                                  })}
                                </svg>
                              ) : (
                                <div className="h-5 text-[10px] text-slate-400">No data</div>
                              )}
                              <div className="flex items-center justify-between gap-1 font-mono text-[10px] font-normal text-slate-400 tabular-nums dark:text-slate-500">
                                <span className="truncate">{profile.leftLabel}</span>
                                <span className="shrink-0">{profile.rightLabel}</span>
                              </div>
                            </div>
                          )}
                        </th>
                      );
                    })}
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
                  {visibleRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={columns.length + 1}
                        className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                      >
                        No rows match “{gridSearchQuery}”.
                      </td>
                    </tr>
                  ) : (
                    visibleRows.map((row, idx) => {
                      const absoluteRowIndex = virtualWindow.startIndex + idx;
                      return (
                        <tr
                          key={absoluteRowIndex}
                          className="h-[33px] transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                        >
                          <td className="border-r border-slate-100 px-3 py-1.5 text-right font-mono text-[11px] text-slate-400 tabular-nums dark:border-slate-800 dark:text-slate-500">
                            {(absoluteRowIndex + 1).toLocaleString()}
                          </td>
                          {columns.map((col) => {
                            const val = row[col.name];
                            const isNum = isNumericColumnType(col.type);
                            return (
                              <td
                                key={col.id}
                                className={`max-w-[260px] truncate border-r border-slate-100 px-3 py-1.5 last:border-r-0 dark:border-slate-800 ${
                                  isNum
                                    ? 'text-right font-mono tabular-nums text-slate-800 dark:text-slate-200'
                                    : col.type === 'id'
                                      ? 'font-mono text-slate-700 dark:text-slate-300'
                                      : 'text-slate-700 dark:text-slate-300'
                                }`}
                                title={val === null || val === undefined ? '' : String(val)}
                              >
                                {val === null || val === undefined || val === '' ? (
                                  <span className="text-slate-300 dark:text-slate-600">—</span>
                                ) : (
                                  String(val)
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })
                  )}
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
          </div>
        </div>

        {/* Clean data side panel */}
        {showCleanPanel && (
          <aside
            aria-label="Clean data tools"
            className="scrollbar-thin w-full shrink-0 overflow-y-auto border-t border-slate-200 bg-white p-4 lg:w-88 lg:border-t-0 lg:border-l dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Clean data
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Apply transformations, manage missing values, split columns, or reorder applied steps.
            </p>

            {/* Applied steps list */}
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <ListChecks className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  Applied steps ({cleaningSteps.length})
                </div>
                {cleaningSteps.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearCleaningSteps}
                    className="text-[11px] font-medium text-red-600 hover:underline dark:text-red-400"
                  >
                    Clear all
                  </button>
                )}
              </div>

              {cleaningSteps.length === 0 ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  No steps recorded yet. Cleaning actions appear here so you can reorder or remove them.
                </p>
              ) : (
                <ol className="max-h-48 space-y-1.5 overflow-y-auto" aria-label="Applied cleaning steps">
                  {cleaningSteps.map((step, index) => (
                    <li
                      key={step.id}
                      className="flex items-center justify-between gap-1.5 rounded border border-slate-200 bg-white px-2 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                    >
                      <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-200">
                        <span className="mr-1 font-mono text-[10px] text-slate-400">
                          {index + 1}.
                        </span>
                        {describeCleaningStep(step)}
                      </span>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => onMoveCleaningStep(step.id, 'up')}
                          disabled={index === 0}
                          aria-label={`Move step ${index + 1} up`}
                          className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onMoveCleaningStep(step.id, 'down')}
                          disabled={index === cleaningSteps.length - 1}
                          aria-label={`Move step ${index + 1} down`}
                          className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveCleaningStep(step.id)}
                          aria-label={`Remove step ${index + 1}`}
                          className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            {/* Trim whitespace & Remove duplicates */}
            <div className="mt-4 space-y-3 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  Trim whitespace
                </div>
                <div className="flex gap-1.5">
                  <select
                    aria-label="Column to trim whitespace"
                    value={trimCol}
                    onChange={(e) => setTrimCol(e.target.value)}
                    className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="__all__">All columns</option>
                    {columns.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      onApplyCleaningStep({
                        type: 'trim_whitespace',
                        columnName: trimCol === '__all__' ? undefined : trimCol,
                      })
                    }
                    className="shrink-0 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Trim
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <CopyMinus className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  Remove duplicates
                </div>
                <div className="flex gap-1.5">
                  <select
                    aria-label="Column scope for duplicate removal"
                    value={dedupCol}
                    onChange={(e) => setDedupCol(e.target.value)}
                    className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="__all__">All columns</option>
                    {columns.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      onApplyCleaningStep({
                        type: 'remove_duplicates',
                        columnName: dedupCol === '__all__' ? undefined : dedupCol,
                      })
                    }
                    className="shrink-0 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Dedupe
                  </button>
                </div>
              </div>
            </div>

            {/* Missing values section */}
            <div className="mt-4 space-y-2.5 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Eraser className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                Missing values
              </div>

              <select
                aria-label="Column for missing values"
                value={missingCol}
                onChange={(e) => setMissingCol(e.target.value)}
                className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="__all__">Any column (drop rows)</option>
                {columns.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-2 gap-1.5">
                <select
                  aria-label="Fill missing strategy"
                  value={missingStrategy}
                  onChange={(e) =>
                    setMissingStrategy(e.target.value as MissingFillStrategy)
                  }
                  className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="custom">Custom value</option>
                  <option value="forward_fill">Fill down</option>
                  <option value="mean_or_zero">Mean / 0</option>
                </select>
                <input
                  type="text"
                  aria-label="Fill value"
                  disabled={missingStrategy !== 'custom'}
                  value={missingFillValue}
                  onChange={(e) => setMissingFillValue(e.target.value)}
                  placeholder="Value"
                  className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!selectedMissingFillColumn}
                  onClick={() => {
                    if (!selectedMissingFillColumn) return;
                    onApplyCleaningStep({
                      type: 'fill_missing',
                      columnName: selectedMissingFillColumn,
                      strategy: missingStrategy,
                      fillValue:
                        missingStrategy === 'custom' ? missingFillValue : undefined,
                    });
                  }}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Fill missing
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onApplyCleaningStep({
                      type: 'drop_missing',
                      columnName: missingCol === '__all__' ? undefined : missingCol,
                    })
                  }
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Drop rows
                </button>
              </div>
            </div>

            {/* Split column section */}
            <div className="mt-4 space-y-2.5 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Columns2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                Split column
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <select
                  aria-label="Column to split"
                  value={selectedSplitColumn}
                  onChange={(e) => setSplitCol(e.target.value)}
                  className="col-span-2 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {columns.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  aria-label="Split delimiter"
                  value={splitDelimiter}
                  onChange={(e) => setSplitDelimiter(e.target.value)}
                  placeholder=","
                  className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-center font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <input
                  type="checkbox"
                  checked={splitRemoveOriginal}
                  onChange={(e) => setSplitRemoveOriginal(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                Remove original column
              </label>

              <button
                type="button"
                disabled={!selectedSplitColumn || splitDelimiter === ''}
                onClick={() => {
                  if (!selectedSplitColumn || splitDelimiter === '') return;
                  onApplyCleaningStep({
                    type: 'split_column',
                    columnName: selectedSplitColumn,
                    delimiter: splitDelimiter,
                    removeOriginal: splitRemoveOriginal,
                  });
                }}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Split column
              </button>
            </div>

            {/* Replace values section */}
            <form
              onSubmit={handleApplyReplace}
              className="mt-4 space-y-3 border-b border-slate-200 pb-5 dark:border-slate-800"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Replace className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                Find & replace
              </div>

              <div>
                <label
                  htmlFor="replace-col-select"
                  className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Column
                </label>
                <select
                  id="replace-col-select"
                  value={selectedReplaceColumn}
                  onChange={(e) => {
                    setReplaceCol(e.target.value);
                    setReplaceFeedback(null);
                  }}
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {columns.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="replace-find-input"
                    className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Find value
                  </label>
                  <input
                    id="replace-find-input"
                    type="text"
                    value={findValue}
                    onChange={(e) => {
                      setFindValue(e.target.value);
                      setReplaceFeedback(null);
                    }}
                    placeholder="e.g. U.S."
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="replace-with-input"
                    className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Replace with
                  </label>
                  <input
                    id="replace-with-input"
                    type="text"
                    value={newValue}
                    onChange={(e) => setNewValue(e.target.value)}
                    placeholder="e.g. United States"
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <input
                  type="checkbox"
                  checked={exactMatch}
                  onChange={(e) => setExactMatch(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                Match entire cell value
              </label>

              {findValue !== '' && (
                <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  {matchingCellCount.toLocaleString()} matching {matchingCellCount === 1 ? 'row' : 'rows'} found
                </p>
              )}

              <button
                type="submit"
                disabled={findValue === '' || matchingCellCount === 0}
                className="w-full rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Replace values
              </button>

              {replaceFeedback && (
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {replaceFeedback}
                </p>
              )}
            </form>

            {/* Columns management */}
            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Columns ({columns.length})
                </span>
                <span className="text-[11px] text-slate-400">Click name to rename</span>
              </div>

              {renameError && (
                <p className="mb-2 rounded-md bg-red-50 px-2.5 py-1.5 text-xs text-red-700 dark:bg-red-950/60 dark:text-red-300">
                  {renameError}
                </p>
              )}

              <ul className="space-y-2" role="list">
                {columns.map((col) => (
                  <li
                    key={col.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      {editingColId === col.id ? (
                        <div className="flex flex-1 items-center gap-1">
                          <input
                            type="text"
                            value={editingName}
                            autoFocus
                            onChange={(e) => setEditingName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitRename(col);
                              if (e.key === 'Escape') {
                                setEditingColId(null);
                                setRenameError(null);
                              }
                            }}
                            aria-label={`Rename column ${col.name}`}
                            className="w-full rounded border border-blue-500 bg-white px-2 py-1 text-xs text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => commitRename(col)}
                            aria-label="Save column name"
                            className="rounded bg-blue-600 p-1 text-white hover:bg-blue-700"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startRename(col)}
                          title="Click to rename column"
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-medium text-slate-800 hover:text-blue-600 dark:text-slate-200 dark:hover:text-blue-400"
                        >
                          <FieldIcon type={col.type} />
                          <span className="truncate">{col.name}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onRemoveColumn(col.id)}
                        disabled={columns.length <= 1 || Boolean(col.isCalculated)}
                        aria-label={`Remove column ${col.name}`}
                        title={
                          col.isCalculated
                            ? 'Manage calculated columns in Model tab'
                            : columns.length <= 1
                              ? 'Keep at least one column'
                              : `Remove ${col.name}`
                        }
                        className="rounded p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <label
                        htmlFor={`type-${col.id}`}
                        className="text-[11px] text-slate-500 dark:text-slate-400"
                      >
                        Data type
                      </label>
                      <select
                        id={`type-${col.id}`}
                        value={col.type}
                        disabled={Boolean(col.isCalculated)}
                        onChange={(e) => onChangeColumnType(col.id, e.target.value as ColumnType)}
                        className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <option value="text">Text</option>
                        <option value="number">Number</option>
                        <option value="currency">Currency</option>
                        <option value="percentage">Percentage</option>
                        <option value="date">Date</option>
                        <option value="boolean">Boolean</option>
                        <option value="id">ID / Key</option>
                      </select>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        )}
      </div>
      )}
    </div>
  );
}
