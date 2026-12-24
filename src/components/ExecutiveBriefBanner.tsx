import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  LayoutDashboard,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Target,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { AnimatedMetricText } from '../hooks/useAnimatedNumber';
import { ColumnNumberFormat, ColumnSchema, DataRow, MetricGoalDef } from '../types/bi';
import { computeExecutiveBrief } from '../utils/analystClient';
import { analyzeDataHealth } from '../utils/dataHealth';

interface ExecutiveBriefBannerProps {
  datasetName: string;
  columns: ColumnSchema[];
  rows: DataRow[];
  goals: MetricGoalDef[];
  columnFormats?: Record<string, ColumnNumberFormat>;
  isReadOnly?: boolean;
  onOpenAnalyst: () => void;
  onOpenTemplates?: () => void;
  onOpenHealth?: () => void;
  onOpenGoals?: () => void;
}

export function ExecutiveBriefBanner({
  datasetName,
  columns,
  rows,
  goals,
  columnFormats,
  isReadOnly = false,
  onOpenAnalyst,
  onOpenTemplates,
  onOpenHealth,
  onOpenGoals,
}: ExecutiveBriefBannerProps) {
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(true);

  const brief = useMemo(
    () => computeExecutiveBrief({ datasetName, columns, rows, goals, columnFormats }),
    [datasetName, columns, rows, goals, columnFormats]
  );

  const health = useMemo(() => analyzeDataHealth(columns, rows), [columns, rows]);

  if (!brief) return null;

  return (
    <section
      aria-label={t('Executive brief', 'İcra xülasəsi')}
      className="mb-4 rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
          <span className="text-[11px] font-semibold tracking-wide text-blue-700 uppercase dark:text-blue-400">
            {t('Executive Brief', 'İcra Xülasəsi')}
          </span>
          <span className="hidden truncate text-xs text-slate-600 sm:inline dark:text-slate-300">
            {brief.headline}
          </span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          )}
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          {!isReadOnly && onOpenHealth && (
            <button
              type="button"
              onClick={onOpenHealth}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              title={t('Open Smart Data Health Center', 'Məlumat Sağlamlıq Mərkəzini aç')}
            >
              <ShieldCheck
                className={`h-3 w-3 ${
                  health.healthScore >= 85
                    ? 'text-emerald-500'
                    : health.healthScore >= 65
                      ? 'text-amber-500'
                      : 'text-red-500'
                }`}
              />
              <span className="tabular-nums">
                <AnimatedMetricText
                  value={health.healthScore}
                  resetKey={datasetName}
                  durationMs={420}
                  format={(v) => `${Math.round(v)}`}
                />
                /100
              </span>
            </button>
          )}
          {!isReadOnly && onOpenTemplates && (
            <button
              type="button"
              onClick={onOpenTemplates}
              className="hidden items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 sm:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <LayoutDashboard className="h-3 w-3" />
              <span>{t('Templates', 'Şablonlar')}</span>
            </button>
          )}
          {!isReadOnly && (
            <button
              type="button"
              onClick={onOpenAnalyst}
              className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-blue-700"
            >
              <MessageSquare className="h-3 w-3" />
              <span>{t('Ask Analyst', 'Analitikdən soruş')}</span>
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="grid grid-cols-1 gap-3 border-t border-slate-100 px-4 py-3 md:grid-cols-12 dark:border-slate-800">
          {/* Key verified metrics */}
          <div className="flex flex-wrap items-center gap-4 md:col-span-6">
            {brief.metrics.map((m) => (
              <div key={m.label} className="min-w-[110px]">
                <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  {m.label}
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="font-display text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {typeof m.numericValue === 'number' && Number.isFinite(m.numericValue) ? (
                      <AnimatedMetricText
                        value={m.numericValue}
                        resetKey={datasetName}
                        durationMs={460}
                        format={(v) =>
                          (m.maxFractionDigits === 0 ? Math.round(v) : v).toLocaleString(undefined, {
                            maximumFractionDigits: m.maxFractionDigits ?? 1,
                          })
                        }
                      />
                    ) : (
                      m.value
                    )}
                  </span>
                  {m.delta && (
                    <span
                      className={`inline-flex items-center text-[10px] font-medium tabular-nums ${
                        m.deltaPositive
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {m.deltaPositive ? (
                        <ArrowUpRight className="h-3 w-3" />
                      ) : (
                        <ArrowDownRight className="h-3 w-3" />
                      )}
                      {m.delta}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Driver, correlation & goals chips */}
          <div className="flex flex-wrap items-center gap-2 md:col-span-6 md:justify-end">
            {brief.topDriver && (
              <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/60 px-2.5 py-1 text-[11px] text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
                <span className="font-medium">{t('Top driver', 'Əsas lider')}:</span>{' '}
                {brief.topDriver.label} ({brief.topDriver.sharePct}%)
              </div>
            )}
            {brief.topCorrelation && Number.isFinite(brief.topCorrelation.r) && (
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                <Activity className="h-3 w-3 text-blue-500" />
                <span>{brief.topCorrelation.pair}</span>
                <span className="font-mono font-semibold tabular-nums">
                  r={brief.topCorrelation.r >= 0 ? '+' : ''}
                  {brief.topCorrelation.r.toFixed(2)}
                </span>
              </div>
            )}
            {brief.goalsSummary && (
              <button
                type="button"
                onClick={onOpenGoals}
                className="inline-flex items-center gap-1 rounded-lg border border-blue-200/80 bg-blue-50/60 px-2.5 py-1 text-[11px] font-medium text-blue-800 transition-colors hover:bg-blue-100 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-200"
              >
                <Target className="h-3 w-3" />
                <span>
                  {brief.goalsSummary.onTrackOrExceeded}/{brief.goalsSummary.total}{' '}
                  {t('goals on track', 'hədəf yolundadır')}
                </span>
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
