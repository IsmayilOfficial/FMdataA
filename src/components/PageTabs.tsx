import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { ReportPage } from '../types/bi';

interface PageTabsProps {
  pages: ReportPage[];
  activePageId: string;
  isReadOnly?: boolean;
  onSelectPage: (pageId: string) => void;
  onAddPage: () => void;
  onRenamePage: (pageId: string, name: string) => void;
  onRemovePage: (pageId: string) => void;
}

export function PageTabs({
  pages,
  activePageId,
  isReadOnly = false,
  onSelectPage,
  onAddPage,
  onRenamePage,
  onRemovePage,
}: PageTabsProps) {
  const [editingPageId, setEditingPageId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  const startRename = (page: ReportPage) => {
    if (isReadOnly) return;
    setEditingPageId(page.id);
    setDraftName(page.name);
  };

  const commitRename = (page: ReportPage) => {
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== page.name) {
      onRenamePage(page.id, trimmed);
    }
    setEditingPageId(null);
  };

  return (
    <nav
      aria-label="Report pages"
      className="scrollbar-thin flex shrink-0 items-center gap-1 overflow-x-auto border-t border-slate-200 bg-white px-4 py-1.5 dark:border-slate-800 dark:bg-slate-900"
    >
      {pages.map((page) => {
        const isActive = page.id === activePageId;
        const isEditing = !isReadOnly && editingPageId === page.id;

        return (
          <div
            key={page.id}
            className={`group flex shrink-0 items-center gap-1 rounded-md border transition-colors ${
              isActive
                ? 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200'
                : 'border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {isEditing ? (
              <input
                type="text"
                value={draftName}
                autoFocus
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={() => commitRename(page)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename(page);
                  if (e.key === 'Escape') setEditingPageId(null);
                }}
                aria-label="Rename page"
                className="w-32 rounded border border-blue-500 bg-white px-2 py-1 text-xs font-medium text-slate-900 focus:outline-none dark:bg-slate-800 dark:text-slate-100"
              />
            ) : (
              <button
                type="button"
                onClick={() => onSelectPage(page.id)}
                onDoubleClick={() => startRename(page)}
                title={isReadOnly ? 'Click to switch page' : 'Click to switch page, double-click to rename'}
                className="px-3 py-1 text-xs font-medium whitespace-nowrap"
              >
                {page.name}
              </button>
            )}

            {!isReadOnly && pages.length > 1 && !isEditing && (
              <button
                type="button"
                onClick={() => onRemovePage(page.id)}
                aria-label={`Remove ${page.name}`}
                title={`Remove ${page.name}`}
                className="mr-1 rounded p-0.5 text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-slate-200 hover:text-slate-700 focus-visible:opacity-100 dark:hover:bg-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        );
      })}

      {!isReadOnly && (
        <button
          type="button"
          onClick={onAddPage}
          className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-md border border-dashed border-slate-300 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-slate-600 transition-colors hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:text-slate-400 dark:hover:border-blue-600 dark:hover:bg-blue-950/50 dark:hover:text-blue-300"
        >
          <Plus className="h-3.5 w-3.5" />
          Add page
        </button>
      )}
    </nav>
  );
}
