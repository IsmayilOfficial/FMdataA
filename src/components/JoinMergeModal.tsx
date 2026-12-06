import { ArrowRightLeft, Layers, Merge, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ColumnSchema, DataRow, JoinType } from '../types/bi';
import { executeDatasetJoin } from '../utils/dataModeling';

export interface ModelDatasetOption {
  pageId: string;
  pageName: string;
  datasetName: string;
  columns: ColumnSchema[];
  rows: DataRow[];
}

interface JoinMergeModalProps {
  datasets: ModelDatasetOption[];
  initialLeftPageId: string;
  onClose: () => void;
  onApplyJoin: (params: {
    leftPageId: string;
    rightPageId: string;
    joinType: JoinType;
    leftKey: string;
    rightKey: string;
    outputMode: 'new_page' | 'update_left';
    outputName: string;
  }) => void;
}

const JOIN_TYPE_OPTIONS: Array<{
  type: JoinType;
  label: string;
  description: string;
}> = [
  {
    type: 'left',
    label: 'Left join',
    description: 'Keep all rows from Left and attach matching Right columns.',
  },
  {
    type: 'inner',
    label: 'Inner join',
    description: 'Keep only rows with matching keys in both datasets.',
  },
  {
    type: 'append',
    label: 'Append (Union)',
    description: 'Stack rows from both datasets vertically by column name.',
  },
];

export function JoinMergeModal({
  datasets,
  initialLeftPageId,
  onClose,
  onApplyJoin,
}: JoinMergeModalProps) {
  const defaultLeftId = datasets.some((d) => d.pageId === initialLeftPageId)
    ? initialLeftPageId
    : (datasets[0]?.pageId ?? '');
  const defaultRightId =
    datasets.find((d) => d.pageId !== defaultLeftId)?.pageId ?? defaultLeftId;

  const [leftPageId, setLeftPageId] = useState(defaultLeftId);
  const [rightPageId, setRightPageId] = useState(defaultRightId);
  const [joinType, setJoinType] = useState<JoinType>('left');
  const [outputMode, setOutputMode] = useState<'new_page' | 'update_left'>('new_page');

  const leftDataset = datasets.find((d) => d.pageId === leftPageId) ?? datasets[0];
  const rightDataset = datasets.find((d) => d.pageId === rightPageId) ?? datasets[0];

  const [leftKeyState, setLeftKeyState] = useState<string>('');
  const [rightKeyState, setRightKeyState] = useState<string>('');
  const [outputName, setOutputName] = useState('');

  const resolvedLeftKey = useMemo(() => {
    if (!leftDataset) return '';
    if (leftKeyState && leftDataset.columns.some((c) => c.name === leftKeyState)) {
      return leftKeyState;
    }
    const idCol = leftDataset.columns.find((c) => c.type === 'id');
    if (idCol) return idCol.name;
    // Try shared column name with rightDataset
    if (rightDataset) {
      const rightNames = new Set(rightDataset.columns.map((c) => c.name));
      const shared = leftDataset.columns.find((c) => rightNames.has(c.name));
      if (shared) return shared.name;
    }
    return leftDataset.columns[0]?.name ?? '';
  }, [leftDataset, rightDataset, leftKeyState]);

  const resolvedRightKey = useMemo(() => {
    if (!rightDataset) return '';
    if (rightKeyState && rightDataset.columns.some((c) => c.name === rightKeyState)) {
      return rightKeyState;
    }
    if (resolvedLeftKey && rightDataset.columns.some((c) => c.name === resolvedLeftKey)) {
      return resolvedLeftKey;
    }
    const idCol = rightDataset.columns.find((c) => c.type === 'id');
    return idCol?.name ?? rightDataset.columns[0]?.name ?? '';
  }, [rightDataset, rightKeyState, resolvedLeftKey]);

  const previewResult = useMemo(() => {
    if (!leftDataset || !rightDataset) return null;
    if (joinType !== 'append' && (!resolvedLeftKey || !resolvedRightKey)) return null;
    return executeDatasetJoin({
      leftName: leftDataset.datasetName || leftDataset.pageName,
      leftColumns: leftDataset.columns,
      leftRows: leftDataset.rows,
      rightName: rightDataset.datasetName || rightDataset.pageName,
      rightColumns: rightDataset.columns,
      rightRows: rightDataset.rows,
      joinType,
      leftKey: resolvedLeftKey,
      rightKey: resolvedRightKey,
    });
  }, [leftDataset, rightDataset, joinType, resolvedLeftKey, resolvedRightKey]);

  const defaultOutputTitle = useMemo(() => {
    if (!leftDataset || !rightDataset) return 'Merged Dataset';
    const lLabel = leftDataset.datasetName || leftDataset.pageName;
    const rLabel = rightDataset.datasetName || rightDataset.pageName;
    if (joinType === 'append') return `${lLabel} + ${rLabel}`;
    return `${lLabel} ⋈ ${rLabel}`;
  }, [leftDataset, rightDataset, joinType]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!leftDataset || !rightDataset) return;
    if (joinType !== 'append' && (!resolvedLeftKey || !resolvedRightKey)) return;

    onApplyJoin({
      leftPageId: leftDataset.pageId,
      rightPageId: rightDataset.pageId,
      joinType,
      leftKey: resolvedLeftKey,
      rightKey: resolvedRightKey,
      outputMode,
      outputName: outputName.trim() || defaultOutputTitle,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="join-merge-heading"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Merge className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h2
              id="join-merge-heading"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Join / Merge datasets
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close join dialog"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="scrollbar-thin flex-1 space-y-4 overflow-y-auto p-5">
          {/* Operation selector */}
          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Merge operation
            </span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {JOIN_TYPE_OPTIONS.map((opt) => {
                const active = joinType === opt.type;
                return (
                  <button
                    key={opt.type}
                    type="button"
                    onClick={() => setJoinType(opt.type)}
                    aria-pressed={active}
                    className={`rounded-lg border p-2.5 text-left transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-400 dark:bg-blue-950/60 dark:text-blue-200'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-semibold">{opt.label}</div>
                    <p className="mt-0.5 text-[11px] leading-snug opacity-80">
                      {opt.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Left / Right datasets & join keys */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="join-left-dataset"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Left dataset
                </label>
                {leftDataset && (
                  <span className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    {leftDataset.rows.length.toLocaleString()} rows
                  </span>
                )}
              </div>
              <select
                id="join-left-dataset"
                value={leftPageId}
                onChange={(e) => {
                  setLeftPageId(e.target.value);
                  setLeftKeyState('');
                }}
                className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {datasets.map((d) => (
                  <option key={d.pageId} value={d.pageId}>
                    {d.pageName} — {d.datasetName}
                  </option>
                ))}
              </select>

              {joinType !== 'append' && leftDataset && (
                <div>
                  <label
                    htmlFor="join-left-key"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Left key column
                  </label>
                  <select
                    id="join-left-key"
                    value={resolvedLeftKey}
                    onChange={(e) => setLeftKeyState(e.target.value)}
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {leftDataset.columns.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name} ({c.type})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="join-right-dataset"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Right dataset
                </label>
                {rightDataset && (
                  <span className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    {rightDataset.rows.length.toLocaleString()} rows
                  </span>
                )}
              </div>
              <select
                id="join-right-dataset"
                value={rightPageId}
                onChange={(e) => {
                  setRightPageId(e.target.value);
                  setRightKeyState('');
                }}
                className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {datasets.map((d) => (
                  <option key={d.pageId} value={d.pageId}>
                    {d.pageName} — {d.datasetName}
                  </option>
                ))}
              </select>

              {joinType !== 'append' && rightDataset && (
                <div>
                  <label
                    htmlFor="join-right-key"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Right key column
                  </label>
                  <select
                    id="join-right-key"
                    value={resolvedRightKey}
                    onChange={(e) => setRightKeyState(e.target.value)}
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {rightDataset.columns.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name} ({c.type})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Output destination */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="join-output-mode"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Destination
              </label>
              <select
                id="join-output-mode"
                value={outputMode}
                onChange={(e) =>
                  setOutputMode(e.target.value as 'new_page' | 'update_left')
                }
                className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="new_page">Create a new report page</option>
                <option value="update_left">Replace Left dataset</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="join-output-name"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Output dataset name
              </label>
              <input
                id="join-output-name"
                type="text"
                value={outputName}
                onChange={(e) => setOutputName(e.target.value)}
                placeholder={defaultOutputTitle}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Live merge preview */}
          {previewResult && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                  {joinType === 'append' ? (
                    <Layers className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  ) : (
                    <ArrowRightLeft className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  )}
                  Merge preview
                </div>
                <div className="text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
                  {previewResult.rows.length.toLocaleString()} output rows ·{' '}
                  {previewResult.columns.length} columns
                  {joinType !== 'append' && (
                    <>
                      {' · '}
                      <span className="text-emerald-700 dark:text-emerald-400">
                        {previewResult.matchedLeftRows.toLocaleString()} matched
                      </span>
                      {previewResult.unmatchedLeftRows > 0 && (
                        <>
                          {' / '}
                          <span className="text-amber-700 dark:text-amber-400">
                            {previewResult.unmatchedLeftRows.toLocaleString()} unmatched
                          </span>
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>

              {previewResult.rows.length === 0 ? (
                <p className="py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                  No matching rows found for the selected join keys.
                </p>
              ) : (
                <div className="overflow-x-auto rounded border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                  <table className="w-full border-collapse text-left text-[11px]">
                    <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                      <tr>
                        {previewResult.columns.slice(0, 6).map((col) => (
                          <th
                            key={col.id}
                            className="max-w-[140px] truncate border-r border-slate-200 px-2 py-1.5 font-medium text-slate-700 last:border-r-0 dark:border-slate-700 dark:text-slate-300"
                          >
                            {col.name}
                          </th>
                        ))}
                        {previewResult.columns.length > 6 && (
                          <th className="px-2 py-1.5 font-normal text-slate-400">
                            +{previewResult.columns.length - 6} more
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {previewResult.rows.slice(0, 4).map((row, idx) => (
                        <tr key={idx}>
                          {previewResult.columns.slice(0, 6).map((col) => {
                            const val = row[col.name];
                            return (
                              <td
                                key={col.id}
                                className="max-w-[140px] truncate border-r border-slate-100 px-2 py-1 text-slate-600 last:border-r-0 dark:border-slate-800 dark:text-slate-300"
                              >
                                {val === null || val === undefined || val === ''
                                  ? '—'
                                  : String(val)}
                              </td>
                            );
                          })}
                          {previewResult.columns.length > 6 && (
                            <td className="px-2 py-1 text-slate-400">…</td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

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
              disabled={!previewResult}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Apply merge
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
