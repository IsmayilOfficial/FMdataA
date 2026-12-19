import {
  Activity,
  AlertCircle,
  BarChart2,
  CheckCircle2,
  Lightbulb,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import {
  ActiveFilter,
  ColumnNumberFormat,
  ColumnSchema,
  DataRow,
  MeasureDef,
  MetricGoalDef,
  VisualConfig,
} from '../types/bi';
import { AnalystTurn, runBusinessAnalyst } from '../utils/analystClient';

interface AnalystDrawerProps {
  open: boolean;
  datasetName: string;
  columns: ColumnSchema[];
  measures: MeasureDef[];
  goals?: MetricGoalDef[];
  columnFormats?: Record<string, ColumnNumberFormat>;
  historyTurns?: AnalystTurn[];
  onHistoryChange?: (turns: AnalystTurn[]) => void;
  filteredRows: DataRow[];
  totalRowCount: number;
  filters: ActiveFilter[];
  pendingQuestion?: { text: string; nonce: number } | null;
  onClose: () => void;
  onAddVisual: (visual: Omit<VisualConfig, 'id'>) => void;
}

const STARTER_QUESTIONS_EN = [
  'Why did performance change in the latest period?',
  'Which categories drive the strongest results?',
  'Identify notable risks, outliers, or unusual patterns.',
  'What should I prioritize improving this week?',
];

const STARTER_QUESTIONS_AZ = [
  'Son dövrdə göstəricilər niyə dəyişdi?',
  'Ən güclü nəticələri hansı kateqoriyalar yaradır?',
  'Diqqət çəkən riskləri və qeyri-adi dəyərləri göstər.',
  'Bu həftə ilk növbədə nəyi yaxşılaşdırmalıyam?',
];

export function AnalystDrawer({
  open,
  datasetName,
  columns,
  measures,
  goals = [],
  columnFormats,
  historyTurns,
  onHistoryChange,
  filteredRows,
  totalRowCount,
  filters,
  pendingQuestion,
  onClose,
  onAddVisual,
}: AnalystDrawerProps) {
  const { lang, t } = useLanguage();
  const [localTurns, setLocalTurns] = useState<AnalystTurn[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [addedTurnIds, setAddedTurnIds] = useState<Set<string>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastHandledNonceRef = useRef<number | null>(null);

  const turns = historyTurns ?? localTurns;
  const updateTurns = (updater: (prev: AnalystTurn[]) => AnalystTurn[]) => {
    const next = updater(turns).slice(-40);
    if (onHistoryChange) {
      onHistoryChange(next);
    } else {
      setLocalTurns(next);
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [turns, loading, open]);

  const activeHistory = useMemo(
    () =>
      turns
        .filter((tItem) => tItem.role === 'assistant' && tItem.response && tItem.question)
        .map((tItem) => ({ question: tItem.question!, answer: tItem.response!.answer })),
    [turns]
  );

  const submitQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || loading) return;

    const userTurnId = `turn_u_${Date.now()}`;
    const assistantTurnId = `turn_a_${Date.now() + 1}`;
    const userTurn: AnalystTurn = {
      id: userTurnId,
      role: 'user',
      question,
      timestamp: new Date().toISOString(),
    };

    setInput('');
    const turnsWithUser = [...turns, userTurn].slice(-40);
    if (onHistoryChange) {
      onHistoryChange(turnsWithUser);
    } else {
      setLocalTurns(turnsWithUser);
    }
    setLoading(true);

    try {
      const response = await runBusinessAnalyst({
        question,
        datasetName,
        columns,
        measures,
        goals,
        columnFormats,
        filteredRows,
        totalRowCount,
        filters,
        history: activeHistory,
      });
      const assistantTurn: AnalystTurn = {
        id: assistantTurnId,
        role: 'assistant',
        question,
        response,
        timestamp: new Date().toISOString(),
      };
      const finalTurns = [...turnsWithUser, assistantTurn].slice(-40);
      if (onHistoryChange) {
        onHistoryChange(finalTurns);
      } else {
        setLocalTurns(finalTurns);
      }
    } catch (err) {
      const errorTurn: AnalystTurn = {
        id: assistantTurnId,
        role: 'assistant',
        question,
        error:
          err instanceof Error
            ? err.message
            : t(
                'Could not reach the AI Business Analyst service.',
                'AI Biznes Analitik xidmətinə qoşulmaq mümkün olmadı.'
              ),
        timestamp: new Date().toISOString(),
      };
      const finalTurns = [...turnsWithUser, errorTurn].slice(-40);
      if (onHistoryChange) {
        onHistoryChange(finalTurns);
      } else {
        setLocalTurns(finalTurns);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open || !pendingQuestion) return;
    if (pendingQuestion.nonce === lastHandledNonceRef.current) return;
    if (loading) return;
    lastHandledNonceRef.current = pendingQuestion.nonce;
    void submitQuestion(pendingQuestion.text);
  });

  if (!open) return null;

  const starterQuestions = lang === 'az' ? STARTER_QUESTIONS_AZ : STARTER_QUESTIONS_EN;

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitQuestion(input);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/35 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={t('AI Business Analyst', 'AI Biznes Analitik')}
        className="flex h-full w-full max-w-lg flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('AI Business Analyst', 'AI Biznes Analitik')}
                </h2>
                {goals.length > 0 && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-300">
                    <Target className="h-2.5 w-2.5" />
                    {goals.length} {t('goals active', 'hədəf aktiv')}
                  </span>
                )}
              </div>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {t('Grounded in verified summaries', 'Təsdiqlənmiş xülasələrə əsaslanır')} ·{' '}
                {filteredRows.length.toLocaleString()} / {totalRowCount.toLocaleString()}{' '}
                {t('rows active', 'aktiv sətir')}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {turns.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  updateTurns(() => []);
                  setAddedTurnIds(new Set());
                }}
                title={t('Clear conversation', 'Söhbəti təmizlə')}
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t('Close AI Business Analyst', 'AI Biznes Analitiki bağla')}
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Conversation */}
        <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {turns.length === 0 ? (
            <div className="flex h-full flex-col justify-center gap-4 py-8">
              <div className="text-center">
                <MessageSquare className="mx-auto h-8 w-8 text-blue-500/80" />
                <h3 className="mt-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t(
                    'Ask business questions with verified math',
                    'Təsdiqlənmiş rəqəmlərlə biznes sualları verin'
                  )}
                </h3>
                <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                  {t(
                    'Only aggregated summaries and locally computed facts leave the browser—raw rows stay local. Active filters and Business Goals are automatically included.',
                    'Brauzerdən yalnız ümumiləşdirilmiş xülasələr çıxır—xam sətirlər yerli qalır. Aktiv filtrlər və Biznes Hədəfləri avtomatik nəzərə alınır.'
                  )}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {starterQuestions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => submitQuestion(q)}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:border-blue-600 dark:hover:bg-blue-950/40 dark:hover:text-blue-200"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            turns.map((turn) => {
              if (turn.role === 'user') {
                return (
                  <div key={turn.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-br-md bg-blue-600 px-3.5 py-2 text-xs leading-relaxed text-white">
                      {turn.question}
                    </div>
                  </div>
                );
              }

              if (turn.error) {
                return (
                  <div
                    key={turn.id}
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{turn.error}</span>
                  </div>
                );
              }

              const res = turn.response;
              if (!res) return null;
              const chartAdded = addedTurnIds.has(turn.id);

              return (
                <div
                  key={turn.id}
                  className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40"
                >
                  {res.insufficientData && (
                    <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {t(
                          'Insufficient data in the active slice to answer completely.',
                          'Tam cavab üçün aktiv filtrdə kifayət qədər məlumat yoxdur.'
                        )}
                      </span>
                    </div>
                  )}

                  {/* Direct Answer */}
                  <p className="text-xs leading-relaxed text-slate-900 dark:text-slate-100">
                    {res.answer}
                  </p>

                  {/* Evidence metrics */}
                  {res.evidence.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                        {t('Supporting figures', 'Dəstəkləyici göstəricilər')}
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {res.evidence.map((ev, i) => (
                          <div
                            key={`${ev.label}_${i}`}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-900"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                {ev.label}
                              </span>
                              <span
                                className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-medium ${
                                  ev.source === 'verified_calculation'
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                    : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                                }`}
                              >
                                {ev.source === 'verified_calculation'
                                  ? t('Verified', 'Təsdiqli')
                                  : t('Estimate', 'Təxmin')}
                              </span>
                            </div>
                            <div className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                              {ev.value}
                            </div>
                            <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                              {ev.detail}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Inline Driver Breakdown */}
                  {res.drivers && res.drivers.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                        {t('Key drivers', 'Əsas sürücülər')}
                      </div>
                      <div className="space-y-1">
                        {res.drivers.map((drv, i) => (
                          <div
                            key={`${drv.label}_${i}`}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              {drv.direction === 'positive' ? (
                                <TrendingUp className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                              ) : drv.direction === 'negative' ? (
                                <TrendingDown className="h-3.5 w-3.5 shrink-0 text-red-500 dark:text-red-400" />
                              ) : (
                                <Activity className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                              )}
                              <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                                {drv.label}
                              </span>
                            </div>
                            <span className="shrink-0 font-mono text-[10px] text-slate-600 tabular-nums dark:text-slate-400">
                              {drv.impact}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Inline Correlations */}
                  {res.correlations && res.correlations.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                        {t('Correlations', 'Korrelyasiyalar')}
                      </div>
                      <div className="grid grid-cols-1 gap-1.5">
                        {res.correlations.map((corr, i) => (
                          <div
                            key={`${corr.pair}_${i}`}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                                {corr.pair}
                              </div>
                              <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                                {corr.interpretation}
                              </div>
                            </div>
                            <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-blue-700 tabular-nums dark:bg-blue-950/60 dark:text-blue-300">
                              r={corr.r}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Calculation Note */}
                  {res.calculationNote && (
                    <div className="rounded-lg bg-white/80 px-2.5 py-1.5 text-[11px] text-slate-600 dark:bg-slate-900/70 dark:text-slate-400">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {t('Calculation note:', 'Hesablama qeydi:')}{' '}
                      </span>
                      {res.calculationNote}
                    </div>
                  )}

                  {/* Optional Chart Suggestion */}
                  {res.visualPlan && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 dark:border-blue-900/60 dark:bg-blue-950/30">
                      <div className="flex min-w-0 items-center gap-2">
                        <BarChart2 className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                            {res.visualPlan.visualConfig.title}
                          </div>
                          <div className="text-[10px] text-slate-500 uppercase dark:text-slate-400">
                            {res.visualPlan.visualConfig.type} {t('chart', 'qrafiki')}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={chartAdded}
                        onClick={() => {
                          onAddVisual(res.visualPlan!.visualConfig);
                          setAddedTurnIds((prev) => new Set(prev).add(turn.id));
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700 disabled:bg-emerald-600"
                      >
                        {chartAdded ? (
                          <>
                            <CheckCircle2 className="h-3 w-3" />
                            <span>{t('Added', 'Əlavə edildi')}</span>
                          </>
                        ) : (
                          <>
                            <Plus className="h-3 w-3" />
                            <span>{t('Add to Dashboard', 'Panelə əlavə et')}</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Recommendations */}
                  {res.recommendations.length > 0 && (
                    <div className="space-y-1">
                      <div className="flex items-center gap-1 text-[10px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                        <Lightbulb className="h-3 w-3 text-amber-500" />
                        <span>{t('Recommendations', 'Tövsiyələr')}</span>
                      </div>
                      <ul className="space-y-1 pl-4 text-xs text-slate-700 dark:text-slate-300">
                        {res.recommendations.map((rec, i) => (
                          <li key={i} className="list-disc">
                            {rec}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Follow-up questions */}
                  {res.followUpQuestions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {res.followUpQuestions.map((fq) => (
                        <button
                          key={fq}
                          type="button"
                          disabled={loading}
                          onClick={() => submitQuestion(fq)}
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 transition-colors hover:border-blue-300 hover:text-blue-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-blue-600 dark:hover:text-blue-300"
                        >
                          {fq}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {loading && (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              <span>
                {t(
                  'Analyzing verified summaries and active filters…',
                  'Təsdiqlənmiş xülasələr və aktiv filtrlər təhlil olunur…'
                )}
              </span>
            </div>
          )}
        </div>

        {/* Input */}
        <form
          onSubmit={handleFormSubmit}
          className="border-t border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500/30 dark:border-slate-700 dark:bg-slate-950">
            <input
              type="text"
              value={input}
              maxLength={400}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t(
                'Ask about revenue drops, top products, anomalies…',
                'Gəlir azalması, lider məhsullar, anomaliyalar haqqında soruşun…'
              )}
              className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={loading || input.trim().length < 2}
              aria-label={t('Send question', 'Sualı göndər')}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white transition-colors hover:bg-blue-700 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
