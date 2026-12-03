import { Check, Replace, SlidersHorizontal, Trash2, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ColumnSchema, ColumnType, DataRow } from '../types/bi';
import { FieldIcon } from './FieldIcon';

interface DataTabProps {
  datasetName: string;
  columns: ColumnSchema[];
  rows: DataRow[];
  onRenameColumn: (columnId: string, newName: string) => void;
  onChangeColumnType: (columnId: string, newType: ColumnType) => void;
  onRemoveColumn: (columnId: string) => void;
  onReplaceValues: (columnName: string, findText: string, replaceText: string, exactMatch: boolean) => number;
  onUploadClick: () => void;
  onLoadSample: () => void;
}

export function DataTab({
  datasetName,
  columns,
  rows,
  onRenameColumn,
  onChangeColumnType,
  onRemoveColumn,
  onReplaceValues,
  onUploadClick,
  onLoadSample,
}: DataTabProps) {
  const [showCleanPanel, setShowCleanPanel] = useState(true);
  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);

  // Replace values form state
  const [replaceCol, setReplaceCol] = useState<string>('');
  const [findValue, setFindValue] = useState('');
  const [newValue, setNewValue] = useState('');
  const [exactMatch, setExactMatch] = useState(true);
  const [replaceFeedback, setReplaceFeedback] = useState<string | null>(null);

  const selectedReplaceColumn = useMemo(() => {
    if (replaceCol && columns.some((c) => c.name === replaceCol)) return replaceCol;
    return columns[0]?.name ?? '';
  }, [replaceCol, columns]);

  const previewRows = useMemo(() => rows.slice(0, 100), [rows]);

  const matchingCellCount = useMemo(() => {
    if (!selectedReplaceColumn || findValue === '') return 0;
    let count = 0;
    for (const row of rows) {
      const cell = row[selectedReplaceColumn];
      const str = cell === null || cell === undefined ? '' : String(cell);
      if (exactMatch) {
        if (str === findValue) count++;
      } else {
        if (str.includes(findValue)) count++;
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
            Showing {previewRows.length.toLocaleString()} of {rows.length.toLocaleString()} rows · {columns.length} columns
          </p>
        </div>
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
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Preview table */}
        <div className="scrollbar-thin min-w-0 flex-1 overflow-auto p-4">
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="scrollbar-thin max-h-[calc(100vh-210px)] overflow-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/95">
                  <tr>
                    <th className="w-12 border-r border-slate-200 px-3 py-2.5 text-right font-mono text-[11px] font-medium text-slate-400 dark:border-slate-700 dark:text-slate-500">
                      #
                    </th>
                    {columns.map((col) => (
                      <th
                        key={col.id}
                        className="min-w-[140px] border-r border-slate-200 px-3 py-2.5 font-medium text-slate-700 last:border-r-0 dark:border-slate-700 dark:text-slate-200"
                      >
                        <div className="flex items-center gap-1.5">
                          <FieldIcon type={col.type} />
                          <span className="truncate">{col.name}</span>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {previewRows.map((row, rowIndex) => (
                    <tr
                      key={rowIndex}
                      className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <td className="border-r border-slate-100 px-3 py-2 text-right font-mono text-[11px] text-slate-400 tabular-nums dark:border-slate-800 dark:text-slate-500">
                        {rowIndex + 1}
                      </td>
                      {columns.map((col) => {
                        const val = row[col.name];
                        const isNum = col.type === 'number';
                        return (
                          <td
                            key={col.id}
                            className={`max-w-[260px] truncate border-r border-slate-100 px-3 py-2 last:border-r-0 dark:border-slate-800 ${
                              isNum
                                ? 'text-right font-mono tabular-nums text-slate-800 dark:text-slate-200'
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
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Clean data side panel */}
        {showCleanPanel && (
          <aside
            aria-label="Clean data tools"
            className="scrollbar-thin w-full shrink-0 overflow-y-auto border-t border-slate-200 bg-white p-4 lg:w-80 lg:border-t-0 lg:border-l dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Clean data
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Rename columns, adjust data types, remove unused columns, or replace text values.
            </p>

            {/* Replace values section */}
            <form
              onSubmit={handleApplyReplace}
              className="mt-4 space-y-3 border-b border-slate-200 pb-5 dark:border-slate-800"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Replace className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                Replace values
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
                  {matchingCellCount} matching {matchingCellCount === 1 ? 'row' : 'rows'} found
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
                        disabled={columns.length <= 1}
                        aria-label={`Remove column ${col.name}`}
                        title={
                          columns.length <= 1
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
                        onChange={(e) => onChangeColumnType(col.id, e.target.value as ColumnType)}
                        className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <option value="text">Text</option>
                        <option value="number">Number</option>
                        <option value="date">Date</option>
                      </select>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
