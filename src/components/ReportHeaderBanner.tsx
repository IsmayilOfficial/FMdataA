import { Pencil } from 'lucide-react';
import { useEffect, useState } from 'react';

interface ReportHeaderBannerProps {
  reportTitle: string;
  reportSubtitle: string;
  pageName: string;
  filteredRowsCount: number;
  totalRowsCount: number;
  isReadOnly?: boolean;
  onUpdateReportHeader: (patch: { reportTitle?: string; reportSubtitle?: string }) => void;
}

export function ReportHeaderBanner({
  reportTitle,
  reportSubtitle,
  pageName,
  filteredRowsCount,
  totalRowsCount,
  isReadOnly = false,
  onUpdateReportHeader,
}: ReportHeaderBannerProps) {
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(reportTitle);
  const [editingSubtitle, setEditingSubtitle] = useState(false);
  const [subtitleDraft, setSubtitleDraft] = useState(reportSubtitle);

  useEffect(() => {
    if (!editingTitle) setTitleDraft(reportTitle);
  }, [reportTitle, editingTitle]);

  useEffect(() => {
    if (!editingSubtitle) setSubtitleDraft(reportSubtitle);
  }, [reportSubtitle, editingSubtitle]);

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (trimmed !== reportTitle) {
      onUpdateReportHeader({ reportTitle: trimmed || undefined });
    }
    setEditingTitle(false);
  };

  const commitSubtitle = () => {
    const trimmed = subtitleDraft.trim();
    if (trimmed !== reportSubtitle) {
      onUpdateReportHeader({ reportSubtitle: trimmed || undefined });
    }
    setEditingSubtitle(false);
  };

  return (
    <header
      aria-label="Report header"
      className="mb-3 flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 pb-3 dark:border-slate-800/80"
    >
      <div className="min-w-0 flex-1">
        {editingTitle && !isReadOnly ? (
          <input
            type="text"
            value={titleDraft}
            autoFocus
            maxLength={120}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitTitle();
              if (e.key === 'Escape') {
                setTitleDraft(reportTitle);
                setEditingTitle(false);
              }
            }}
            aria-label="Report title"
            className="w-full max-w-xl rounded-md border border-blue-500 bg-white px-2.5 py-1 font-display text-lg font-bold text-slate-900 focus:outline-none dark:bg-slate-800 dark:text-slate-100"
          />
        ) : isReadOnly ? (
          <h1 className="truncate font-display text-lg font-bold tracking-tight text-slate-900 sm:text-xl dark:text-slate-100">
            {reportTitle}
          </h1>
        ) : (
          <button
            type="button"
            onClick={() => {
              setTitleDraft(reportTitle);
              setEditingTitle(true);
            }}
            title="Click to edit report title"
            className="group/title inline-flex max-w-full items-center gap-2 rounded-md px-1 py-0.5 text-left transition-colors hover:bg-slate-100/80 dark:hover:bg-slate-800/60"
          >
            <h1 className="truncate font-display text-lg font-bold tracking-tight text-slate-900 sm:text-xl dark:text-slate-100">
              {reportTitle}
            </h1>
            <Pencil
              className="h-3.5 w-3.5 shrink-0 text-slate-400 opacity-0 transition-opacity group-hover/title:opacity-100"
              aria-hidden="true"
            />
          </button>
        )}

        <div className="mt-0.5">
          {editingSubtitle && !isReadOnly ? (
            <input
              type="text"
              value={subtitleDraft}
              autoFocus
              maxLength={200}
              onChange={(e) => setSubtitleDraft(e.target.value)}
              onBlur={commitSubtitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitSubtitle();
                if (e.key === 'Escape') {
                  setSubtitleDraft(reportSubtitle);
                  setEditingSubtitle(false);
                }
              }}
              placeholder="Add a report subtitle or executive summary context"
              aria-label="Report subtitle"
              className="w-full max-w-2xl rounded border border-blue-500 bg-white px-2 py-0.5 text-xs text-slate-700 focus:outline-none dark:bg-slate-800 dark:text-slate-200"
            />
          ) : reportSubtitle ? (
            isReadOnly ? (
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {reportSubtitle}
              </p>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSubtitleDraft(reportSubtitle);
                  setEditingSubtitle(true);
                }}
                title="Click to edit report subtitle"
                className="max-w-full truncate rounded px-1 py-0.5 text-left text-xs text-slate-500 transition-colors hover:bg-slate-100/80 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-200"
              >
                {reportSubtitle}
              </button>
            )
          ) : !isReadOnly ? (
            <button
              type="button"
              onClick={() => {
                setSubtitleDraft('');
                setEditingSubtitle(true);
              }}
              className="rounded px-1 py-0.5 text-xs text-slate-400 transition-colors hover:bg-slate-100/80 hover:text-slate-600 dark:text-slate-500 dark:hover:bg-slate-800/60 dark:hover:text-slate-300"
            >
              + Add report subtitle
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span className="font-medium text-slate-700 dark:text-slate-200">{pageName}</span>
        {totalRowsCount > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[11px] tabular-nums">
              {filteredRowsCount === totalRowsCount
                ? `${totalRowsCount.toLocaleString()} rows`
                : `${filteredRowsCount.toLocaleString()} / ${totalRowsCount.toLocaleString()} rows`}
            </span>
          </>
        )}
      </div>
    </header>
  );
}
