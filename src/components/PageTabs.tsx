import { ChevronLeft, ChevronRight, Copy, LayoutTemplate, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ReportPage } from '../types/bi';
import { PAGE_LAYOUT_TEMPLATES, PageLayoutTemplateId } from '../utils/pageTemplates';

interface PageTabsProps {
  pages: ReportPage[];
  activePageId: string;
  isReadOnly?: boolean;
  onSelectPage: (pageId: string) => void;
  onAddPage: () => void;
  onAddPageFromTemplate?: (templateId: PageLayoutTemplateId) => void;
  onDuplicatePage?: (pageId: string) => void;
  onMovePage?: (pageId: string, direction: -1 | 1) => void;
  onRenamePage: (pageId: string, name: string) => void;
  onRemovePage: (pageId: string) => void;
}

export function PageTabs({
  pages,
  activePageId,
  isReadOnly = false,
  onSelectPage,
  onAddPage,
  onAddPageFromTemplate,
  onDuplicatePage,
  onMovePage,
  onRenamePage,
  onRemovePage,
}: PageTabsProps) {
  const [editingPageId, setEditingPageId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const templateMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!templateMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (templateMenuRef.current && !templateMenuRef.current.contains(e.target as Node)) {
        setTemplateMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTemplateMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [templateMenuOpen]);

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
      className="scrollbar-thin relative flex shrink-0 items-center gap-1 overflow-x-auto border-t border-slate-200 bg-white px-4 py-1.5 dark:border-slate-800 dark:bg-slate-900"
    >
      {pages.map((page, index) => {
        const isActive = page.id === activePageId;
        const isEditing = !isReadOnly && editingPageId === page.id;
        const canMoveLeft = index > 0;
        const canMoveRight = index < pages.length - 1;
        const actionVisibilityClass = isActive
          ? 'opacity-75 hover:opacity-100 focus-visible:opacity-100'
          : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100';

        return (
          <div
            key={page.id}
            className={`group flex shrink-0 items-center gap-0.5 rounded-md border transition-colors ${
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
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium whitespace-nowrap"
              >
                <span>{page.name}</span>
                <span
                  aria-label={`${page.visuals.length} ${page.visuals.length === 1 ? 'visual' : 'visuals'}`}
                  className={`rounded px-1 py-0.5 font-mono text-[10px] leading-none tabular-nums ${
                    isActive
                      ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/70 dark:text-blue-200'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {page.visuals.length}
                </span>
              </button>
            )}

            {!isReadOnly && !isEditing && (
              <div className="flex items-center pr-1">
                {onMovePage && pages.length > 1 && (
                  <>
                    <button
                      type="button"
                      disabled={!canMoveLeft}
                      onClick={() => onMovePage(page.id, -1)}
                      aria-label={`Move ${page.name} left`}
                      title={`Move ${page.name} left`}
                      className={`rounded p-0.5 text-slate-400 transition-opacity hover:bg-slate-200 hover:text-slate-700 disabled:pointer-events-none disabled:opacity-25 dark:hover:bg-slate-700 dark:hover:text-slate-200 ${actionVisibilityClass}`}
                    >
                      <ChevronLeft className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={!canMoveRight}
                      onClick={() => onMovePage(page.id, 1)}
                      aria-label={`Move ${page.name} right`}
                      title={`Move ${page.name} right`}
                      className={`rounded p-0.5 text-slate-400 transition-opacity hover:bg-slate-200 hover:text-slate-700 disabled:pointer-events-none disabled:opacity-25 dark:hover:bg-slate-700 dark:hover:text-slate-200 ${actionVisibilityClass}`}
                    >
                      <ChevronRight className="h-3 w-3" />
                    </button>
                  </>
                )}
                {onDuplicatePage && (
                  <button
                    type="button"
                    onClick={() => onDuplicatePage(page.id)}
                    aria-label={`Duplicate ${page.name}`}
                    title={`Duplicate ${page.name}`}
                    className={`rounded p-0.5 text-slate-400 transition-opacity hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200 ${actionVisibilityClass}`}
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                )}
                {pages.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemovePage(page.id)}
                    aria-label={`Remove ${page.name}`}
                    title={`Remove ${page.name}`}
                    className={`rounded p-0.5 text-slate-400 transition-opacity hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200 ${actionVisibilityClass}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}

      {!isReadOnly && (
        <div className="ml-1 flex shrink-0 items-center gap-1" ref={templateMenuRef}>
          <button
            type="button"
            onClick={onAddPage}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-dashed border-slate-300 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-slate-600 transition-colors hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:text-slate-400 dark:hover:border-blue-600 dark:hover:bg-blue-950/50 dark:hover:text-blue-300"
          >
            <Plus className="h-3.5 w-3.5" />
            Add page
          </button>
          {onAddPageFromTemplate && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setTemplateMenuOpen((prev) => !prev)}
                aria-expanded={templateMenuOpen}
                aria-haspopup="menu"
                title="Add page from layout template"
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium whitespace-nowrap text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <LayoutTemplate className="h-3.5 w-3.5" />
                <span>From template</span>
              </button>
              {templateMenuOpen && (
                <div
                  role="menu"
                  aria-label="Page layout templates"
                  className="fixed bottom-12 z-50 w-64 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-900"
                >
                  <p className="px-2 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                    New page layout
                  </p>
                  {PAGE_LAYOUT_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onAddPageFromTemplate(tpl.id);
                        setTemplateMenuOpen(false);
                      }}
                      className="flex w-full flex-col rounded-md px-2 py-1.5 text-left transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <span className="text-xs font-medium text-slate-800 dark:text-slate-100">
                        {tpl.name}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tpl.description}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </nav>
  );
}

