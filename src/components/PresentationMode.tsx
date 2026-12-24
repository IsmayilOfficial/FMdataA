import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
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
  onSelectPage: (pageId: string) => void;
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

const INTERVAL_OPTIONS = [10, 20, 30, 60] as const;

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
  onSelectPage,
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
  const [progressPct, setProgressPct] = useState(0);
  const [showBrief, setShowBrief] = useState(true);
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
      if (typeof document !== 'undefined' && document.fullscreenElement) {
        void document.exitFullscreen().catch(() => undefined);
      }
      return;
    }
    setProgressPct(0);
  }, [open]);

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
  }, [open, activePageId]);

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

  // Auto-cycle timer with smooth progress bar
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
        goNext();
      } else {
        setProgressPct(Math.min(100, (elapsed / totalMs) * 100));
      }
    }, tickMs);

    return () => window.clearInterval(timer);
  }, [open, isPlaying, intervalSec, totalPages, activePageId, goNext]);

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

      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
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
      if (e.key === ' ' && !isInteractive && totalPages > 1) {
        e.preventDefault();
        setIsPlaying((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, goNext, goPrev, onClose, totalPages]);

  if (!open || !activePage) return null;

  const pageHasFilters = filters.length > 0;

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

      {/* Main slide canvas */}
      <main className="scrollbar-thin flex-1 overflow-y-auto px-6 pt-5 pb-24">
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
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                  isPlaying
                    ? 'bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{isPlaying ? t('Pause', 'Dayandır') : t('Auto-cycle', 'Avto-keçid')}</span>
              </button>
              <select
                value={intervalSec}
                onChange={(e) => setIntervalSec(Number(e.target.value))}
                aria-label={t('Slide interval', 'Slayd intervalı')}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {INTERVAL_OPTIONS.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}s
                  </option>
                ))}
              </select>
            </>
          )}

          <div className="mx-0.5 hidden h-5 w-px bg-slate-200 md:block dark:bg-slate-700" aria-hidden="true" />
          <span className="hidden pr-1 text-[11px] text-slate-400 md:inline dark:text-slate-500">
            ← → {t('navigate', 'keçid')} · Esc {t('exit', 'çıx')}
          </span>
        </div>
      </div>
    </div>
  );
}
