import { CornerDownLeft, Search, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';

export interface CommandPaletteItem {
  id: string;
  label: string;
  description?: string;
  group: string;
  keywords?: string;
  shortcut?: string;
  icon?: ReactNode;
  onSelect: () => void;
}

interface CommandPaletteModalProps {
  open: boolean;
  items: CommandPaletteItem[];
  onClose: () => void;
}

export function CommandPaletteModal({ open, items, onClose }: CommandPaletteModalProps) {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActiveIndex(0);
      return;
    }
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    const tokens = q.split(/\s+/).filter(Boolean);
    return items.filter((item) => {
      const haystack = `${item.label} ${item.description ?? ''} ${item.group} ${item.keywords ?? ''}`.toLowerCase();
      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  // Keep highlighted item scrolled into view
  useEffect(() => {
    if (!open) return;
    const activeEl = listRef.current?.querySelector(`[data-cmd-index="${activeIndex}"]`);
    if (activeEl instanceof HTMLElement) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, open]);

  const executeItem = (item: CommandPaletteItem | undefined) => {
    if (!item) return;
    onClose();
    item.onSelect();
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (filtered.length > 0) {
          setActiveIndex((prev) => (prev + 1) % filtered.length);
        }
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (filtered.length > 0) {
          setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
        }
        return;
      }
      if (e.key === 'Enter' && filtered.length > 0) {
        e.preventDefault();
        executeItem(filtered[activeIndex]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!open) return null;

  const grouped: Array<{ group: string; entries: Array<{ item: CommandPaletteItem; flatIndex: number }> }> = [];
  const groupMap = new Map<string, Array<{ item: CommandPaletteItem; flatIndex: number }>>();

  filtered.forEach((item, flatIndex) => {
    const existing = groupMap.get(item.group);
    if (existing) {
      existing.push({ item, flatIndex });
    } else {
      const list = [{ item, flatIndex }];
      groupMap.set(item.group, list);
      grouped.push({ group: item.group, entries: list });
    }
  });

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-slate-950/45 p-4 pt-[12vh] backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('Command palette', 'Əmr paneli')}
        className="flex max-h-[72vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        {/* Search header */}
        <div className="flex items-center gap-2.5 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(
              'Jump to a page, visual, field, or action…',
              'Səhifəyə, vizuala, sahəyə və ya əməliyyata keç…'
            )}
            aria-label={t('Search commands', 'Əmrləri axtar')}
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={t('Clear search', 'Axtarışı təmizlə')}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <kbd className="hidden rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 sm:inline dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div ref={listRef} className="scrollbar-thin flex-1 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {t(
                `No matching commands for "${query}".`,
                `"${query}" üçün uyğun əmr tapılmadı.`
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {grouped.map(({ group, entries }) => (
                <div key={group}>
                  <div className="px-2.5 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                    {group}
                  </div>
                  <div className="space-y-0.5">
                    {entries.map(({ item, flatIndex }) => {
                      const isActive = flatIndex === activeIndex;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-cmd-index={flatIndex}
                          onMouseEnter={() => setActiveIndex(flatIndex)}
                          onClick={() => executeItem(item)}
                          className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors ${
                            isActive
                              ? 'bg-blue-50 text-blue-900 dark:bg-blue-950/60 dark:text-blue-100'
                              : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            {item.icon && (
                              <span
                                className={`shrink-0 ${
                                  isActive
                                    ? 'text-blue-600 dark:text-blue-400'
                                    : 'text-slate-400 dark:text-slate-500'
                                }`}
                              >
                                {item.icon}
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="truncate text-xs font-medium">{item.label}</div>
                              {item.description && (
                                <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                  {item.description}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {item.shortcut && (
                              <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                                {item.shortcut}
                              </kbd>
                            )}
                            {isActive && (
                              <CornerDownLeft className="h-3 w-3 text-blue-500" aria-hidden="true" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer hints */}
        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span>↑↓ {t('move', 'seç')}</span>
            <span>↵ {t('run', 'icra et')}</span>
            <span>Esc {t('close', 'bağla')}</span>
          </div>
          <span className="tabular-nums">
            {filtered.length} {filtered.length === 1 ? t('command', 'əmr') : t('commands', 'əmr')}
          </span>
        </div>
      </div>
    </div>
  );
}
