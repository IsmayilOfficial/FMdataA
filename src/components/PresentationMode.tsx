import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Maximize,
  Minimize,
  Pause,
  Pencil,
  Play,
  Repeat,
  RotateCcw,
  StickyNote,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { AnimatedMetricText } from '../hooks/useAnimatedNumber';
import {
  ActiveFilter,
  ColumnNumberFormat,
  ColumnSchema,
  DataRow,
  DateGranularity,
  MeasureDef,
  MetricGoalDef,
  ReportPage,
} from '../types/bi';
import type { ExecutiveBriefSummary } from '../utils/analystClient';
import {
  clampPresentationInterval,
  DEFAULT_PRESENTATION_INTERVALS,
} from '../utils/visualFormatting';
import { VisualCard } from './VisualCard';

interface PresentationModeProps {
  open: boolean;
  reportTitle: string;
  pages: ReportPage[];
  activePageId: string;
  datasetKey: string;
  columns: ColumnSchema[];
  measures: MeasureDef[];
  rows: DataRow[];
  filters: ActiveFilter[];
  columnFormats?: Record<string, ColumnNumberFormat>;
  metricGoals?: MetricGoalDef[];
  slicerVisualIds?: string[];
  executiveBrief?: ExecutiveBriefSummary | null;
  highlightOnClick: boolean;
  isDark: boolean;
  isReadOnly?: boolean;
  onSelectPage: (pageId: string) => void;
  onUpdatePageSpeakerNotes?: (pageId: string, speakerNotes: string) => void;
  onToggleFilter: (
    sourceVisualId: string,
    field: string,
    granularity: DateGranularity,
    key: string,
    options?: { multiSelect?: boolean }
  ) => void;
  onClearVisualFilter: (sourceVisualId: string) => void;
  onClearAllFilters: () => void;
  onClose: () => void;
}

const PRESET_INTERVAL_OPTIONS = [5, 10, 15, 20, 30, 45, 60, 90, 120] as const;

export function PresentationMode({
  open,
  reportTitle,
  pages,
  activePageId,
  datasetKey,
  columns,
  measures,
  rows,
  filters,
  columnFormats = {},
  metricGoals = [],
  slicerVisualIds,
  executiveBrief,
  highlightOnClick,
  isDark,
  isReadOnly = false,
  onSelectPage,
  onUpdatePageSpeakerNotes,
  onToggleFilter,
  onClearVisualFilter,
  onClearAllFilters,
  onClose,
}: PresentationModeProps) {
  const { t } = useLanguage();
  const containerRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [gridWidth, setGridWidth] = useState(1180);
  const [isPlaying, setIsPlaying] = useState(false);
  const [intervalSec, setIntervalSec] = useState<number>(20);
  const [isCustomIntervalOpen, setIsCustomIntervalOpen] = useState(false);
  const [customIntervalDraft, setCustomIntervalDraft] = useState('25');
  const [loopSlides, setLoopSlides] = useState(true);
  const [progressPct, setProgressPct] = useState(0);
  const [showBrief, setShowBrief] = useState(true);
  const [showNotes, setShowNotes] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);

  const activeIndex = useMemo(() => {
    const idx = pages.findIndex((p) => p.id === activePageId);
    return idx >= 0 ? idx : 0;
  }, [pages, activePageId]);

  const activePage = pages[activeIndex];
  const totalPages = pages.length;

  const goToIndex = useCallback(
    (nextIndex: number) => {
      if (totalPages === 0) return;
      const wrapped = ((nextIndex % totalPages) + totalPages) % totalPages;
      onSelectPage(pages[wrapped].id);
      setProgressPct(0);
    },
    [pages, totalPages, onSelectPage]
  );

  const goNext = useCallback(() => goToIndex(activeIndex + 1), [goToIndex, activeIndex]);
  const goPrev = useCallback(() => goToIndex(activeIndex - 1), [goToIndex, activeIndex]);

  // Reset auto-cycle state when opening/closing
  useEffect(() => {
    if (!open) {
      setIsPlaying(false);
      setProgressPct(0);
      setEditingNotes(false);
      if (typeof document !== 'undefined' && document.fullscreenElement) {
        void document.exitFullscreen().catch(() => undefined);
      }
      return;
    }
    setProgressPct(0);
  }, [open]);

  // Keep speaker notes draft synced with the active slide
  useEffect(() => {
    setEditingNotes(false);
    setNotesDraft(activePage?.speakerNotes ?? '');
  }, [activePage?.id, activePage?.speakerNotes]);

  const commitSpeakerNotes = useCallback(() => {
    if (!activePage || isReadOnly || !onUpdatePageSpeakerNotes) {
      setEditingNotes(false);
      return;
    }
    const nextValue = notesDraft.trim();
    const prevValue = (activePage.speakerNotes ?? '').trim();
    if (nextValue !== prevValue) {
      onUpdatePageSpeakerNotes(activePage.id, notesDraft);
    }
    setEditingNotes(false);
  }, [activePage, isReadOnly, onUpdatePageSpeakerNotes, notesDraft]);

  // Track container width for crisp responsive charts
  useEffect(() => {
    if (!open) return;
    const el = gridRef.current;
    if (!el) return;
    const measure = () => {
      const next = el.getBoundingClientRect().width;
      if (next > 100) setGridWidth(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [open, activePageId, showNotes]);

  // Sync fullscreen status
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [open]);

  const toggleFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => undefined);
      } else if (containerRef.current?.requestFullscreen) {
        void containerRef.current.requestFullscreen().catch(() => undefined);
      }
    } catch {
      // Ignore fullscreen API restrictions inside sandboxed iframes
    }
  }, []);

  // Auto-cycle timer with smooth progress bar and loop handling
  useEffect(() => {
    if (!open || !isPlaying || totalPages <= 1) {
      setProgressPct(0);
      return;
    }
    const tickMs = 200;
    const totalMs = intervalSec * 1000;
    let elapsed = 0;
    setProgressPct(0);

    const timer = window.setInterval(() => {
      elapsed += tickMs;
      if (elapsed >= totalMs) {
        elapsed = 0;
        if (!loopSlides && activeIndex >= totalPages - 1) {
          setIsPlaying(false);
          setProgressPct(100);
        } else {
          goNext();
        }
      } else {
        setProgressPct(Math.min(100, (elapsed / totalMs) * 100));
      }
    }, tickMs);

    return () => window.clearInterval(timer);
  }, [open, isPlaying, intervalSec, totalPages, activePageId, loopSlides, activeIndex, goNext]);

  // Keyboard navigation
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInteractive =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'BUTTON');

      const isTextEntry =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (isTextEntry) return;
        e.preventDefault();
        onClose();
        return;
      }
      if (isTextEntry) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        goNext();
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        goPrev();
        return;
      }
      if ((e.key === 'f' || e.key === 'F') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        toggleFullscreen();
        return;
      }
      if ((e.key === 'n' || e.key === 'N') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setShowNotes((prev) => !prev);
        return;
      }
      if (e.key === ' ' && !isInteractive && totalPages > 1) {
        e.preventDefault();
        setIsPlaying((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, goNext, goPrev, onClose, totalPages, toggleFullscreen]);

  if (!open || !activePage) return null;

  const pageHasFilters = filters.length > 0;
  const activeSpeakerNotes = activePage.speakerNotes?.trim() ?? '';
  const canEditSpeakerNotes = !isReadOnly && Boolean(onUpdatePageSpeakerNotes);

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('Presentation mode', 'Təqdimat rejimi')}
      className="fixed inset-0 z-50 flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100"
    >
      {/* Top minimal presentation bar */}
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/90 px-6 py-3 backdrop-blur-sm dark:border-slate-800/80 dark:bg-slate-900/90">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-semibold tracking-wider text-blue-600 uppercase dark:text-blue-400">
            {reportTitle || t('Executive Presentation', 'İcraçı Təqdimat')}
          </p>
          <div className="flex items-center gap-2.5">
            <h1 className="font-display truncate text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
              {activePage.name}
            </h1>
            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600 tabular-nums dark:bg-slate-800 dark:text-slate-300">
              {activeIndex + 1} / {totalPages}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {pageHasFilters && (
            <button
              type="button"
              onClick={onClearAllFilters}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t('Reset filters', 'Filtrləri sıfırla')} ({filters.length})
            </button>
          )}
          {executiveBrief && (
            <button
              type="button"
              onClick={() => setShowBrief((prev) => !prev)}
              aria-pressed={showBrief}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                showBrief
                  ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t('Brief', 'Xülasə')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowNotes((prev) => !prev)}
            aria-pressed={showNotes}
            title={t('Toggle speaker notes (N)', 'Spiker qeydlərini aç/bağla (N)')}
            className={`relative inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
              showNotes
                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <StickyNote className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t('Notes', 'Qeydlər')}</span>
            {activeSpeakerNotes && (
              <span
                className="h-1.5 w-1.5 rounded-full bg-amber-500"
                aria-hidden="true"
              />
            )}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            title={
              isFullscreen
                ? t('Exit fullscreen', 'Tam ekrandan çıx')
                : t('Enter fullscreen', 'Tam ekrana keç')
            }
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <X className="h-3.5 w-3.5" />
            <span>{t('Exit', 'Çıx')}</span>
          </button>
        </div>
      </header>

      {/* Main slide canvas + optional speaker notes rail */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
        <main className="scrollbar-thin min-w-0 flex-1 overflow-y-auto px-6 pt-5 pb-24">
          <div className="mx-auto max-w-[1440px] space-y-4">
            {showBrief && executiveBrief && (
              <div className="rounded-xl border border-slate-200/90 bg-white px-5 py-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                    {executiveBrief.headline}
                  </p>
                  {executiveBrief.metrics.length > 0 && (
                    <div className="flex shrink-0 flex-wrap items-center gap-4">
                      {executiveBrief.metrics.slice(0, 4).map((m) => (
                        <div key={m.label} className="text-right">
                          <div className="text-[10px] font-medium tracking-wide text-slate-400 uppercase">
                            {m.label}
                          </div>
                          <div className="font-display text-sm font-bold text-slate-900 tabular-nums dark:text-slate-50">
                            {typeof m.numericValue === 'number' && Number.isFinite(m.numericValue) ? (
                              <AnimatedMetricText
                                value={m.numericValue}
                                resetKey={datasetKey}
                                durationMs={460}
                                format={(v) =>
                                  (m.maxFractionDigits === 0 ? Math.round(v) : v).toLocaleString(
                                    undefined,
                                    {
                                      maximumFractionDigits: m.maxFractionDigits ?? 1,
                                    }
                                  )
                                }
                              />
                            ) : (
                              m.value
                            )}
                            {m.delta && (
                              <span
                                className={`ml-1.5 text-[11px] font-semibold ${
                                  m.deltaPositive === false
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                {m.delta}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activePage.visuals.length === 0 ? (
              <div className="flex min-h-[380px] items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white/70 p-10 text-center dark:border-slate-700 dark:bg-slate-900/50">
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {t(
                    'This page has no visuals yet.',
                    'Bu səhifədə hələ vizual element yoxdur.'
                  )}
                </p>
              </div>
            ) : (
              <div ref={gridRef} className="grid grid-cols-12 gap-4">
                {activePage.visuals.map((visual, idx) => (
                  <VisualCard
                    key={`present-${activePage.id}-${visual.id}`}
                    visual={visual}
                    datasetKey={datasetKey}
                    columns={columns}
                    measures={measures}
                    rows={rows}
                    filters={filters}
                    columnFormats={columnFormats}
                    metricGoals={metricGoals}
                    slicerVisualIds={slicerVisualIds}
                    isSelected={false}
                    isDark={isDark}
                    isReadOnly
                    highlightOnClick={highlightOnClick}
                    gridContainerWidth={gridWidth}
                    zoomScale={1}
                    onSelect={() => {}}
                    onUpdate={() => {}}
                    onRemove={() => {}}
                    onToggleFilter={onToggleFilter}
                    onClearVisualFilter={onClearVisualFilter}
                    onDragStartCard={() => {}}
                    onDropOnCard={() => {}}
                    isDragTarget={false}
                    entranceDelayMs={Math.min(idx, 5) * 35}
                    onDragEnterCard={() => {}}
                  />
                ))}
              </div>
            )}
          </div>
        </main>

        {showNotes && (
          <aside
            aria-label={t('Speaker notes', 'Spiker qeydləri')}
            className="flex max-h-64 shrink-0 flex-col border-t border-slate-200 bg-white/95 backdrop-blur-sm lg:max-h-none lg:w-80 lg:border-t-0 lg:border-l xl:w-96 dark:border-slate-800 dark:bg-slate-900/95"
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-3 dark:border-slate-800">
              <div className="flex min-w-0 items-center gap-2">
                <StickyNote className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                <div className="min-w-0">
                  <h2 className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {t('Speaker notes', 'Spiker qeydləri')}
                  </h2>
                  <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {activePage.name} · {activeIndex + 1}/{totalPages}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {canEditSpeakerNotes && !editingNotes && (
                  <button
                    type="button"
                    onClick={() => {
                      setNotesDraft(activePage.speakerNotes ?? '');
                      setEditingNotes(true);
                    }}
                    className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Pencil className="h-3 w-3" />
                    <span>{activeSpeakerNotes ? t('Edit', 'Redaktə') : t('Add', 'Əlavə et')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowNotes(false)}
                  aria-label={t('Close speaker notes', 'Spiker qeydlərini bağla')}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="scrollbar-thin flex-1 overflow-y-auto p-4 pb-20 lg:pb-24">
              {editingNotes && canEditSpeakerNotes ? (
                <div className="flex h-full flex-col gap-2.5">
                  <textarea
                    value={notesDraft}
                    autoFocus
                    onChange={(e) => setNotesDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.stopPropagation();
                        setNotesDraft(activePage.speakerNotes ?? '');
                        setEditingNotes(false);
                      } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                        e.preventDefault();
                        commitSpeakerNotes();
                      }
                    }}
                    rows={8}
                    maxLength={4000}
                    placeholder={t(
                      'Write talking points, key callouts, or Q&A reminders for this slide…',
                      'Bu slayd üçün danışılacaq əsas məqamları və qeydləri yazın…'
                    )}
                    aria-label={t('Edit speaker notes for this slide', 'Bu slayd üçün spiker qeydlərini redaktə et')}
                    className="min-h-[140px] w-full flex-1 resize-none rounded-lg border border-amber-300 bg-amber-50/30 p-3 text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-amber-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-400 dark:text-slate-500">
                      Ctrl/⌘+Enter {t('to save', 'yadda saxlamaq üçün')}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setNotesDraft(activePage.speakerNotes ?? '');
                          setEditingNotes(false);
                        }}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      >
                        {t('Cancel', 'Ləğv et')}
                      </button>
                      <button
                        type="button"
                        onClick={commitSpeakerNotes}
                        className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-700"
                      >
                        <Check className="h-3 w-3" />
                        <span>{t('Save', 'Saxla')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : activeSpeakerNotes ? (
                <div className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                  {activeSpeakerNotes}
                </div>
              ) : (
                <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  <p>
                    {t(
                      'No speaker notes for this slide yet.',
                      'Bu slayd üçün hələ spiker qeydi əlavə edilməyib.'
                    )}
                  </p>
                  {canEditSpeakerNotes && (
                    <button
                      type="button"
                      onClick={() => {
                        setNotesDraft('');
                        setEditingNotes(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:bg-amber-950/60 dark:text-amber-300"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>{t('Add talking points', 'Qeyd əlavə et')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Bottom floating HUD dock */}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
        <div className="pointer-events-auto relative flex flex-wrap items-center gap-2 overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 px-3 py-2 shadow-xl backdrop-blur-md dark:border-slate-700/90 dark:bg-slate-900/95">
          {isPlaying && totalPages > 1 && (
            <div
              className="absolute inset-x-0 top-0 h-0.5 bg-blue-600/90 transition-[width] duration-200 ease-linear"
              style={{ width: `${progressPct}%` }}
              aria-hidden="true"
            />
          )}

          <button
            type="button"
            onClick={goPrev}
            disabled={totalPages <= 1}
            aria-label={t('Previous slide', 'Əvvəlki slayd')}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-1 px-1" role="tablist" aria-label={t('Slides', 'Slaydlar')}>
            {pages.map((p, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => goToIndex(idx)}
                  title={p.name}
                  className={`flex h-7 items-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="max-w-[110px] truncate">{p.name}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={goNext}
            disabled={totalPages <= 1}
            aria-label={t('Next slide', 'Növbəti slayd')}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          {totalPages > 1 && (
            <>
              <div className="mx-0.5 h-5 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setIsPlaying((prev) => !prev)}
                title={`${isPlaying ? t('Pause slideshow (Space)', 'Dayandır (Space)') : t('Start automated slideshow (Space)', 'Avtomatik slayd-şouya başla (Space)')}`}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                  isPlaying
                    ? 'bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{isPlaying ? t('Pause', 'Dayandır') : t('Slideshow', 'Slayd-şou')}</span>
              </button>

              {isPlaying && (
                <span
                  title={t('Seconds until next slide', 'Növbəti slayda qalan saniyə')}
                  className="hidden items-center gap-1 rounded bg-blue-100/70 px-2 py-1 font-mono text-[11px] font-semibold text-blue-800 tabular-nums sm:inline-flex dark:bg-blue-900/60 dark:text-blue-200"
                >
                  <Clock className="h-3 w-3" />
                  {Math.max(1, Math.ceil(intervalSec - (progressPct / 100) * intervalSec))}s
                </span>
              )}

              <div className="flex items-center gap-1">
                <select
                  value={PRESET_INTERVAL_OPTIONS.includes(intervalSec as (typeof PRESET_INTERVAL_OPTIONS)[number]) ? intervalSec : 'custom'}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === 'custom') {
                      setIsCustomIntervalOpen(true);
                      setCustomIntervalDraft(String(intervalSec));
                    } else {
                      setIsCustomIntervalOpen(false);
                      setIntervalSec(Number(raw));
                      setProgressPct(0);
                    }
                  }}
                  aria-label={t('Slide interval', 'Slayd intervalı')}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {PRESET_INTERVAL_OPTIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}s
                    </option>
                  ))}
                  <option value="custom">
                    {PRESET_INTERVAL_OPTIONS.includes(intervalSec as (typeof PRESET_INTERVAL_OPTIONS)[number])
                      ? t('Custom…', 'Xüsusi…')
                      : `${intervalSec}s (${t('Custom', 'Xüsusi')})`}
                  </option>
                </select>

                {isCustomIntervalOpen && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const num = Number(customIntervalDraft);
                      const safe = clampPresentationInterval(num, intervalSec);
                      setIntervalSec(safe);
                      setIsCustomIntervalOpen(false);
                      setProgressPct(0);
                    }}
                    className="flex items-center gap-1 rounded-lg border border-blue-400 bg-blue-50/70 px-1.5 py-0.5 dark:border-blue-600 dark:bg-blue-950/70"
                  >
                    <input
                      type="number"
                      min={3}
                      max={300}
                      autoFocus
                      value={customIntervalDraft}
                      onChange={(e) => setCustomIntervalDraft(e.target.value)}
                      className="w-12 rounded border border-slate-300 bg-white px-1 py-0.5 font-mono text-xs tabular-nums text-slate-900 focus:outline-none dark:border-slate-600 dark:bg-slate-800 dark:text-white"
                      placeholder="sec"
                    />
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">s</span>
                    <button
                      type="submit"
                      className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-blue-700"
                    >
                      OK
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCustomIntervalOpen(false)}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </form>
                )}
              </div>

              <button
                type="button"
                onClick={() => setLoopSlides((prev) => !prev)}
                title={`${t('Loop slides', 'Slaydları təkrarlama')}: ${loopSlides ? t('On', 'Aktiv') : t('Off', 'Deaktiv')}`}
                aria-pressed={loopSlides}
                className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                  loopSlides
                    ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 bg-white text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-500 dark:hover:bg-slate-700'
                }`}
              >
                <Repeat className="h-3.5 w-3.5" />
              </button>
            </>
          )}

          <div className="mx-0.5 hidden h-5 w-px bg-slate-200 md:block dark:bg-slate-700" aria-hidden="true" />
          <span className="hidden pr-1 text-[11px] text-slate-400 md:inline dark:text-slate-500">
            ← → {t('navigate', 'keçid')} · F {t('fullscreen', 'tam ekran')} · Space {t('play/pause', 'icra/pauza')}
          </span>
        </div>
      </div>
    </div>
  );
}
