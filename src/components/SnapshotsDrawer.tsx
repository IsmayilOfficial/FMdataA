import { BookmarkPlus, CalendarClock, Clock, Play, RefreshCw, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { FilterSnapshotBookmark, SnapshotCadence } from '../types/bi';
import { getRelativeDatePresetLabel } from '../utils/relativeDates';

interface SnapshotsDrawerProps {
  isOpen: boolean;
  isReadOnly?: boolean;
  snapshots: FilterSnapshotBookmark[];
  activeFilterCount: number;
  activePageName: string;
  pageNameById: Record<string, string>;
  onClose: () => void;
  onCreateSnapshot: (params: {
    name: string;
    cadence: SnapshotCadence;
    scheduleLabel: string;
  }) => void;
  onApplySnapshot: (snapshot: FilterSnapshotBookmark) => void;
  onRefreshSnapshot: (snapshotId: string) => void;
  onDeleteSnapshot: (snapshotId: string) => void;
}

const DEFAULT_SCHEDULE_LABELS: Record<SnapshotCadence, string> = {
  manual: 'On demand',
  daily: 'Daily at 08:00 UTC',
  weekly: 'Every Monday 09:00 UTC',
  monthly: '1st of month 09:00 UTC',
};

const CADENCE_BADGE_STYLES: Record<SnapshotCadence, string> = {
  manual: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  daily: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  weekly: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
  monthly: 'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
};

function formatShortTimestamp(iso?: string): string {
  if (!iso) return 'Never';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SnapshotsDrawer({
  isOpen,
  isReadOnly = false,
  snapshots,
  activeFilterCount,
  activePageName,
  pageNameById,
  onClose,
  onCreateSnapshot,
  onApplySnapshot,
  onRefreshSnapshot,
  onDeleteSnapshot,
}: SnapshotsDrawerProps) {
  const [name, setName] = useState('');
  const [cadence, setCadence] = useState<SnapshotCadence>('weekly');
  const [scheduleLabel, setScheduleLabel] = useState(DEFAULT_SCHEDULE_LABELS.weekly);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    const trimmed = name.trim() || `${activePageName} snapshot`;
    onCreateSnapshot({
      name: trimmed,
      cadence,
      scheduleLabel: scheduleLabel.trim() || DEFAULT_SCHEDULE_LABELS[cadence],
    });
    setName('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Scheduled Snapshot Bookmarks"
        className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Snapshot Bookmarks
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Save and replay filter slices with scheduled-style cadences
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close snapshot bookmarks"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="scrollbar-thin flex-1 space-y-4 overflow-y-auto p-4">
          {!isReadOnly && (
            <form
              onSubmit={handleSubmit}
              className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Capture current state
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {activePageName} · {activeFilterCount} filter{activeFilterCount === 1 ? '' : 's'}
                </span>
              </div>

              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Snapshot name (e.g. Weekly Executive Review)"
                aria-label="Snapshot bookmark name"
                maxLength={80}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Schedule cadence
                  </label>
                  <select
                    value={cadence}
                    onChange={(e) => {
                      const next = e.target.value as SnapshotCadence;
                      setCadence(next);
                      setScheduleLabel(DEFAULT_SCHEDULE_LABELS[next]);
                    }}
                    aria-label="Snapshot schedule cadence"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="manual">Manual only</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Schedule window
                  </label>
                  <input
                    type="text"
                    value={scheduleLabel}
                    onChange={(e) => setScheduleLabel(e.target.value)}
                    aria-label="Snapshot schedule label"
                    maxLength={60}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                Save snapshot bookmark
              </button>
            </form>
          )}

          {snapshots.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center dark:border-slate-800">
              <Clock className="mx-auto mb-2 h-6 w-6 text-slate-300 dark:text-slate-600" />
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                No snapshot bookmarks yet
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Save a filter and page state above to quickly replay recurring report slices.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {snap.name}
                        </h3>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${CADENCE_BADGE_STYLES[snap.cadence]}`}
                        >
                          {snap.cadence}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {snap.scheduleLabel || DEFAULT_SCHEDULE_LABELS[snap.cadence]} · Page:{' '}
                        {pageNameById[snap.pageId] ?? snap.pageId}
                      </p>
                    </div>
                  </div>

                  {snap.metricPreview && (
                    <p className="mt-2 rounded bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                      {snap.metricPreview}
                    </p>
                  )}

                  <div className="mt-2 flex flex-wrap gap-1">
                    {snap.filters.length === 0 ? (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        Unfiltered baseline
                      </span>
                    ) : (
                      snap.filters.map((f) => (
                        <span
                          key={f.id}
                          className="rounded border border-blue-200 bg-blue-50/70 px-1.5 py-0.5 text-[10px] font-medium text-blue-800 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-200"
                        >
                          {f.field}:{' '}
                          {f.relativePreset
                            ? getRelativeDatePresetLabel(f.relativePreset)
                            : f.dateRange
                              ? `${f.dateRange.start || '…'} → ${f.dateRange.end || '…'}`
                              : f.numericRange
                                ? `${f.numericRange.min.toLocaleString()} – ${f.numericRange.max.toLocaleString()}`
                                : f.values.join(', ')}
                        </span>
                      ))
                    )}
                  </div>

                  <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 dark:text-slate-500">
                      Last run: {formatShortTimestamp(snap.lastRunAt ?? snap.createdAt)}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onApplySnapshot(snap)}
                        className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-blue-700"
                      >
                        <Play className="h-3 w-3" />
                        Apply
                      </button>
                      {!isReadOnly && (
                        <>
                          <button
                            type="button"
                            onClick={() => onRefreshSnapshot(snap.id)}
                            title="Refresh snapshot run timestamp & count"
                            aria-label={`Refresh snapshot ${snap.name}`}
                            className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <RefreshCw className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSnapshot(snap.id)}
                            title="Delete snapshot"
                            aria-label={`Delete snapshot ${snap.name}`}
                            className="rounded-md border border-slate-200 p-1 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
