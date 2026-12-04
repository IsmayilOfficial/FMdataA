import {
  Activity,
  AlertCircle,
  ArrowRight,
  Compass,
  Lightbulb,
  Minus,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useEffect } from 'react';
import { ActiveFilter } from '../types/bi';
import { GeminiTrendAnalysisResult } from '../utils/trendAnalysisClient';

interface TrendInsightsDrawerProps {
  isOpen: boolean;
  datasetName: string;
  filteredRowCount: number;
  totalRowCount: number;
  filters: ActiveFilter[];
  seasonalityDetection?: boolean;
  isLoading: boolean;
  error: string | null;
  result: GeminiTrendAnalysisResult | null;
  isStale: boolean;
  onClose: () => void;
  onRunAnalysis: () => void;
}

function TrendDirectionIcon({ direction }: { direction: string }) {
  const normalized = direction.toLowerCase();
  if (normalized === 'up') {
    return <TrendingUp className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />;
  }
  if (normalized === 'down') {
    return <TrendingDown className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />;
  }
  if (normalized === 'mixed') {
    return <Activity className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />;
  }
  return <Minus className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />;
}

export function TrendInsightsDrawer({
  isOpen,
  datasetName,
  filteredRowCount,
  totalRowCount,
  filters,
  seasonalityDetection = false,
  isLoading,
  error,
  result,
  isStale,
  onClose,
  onRunAnalysis,
}: TrendInsightsDrawerProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/35 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Side drawer */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Insights"
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Lightbulb className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Insights
              </h2>
            </div>
            <p className="mt-1 truncate text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {datasetName} · {filteredRowCount.toLocaleString()} of{' '}
              {totalRowCount.toLocaleString()} rows
              {filters.length > 0 ? ` · ${filters.length} active filter${filters.length === 1 ? '' : 's'}` : ''}
              {seasonalityDetection ? ' · Seasonality on' : ''}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onRunAnalysis}
              disabled={isLoading || filteredRowCount === 0}
              title="Refresh trend analysis"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close insights drawer"
              className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Stale filter notice */}
        {isStale && !isLoading && (
          <div className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <span>Filters changed since the last analysis.</span>
            <button
              type="button"
              onClick={onRunAnalysis}
              className="shrink-0 font-semibold text-amber-800 underline hover:text-amber-950 dark:text-amber-300"
            >
              Re-analyze
            </button>
          </div>
        )}

        {/* Drawer body */}
        <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-4">
          {filteredRowCount === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center dark:border-slate-800 dark:bg-slate-800/50">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                No rows in the current filter
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Clear or adjust your active filters to run Trend analysis on matching records.
              </p>
            </div>
          ) : isLoading ? (
            <div className="space-y-4" aria-busy="true" aria-label="Analyzing dataset trends">
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="h-3.5 w-32 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                <div className="mt-2.5 h-4 w-full animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                <div className="mt-1.5 h-4 w-4/5 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              </div>
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                >
                  <div className="flex items-center justify-between">
                    <div className="h-3.5 w-40 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-3.5 w-16 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                  </div>
                  <div className="mt-3 h-3 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
                  <div className="mt-1.5 h-3 w-5/6 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                <div>
                  <p className="font-semibold">Could not complete trend analysis</p>
                  <p className="mt-1 leading-relaxed">{error}</p>
                  <button
                    type="button"
                    onClick={onRunAnalysis}
                    className="mt-3 rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-red-700"
                  >
                    Try again
                  </button>
                </div>
              </div>
            </div>
          ) : !result ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center dark:border-slate-800 dark:bg-slate-800/50">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Ready to analyze this slice
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Inspect trends, anomalies, and actionable recommendations across the currently filtered rows.
              </p>
              <button
                type="button"
                onClick={onRunAnalysis}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700"
              >
                <TrendingUp className="h-3.5 w-3.5" />
                Run trend analysis
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Executive Summary */}
              <section aria-label="Summary">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Summary
                </p>
                <p className="mt-1 text-sm leading-relaxed font-medium text-slate-900 dark:text-slate-100">
                  {result.headline}
                </p>
              </section>

              {/* Trends */}
              {result.trends.length > 0 && (
                <section aria-label="Key trends" className="space-y-2.5">
                  <h3 className="font-display text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Key trends
                  </h3>
                  <div className="space-y-2.5">
                    {result.trends.map((trend, idx) => (
                      <article
                        key={`${trend.title}_${idx}`}
                        className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-950/40"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <TrendDirectionIcon direction={trend.direction} />
                            <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {trend.title}
                            </h4>
                          </div>
                          <span className="shrink-0 font-mono text-xs font-semibold text-slate-800 tabular-nums dark:text-slate-200">
                            {trend.metricHighlight}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {trend.detail}
                        </p>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {/* Actionable Insights */}
              {result.insights.length > 0 && (
                <section aria-label="Insights and recommendations" className="space-y-2.5">
                  <h3 className="font-display text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Insights and recommendations
                  </h3>
                  <div className="space-y-2.5">
                    {result.insights.map((item, idx) => (
                      <article
                        key={`${item.category}_${idx}`}
                        className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-950/40"
                      >
                        <p className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
                          {item.category}
                        </p>
                        <p className="mt-1 text-xs font-medium text-slate-900 dark:text-slate-100">
                          {item.finding}
                        </p>
                        <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span>{item.recommendation}</span>
                        </p>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {/* Next Exploration Prompts */}
              {result.nextQuestions.length > 0 && (
                <section aria-label="Suggested slices to explore" className="space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <Compass className="h-3.5 w-3.5 text-slate-500" />
                    <span>Next slices to explore</span>
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400" role="list">
                    {result.nextQuestions.map((q, idx) => (
                      <li key={idx} className="leading-relaxed">
                        • {q}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
